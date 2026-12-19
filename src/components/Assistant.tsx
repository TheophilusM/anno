"use client";

/*
 * Module: Assistant
 * Purpose: say what you want done to the year and have it done.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * The case this is built for is a phone in a cradle: hold the mic, say "my
 * sister's wedding is on the fourteenth of June in Bulawayo", let go, carry on
 * driving. Everything else about it follows from that - short answers, spoken
 * back, and no dialog to fill in.
 *
 * It runs on the user's own Gemini key against their own quota, and the model
 * never touches the plan directly. It asks for a tool, the app decides whether
 * that is a thing a person could have done, and only then does it happen.
 */

import { createContext, useContext, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUp,
  Loader2,
  Lock,
  Mic,
  Paperclip,
  Settings2,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import { parseImport } from "@/lib/item-json";
import { ask, models as listModels, type Attachment, type ToolCall, type Turn } from "@/lib/gemini";
import { forgetForSession, getSecret, recallFromSession, rememberForSession, secretState } from "@/lib/vault";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import {
  dictationAvailable,
  hush,
  listen,
  meter,
  say,
  speechOutAvailable,
  type Dictation,
  type Meter,
} from "@/lib/speech";
import {
  CATEGORIES,
  KIND_CATEGORY,
  KIND_KEYS,
  WEIGHTS,
  newId,
  type Category,
  type Item,
  type Kind,
  type Weight,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button, Input } from "@/components/ui/primitives";

type Said = { who: "you" | "anno"; text: string; calls?: ToolCall[] };

const PROMPTS = [
  "My sister's wedding is on 14 June in Bulawayo",
  "Move the Cape Town trip to the first week of March",
  "School fees of 1600 due on the ninth of January",
  "Add buy party bags to Tendai's birthday",
];

function asStrings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

/* What each tool is doing, said the way a person would say it. */
const STEP: Record<string, string> = {
  create_item: "Adding a plan",
  update_item: "Updating a plan",
  delete_item: "Removing a plan",
};

const MODEL_KEY = "anno.gemini.model";
/* Gemini takes a picture inline, so the whole thing rides in one request. */
const MAX_SHOT = 4 * 1024 * 1024;

function elapsed(ms: number): string {
  const total = Math.floor(ms / 1000);
  const mins = Math.floor(total / 60);
  return mins ? `${mins}m ${total % 60}s` : `${total}s`;
}

export const Voice = createContext({ aloud: false, setAloud: (_value: boolean) => {} });

export function Assistant() {
  const { plan, year, account, addItem, addItemForDate, patchItem, removeItem } = usePlan();
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState<Said[]>([]);
  const [draft, setDraft] = useState("");
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heard, setHeard] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [needsPass, setNeedsPass] = useState(false);
  const [passError, setPassError] = useState<string | null>(null);
  // A message the lock interrupted, put back once the key opens.
  const stranded = useRef<string | null>(null);
  const confirm = useConfirm();
  const { aloud, setAloud } = useContext(Voice);
  const dictation = useRef<Dictation | null>(null);
  const gauge = useRef<Meter | null>(null);
  /*
   * Whether the microphone is on has to be state. It was read straight off
   * the ref during render, which React has no reason to re-run, so the button
   * and the listening line only caught up when something else happened to
   * re-render - in practice the first interim word. Starting to record looked
   * like nothing at all.
   */
  const [listening, setListening] = useState(false);
  const [, setLevel] = useState(0);
  /*
   * A rolling tail of recent levels, so the strip shows the shape of what was
   * said rather than one height. The pauses are the point: a flat run is how
   * you tell it stopped hearing you, which a single bar cannot show. It rides
   * in a ref because setLevel already re-renders at frame rate.
   */
  const trail = useRef<number[]>([]);
  const [steps, setSteps] = useState<string[]>([]);
  const [model, setModel] = useState("");
  const [choices, setChoices] = useState<string[]>([]);
  const [shots, setShots] = useState<{ name: string; mime: string; data: string; url: string }[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  const [since, setSince] = useState(0);
  const [now, setNow] = useState(0);
  const tail = useRef<HTMLDivElement>(null);

  const sub = account?.sub ?? null;
  const [vault, setVault] = useState(() => secretState(sub, "gemini"));
  useEffect(() => {
    const refresh = () => setVault(secretState(sub, "gemini"));
    refresh();
    window.addEventListener("anno-key", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("anno-key", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [sub]);

  useEffect(() => {
    tail.current?.scrollIntoView({ behavior: "smooth" });
  }, [said, thinking]);

  useEffect(() => {
    if (!open) {
      dictation.current?.stop();
      dictation.current = null;
      // Closing the panel has to release the microphone, not just stop
      // listening to it, or the browser keeps showing the tab as recording.
      gauge.current?.stop();
      gauge.current = null;
      setListening(false);
      setLevel(0);
      hush();
    }
  }, [open]);

  /* ---- the tools, executed here and not by the model ---- */

  const runTool = useCallback(
    async (call: ToolCall) => {
      const a = call.args as Record<string, unknown>;

      if (call.name === "create_item") {
        const kind = String(a.kind ?? "") as Kind;
        if (!KIND_KEYS.includes(kind)) return { ok: false, detail: `Unknown kind ${a.kind}.` };
        if (typeof a.title !== "string" || !a.title.trim())
          return { ok: false, detail: "A title is required." };
        if (typeof a.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(a.date))
          return { ok: false, detail: "A date as yyyy-mm-dd is required." };

        const draft = {
          kind,
          title: a.title.trim(),
          date: a.date,
          end: typeof a.end === "string" && a.end ? a.end : null,
          where: typeof a.where === "string" && a.where.trim() ? a.where.trim() : null,
          repeat: a.repeat === "yearly" || a.repeat === "monthly" ? a.repeat : "none",
          time: typeof a.time === "string" && /^\d{2}:\d{2}$/.test(a.time) ? a.time : null,
          minutes: typeof a.minutes === "number" ? a.minutes : null,
          category:
            typeof a.category === "string" && a.category in CATEGORIES
              ? (a.category as Category)
              : KIND_CATEGORY[kind],
          weight:
            typeof a.weight === "string" && a.weight in WEIGHTS ? (a.weight as Weight) : "normal",
          budget: typeof a.budget === "number" ? a.budget : 0,
          spent: typeof a.spent === "number" ? a.spent : 0,
          people: asStrings(a.people),
          note: typeof a.note === "string" ? a.note : "",
          checklist: asStrings(a.checklist).map((text) => ({ id: newId("c"), text, done: false })),
          links: [],
          remind: typeof a.remind === "string" && a.remind ? a.remind : "none",
        };
        const parsed = parseImport(JSON.stringify(draft));
        if (!parsed.ok) return { ok: false, detail: parsed.problems[0]?.message || "That plan did not make sense." };
        const target = Number(a.date.slice(0, 4));
        if (target !== year && !(await confirm({
          title: "Add this to another year?",
          body: <><b className="text-foreground">{draft.title}</b> belongs to {target}. Adding it switches you to that year.</>,
          action: `Add to ${target}`,
        }))) {
          return { ok: false, detail: "Cancelled. This plan was not added." };
        }
        const made = await (target === year ? addItem : addItemForDate)(parsed.items[0]!);
        return { ok: true, detail: `Created ${made.title} on ${made.date}, id ${made.id}.` };
      }

      if (call.name === "update_item") {
        const id = String(a.id ?? "");
        const existing = plan.items.find((i) => i.id === id);
        if (!existing) return { ok: false, detail: `No item with id ${id}.` };

        const patch: Partial<Item> = {};
        if (typeof a.kind === "string" && KIND_KEYS.includes(a.kind as Kind)) patch.kind = a.kind as Kind;
        if (typeof a.title === "string" && a.title.trim()) patch.title = a.title.trim();
        if (typeof a.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.date)) patch.date = a.date;
        if (typeof a.end === "string") patch.end = a.end || null;
        if (typeof a.where === "string") patch.where = a.where.trim() || null;
        if (a.repeat === "none" || a.repeat === "yearly" || a.repeat === "monthly")
          patch.repeat = a.repeat;
        if (typeof a.time === "string") patch.time = /^\d{2}:\d{2}$/.test(a.time) ? a.time : null;
        if (typeof a.minutes === "number") patch.minutes = a.minutes;
        if (typeof a.category === "string" && a.category in CATEGORIES)
          patch.category = a.category as Category;
        if (typeof a.weight === "string" && a.weight in WEIGHTS) patch.weight = a.weight as Weight;
        if (typeof a.budget === "number") patch.budget = a.budget;
        if (typeof a.spent === "number") patch.spent = a.spent;
        if (Array.isArray(a.people)) patch.people = asStrings(a.people);
        if (typeof a.note === "string") patch.note = a.note;
        if (typeof a.remind === "string" && a.remind) patch.remind = a.remind;
        if (Array.isArray(a.checklist)) {
          // Added, never replaced. A model that rewrites the list wipes what is
          // already ticked, and the person loses work they did by hand.
          const have = new Set(existing.checklist.map((c) => c.text.toLowerCase()));
          const extra = asStrings(a.checklist)
            .filter((t) => !have.has(t.toLowerCase()))
            .map((text) => ({ id: newId("c"), text, done: false }));
          if (extra.length) patch.checklist = [...existing.checklist, ...extra];
        }

        if (!Object.keys(patch).length) return { ok: false, detail: "Nothing to change." };
        const parsed = parseImport(JSON.stringify({ ...patch, id }), undefined, [existing]);
        if (!parsed.ok) return { ok: false, detail: parsed.problems[0]?.message || "That plan did not make sense." };
        if (!(await confirm({
          title: `Update ${existing.title}?`,
          // A list, rather than the newline-joined blob window.confirm forced.
          body: (
            <ul className="mt-1 space-y-1">
              {Object.entries(patch).map(([key, value]) => (
                <li key={key} className="flex gap-2">
                  <span className="text-muted-foreground/60">-</span>
                  <span>{key === "checklist" ? "Add checklist entries" : `${key}: ${value ?? "clear"}`}</span>
                </li>
              ))}
            </ul>
          ),
          action: "Update",
        }))) return { ok: false, detail: "Cancelled. This plan was not changed." };
        await patchItem(id, patch);
        return { ok: true, detail: `Updated ${existing.title}.` };
      }

      const id = String(a.id ?? "");
      const existing = plan.items.find((i) => i.id === id);
      if (!existing) return { ok: false, detail: `No item with id ${id}.` };
      if (call.name !== "delete_item" || !(await confirm({
        title: "Delete this plan?",
        body: <><b className="text-foreground">{existing.title}</b> ({existing.date}) and its checklist go. Any published Anno calendar copies are removed too.</>,
        action: "Delete",
        danger: true,
      }))) return { ok: false, detail: "Cancelled. This plan was not deleted." };
      await removeItem(id);
      return { ok: true, detail: `Deleted ${existing.title}.` };
    },
    [addItem, addItemForDate, patchItem, removeItem, plan.items, year, confirm],
  );

  useEffect(() => {
    setModel(localStorage.getItem(MODEL_KEY) ?? "");
  }, []);

  /*
   * Ask the key what it can run rather than shipping a list. Anno has already
   * had a hardcoded model retired underneath it once, and a picker built from
   * a guess would go stale the same way.
   */
  useEffect(() => {
    if (!open || !vault.present || needsPass || choices.length) return;
    const pass = recallFromSession(sub, "gemini") ?? undefined;
    void (async () => {
      try {
        const key = await getSecret(sub, "gemini", pass);
        if (key) setChoices(await listModels(key));
      } catch {
        /* The picker is a convenience. A locked key must not raise an error here. */
      }
    })();
  }, [open, vault.present, needsPass, choices.length, sub]);

  useEffect(() => {
    if (!thinking) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [thinking]);

  /*
   * Ask for the passphrase when the panel opens rather than letting the first
   * send run into it. It used to be demanded on the way out: you typed a
   * message, pressed send, were asked to unlock, and the message you had
   * already written was never answered - you had to type it again.
   */
  useEffect(() => {
    if (!open || !vault.present || !vault.locked) return;
    if (recallFromSession(sub, "gemini")) return;
    setNeedsPass(true);
  }, [open, vault.present, vault.locked, sub]);

  /* ---- sending ---- */

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!message || thinking) return;
      const said_ = message;

      setDraft("");
      setHeard("");
      const sending: Attachment[] = shots.map((f) => ({ mime: f.mime, data: f.data }));
      shots.forEach((f) => URL.revokeObjectURL(f.url));
      setShots([]);
      setError(null);
      setSaid((s) => [...s, { who: "you", text: message }]);
      setSteps([]);
      setSince(Date.now());
      setNow(Date.now());
      setThinking(true);

      try {
        const pass = recallFromSession(sub, "gemini") ?? undefined;
        const apiKey = await getSecret(sub, "gemini", pass);
        if (!apiKey) throw new Error("No Gemini key is connected.");

        const history: Turn[] = said.map((s) =>
          s.who === "you"
            ? { role: "user" as const, text: s.text }
            : { role: "model" as const, text: s.text, calls: s.calls },
        );

        const out = await ask(
          {
            apiKey, year, items: plan.items, history, said: message,
            model: model || undefined,
            files: sending.length ? sending : undefined,
          },
          async (call) => {
            setSteps((taken) => [...taken, STEP[call.name] ?? call.name.replace(/_/g, " ")]);
            return runTool(call);
          },
        );

        setSaid((s) => [...s, { who: "anno", text: out.say, calls: out.calls }]);
        if (aloud) say(out.say);
      } catch (e) {
        const message = e instanceof Error ? e.message : "That did not work.";
        if (message === "locked") {
          stranded.current = said_;
          setNeedsPass(true);
        } else if (message.startsWith("That passphrase")) {
          /*
           * The remembered passphrase is wrong, so asking again is the only
           * way out. Without this it stays in the session map and every
           * message after it fails the same way, which reads as the assistant
           * having died.
           */
          forgetForSession(sub, "gemini");
          stranded.current = said_;
          setPassError(message);
          setNeedsPass(true);
        } else {
          // An Error carrying an empty message draws no banner at all.
          console.error("Ask Anno failed", e);
          setError(message || "That did not work.");
        }
      } finally {
        setThinking(false);
      }
    },
    [thinking, sub, said, year, plan.items, runTool, aloud, model, shots],
  );

  /* ---- pictures ---- */

  async function addShots(list: FileList | null) {
    if (!list) return;
    const next: typeof shots = [];
    for (const f of Array.from(list)) {
      if (!f.type.startsWith("image/")) continue;
      if (f.size > MAX_SHOT) {
        setError(`${f.name} is bigger than 4MB. Gemini takes the picture inline, so it has to be small.`);
        continue;
      }
      const data = await new Promise<string>((done, fail) => {
        const r = new FileReader();
        r.onload = () => done(String(r.result).split(",")[1] ?? "");
        r.onerror = () => fail(new Error("Could not read that picture."));
        r.readAsDataURL(f);
      });
      next.push({ name: f.name, mime: f.type, data, url: URL.createObjectURL(f) });
    }
    // Three is already a lot to send inline, and the quota is the user's own.
    setShots((cur) => [...cur, ...next].slice(0, 3));
  }

  function dropShot(url: string) {
    URL.revokeObjectURL(url);
    setShots((cur) => cur.filter((f) => f.url !== url));
  }

  /* ---- the microphone ---- */

  function stopMic() {
    dictation.current?.stop();
    dictation.current = null;
    gauge.current?.stop();
    gauge.current = null;
    setListening(false);
    setLevel(0);
    trail.current = [];
  }

  function toggleMic() {
    if (dictation.current) {
      stopMic();
      return;
    }
    setError(null);
    const d = listen({
      onText: ({ transcript, final }) => {
        if (final) setDraft((v) => (v ? `${v} ${transcript}`.trim() : transcript.trim()));
        else setHeard(transcript);
      },
      onError: (m) => setError(m),
      onEnd: () => {
        setHeard("");
        stopMic();
      },
    });
    if (!d) {
      setError("This browser cannot do dictation. Chrome, Edge and Safari can.");
      return;
    }
    dictation.current = d;
    setListening(true);
    // The bars are a nicety; losing them must not take dictation down with it.
    void meter((v) => {
      const t = trail.current;
      t.push(v);
      if (t.length > 44) t.shift();
      setLevel(v);
    }).then((m) => {
      if (dictation.current) gauge.current = m;
      else m?.stop();
    });
  }

  if (!open) {
    if (!vault.present) return null;
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Ask Anno"
        className="fixed bottom-20 right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-white shadow-xl transition-transform hover:scale-105 lg:bottom-6 lg:right-6"
      >
        <Sparkles size={22} />
      </button>
    );
  }

  return (
    <div data-modal-open className="fixed inset-x-0 bottom-0 z-50 flex justify-end p-0 sm:inset-auto sm:bottom-6 sm:right-6">
      <div className="flex h-[78vh] w-full flex-col overflow-hidden rounded-t-[16px] border border-primary/20 bg-card shadow-2xl sm:h-[560px] sm:w-[400px] sm:rounded-[14px]">
        <div className="flex items-center justify-between border-b border-primary/10 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="rounded-lg bg-primary/10 p-1.5 text-primary">
              <Sparkles size={15} />
            </div>
            <div>
              <h2 className="text-[14px] font-bold tracking-tight text-foreground">Ask Anno</h2>
              <p className="text-[11px] text-muted-foreground">Gemini, on your key, editing {year}</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {speechOutAvailable() && (
              <button
                type="button"
                onClick={() => {
                  setAloud(!aloud);
                  hush();
                }}
                aria-label={aloud ? "Stop reading answers aloud" : "Read answers aloud"}
                className={cn(
                  "rounded-lg p-1.5 transition-colors",
                  aloud ? "bg-primary/10 text-primary" : "text-muted-foreground/75 hover:bg-muted",
                )}
              >
                {aloud ? <Volume2 size={16} /> : <VolumeX size={16} />}
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close"
              className="rounded-lg p-1.5 text-muted-foreground/75 hover:bg-muted hover:text-foreground/85"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {!vault.present ? (
            <div className="py-10 text-center">
              <Lock size={28} className="mx-auto text-muted-foreground/50" />
              <div className="mt-3 text-[13.5px] font-semibold text-foreground">
                No Gemini key connected
              </div>
              <p className="mx-auto mt-1.5 max-w-[34ch] text-[12.5px] leading-relaxed text-muted-foreground">
                Connect your Gemini key in Settings. Messages go to Google and count against your account's quota.
              </p>
              <Link href="/storage?section=assistant" onClick={() => setOpen(false)}>
                <Button variant="primary" className="mt-4">
                  <Settings2 size={15} /> Connect Gemini
                </Button>
              </Link>
            </div>
          ) : needsPass ? (
            <div className="py-10">
              <Lock size={26} className="mx-auto text-muted-foreground/50" />
              <p className="mx-auto mt-3 max-w-[34ch] text-center text-[12.5px] leading-relaxed text-muted-foreground">
                Your key is sealed with a passphrase. It is needed once per session.
              </p>
              <form
                className="mx-auto mt-4 flex max-w-[280px] gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!passphrase) return;
                  // Check it opens the key before trusting it for the session.
                  try {
                    await getSecret(sub, "gemini", passphrase);
                  } catch (err) {
                    setPassError(err instanceof Error ? err.message : "That passphrase does not open it.");
                    return;
                  }
                  rememberForSession(sub, "gemini", passphrase);
                  setPassphrase("");
                  setPassError(null);
                  setNeedsPass(false);
                  /*
                   * A message the lock interrupted is already in the
                   * transcript with no reply under it. Answer it rather than
                   * making somebody type the same thing twice.
                   */
                  const waiting = stranded.current;
                  stranded.current = null;
                  if (waiting) {
                    setSaid((all) => {
                      const last = all[all.length - 1];
                      return last?.who === "you" && last.text === waiting ? all.slice(0, -1) : all;
                    });
                    void send(waiting);
                  }
                }}
              >
                <Input
                  type="password"
                  autoFocus
                  autoComplete="off"
                  name="anno-unlock"
                  data-1p-ignore
                  data-lpignore="true"
                  data-form-type="other"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Passphrase"
                />
                <Button type="submit" variant="primary">
                  Unlock
                </Button>
              </form>
              {passError && (
                <p className="mx-auto mt-2.5 max-w-[34ch] text-center text-[12px] text-destructive">{passError}</p>
              )}
            </div>
          ) : said.length === 0 ? (
            <div className="py-6">
              <p className="text-center text-[12.5px] leading-relaxed text-muted-foreground">
                Say what you want done. It will be done, not described.
              </p>
              <div className="mt-4 space-y-1.5">
                {PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => void send(p)}
                    className="w-full rounded-lg border border-primary/15 bg-muted/60 px-3 py-2 text-left text-[12.5px] text-muted-foreground transition-colors hover:border-primary/30 hover:bg-card"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            said.map((s, i) => (
              <div
                key={i}
                className={cn("flex", s.who === "you" ? "justify-end" : "justify-start")}
              >
                <div
                  className={cn(
                    "max-w-[85%] rounded-2xl px-3.5 py-2 text-[13px] leading-relaxed",
                    s.who === "you"
                      ? "bg-primary text-white"
                      : "border border-primary/15 bg-muted text-foreground/85",
                  )}
                >
                  {s.text}
                  {s.calls && s.calls.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {s.calls.map((c, k) => (
                        <span
                          key={k}
                          className="rounded bg-success/15 px-1.5 py-0.5 text-[10.5px] font-semibold text-success"
                        >
                          {c.name.replace("_item", "")}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}

          {thinking && (
            <div className="flex justify-start">
              <div className="flex max-w-[85%] items-center gap-2 rounded-2xl border border-primary/15 bg-muted px-3.5 py-2 text-[13px] text-muted-foreground">
                <Loader2 size={14} className="shrink-0 animate-spin text-primary" />
                <span className="truncate">
                  {steps.length ? steps.join(", ") : "Thinking"}
                  {steps.length > 1 && ` in ${steps.length} steps`}
                </span>
                <span className="shrink-0 tabular-nums text-muted-foreground/70">
                  {elapsed(Math.max(0, now - since))}
                </span>
              </div>
            </div>
          )}
          {error && (
            <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12.5px] leading-relaxed text-destructive">
              {error}
            </p>
          )}
          <div ref={tail} />
        </div>

        {vault.present && !needsPass && (
          <form
            className="border-t border-primary/10 px-3 py-3"
            onSubmit={(e) => {
              e.preventDefault();
              void send(draft);
            }}
          >
            {!!shots.length && (
              <div className="mb-2 flex flex-wrap gap-2">
                <p role="status" className="w-full text-xs leading-relaxed text-muted-foreground">
                  Sending this message sends the attached pictures to Google Gemini. Remove any you want to keep private.
                </p>
                {shots.map((f) => (
                  <span key={f.url} className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={f.url}
                      alt={f.name}
                      className="h-14 w-14 rounded-lg border border-primary/20 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => dropShot(f.url)}
                      aria-label={`Remove ${f.name}`}
                      className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-white"
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/*
              * The field sits above its controls rather than between them. A
              * single row gave the input whatever width the buttons left over,
              * which on a phone is almost none.
              */}
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(draft);
                }
              }}
              rows={2}
              placeholder="Say what should change"
              disabled={thinking}
              className="w-full resize-none rounded-lg border border-primary/20 bg-input-background px-3 py-2 text-[13.5px] leading-relaxed outline-none placeholder:text-muted-foreground/70 focus:border-primary/40 disabled:opacity-60"
            />

            {listening && heard && (
              <p className="truncate px-1 pt-1 text-[12px] italic text-muted-foreground/75">{heard}</p>
            )}

            <div className="mt-2 flex items-center gap-2">
              <input
                ref={picker}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(e) => {
                  void addShots(e.target.files);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => picker.current?.click()}
                aria-label="Attach a picture to send to Google Gemini"
                title="Attached pictures go to Google Gemini when you send"
                disabled={thinking || shots.length >= 3}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
              >
                <Paperclip size={16} />
              </button>

              {choices.length > 1 && (
                <select
                  value={model}
                  onChange={(e) => {
                    setModel(e.target.value);
                    if (e.target.value) localStorage.setItem(MODEL_KEY, e.target.value);
                    else localStorage.removeItem(MODEL_KEY);
                  }}
                  aria-label="Model"
                  className="h-9 max-w-[9.5rem] shrink-0 cursor-pointer rounded-lg border-0 bg-transparent px-1.5 text-[12px] text-muted-foreground outline-none hover:text-foreground"
                >
                  <option value="">Default</option>
                  {choices.map((m) => (
                    <option key={m} value={m}>{m.replace(/^gemini-/, "")}</option>
                  ))}
                </select>
              )}

              {listening ? (
                <div className="flex h-6 min-w-0 flex-1 items-center gap-[2px] overflow-hidden" aria-hidden>
                  {Array.from({ length: 44 }, (_, i) => {
                    const t = trail.current;
                    const v = t[t.length - 44 + i] ?? 0;
                    return (
                      <span
                        key={i}
                        className="w-[2px] shrink-0 rounded-full bg-destructive/80"
                        style={{ height: `${Math.max(2, v * 22)}px` }}
                      />
                    );
                  })}
                </div>
              ) : (
                <span className="flex-1" />
              )}

              {dictationAvailable() && (
                <button
                  type="button"
                  onClick={toggleMic}
                  aria-label={listening ? "Stop the microphone" : "Speak"}
                  className={cn(
                    "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition-colors",
                    listening
                      ? "bg-destructive text-white"
                      : "border border-primary/20 bg-card text-primary hover:bg-muted",
                  )}
                >
                  {listening ? <Square size={15} /> : <Mic size={17} />}
                </button>
              )}
              <button
                type="submit"
                disabled={!draft.trim() || thinking}
                aria-label="Send"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-white transition-opacity disabled:opacity-40"
              >
                <ArrowUp size={17} />
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

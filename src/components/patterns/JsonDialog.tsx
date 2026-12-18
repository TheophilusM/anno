"use client";

/*
 * Module: JsonDialog
 * Purpose: the JSON console - take items out, bring edited ones back in.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Three tabs rather than two dialogs, because export and import are one loop:
 * copy an item, hand it to a model with the schema, paste what comes back. The
 * Prompt tab exists so that loop does not depend on remembering the field
 * names - it writes the whole brief, schema included, onto the clipboard.
 *
 * Nothing is applied until the paste has been read and what it would do is on
 * screen. An import that silently creates eleven items when you meant to edit
 * one is the failure worth engineering against.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine,
  Braces,
  CheckCircle2,
  ClipboardCopy,
  Download,
  MessageSquareCode,
  TriangleAlert,
  Upload,
  X,
} from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import { KINDS, type Item } from "@/lib/types";
import { expandMonthly } from "@/lib/repeat";
import {
  applyImport,
  exportText,
  parseImport,
  planImport,
  schemaText,
  type ImportPlan,
} from "@/lib/item-json";
import { cn } from "@/lib/utils";
import { Button, Textarea } from "@/components/ui/primitives";
import { TabNavigation, type Tab } from "@/components/ui/TabNavigation";

type Mode = "export" | "paste" | "prompt";

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function download(text: string, name: string) {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function JsonDialog({
  open,
  onClose,
  subjects,
  sources,
  startOn = "export",
}: {
  open: boolean;
  onClose: () => void;
  /** What the Export tab shows. Empty means import only. */
  subjects: Item[];
  sources?: ReadonlyMap<Item, { currency: string }>;
  startOn?: Mode;
}) {
  const { plan, year, importItems } = usePlan();
  const [mode, setMode] = useState<Mode>(startOn);
  const [text, setText] = useState("");
  const [applied, setApplied] = useState<ImportPlan | null>(null);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  // Only on the rising edge of open. Keyed on subjects.length as well, this
  // fired again the moment an import changed the year, wiping the result the
  // user had just been shown.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) {
      setError("");
      setMode(subjects.length ? startOn : "paste");
      setText("");
      setApplied(null);
      setCopied(null);
    }
    wasOpen.current = open;
  }, [open, startOn, subjects.length]);

  useEffect(() => {
    if (!open || applying) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, applying]);

  const outgoing = useMemo(
    () => (subjects.length ? exportText(subjects, plan.currency, sources) : ""),
    [subjects, plan.currency, sources],
  );

  const parsed = useMemo(() => (text.trim() ? parseImport(text, year, plan.items) : null), [text, year, plan.items]);
  const preview = useMemo(
    () => {
      if (!parsed?.ok) return null;
      const changes = planImport(parsed.items, plan.items);
      const rows = applyImport(parsed.items, plan.items);
      const repeats = expandMonthly(rows, plan.skipped).slice(rows.length);
      return { ...changes, creates: [...changes.creates, ...repeats] };
    },
    [parsed, plan.items, plan.skipped],
  );

  const prompt = useMemo(() => {
    const head = subjects.length
      ? `Here is an item from my ${year} plan in Anno. Change it as I describe below and give it back to me as JSON only, no prose, no code fence.`
      : `Create one or more items for my ${year} plan in Anno. Give them back as JSON only, no prose, no code fence.`;

    return [
      head,
      "",
      "Rules:",
      `- Dates are yyyy-mm-dd and fall in ${year}. Use "end" only for something that runs over a window, otherwise null.`,
      `- "kind" is one of: ${Object.keys(KINDS).join(", ")}.`,
      '- Keep "id" exactly as it is to update an existing item. Leave "id" out entirely to create a new one.',
      "- Keep task and expense ids, due dates and repeat settings unless asked to change them. Include named expenses in the total spent.",
      '- "note" is why it matters and what has been decided, written plainly. Not a summary of the other fields.',
      "- Return a single object for one item, or an array for several.",
      "",
      "The shape:",
      schemaText(year, plan.currency),
      ...(subjects.length ? ["", "The item" + (subjects.length > 1 ? "s" : "") + " to work from:", outgoing] : []),
      "",
      "What I want changed:",
      "",
    ].join("\n");
  }, [subjects.length, year, outgoing, plan.currency]);

  if (!open) return null;

  const tabs: Tab[] = [
    ...(subjects.length
      ? [{ id: "export", label: "Export", icon: ArrowDownToLine, count: subjects.length } as Tab]
      : []),
    { id: "paste", label: "Paste JSON", icon: Upload },
    { id: "prompt", label: "Prompt", icon: MessageSquareCode },
  ];

  async function hit(label: string, value: string) {
    const ok = await copy(value);
    setCopied(ok ? label : "failed");
    if (!ok) areaRef.current?.select();
    setTimeout(() => setCopied(null), 2200);
  }

  async function apply() {
    if (!parsed?.ok || !preview || applying) return;
    setApplying(true);
    setError("");
    try {
      if (await importItems(parsed)) setApplied(preview);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not import these plans.");
    } finally {
      setApplying(false);
    }
  }

  const outName = subjects.length === 1 ? `anno-${subjects[0]!.id}.json` : `anno-${year}-selection.json`;

  return (
    <div
      data-modal-open
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0b0e14]/60 p-0 backdrop-blur-sm sm:items-center sm:p-5"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="yp-rise flex max-h-[92vh] w-full max-w-[680px] flex-col overflow-hidden rounded-t-[16px] border border-primary/20 bg-card shadow-2xl sm:rounded-[14px]">
        <div className="flex items-center justify-between border-b border-primary/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="rounded-lg bg-primary/10 p-1.5 text-primary">
              <Braces size={16} />
            </div>
            <div>
              <h2 className="text-[15px] font-bold tracking-tight text-foreground">JSON console</h2>
              <p className="text-[11.5px] text-muted-foreground">
                {subjects.length
                  ? `${subjects.length} item${subjects.length === 1 ? "" : "s"} in hand`
                  : `Bringing items into ${year}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-muted-foreground/75 hover:bg-muted hover:text-foreground/85"
          >
            <X size={17} />
          </button>
        </div>

        <div className="border-b border-primary/5 px-5 py-3">
          <TabNavigation tabs={tabs} activeTab={mode} onTabChange={(id) => setMode(id as Mode)} />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {mode === "export" && (
            <>
              <p className="mb-3 text-[12.5px] leading-relaxed text-muted-foreground">
                Keep the id to update a plan. Omit it to add a plan. Check names, notes,
                links and expenses before sharing this JSON.
              </p>
              <pre className="max-h-[320px] overflow-auto rounded-lg border border-primary/15 bg-muted p-3.5 font-mono text-[12px] leading-[1.6] text-foreground/85">
                {outgoing}
              </pre>
            </>
          )}

          {mode === "paste" && (
            <>
              {applied ? (
                <div className="py-10 text-center">
                  <CheckCircle2 size={34} className="mx-auto text-[var(--success)]" />
                  <div className="mt-3 text-[14px] font-semibold text-foreground">
                    {applied.creates.length > 0 &&
                      `${applied.creates.length} created`}
                    {applied.creates.length > 0 && applied.updates.length > 0 && ", "}
                    {applied.updates.length > 0 && `${applied.updates.length} updated`}
                  </div>
                  <p className="mx-auto mt-1.5 max-w-[42ch] text-[13px] leading-relaxed text-muted-foreground">
                    Applied to {year}. Check the save status before leaving.
                  </p>
                  <div className="mt-5 flex justify-center gap-2">
                    <Button
                      onClick={() => {
                        setApplied(null);
                        setText("");
                      }}
                    >
                      Paste something else
                    </Button>
                    <Button variant="primary" onClick={onClose}>
                      Done
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <p className="mb-3 text-[12.5px] leading-relaxed text-muted-foreground">
                    Paste plans for {year}. An update keeps omitted fields and replaces the lists
                    you include. To restore budgets and the whole year, use Settings.
                  </p>
                  <Textarea
                    ref={areaRef}
                    aria-label={`Plans for ${year} as JSON`}
                    rows={10}
                    spellCheck={false}
                    value={text}
                    onChange={(e) => { setText(e.target.value); setError(""); }}
                    placeholder={'{\n  "kind": "trip",\n  "title": "Cape Town, family week",\n  "date": "' + year + '-02-27"\n}'}
                    className="font-mono text-[12px] leading-[1.6]"
                  />

                  {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
                  {parsed && !parsed.ok && (
                    <div className="mt-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3">
                      <div className="flex items-center gap-2 text-[12.5px] font-semibold text-destructive">
                        <TriangleAlert size={14} />
                        {parsed.problems.length === 1
                          ? "One thing to fix"
                          : `${parsed.problems.length} things to fix`}
                      </div>
                      <ul className="mt-2 space-y-1">
                        {parsed.problems.slice(0, 8).map((p, i) => (
                          <li key={i} className="text-[12.5px] leading-relaxed text-destructive">
                            {p.path && (
                              <code className="rounded bg-destructive/15 px-1 py-0.5 font-mono text-[11.5px]">
                                {p.path}
                              </code>
                            )}{" "}
                            {p.message}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {preview && (
                    <div className="mt-3 rounded-lg border border-primary/15 bg-muted px-3.5 py-3">
                      <div className="text-[12.5px] font-semibold text-foreground/85">
                        This would {[
                          preview.creates.length ? `create ${preview.creates.length}` : "",
                          preview.updates.length ? `update ${preview.updates.length}` : "",
                        ]
                          .filter(Boolean)
                          .join(" and ")}
                      </div>
                      <ul className="mt-2 space-y-1.5">
                        {preview.updates.map(({ incoming, existing }) => (
                          <li key={existing.id} className="flex items-center gap-2 text-[12.5px]">
                            <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[10.5px] font-semibold text-accent">
                              update
                            </span>
                            <span className="truncate text-muted-foreground">
                              {existing.title}
                              {existing.title !== incoming.title && (
                                <span className="text-muted-foreground/75"> to {incoming.title}</span>
                              )}
                            </span>
                          </li>
                        ))}
                        {preview.creates.map((c, i) => (
                          <li key={i} className="flex items-center gap-2 text-[12.5px]">
                            <span className="rounded bg-success/15 px-1.5 py-0.5 text-[10.5px] font-semibold text-success">
                              new
                            </span>
                            <span className="truncate text-muted-foreground">
                              {c.title}
                              <span className="text-muted-foreground/75"> on {c.date}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {mode === "prompt" && (
            <>
              <p className="mb-3 text-[12.5px] leading-relaxed text-muted-foreground">
                Copy this into a chat, say what you want changed at the bottom, and paste
                what comes back into the Paste tab. The schema travels with it, so nothing
                depends on you remembering the field names.
              </p>
              <pre className="max-h-[320px] overflow-auto rounded-lg border border-primary/15 bg-muted p-3.5 font-mono text-[12px] leading-[1.6] text-foreground/85">
                {prompt}
              </pre>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-primary/10 px-5 py-4">
          {copied && (
            <span
              className={cn(
                "text-[12px] font-semibold",
                copied === "failed" ? "text-destructive" : "text-[var(--success)]",
              )}
            >
              {copied === "failed" ? "Could not reach the clipboard, so it is selected" : `${copied} copied`}
            </span>
          )}

          <div className="ml-auto flex flex-wrap gap-2">
            {mode === "export" && (
              <>
                <Button onClick={() => download(outgoing, outName)}>
                  <Download size={15} /> Download
                </Button>
                <Button variant="primary" onClick={() => void hit("JSON", outgoing)}>
                  <ClipboardCopy size={15} /> Copy JSON
                </Button>
              </>
            )}

            {mode === "prompt" && (
              <Button variant="primary" onClick={() => void hit("Prompt", prompt)}>
                <ClipboardCopy size={15} /> Copy the prompt
              </Button>
            )}

            {mode === "paste" && !applied && (
              <>
                <Button variant="ghost" onClick={onClose}>
                  Cancel
                </Button>
                <Button variant="primary" onClick={apply} disabled={!preview || applying}>
                  <Upload size={15} />
                  {preview
                    ? `Apply ${preview.creates.length + preview.updates.length}`
                    : "Apply"}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

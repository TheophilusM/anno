/*
 * Module: gemini
 * Purpose: talk to Gemini on the user's own API key, with tools that edit the year.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * The user's key, the user's quota, the user's data. The call goes straight
 * from the browser to Google, which keeps the arrangement the same as the rest
 * of the app: nothing of theirs passes through anything of ours, because there
 * is no ours.
 *
 * Function calling rather than asking for JSON back. A model that is told to
 * emit JSON will eventually wrap it in prose, and then the planner is parsing
 * English. Tools make the contract the model's problem instead of ours.
 *
 * The year goes into the system instruction as a compact list, so "move the
 * Cape Town trip to March" resolves to an id without a lookup round trip. It is
 * capped, because a long year would otherwise grow the prompt without bound.
 */

import { CATEGORY_KEYS, KIND_KEYS, WEIGHT_KEYS, type Item } from "./types";
import { REMINDERS } from "./reminders";

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
/*
 * A starting guess, not a promise. gemini-2.5-flash was retired under a key
 * that still worked, and the replacement Google named in that error is already
 * a routing target for something else. Hardcoding the next name just buys a
 * few months before the same failure. So when the API rejects this one, ask
 * the API what it actually has instead of shipping another guess.
 */
export const DEFAULT_MODEL = "gemini-3.5-flash-lite";

let resolved: string | null = null;

export type ToolName = "create_item" | "update_item" | "delete_item";

export type ToolCall = { name: ToolName; args: Record<string, unknown>; sig?: string };

export type Turn =
  | { role: "user"; text: string }
  | { role: "model"; text: string; calls?: ToolCall[] };

const ITEM_FIELDS = {
  kind: {
    type: "STRING",
    enum: KIND_KEYS as unknown as string[],
    description: "What sort of thing it is.",
  },
  title: { type: "STRING", description: "Short name, as the person would say it." },
  date: { type: "STRING", description: "The day it happens or starts, as yyyy-mm-dd." },
  end: { type: "STRING", description: "Last day, yyyy-mm-dd, only for something spanning days." },
  where: { type: "STRING", description: "Place, if one was mentioned." },
  time: {
    type: "STRING",
    description:
      "Clock time as HH:MM, 24 hour, only when they gave one. An appointment at half two is 14:30.",
  },
  minutes: { type: "NUMBER", description: "How long it runs, in minutes. Default 60." },
  repeat: {
    type: "STRING",
    enum: ["none", "yearly", "monthly"],
    description:
      "Set yearly for anything that comes round again - a birthday, a renewal. Monthly for rent or a subscription. Default none.",
  },
  category: {
    type: "STRING",
    enum: CATEGORY_KEYS as unknown as string[],
    description:
      "What sort of commitment it is. event: happens on a day regardless. task: something to get done. project: runs over weeks. goal: something to reach by a date.",
  },
  weight: {
    type: "STRING",
    enum: WEIGHT_KEYS as unknown as string[],
    description:
      "How big it is for them. minor: an hour or a phone call. normal: ordinary. major: it shapes the month. Default to normal unless they say.",
  },
  budget: { type: "NUMBER", description: "What it is expected to cost." },
  spent: { type: "NUMBER", description: "What has already been spent on it." },
  people: { type: "ARRAY", items: { type: "STRING" }, description: "Who is involved." },
  note: {
    type: "STRING",
    description:
      "Why it matters and what has been decided, in the person's own words. Never a restatement of the other fields.",
  },
  remind: {
    type: "STRING",
    enum: REMINDERS,
    description: "When to send a reminder. Ask if the requested time is unavailable.",
  },
  checklist: {
    type: "ARRAY",
    items: { type: "STRING" },
    description: "Tasks that have to happen for this, if any were mentioned.",
  },
} as const;

const TOOLS = [
  {
    functionDeclarations: [
      {
        name: "create_item",
        description:
          "Put something new into the year. Use this once per distinct thing; two trips are two calls.",
        parameters: {
          type: "OBJECT",
          properties: ITEM_FIELDS,
          required: ["kind", "title", "date"],
        },
      },
      {
        name: "update_item",
        description:
          "Change something already in the year. Send only the fields that change, plus the id.",
        parameters: {
          type: "OBJECT",
          properties: {
            id: { type: "STRING", description: "The id from the year listing." },
            ...ITEM_FIELDS,
          },
          required: ["id"],
        },
      },
      {
        name: "delete_item",
        description: "Take something out of the year. Only when the person clearly asked to remove it.",
        parameters: {
          type: "OBJECT",
          properties: { id: { type: "STRING" } },
          required: ["id"],
        },
      },
    ],
  },
];

function snapshot(items: Item[], limit = 60): string {
  if (!items.length) return "The year is empty.";
  const lines = items
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, limit)
    .map((i) => `${i.id} | ${i.date}${i.end ? ".." + i.end : ""} | ${i.kind} | ${i.title}`);
  const tail = items.length > limit ? `\n(+${items.length - limit} more, not listed)` : "";
  return lines.join("\n") + tail;
}

function systemInstruction(year: number, items: Item[], today: string): string {
  return [
    `You keep someone's ${year} plan in an app called Anno. You are talking to the owner, often by voice while they are doing something else, so be brief and do not read things back at length.`,
    "",
    `Today is ${today}.`,
    "",
    "Rules that matter:",
    `- Dates are yyyy-mm-dd. A bare month or day means ${year} unless they clearly say otherwise.`,
    "- Act on what they said. Do not ask a clarifying question for something you can reasonably assume, and never ask for a budget, a place or a reminder they did not raise.",
    "- Ask only when acting wrongly would be worse than waiting, such as which of two items they mean.",
    "- Never invent a budget, a person or a note. An empty field is honest; a plausible guess is not.",
    "- Use the ids below for update and delete. Never guess an id.",
    "- One tool call per distinct thing. Say what you did in one short sentence afterwards.",
    "- Delete only on a clear instruction to remove something.",
    "",
    `What is in ${year} now:`,
    snapshot(items),
  ].join("\n");
}

/*
 * thoughtSignature rides on the part, not inside the call, and Gemini 3
 * rejects a tool turn that comes back without it. It is opaque: the only
 * correct thing to do with one is hand it back exactly as it arrived.
 */
type Part =
  | { text: string; thoughtSignature?: string }
  | {
      functionCall: { name: string; args: Record<string, unknown> };
      thoughtSignature?: string;
    }
  | { functionResponse: { name: string; response: Record<string, unknown> } }
  | { inlineData: { mimeType: string; data: string } };

/** A picture to read alongside the message. Base64, no data URL prefix. */
export type Attachment = { mime: string; data: string };

type Content = { role: "user" | "model"; parts: Part[] };

function toContents(history: Turn[]): Content[] {
  const out: Content[] = [];
  for (const turn of history) {
    if (turn.role === "user") {
      out.push({ role: "user", parts: [{ text: turn.text }] });
    } else {
      const parts: Part[] = [];
      if (turn.text) parts.push({ text: turn.text });
      for (const c of turn.calls ?? []) {
        parts.push({
          functionCall: { name: c.name, args: c.args },
          ...(c.sig ? { thoughtSignature: c.sig } : {}),
        });
      }
      if (parts.length) out.push({ role: "model", parts });
    }
  }
  return out;
}

export class GeminiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/*
 * A turn that never answers used to hang forever: no timeout meant the promise
 * never settled, so the caller's spinner stayed up with nothing behind it and
 * no way to tell a slow answer from a dead one. Long enough for a real
 * tool-calling turn, short enough that a stall becomes a message.
 */
const PATIENCE = 45_000;

async function post(apiKey: string, model: string, payload: unknown) {
  let res: Response;
  try {
    res = await fetch(`${ENDPOINT}/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(PATIENCE),
    });
  } catch (e) {
    if (e instanceof DOMException && (e.name === "TimeoutError" || e.name === "AbortError")) {
      throw new GeminiError("Gemini did not answer in time. Try again.");
    }
    throw new GeminiError("Could not reach Gemini. Check the connection.");
  }

  if (!res.ok) {
    const text = await res.text();
    let detail = text.slice(0, 200);
    try {
      detail = JSON.parse(text)?.error?.message ?? detail;
    } catch {
      /* the raw body will do */
    }
    if (res.status === 400 && /API key/i.test(detail)) {
      throw new GeminiError("That API key was refused. Check it in AI Studio.", res.status);
    }
    if (res.status === 429) {
      throw new GeminiError("Your Gemini quota is used up for now. It resets.", res.status);
    }
    throw new GeminiError(detail || `Gemini said ${res.status}.`, res.status);
  }
  return res.json();
}

export type Outcome = { say: string; calls: ToolCall[] };

/**
 * One exchange: send what they said, run whatever tools come back through
 * `run`, and give the model the results so it can report in words.
 *
 * `run` is the caller's: this module never touches the plan itself, which is
 * what keeps the model unable to do anything the app would not let a person do.
 */
export async function ask(
  opts: {
    apiKey: string;
    model?: string;
    year: number;
    items: Item[];
    history: Turn[];
    said: string;
    files?: Attachment[];
  },
  run: (call: ToolCall) => Promise<{ ok: boolean; detail: string }>,
): Promise<Outcome> {
  const today = new Date().toISOString().slice(0, 10);

  const contents = toContents([...opts.history, { role: "user", text: opts.said }]);
  /*
   * Pictures go on the turn being sent, not into the history. Replaying them
   * on every later message would re-send the bytes each time and spend the
   * user's quota on something they already asked about once.
   */
  const last = contents[contents.length - 1];
  if (last && opts.files?.length) {
    for (const f of opts.files) last.parts.push({ inlineData: { mimeType: f.mime, data: f.data } });
  }
  const base = {
    systemInstruction: {
      parts: [{ text: systemInstruction(opts.year, opts.items, today) }],
    },
    tools: TOOLS,
    /*
     * Flash thinks by default from 2.5 on, and the thinking is spent out of
     * maxOutputTokens. At 900 a plain question could burn the whole budget
     * deciding how to answer and then return nothing, or sit there long
     * enough to trip the timeout. This app asks small, well-shaped questions
     * over a tool list, so it buys no thinking and leaves room to answer.
     * A model that will not take the setting is retried without it.
     */
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 2048,
      thinkingConfig: { thinkingBudget: 0 },
    },
  };

  let body = await send(opts.apiKey, { ...base, contents }, opts.model);
  const made: ToolCall[] = [];

  // Two rounds is enough for "add these three things" and stops a loop dead.
  for (let round = 0; round < 2; round++) {
    const parts: Part[] = body?.candidates?.[0]?.content?.parts ?? [];
    const callParts = parts.filter(
      (p): p is Extract<Part, { functionCall: unknown }> => "functionCall" in p,
    );
    const calls = callParts.map((p) => ({
      name: p.functionCall.name as ToolName,
      args: p.functionCall.args ?? {},
      sig: p.thoughtSignature,
    }));

    if (!calls.length) break;

    const responses: Part[] = [];
    for (const call of calls) {
      const result = await run(call);
      /*
       * A refusal with no reason attached used to return say: undefined, and
       * an undefined answer draws an empty bubble: the panel looked like it
       * had simply stopped. Whatever else happens, the turn says something.
       */
      if (!result.ok) {
        return { say: result.detail || "That did not work, and no reason came back.", calls: made };
      }
      made.push(call);
      responses.push({ functionResponse: { name: call.name, response: result } });
    }

    // Back verbatim, signatures and all. Rebuilding these was the bug.
    contents.push({ role: "model", parts: callParts });
    contents.push({ role: "user", parts: responses });
    body = await send(opts.apiKey, { ...base, contents }, opts.model);
  }

  const say = ((body?.candidates?.[0]?.content?.parts ?? []) as Part[])
    .filter((p): p is { text: string } => "text" in p)
    .map((p) => p.text)
    .join("")
    .trim();

  return { say: say || (made.length ? "Done." : "I did not catch that."), calls: made };
}

function retired(e: unknown): boolean {
  return (
    e instanceof GeminiError &&
    (e.status === 404 || /no longer available|not found|not supported/i.test(e.message))
  );
}

/* Newer wins, and a full flash beats a lite one at the same version. */
function rank(name: string): number {
  const version = Number(/gemini-(\d+(?:\.\d+)?)/.exec(name)?.[1] ?? 0);
  return version * 10 + (/lite/i.test(name) ? 0 : 1);
}

async function available(apiKey: string): Promise<string[]> {
  const res = await fetch(`${ENDPOINT}?pageSize=200`, { headers: { "x-goog-api-key": apiKey } });
  if (!res.ok) return [];
  const body = (await res.json()) as {
    models?: { name?: string; supportedGenerationMethods?: string[] }[];
  };
  return (body.models ?? [])
    .filter((m) => (m.supportedGenerationMethods ?? []).includes("generateContent"))
    .map((m) => String(m.name ?? "").replace(/^models\//, ""))
    // Flash only: the assistant is a short tool-calling turn, not an essay, and
    // the preview and speciality models are not worth falling back onto.
    .filter((n) => /flash/i.test(n) && !/preview|exp|thinking|image|audio|tts|embedding/i.test(n))
    .sort((a, b) => rank(b) - rank(a));
}

/**
 * What this key can actually use, for the picker. Wider than available(),
 * which stays deliberately narrow because it is a fallback and not a choice.
 */
export async function models(apiKey: string): Promise<string[]> {
  const res = await fetch(`${ENDPOINT}?pageSize=200`, { headers: { "x-goog-api-key": apiKey } });
  if (!res.ok) return [];
  const body = (await res.json()) as {
    models?: { name?: string; supportedGenerationMethods?: string[] }[];
  };
  return (body.models ?? [])
    .filter((m) => (m.supportedGenerationMethods ?? []).includes("generateContent"))
    .map((m) => String(m.name ?? "").replace(/^models\//, ""))
    .filter((n) => /gemini/i.test(n) && !/embedding|aqa|tts|audio|image|vision|learnlm/i.test(n))
    .sort((a, b) => rank(b) - rank(a));
}

/** post, but surviving the day the model name goes away. */
/* Not every model accepts a thinking budget; the ones that refuse say so. */
function rejectsThinking(e: unknown) {
  return e instanceof GeminiError && e.status === 400 && /thinking/i.test(e.message);
}

function withoutThinking(payload: unknown) {
  const body = payload as { generationConfig?: Record<string, unknown> };
  if (!body?.generationConfig?.thinkingConfig) return null;
  const { thinkingConfig: _drop, ...rest } = body.generationConfig;
  return { ...body, generationConfig: rest };
}

async function send(apiKey: string, payload: unknown, explicit?: string) {
  const model = explicit ?? resolved ?? DEFAULT_MODEL;
  try {
    return await post(apiKey, model, payload);
  } catch (e) {
    if (rejectsThinking(e)) {
      const plain = withoutThinking(payload);
      if (plain) return post(apiKey, model, plain);
    }
    if (explicit || !retired(e)) throw e;
    const found = (await available(apiKey))[0];
    if (!found || found === model) throw e;
    resolved = found;
    return post(apiKey, found, payload);
  }
}

/** A cheap call that proves a key works before it is saved. */
export async function verifyKey(apiKey: string, model?: string): Promise<void> {
  await send(apiKey, {
    contents: [{ role: "user", parts: [{ text: "Reply with the word ok." }] }],
    generationConfig: { maxOutputTokens: 5 },
  }, model);
}

/*
 * Module: speech
 * Purpose: dictation, and reading the answer back.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * The Web Speech API, which costs nothing and sends nothing anywhere we
 * control. Chrome and Edge do the recognition in Google's cloud, Safari on the
 * device; either way it is the browser's arrangement with its vendor and not
 * another key to hold.
 *
 * Firefox has no recognition at all, so every caller has to cope with this
 * being unavailable rather than treating it as a given.
 */

type RecognitionResult = { transcript: string; final: boolean };

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

type Ctor = new () => SpeechRecognitionLike;

function ctor(): Ctor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function dictationAvailable(): boolean {
  return ctor() !== null;
}

export type Dictation = { stop: () => void };

/**
 * Listen until stopped. Interim results come through so the user can see it
 * is hearing them, which is the difference between a mic that works and a mic
 * that feels broken.
 */
export function listen(handlers: {
  onText: (r: RecognitionResult) => void;
  onError: (message: string) => void;
  onEnd: () => void;
  lang?: string;
}): Dictation | null {
  const C = ctor();
  if (!C) return null;

  const rec = new C();
  rec.lang = handlers.lang ?? navigator.language ?? "en-GB";
  rec.continuous = true;
  rec.interimResults = true;

  rec.onresult = (e) => {
    let interim = "";
    let final = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i]!;
      const text = r[0]?.transcript ?? "";
      if (r.isFinal) final += text;
      else interim += text;
    }
    if (final) handlers.onText({ transcript: final, final: true });
    else if (interim) handlers.onText({ transcript: interim, final: false });
  };

  rec.onerror = (e) => {
    const said: Record<string, string> = {
      "not-allowed": "The microphone is blocked for this site.",
      "service-not-allowed": "The microphone is blocked for this site.",
      "no-speech": "I did not hear anything.",
      network: "Speech recognition could not reach the network.",
      aborted: "",
    };
    const message = said[e.error] ?? `Microphone trouble: ${e.error}`;
    if (message) handlers.onError(message);
  };

  rec.onend = handlers.onEnd;

  try {
    rec.start();
  } catch {
    return null;
  }

  return { stop: () => rec.stop() };
}

export function speechOutAvailable(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/** Read a line back, for when the phone is in a cradle and not in a hand. */
export function say(text: string, lang?: string): void {
  if (!speechOutAvailable()) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang ?? navigator.language ?? "en-GB";
  u.rate = 1.05;
  window.speechSynthesis.speak(u);
}

export function hush(): void {
  if (speechOutAvailable()) window.speechSynthesis.cancel();
}

export type Meter = { stop: () => void };

/*
 * How loud the room is, roughly, while dictation runs.
 *
 * Recognition gives you words or it gives you nothing, and the gap between
 * starting to speak and the first interim result is long enough to feel like
 * the microphone is dead. This is a second, independent read on the same
 * microphone purely so the UI can move while someone talks. It is deliberately
 * not wired into recognition: if the meter fails, dictation carries on.
 */
export async function meter(onLevel: (level: number) => void): Promise<Meter | null> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return null;

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    return null;
  }

  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) {
    stream.getTracks().forEach((t) => t.stop());
    return null;
  }

  const ctx = new Ctx();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  ctx.createMediaStreamSource(stream).connect(analyser);

  const samples = new Uint8Array(analyser.frequencyBinCount);
  let frame = 0;
  let live = true;

  const tick = () => {
    if (!live) return;
    analyser.getByteTimeDomainData(samples);
    let sum = 0;
    for (const s of samples) {
      const centred = (s - 128) / 128;
      sum += centred * centred;
    }
    // RMS is small for ordinary speech, so lift it into something a bar can show.
    onLevel(Math.min(1, Math.sqrt(sum / samples.length) * 4));
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);

  return {
    stop: () => {
      live = false;
      cancelAnimationFrame(frame);
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
      onLevel(0);
    },
  };
}

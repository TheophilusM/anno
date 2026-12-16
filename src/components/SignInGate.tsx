"use client";

/*
 * Module: SignInGate
 * Purpose: the first screen anyone who opens the link sees.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * One way in, Google, because the storage is Google and a second sign-in method
 * would only lead somewhere the app cannot save. The demo is here so the app is
 * worth looking at before anyone hands over a consent screen, and so it still
 * works when the OAuth client is not configured yet.
 */

import { useState } from "react";
import { FolderLock, Eye, ShieldCheck } from "lucide-react";
import { AnnoMark } from "@/components/AnnoMark";
import { usePlan } from "@/lib/plan-store";

function GoogleMark() {
  return (
    <svg width="17" height="17" viewBox="0 0 48 48" aria-hidden>
      <path fill="#4285F4" d="M45.1 24.5c0-1.6-.1-3.2-.4-4.7H24v8.9h11.8c-.5 2.8-2 5.1-4.4 6.7v5.5h7.1c4.2-3.8 6.6-9.5 6.6-16.4z" />
      <path fill="#34A853" d="M24 46c6 0 11-2 14.5-5.1l-7.1-5.5c-2 1.3-4.5 2.1-7.4 2.1-5.7 0-10.5-3.8-12.2-9H4.5v5.7C8 41.3 15.4 46 24 46z" />
      <path fill="#FBBC05" d="M11.8 28.5c-.4-1.3-.7-2.6-.7-4s.3-2.7.7-4v-5.7H4.5A22 22 0 0 0 2 24.5c0 3.6.9 6.9 2.5 9.7l7.3-5.7z" />
      <path fill="#EA4335" d="M24 11.4c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3C34.9 4.8 30 2.9 24 2.9 15.4 2.9 8 7.6 4.5 14.8l7.3 5.7c1.7-5.2 6.5-9.1 12.2-9.1z" />
    </svg>
  );
}

const POINTS = [
  {
    icon: FolderLock,
    title: "Your Drive, your file",
    body: "Signing in creates one folder called Anno in your own Google Drive, holding a plain JSON file per year. There is no database here and no server that ever sees it.",
  },
  {
    icon: Eye,
    title: "You can open it yourself",
    body: "The folder is visible in Drive like any other. Open the file, read it, back it up, take it somewhere else. Nothing about it is locked to this app.",
  },
  {
    icon: ShieldCheck,
    title: "The narrowest permission",
    body: "The Drive scope only ever shows this app the files it created itself. The rest of your Drive stays invisible to it.",
  },
];

export function SignInGate() {
  const { signIn, startDemo, googleConfigured } = usePlan();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setFailed(null);
    try {
      await signIn();
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "Sign in did not complete.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary via-[#1F3668] to-[#0F1D3A]">
      <div className="mx-auto grid min-h-screen max-w-[1100px] items-center gap-10 px-6 py-14 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
        <div className="text-white">
          <div className="flex items-center gap-2.5">
            <AnnoMark size={34} plate={false} />
            <span className="text-[17px] font-bold tracking-tight">Anno</span>
          </div>

          <h1 className="mt-9 text-[34px] font-bold leading-[1.12] tracking-tight sm:text-[42px]">
            A year is a shape,
            <br />
            not a to-do list.
          </h1>
          <p className="mt-5 max-w-[52ch] text-[15px] leading-relaxed text-white/70">
            Birthdays, trips, the fees that land in January, the thing you keep meaning to
            start. One place that holds what you have decided will happen, what it will
            cost, and what it still needs from you.
          </p>

          <div className="mt-10 space-y-5">
            {POINTS.map(({ icon: Icon, title, body }) => (
              <div key={title} className="flex gap-3.5">
                {/* self-start, or the tile stretches to the height of the paragraph beside it. */}
                <div className="grid h-9 w-9 shrink-0 self-start place-items-center rounded-lg bg-white/10">
                  <Icon size={16} className="text-white/80" />
                </div>
                <div>
                  <div className="text-[13px] font-semibold">{title}</div>
                  <p className="mt-1 max-w-[46ch] text-[13px] leading-relaxed text-white/60">
                    {body}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-[14px] border border-white/15 bg-card p-7 shadow-2xl sm:p-9">
          <h2 className="text-[19px] font-bold tracking-tight text-foreground">Get started</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
            Sign in with the Google account whose Drive should hold your plans. New here or
            coming back, it is the same button.
          </p>

          <button
            type="button"
            onClick={() => void go()}
            disabled={busy || !googleConfigured}
            className="mt-7 flex h-12 w-full items-center justify-center gap-2.5 rounded-lg border border-border bg-card text-[14px] font-semibold text-foreground/85 shadow-sm transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
          >
            <GoogleMark />
            {busy ? "Waiting for Google" : "Continue with Google"}
          </button>

          {!googleConfigured && (
            <p className="mt-3 rounded-lg border border-accent/30 bg-accent/10 px-3 py-2.5 text-[12px] leading-relaxed text-accent">
              No OAuth client is set for this build, so Google sign in is switched off. Put a
              client ID in NEXT_PUBLIC_GOOGLE_CLIENT_ID and it turns on by itself. The demo
              below works either way.
            </p>
          )}

          {failed && (
            <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2.5 text-[12px] leading-relaxed text-destructive">
              {failed}
            </p>
          )}

          <div className="my-7 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/75">
            <span className="h-px flex-1 bg-border" />
            or
            <span className="h-px flex-1 bg-border" />
          </div>

          <button
            type="button"
            onClick={startDemo}
            className="flex h-11 w-full items-center justify-center rounded-lg border border-primary/20 bg-muted text-[13px] font-semibold text-primary transition-colors hover:bg-muted"
          >
            Look around with a worked year
          </button>
          <p className="mt-2.5 text-[12px] leading-relaxed text-muted-foreground/75">
            Everything works, nothing leaves this browser, and you can sign in properly later
            without losing the look.
          </p>
          <div className="mt-4 border-t border-border pt-3.5 text-[12px] text-muted-foreground">
            <a href="/faq" className="font-medium text-primary underline underline-offset-2">
              Where does my data go?
            </a>{" "}
            and the rest of the questions, answered before you sign in.
          </div>
        </div>
      </div>
    </div>
  );
}

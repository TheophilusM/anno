"use client";

/*
 * Module: SignInGate
 * Purpose: the first screen anyone who opens the link sees.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 */

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, HardDrive, LockKeyhole } from "lucide-react";
import { AnnoMark } from "@/components/AnnoMark";
import { keepingSession, setKeepSession } from "@/lib/google-auth";
import { usePlan } from "@/lib/plan-store";
import { cn } from "@/lib/utils";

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

export function SignInGate() {
  const { signIn, resume, knownAccount, startDemo, startLocal, googleConfigured, error } = usePlan();
  /* Read once, not on every render: it only changes from the box below. */
  const [keep, setKeep] = useState(() => keepingSession());
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  async function go(again?: boolean) {
    setBusy(true);
    setFailed(null);
    try {
      await (again ? resume() : signIn());
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "Sign in did not complete.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-[#101d3b] px-5 py-8 text-white sm:px-10">
      <div className="grid w-full max-w-[980px] items-center gap-9 lg:grid-cols-[1.15fr_1fr] lg:gap-20">
        <div>
          <div className="mb-9 flex items-center gap-2 text-xl font-bold tracking-tight">
            <AnnoMark size={40} plate={false} /> Anno
          </div>
          <h1 className="text-[clamp(36px,5vw,62px)] font-semibold leading-[1.05] tracking-[-0.05em]">
            Your whole year,<br />in one place<span className="text-warning">.</span>
          </h1>
          <p className="mt-5 max-w-md text-base leading-relaxed text-white/80 sm:text-lg">
            See what is coming, what it will cost and what you need to do next.
          </p>
          {/*
            * People ask what the name means, so it should not be a thing you
            * have to go and look up. Annus is a year; anno is the form that
            * means in it, which is the whole idea in one word.
            */}
          <p className="mt-6 max-w-md border-l-2 border-warning/50 pl-4 text-sm leading-relaxed text-white/55">
            <span className="font-semibold text-white/80">Anno</span> is Latin for
            {" "}&quot;in the year&quot;. The same word sits inside anniversary and annals.
            A year you are inside, not one you are looking at.
          </p>
        </div>
        <div className="rounded-2xl bg-card p-6 text-foreground shadow-lg sm:p-8">
          <h2 className="text-xl font-semibold tracking-tight">Open your planner</h2>
          <div className="mt-5 space-y-3">
            {/*
              * A reload drops the token but not who you are, so the common case
              * is picking the same account back up. Naming it saves the account
              * chooser; the plain button stays for a different account.
              */}
            {googleConfigured && knownAccount && (
              <button disabled={busy} onClick={() => go(true)} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-border bg-background px-3 text-sm font-semibold">
                <GoogleMark />
                <span className="truncate">{busy ? "Connecting..." : `Continue as ${knownAccount.name || knownAccount.email}`}</span>
              </button>
            )}
            {googleConfigured && (
              <button disabled={busy} onClick={() => go()} className={cn(
                "flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-border text-sm font-semibold",
                knownAccount ? "bg-transparent text-muted-foreground" : "bg-background",
              )}>
                {knownAccount ? "Use a different account" : <><GoogleMark /> {busy ? "Connecting..." : "Continue with Google"}</>}
              </button>
            )}
            {googleConfigured && (
              <label className="flex cursor-pointer items-start gap-2.5 px-1 text-[12.5px] leading-relaxed text-muted-foreground">
                <input
                  type="checkbox"
                  checked={keep}
                  onChange={(e) => {
                    setKeep(e.target.checked);
                    setKeepSession(e.target.checked);
                  }}
                  className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-primary"
                />
                <span>
                  Stay signed in while this tab is open. Saves a click when you reload. Google still
                  signs you out after an hour, and closing the tab ends it.
                </span>
              </label>
            )}
            <button disabled={busy} onClick={startLocal} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-2 text-sm font-semibold text-primary-foreground hover:brightness-105">
              <HardDrive size={17} /> Plan on this device
            </button>
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              Device plans stay in this browser. Export a backup before clearing browser data.
              {googleConfigured && " Choose Google to save in your own Drive."}
            </p>
            {(failed || error) && <p role="alert" className="text-sm text-destructive">{failed || error}</p>}
          </div>
          <button disabled={busy} onClick={startDemo} className="mt-6 flex min-h-12 w-full items-center justify-between border-t border-border pt-3 text-sm font-semibold">
            Explore a sample year <ArrowRight size={17} />
          </button>
          {/*
            * Google requires the privacy policy to be reachable from the home
            * page and to be the same URL given on the consent screen, so this
            * link is part of verification and not only good manners.
            */}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link href="/faq" className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:underline">
              <LockKeyhole size={14} /> Where does my data go?
            </Link>
            <Link href="/privacy" className="text-xs text-muted-foreground hover:underline">
              Privacy
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}

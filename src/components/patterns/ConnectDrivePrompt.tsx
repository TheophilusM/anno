"use client";

/*
 * Module: ConnectDrivePrompt, ConnectDriveCard
 * Purpose: tell a device-only planner that nothing is leaving this browser.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-17
 *
 * Device mode is a real choice, not a broken state, so this is an offer and
 * not a warning. But it was invisible: the only sign was a small pill in the
 * header reading Device, which nobody reads, and the first time you find out
 * is when the browser data goes and the year goes with it.
 *
 * Connecting does not carry device plans across - signIn opens the Drive year
 * instead, and the device copy stays where it is - so the banner says to
 * export first rather than implying a migration that does not happen.
 *
 * Dismissal is remembered per device for the same reason the install banner
 * remembers it: which browser holds your plans is a fact about this browser.
 */

import { useEffect, useState } from "react";
import { Cloud, X } from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import { Button, Card, CardHead } from "@/components/ui/primitives";

const DISMISSED = "anno.drive.no";

export function ConnectDrivePrompt() {
  const { mode, signIn, googleConfigured } = usePlan();
  const [hidden, setHidden] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setHidden(localStorage.getItem(DISMISSED) === "1");
  }, []);

  if (mode !== "device" || hidden || !googleConfigured) return null;

  function dismiss() {
    localStorage.setItem(DISMISSED, "1");
    setHidden(true);
  }

  async function connect() {
    setBusy(true);
    try {
      await signIn();
    } catch {
      // The gate shows the reason; here the offer just stays put.
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border bg-background px-3 text-[12.5px] sm:px-4">
      <Cloud size={14} className="shrink-0 text-accent" />
      <p className="min-w-0 flex-1 truncate text-muted-foreground">
        <span className="font-semibold text-foreground">This year is on this device only.</span>{" "}
        {/* The export caveat lives on the card, which has the room to say it properly. */}
        <span className="hidden sm:inline">Connect Google Drive to keep it in your own account.</span>
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void connect()}
        className="shrink-0 rounded-md px-2 py-1 text-[12.5px] font-semibold text-accent transition-colors hover:bg-accent/10"
      >
        {busy ? "Connecting..." : "Connect"}
      </button>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Not now"
        className="shrink-0 rounded-md p-1 text-muted-foreground/60 transition-colors hover:bg-muted hover:text-foreground"
      >
        <X size={14} />
      </button>
    </div>
  );
}

/**
 * The same offer on the Storage page, where it outlives the banner. Somebody
 * who said Not now should still be able to find it later.
 */
export function ConnectDriveCard() {
  const { mode, signIn, googleConfigured } = usePlan();
  const [busy, setBusy] = useState(false);

  if (mode !== "device" || !googleConfigured) return null;

  async function connect() {
    setBusy(true);
    try {
      await signIn();
    } catch {
      // Same as the banner: the gate carries the message.
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHead
        title="Google Drive"
        subtitle="Your plans are in this browser and nowhere else"
      />
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Clearing this browser&apos;s data takes the year with it, and nothing you plan here
        shows up on your phone. Connecting saves each year as a file in your own Drive,
        in a folder called Anno that you can open and read yourself.
      </p>
      <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
        Plans made on this device stay here when you connect. Export this year first, then
        restore it once you are signed in.
      </p>
      <Button variant="primary" className="mt-4" disabled={busy} onClick={() => void connect()}>
        <Cloud size={15} /> {busy ? "Connecting..." : "Connect Google Drive"}
      </Button>
    </Card>
  );
}

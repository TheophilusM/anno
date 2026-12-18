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
 * Dismissal is remembered per device for the same reason the install banner
 * remembers it: which browser holds your plans is a fact about this browser.
 */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { deviceSource, deviceYears } from "@/lib/year-storage";
import { previewDeviceCopy } from "@/lib/device-copy";
import { Cloud, X } from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import { Button, Card, CardHead } from "@/components/ui/primitives";

const DISMISSED = "anno.drive.no";

function useConnect() {
  const router = useRouter();
  const { signIn } = usePlan();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function connect() {
    setBusy(true);
    setError("");
    try {
      await signIn();
      router.push("/storage?section=storage");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not connect to Drive.");
    } finally {
      setBusy(false);
    }
  }
  return { busy, connect, error };
}

export function ConnectDrivePrompt() {
  const { mode, googleConfigured } = usePlan();
  const { busy, connect, error } = useConnect();
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    setHidden(localStorage.getItem(DISMISSED) === "1");
  }, []);

  if (mode !== "device" || hidden || !googleConfigured) return null;

  function dismiss() {
    localStorage.setItem(DISMISSED, "1");
    setHidden(true);
  }

  return (
    <>
    {error && <p role="alert" className="px-4 py-2 text-sm">{error}</p>}
    <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border bg-background px-3 text-[12.5px] sm:px-4">
      <Cloud size={14} className="shrink-0 text-accent" />
      <p className="min-w-0 flex-1 truncate text-muted-foreground">
        <span className="font-semibold text-foreground">This year is on this device only.</span>{" "}
        <span className="hidden sm:inline">Connect to review and copy it to Google Drive.</span>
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
    </>
  );
}

/**
 * The same offer on the Storage page, where it outlives the banner. Somebody
 * who said Not now should still be able to find it later.
 */
export function ConnectDriveCard() {
  const { mode, googleConfigured } = usePlan();
  const { busy, connect, error } = useConnect();

  if (mode !== "device" || !googleConfigured) return null;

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
        After connecting, review each year here and choose what to copy. The original stays on this device.
      </p>
      {error && <p role="alert" className="mt-3 text-sm">{error}</p>}
      <Button variant="primary" className="mt-4" disabled={busy} onClick={() => void connect()}>
        <Cloud size={15} /> {busy ? "Connecting..." : "Connect Google Drive"}
      </Button>
    </Card>
  );
}

export function DeviceCopyCard({ busy }: { busy: boolean }) {
  const { plan, year, account, visitYear, replacePlan, saveNow } = usePlan();
  const [years, setYears] = useState<number[]>([]);
  const [review, setReview] = useState<ReturnType<typeof previewDeviceCopy> | null>(null);
  const [note, setNote] = useState("");
  const preview = review?.before === plan ? review : null;

  useEffect(() => {
    setYears(deviceYears());
  }, []);

  if (!account || !years.length) return null;

  function inspect() {
    setNote("");
    try {
      setReview(previewDeviceCopy(deviceSource(year), plan));
    } catch (e) {
      setNote(e instanceof SyntaxError ? "Check the device file before copying." : e instanceof Error ? e.message : "Cannot read this year.");
    }
  }

  async function copy() {
    if (!preview || busy) return;
    setReview(null);
    try {
      if (preview.raw !== deviceSource(year)) throw new Error("The device year changed. Review it again.");
      replacePlan(preview.after);
      setNote(await saveNow() ? `Copied ${year} to Drive. Your original is still on this device.` : "Copy pending. Check the save status before leaving.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Could not copy this year.");
    }
  }

  return (
    <Card>
      <CardHead title="Copy from this device" subtitle={`Google Drive / ${account.email}`} />
      <div className="space-y-3 px-5 py-4 text-sm">
        <p>Copy one year at a time. The original stays in this browser. Later edits to the two copies are independent.</p>
        <div className="flex flex-wrap gap-2">
          {years.map((y) => y === year
            ? <Button key={y} disabled={busy || !!preview} onClick={inspect}>Review device copy ({y})</Button>
            : <Button key={y} disabled={busy} onClick={() => void visitYear(y)}>Open {y}</Button>)}
        </div>
        {preview && (
          <div data-modal-open className="space-y-3 rounded-xl border border-border p-4">
            <p>Add {preview.added} plans, {preview.budgets} budgets and {preview.skips} skipped dates to {year} ({preview.after.currency}).</p>
            <p>Keep all existing Drive entries. {preview.skipped} matching or skipped entries will stay unchanged. Nothing will be published to Calendar.</p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => setReview(null)}>Cancel</Button>
              {preview.added + preview.budgets + preview.skips > 0 &&
                <Button variant="primary" disabled={busy} onClick={() => void copy()}>Copy {year} to Drive</Button>}
            </div>
          </div>
        )}
        {note && <p role="status">{note}</p>}
      </div>
    </Card>
  );
}

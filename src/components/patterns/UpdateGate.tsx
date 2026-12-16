"use client";

/*
 * Module: UpdateGate
 * Purpose: move a long-lived tab onto a new build without anyone reloading.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * It saves first and then reloads, rather than reloading and hoping. A plan
 * saves on a nine-hundred-millisecond debounce, so a reload timed badly would
 * take the last sentence somebody typed with it.
 *
 * There is a five-second count before it goes, and a button to go sooner. The
 * count is not a confirmation - the update is happening either way - it is so
 * that a page vanishing and coming back is something the person watched rather
 * than something that happened to them. Five seconds is also enough to finish
 * reading a line.
 *
 * It holds off while a dialog is open. Reloading somebody out of a half-filled
 * form to deliver a bug fix is a worse bug than the one being fixed.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpCircle, Loader2 } from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import { dropCaches, watchForUpdates } from "@/lib/updates";

const SECONDS = 5;

export function UpdateGate() {
  const { saveNow } = usePlan();
  const [ready, setReady] = useState(false);
  const [left, setLeft] = useState(SECONDS);
  const [going, setGoing] = useState(false);
  const fired = useRef(false);

  const apply = useCallback(async () => {
    if (fired.current) return;
    fired.current = true;
    setGoing(true);
    await saveNow();
    await dropCaches();
    window.location.reload();
  }, [saveNow]);

  useEffect(() => {
    const watcher = watchForUpdates(() => setReady(true));
    return () => watcher.stop();
  }, []);

  useEffect(() => {
    if (!ready) return;

    const tick = setInterval(() => {
      // A dialog on screen means somebody is in the middle of something.
      if (document.querySelector("[data-modal-open]")) return;
      setLeft((n) => {
        if (n <= 1) {
          void apply();
          return 0;
        }
        return n - 1;
      });
    }, 1000);

    return () => clearInterval(tick);
  }, [ready, apply]);

  if (!ready) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-[60] flex items-center justify-center gap-3 bg-primary px-4 py-2 text-[13px] font-medium text-white shadow-lg"
    >
      {going ? (
        <Loader2 size={15} className="animate-spin" />
      ) : (
        <ArrowUpCircle size={15} />
      )}
      <span>
        {going
          ? "Saving your year, then loading the new version"
          : `A newer version of Anno is out. Loading it in ${left}s.`}
      </span>
      {!going && (
        <button
          type="button"
          onClick={() => void apply()}
          className="rounded-md bg-white/15 px-2.5 py-1 text-[12px] font-semibold transition-colors hover:bg-white/25"
        >
          Now
        </button>
      )}
    </div>
  );
}

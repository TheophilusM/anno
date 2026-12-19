"use client";

/*
 * Module: UpdateGate
 * Purpose: move a long-lived tab onto a new build without anyone reloading.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * A newer build can wait for a failed save or a half-filled form.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpCircle, Loader2 } from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import { dropCaches, watchForUpdates } from "@/lib/updates";

const SECONDS = 5;

export function UpdateGate() {
  const { saveNow, sync, shareBusy, calendarBusy, undoLabel } = usePlan();
  const blocked = !!undoLabel || shareBusy || calendarBusy || sync === "error" || sync === "conflict";
  const [ready, setReady] = useState(false);
  const [left, setLeft] = useState(SECONDS);
  const [going, setGoing] = useState(false);
  const [held, setHeld] = useState(false);
  const fired = useRef(false);

  /*
   * Asking is an instruction, so Now reloads even over an open panel - it is
   * the one case where the person has already decided. The countdown still
   * waits, because nobody asked it to interrupt them.
   */
  const apply = useCallback(async (force = false) => {
    if (fired.current || blocked) return;
    if (!force && document.querySelector("[data-modal-open]")) return;
    fired.current = true;
    setGoing(true);
    if (await saveNow()) {
      await dropCaches();
      // A user can still type while the service worker checks for updates.
      if (await saveNow() && (force || !document.querySelector("[data-modal-open]"))) {
        window.location.reload();
        return;
      }
    }
    fired.current = false;
    setGoing(false);
    setLeft(SECONDS);
  }, [saveNow, blocked]);

  useEffect(() => {
    const watcher = watchForUpdates(() => setReady(true));
    return () => watcher.stop();
  }, []);

  useEffect(() => {
    if (!ready || blocked || going) return;

    const tick = setInterval(() => {
      /*
       * Something with typing in it is open - the assistant, a dialog. The
       * countdown used to stall here saying "loading in 5s" forever, which
       * read as the banner being broken. Say what is actually happening.
       */
      if (document.querySelector("[data-modal-open]")) {
        setHeld(true);
        return;
      }
      setHeld(false);
      if (left <= 1) void apply();
      else setLeft(left - 1);
    }, 1000);

    return () => clearInterval(tick);
  }, [ready, blocked, going, left, apply]);

  if (!ready || blocked) return null;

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
          : held
            ? "A newer version of Anno is out. It will load when you are done here."
            : `A newer version of Anno is out. Loading it in ${left}s.`}
      </span>
      {!going && (
        <button
          type="button"
          onClick={() => void apply(true)}
          className="rounded-md bg-white/15 px-2.5 py-1 text-[12px] font-semibold transition-colors hover:bg-white/25"
        >
          Now
        </button>
      )}
    </div>
  );
}

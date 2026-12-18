/*
 * Module: OfflineStrip
 * Purpose: say when the year on screen came from this device rather than Drive.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-18
 */

"use client";

import { useEffect, useState } from "react";
import { CloudOff } from "lucide-react";
import { usePlan } from "@/lib/plan-store";

/*
 * Editing offline is allowed, so the person has to know that what they are
 * editing is a copy and that saving waits for a network. Silence here would
 * read as a sync that worked.
 */
export function OfflineStrip() {
  const { mode, status } = usePlan();
  const [away, setAway] = useState(false);

  useEffect(() => {
    const check = () => setAway(navigator.onLine === false);
    check();
    window.addEventListener("online", check);
    window.addEventListener("offline", check);
    return () => {
      window.removeEventListener("online", check);
      window.removeEventListener("offline", check);
    };
  }, []);

  if (!away || mode !== "drive" || status !== "ready") return null;
  return (
    <div
      role="status"
      className="flex shrink-0 items-center justify-center gap-2 bg-amber-500/15 px-3 py-1.5 text-[13px] text-amber-900 dark:text-amber-200"
    >
      <CloudOff size={14} aria-hidden />
      <span>Offline. This is your saved copy - changes go to Drive when you reconnect.</span>
    </div>
  );
}

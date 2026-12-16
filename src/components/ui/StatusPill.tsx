"use client";

/*
 * Module: StatusPill
 * Purpose: the status word on a detail page, coloured and with a live dot.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Same shape as the portals': 5% background, 25% border, pulsing dot, word
 * title-cased. The status words here are the plan ones rather than a workflow's.
 */

import { cn } from "@/lib/utils";

const TONES: Record<string, { hex: string; dot: boolean }> = {
  planned: { hex: "#69839B", dot: false },
  "due soon": { hex: "#E39E09", dot: true },
  happening: { hex: "#3185D9", dot: true },
  ready: { hex: "#10B981", dot: true },
  done: { hex: "#279137", dot: false },
  overdue: { hex: "#E11D48", dot: true },
};

export function StatusPill({ status, className }: { status: string; className?: string }) {
  const key = status.trim().toLowerCase();
  const tone = TONES[key] ?? { hex: "#69839B", dot: false };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold tracking-wide",
        className,
      )}
      style={{
        color: tone.hex,
        backgroundColor: `${tone.hex}0D`,
        borderColor: `${tone.hex}40`,
      }}
    >
      {tone.dot && (
        <span
          className="yp-pulse h-1.5 w-1.5 rounded-full"
          style={{ backgroundColor: tone.hex }}
        />
      )}
      {status}
    </span>
  );
}

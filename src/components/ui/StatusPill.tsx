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
  planned: { hex: "var(--muted-foreground)", dot: false },
  "due soon": { hex: "var(--warning)", dot: true },
  happening: { hex: "var(--info)", dot: true },
  ready: { hex: "var(--success)", dot: true },
  done: { hex: "var(--success)", dot: false },
  overdue: { hex: "var(--destructive)", dot: true },
};

export function StatusPill({ status, className }: { status: string; className?: string }) {
  const key = status.trim().toLowerCase();
  const tone = TONES[key] ?? { hex: "var(--muted-foreground)", dot: false };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold tracking-wide",
        className,
      )}
      style={{
        color: tone.hex,
        backgroundColor: `color-mix(in srgb, ${tone.hex} 6%, transparent)`,
        borderColor: `color-mix(in srgb, ${tone.hex} 25%, transparent)`,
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

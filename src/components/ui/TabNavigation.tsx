"use client";

/*
 * Module: TabNavigation
 * Purpose: the pill tab bar from the portals.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Every tab carries an icon because a bar with some icons and some without
 * looks broken. It drives state rather than wrapping panels, so the caller
 * switches on the active id.
 */

import type { LucideIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type Tab = { id: string; label: string; icon: LucideIcon; count?: number };

export function TabNavigation({
  tabs,
  activeTab,
  onTabChange,
  className,
}: {
  tabs: Tab[];
  activeTab: string;
  onTabChange: (id: string) => void;
  className?: string;
}) {
  /*
   * On a phone this bar is wider than the screen - five tabs in 341px of 756
   * - and the scrollbar is hidden, so there was nothing at all to say the
   * rest existed. The edge fades only on the side there is more to see.
   */
  const strip = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  const measure = useCallback(() => {
    const el = strip.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setEdges({ start: el.scrollLeft > 4, end: el.scrollLeft < max - 4 });
  }, []);
  useEffect(() => {
    measure();
    const el = strip.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [measure, tabs]);

  return (
    <div
      ref={strip}
      onScroll={measure}
      data-overflow-start={edges.start || undefined}
      data-overflow-end={edges.end || undefined}
      className={cn(
        "no-scrollbar flex gap-1 overflow-x-auto rounded-3xl border border-border bg-muted/50 p-1",
        "[mask-image:none]",
        edges.start && edges.end && "[mask-image:linear-gradient(to_right,transparent,black_2rem,black_calc(100%-2rem),transparent)]",
        edges.start && !edges.end && "[mask-image:linear-gradient(to_right,transparent,black_2rem)]",
        !edges.start && edges.end && "[mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)]",
        className,
      )}
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const on = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onTabChange(tab.id)}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2 text-[13px] font-semibold transition-all",
              on
                ? "border border-primary/15 bg-card text-primary shadow-sm"
                : "border border-transparent text-muted-foreground hover:text-primary",
            )}
          >
            <Icon size={15} />
            {tab.label}
            {typeof tab.count === "number" && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px] tabular-nums",
                  on ? "bg-primary/10 text-primary" : "bg-border text-muted-foreground",
                )}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

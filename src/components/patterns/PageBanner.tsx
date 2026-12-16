"use client";

/*
 * Module: PageBanner, PageHero
 * Purpose: the band every page opens with.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * One line of height more than the words need, and everything on it sits on
 * the same centre line. It used to carry a headline figure as well, which was
 * the same number the KPI row repeats two inches below - so it went.
 *
 * It carries no buttons at all. It used to take a refresh, and so does the
 * top bar, so every page was showing two of the same icon doing the same
 * thing. The top bar keeps it - it is always on screen, including once you
 * have scrolled. Anything page-specific belongs in the toolbar below, where
 * it can have a label saying what it actually reloads.
 */

import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

function Waves() {
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.12]"
      preserveAspectRatio="none"
      viewBox="0 0 800 200"
    >
      <path d="M0 140 C 160 90, 240 190, 400 140 S 640 90, 800 140 V200 H0Z" fill="#fff" />
      <path d="M0 165 C 180 120, 260 205, 420 165 S 660 125, 800 165 V200 H0Z" fill="#fff" opacity="0.6" />
    </svg>
  );
}

const SHELL =
  "relative overflow-hidden rounded-xl bg-gradient-to-r from-[#1b2b55] via-primary to-[#2a53c9] px-5 py-4 text-white shadow-sm sm:px-6";

function Head({
  title,
  description,
  icon: Icon,
  children,
  right,
}: {
  title: string;
  description?: string;
  icon?: LucideIcon;
  children?: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div className="relative flex items-center gap-4">
      {Icon && (
        <div className="hidden shrink-0 rounded-lg bg-white/10 p-2.5 sm:block">
          <Icon size={20} className="text-white/85" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="text-[18px] font-bold tracking-tight sm:text-[20px]">{title}</h1>
        {description && (
          <p className="mt-0.5 max-w-[78ch] text-[12.5px] leading-snug text-white/65">
            {description}
          </p>
        )}
        {children}
      </div>
      {right}
    </div>
  );
}

export function PageBanner({
  title,
  description,
  icon,
  children,
  className,
}: {
  title: string;
  description?: string;
  icon?: LucideIcon;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn(SHELL, className)}>
      <Waves />
      <Head
        title={title}
        description={description}
        icon={icon}
      >
        {children}
      </Head>
    </div>
  );
}

/* Both names survive from when these were two components. Same band now. */
export const PageHero = PageBanner;

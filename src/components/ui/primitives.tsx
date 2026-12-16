"use client";

/*
 * Module: primitives
 * Purpose: the handful of controls the house design actually uses.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * The portals vendor shadcn; this app is small enough that five controls do the
 * job, so they are written out rather than pulled in. Sizes and borders match
 * the portals - h-10, border-primary/20, bg-card - so a screen from here would
 * sit beside one from there without looking foreign.
 */

import * as React from "react";
import { cn } from "@/lib/utils";

type ButtonVariant = "primary" | "outline" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "icon";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-primary text-white hover:bg-[#142448] shadow-sm",
  outline: "border border-primary/20 bg-card text-foreground/85 hover:bg-muted",
  ghost: "text-muted-foreground hover:text-primary hover:bg-muted",
  danger: "border border-rose-200 bg-card text-rose-600 hover:bg-rose-50",
};

const SIZES: Record<ButtonSize, string> = {
  sm: "h-9 px-3 text-[13px]",
  md: "h-10 px-4 text-[13px]",
  icon: "h-10 w-10",
};

export function Button({
  variant = "outline",
  size = "md",
  className,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  return (
    <button
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg font-semibold",
        "transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]/30",
        "disabled:pointer-events-none disabled:opacity-50",
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...rest}
    />
  );
}

export function Input({ className, ...rest }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-10 w-full rounded-lg border border-primary/20 bg-card px-3 text-[13px] text-foreground",
        "placeholder:text-muted-foreground/75 focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/15",
        className,
      )}
      {...rest}
    />
  );
}

export function Textarea({
  className,
  ...rest
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  ref?: React.Ref<HTMLTextAreaElement>;
}) {
  return (
    <textarea
      className={cn(
        "w-full rounded-lg border border-primary/20 bg-card px-3 py-2 text-[13px] leading-relaxed text-foreground",
        "placeholder:text-muted-foreground/75 focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/15",
        className,
      )}
      {...rest}
    />
  );
}

export function Select({
  className,
  children,
  ...rest
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-10 w-44 rounded-lg border border-primary/20 bg-card px-3 text-[13px] font-medium text-foreground/85",
        "focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/15",
        className,
      )}
      {...rest}
    >
      {children}
    </select>
  );
}

export function Label({ className, ...rest }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn(
        "block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground",
        className,
      )}
      {...rest}
    />
  );
}

export function Card({ className, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-[12px] border border-primary/20 bg-card shadow-sm",
        className,
      )}
      {...rest}
    />
  );
}

export function CardHead({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-primary/5 px-5 py-4">
      <div className="min-w-0">
        <h3 className="text-base font-bold tracking-tight text-foreground">{title}</h3>
        {subtitle && <p className="mt-0.5 text-[12px] text-muted-foreground">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

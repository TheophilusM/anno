"use client";

/*
 * Module: primitives
 * Purpose: the handful of controls the house design actually uses.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * The portals vendor shadcn; this app is small enough that five controls do the
 * job, so they are written out rather than pulled in. Sizes and borders match
 * the portals - h-10, border-primary/20, bg-white - so a screen from here would
 * sit beside one from there without looking foreign.
 */

import * as React from "react";
import { cn } from "@/lib/utils";

type ButtonVariant = "primary" | "outline" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "icon";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-[#1A2E5A] text-white hover:bg-[#142448] shadow-sm",
  outline: "border border-primary/20 bg-white text-slate-700 hover:bg-slate-50",
  ghost: "text-[#69839B] hover:text-[#1A2E5A] hover:bg-slate-100",
  danger: "border border-rose-200 bg-white text-rose-600 hover:bg-rose-50",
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
        "transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A2E5A]/30",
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
        "h-10 w-full rounded-lg border border-primary/20 bg-white px-3 text-[13px] text-slate-800",
        "placeholder:text-slate-400 focus:border-[#1A2E5A]/50 focus:outline-none focus:ring-2 focus:ring-[#1A2E5A]/15",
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
        "w-full rounded-lg border border-primary/20 bg-white px-3 py-2 text-[13px] leading-relaxed text-slate-800",
        "placeholder:text-slate-400 focus:border-[#1A2E5A]/50 focus:outline-none focus:ring-2 focus:ring-[#1A2E5A]/15",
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
        "h-10 w-44 rounded-lg border border-primary/20 bg-white px-3 text-[13px] font-medium text-slate-700",
        "focus:border-[#1A2E5A]/50 focus:outline-none focus:ring-2 focus:ring-[#1A2E5A]/15",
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
        "block text-[11px] font-semibold uppercase tracking-wider text-[#69839B]",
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
        "overflow-hidden rounded-[12px] border border-primary/20 bg-white shadow-sm",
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
        <h3 className="text-base font-bold tracking-tight text-slate-900">{title}</h3>
        {subtitle && <p className="mt-0.5 text-[12px] text-slate-500">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

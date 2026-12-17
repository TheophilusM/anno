"use client";

/*
 * Module: Select
 * Purpose: a dropdown that looks like the rest of the app.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * A native select takes the operating system's own menu, which is why the
 * year picker was dropping a grey Windows list into a page that has nothing
 * else grey in it. This draws its own list so the menu matches the control
 * that opened it, in both themes.
 *
 * Keyboard behaviour is the part worth getting right, because it is the part
 * people only notice when it is missing: arrows move, Home and End jump,
 * Enter picks, Escape closes and puts focus back on the button.
 *
 * The menu can be wider than the control that opened it, since an option's
 * label is often longer than the chosen one. Left-aligned that runs off the
 * screen for anything sitting near the right edge - the year picker in the
 * top bar being the obvious one - so it measures first and hangs off the
 * right instead when there is no room.
 */

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export type Option = { value: string; label: string; hint?: string };

export function Select({
  value,
  onChange,
  options,
  placeholder = "Choose",
  id,
  className,
  disabled,
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  placeholder?: string;
  id?: string;
  className?: string;
  disabled?: boolean;
  "aria-label"?: string;
}) {
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  /*
   * A list of three hundred currencies cannot be walked with arrow keys, so
   * past a dozen options the menu filters. Short lists are left alone: a
   * search box above four items is clutter.
   */
  const [query, setQuery] = useState("");
  const [flip, setFlip] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const listId = useId();

  const chosen = options.find((o) => o.value === value) ?? null;
  const filtering = options.length > 12;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) =>
      o.label.toLowerCase().includes(q) || (o.hint ?? "").toLowerCase().includes(q) || o.value.toLowerCase().includes(q),
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setCursor(Math.max(0, options.findIndex((o) => o.value === value)));

    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open, options, value]);

  function pick(v: string) {
    onChange(v);
    setOpen(false);
    button.current?.focus();
  }

  function keys(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      setOpen(false);
      button.current?.focus();
      return;
    }
    if (!open && (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      setOpen(true);
      return;
    }
    if (!open) return;
    // Typing in the filter must stay typing: space is a character there.
    const inFilter = (e.target as HTMLElement).tagName === "INPUT";
    if (inFilter && (e.key === " " || e.key === "Home" || e.key === "End")) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCursor((c) => (c + 1) % Math.max(1, shown.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCursor((c) => (c - 1 + shown.length) % Math.max(1, shown.length));
    } else if (e.key === "Home") {
      e.preventDefault();
      setCursor(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setCursor(shown.length - 1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const o = shown[cursor];
      if (o) pick(o.value);
    }
  }

  /*
   * Measured from where the menu would sit left-aligned, not from where it is
   * sitting now. Reading its current position instead means that once it has
   * flipped it measures as fitting, flips back, and overflows again on every
   * other open. The 8px is the breathing room a menu flush against the window
   * edge looks like it is missing.
   */
  useLayoutEffect(() => {
    if (!open) return;
    const el = menu.current;
    const anchor = box.current;
    if (!el || !anchor) return;
    const left = anchor.getBoundingClientRect().left;
    setFlip(left + el.offsetWidth > window.innerWidth - 8);
  }, [open]);

  return (
    <div ref={box} className={cn("relative", className)}>
      <button
        ref={button}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen(!open)}
        onKeyDown={keys}
        className={cn(
          "flex h-10 w-full items-center gap-2 rounded-lg border border-border bg-card px-3 text-[13px] font-medium text-foreground transition-colors",
          "hover:border-primary/40 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20",
          disabled && "cursor-not-allowed opacity-50",
        )}
      >
        <span className={cn("min-w-0 flex-1 truncate text-left", !chosen && "text-muted-foreground")}>
          {chosen?.label ?? placeholder}
        </span>
        <ChevronDown
          size={15}
          className={cn("shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
        />
      </button>

      {open && (
        <ul
          ref={menu}
          id={listId}
          role="listbox"
          tabIndex={-1}
          onKeyDown={keys}
          className={cn(
            "absolute z-50 mt-1.5 max-h-[280px] w-full min-w-[9rem] max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-border bg-popover p-1 shadow-xl yp-rise",
            flip ? "right-0" : "left-0",
          )}
        >
          {filtering && (
            <li role="presentation" className="sticky top-0 z-10 bg-popover p-1 pb-1.5">
              <input
                value={query}
                autoFocus
                onChange={(e) => {
                  setQuery(e.target.value);
                  setCursor(0);
                }}
                placeholder="Search"
                aria-label="Search the list"
                className="w-full rounded-lg border border-border bg-input-background px-2.5 py-1.5 text-[13px] outline-none focus:border-primary/40"
              />
            </li>
          )}
          {!shown.length && (
            <li role="presentation" className="px-3 py-2.5 text-[13px] text-muted-foreground">
              Nothing matches that.
            </li>
          )}
          {shown.map((o, i) => {
            const on = o.value === value;
            return (
              <li key={o.value} role="option" aria-selected={on}>
                <button
                  type="button"
                  onClick={() => pick(o.value)}
                  onMouseEnter={() => setCursor(i)}
                  className={cn(
                    "flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors",
                    i === cursor && "bg-primary/10",
                    on ? "font-semibold text-primary" : "text-foreground",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{o.label}</span>
                    {o.hint && (
                      <span className="mt-0.5 block text-[11.5px] leading-snug text-muted-foreground">
                        {o.hint}
                      </span>
                    )}
                  </span>
                  {on && <Check size={14} className="mt-0.5 shrink-0" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

"use client";

/*
 * Module: ConfirmProvider, useConfirm
 * Purpose: ask before something irreversible, in Anno's own dialog.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-17
 *
 * Deleting a plan already asked in a proper dialog; everything else still
 * used window.confirm, which the browser draws in its own chrome, ignores
 * the theme, and cannot say which plan it means in bold. This is the same
 * markup the delete dialog uses, behind a promise so a call site reads the
 * way the old one did.
 *
 * window.confirm blocks the thread and this does not, so every caller has
 * to await it. That is the only change at the call sites.
 */

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/primitives";

export type Ask = {
  title: string;
  body?: React.ReactNode;
  /** The affirmative button. Keep it a verb, not "OK". */
  action?: string;
  cancel?: string;
  danger?: boolean;
};

const Ctx = createContext<(ask: Ask) => Promise<boolean>>(async () => false);

export function useConfirm() {
  return useContext(Ctx);
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [ask, setAsk] = useState<Ask | null>(null);
  const settle = useRef<((ok: boolean) => void) | null>(null);

  const confirm = useCallback((next: Ask) => {
    setAsk(next);
    return new Promise<boolean>((resolve) => {
      // A second ask while one is open would strand the first caller.
      settle.current?.(false);
      settle.current = resolve;
    });
  }, []);

  const answer = useCallback((ok: boolean) => {
    settle.current?.(ok);
    settle.current = null;
    setAsk(null);
  }, []);

  useEffect(() => {
    if (!ask) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") answer(false);
      if (e.key === "Enter") answer(true);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [ask, answer]);

  return (
    <Ctx.Provider value={confirm}>
      {children}
      {ask && (
        <div
          role="dialog" aria-label={ask.title} data-modal-open
          className="fixed inset-0 z-50 grid place-items-center bg-[#0b0e14]/60 p-5 backdrop-blur-sm"
          onMouseDown={(e) => e.target === e.currentTarget && answer(false)}
        >
          <div className="yp-rise w-full max-w-[400px] rounded-[14px] border border-primary/20 bg-card p-6 shadow-2xl">
            <h2 className="text-[16px] font-bold tracking-tight text-foreground">{ask.title}</h2>
            {ask.body && (
              <div className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{ask.body}</div>
            )}
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => answer(false)}>{ask.cancel ?? "Cancel"}</Button>
              <Button autoFocus variant={ask.danger ? "danger" : "primary"} onClick={() => answer(true)}>
                {ask.action ?? "Confirm"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  );
}

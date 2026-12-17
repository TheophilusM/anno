"use client";

/*
 * Module: Providers
 * Purpose: wrap the app in state, and decide whether to show the gate.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { PlanProvider, usePlan } from "@/lib/plan-store";
import { AnnoMark } from "@/components/AnnoMark";
import { SignInGate } from "@/components/SignInGate";
import { AppShell } from "@/components/layout/AppShell";
import { ConfirmProvider } from "@/components/ui/ConfirmDialog";

function Booting() {
  return (
    <div className="grid min-h-screen place-items-center bg-primary">
      <div className="flex flex-col items-center gap-3 text-white/70">
        <span className="yp-pulse text-white/80"><AnnoMark size={46} plate={false} /></span>
        <span className="text-[13px] font-medium">Opening your year</span>
      </div>
    </div>
  );
}

/* Pages anybody may read without signing in. Asking somebody to hand over
 * Google access to find out what happens to their data is backwards. */
/* Both are linked from the sign-in gate itself, so gating them is a dead end. */
const OPEN = ["/faq", "/privacy"];

function Gate({ children }: { children: React.ReactNode }) {
  const { status } = usePlan();
  const path = usePathname();
  const router = useRouter();
  const previous = useRef(status);
  useEffect(() => {
    // Never reopen a previous account's item or settings after switching planners.
    if (previous.current === "ready" && status === "signed-out") router.replace("/");
    previous.current = status;
  }, [router, status]);
  if (OPEN.includes(path)) return <>{children}</>;
  if (status === "booting") return <Booting />;
  if (status === "signed-out") return <SignInGate />;
  return <AppShell>{children}</AppShell>;
}

export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* offline support is a bonus, not a reason to break the page */
    });
  }, []);

  return (
    <PlanProvider>
      <ConfirmProvider>
        <Gate>{children}</Gate>
      </ConfirmProvider>
    </PlanProvider>
  );
}

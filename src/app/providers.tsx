"use client";

/*
 * Module: Providers
 * Purpose: wrap the app in state, and decide whether to show the gate.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */

import { useEffect } from "react";
import { CalendarDays } from "lucide-react";
import { PlanProvider, usePlan } from "@/lib/plan-store";
import { SignInGate } from "@/components/SignInGate";
import { AppShell } from "@/components/layout/AppShell";

function Booting() {
  return (
    <div className="grid min-h-screen place-items-center bg-[#1A2E5A]">
      <div className="flex flex-col items-center gap-3 text-white/70">
        <div className="yp-pulse grid h-11 w-11 place-items-center rounded-xl bg-white/10">
          <CalendarDays size={22} />
        </div>
        <span className="text-[13px] font-medium">Opening your year</span>
      </div>
    </div>
  );
}

function Gate({ children }: { children: React.ReactNode }) {
  const { status } = usePlan();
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
      <Gate>{children}</Gate>
    </PlanProvider>
  );
}

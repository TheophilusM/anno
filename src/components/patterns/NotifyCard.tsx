"use client";

/*
 * Module: NotifyCard
 * Purpose: turn on device reminders, and say what they can and cannot reach.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */

import { useEffect, useState } from "react";
import { Bell, BellOff, BellRing, CalendarClock } from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import { dueNow, notifyState, tell, turnOff, turnOn } from "@/lib/notify";
import { Button, Card, CardHead } from "@/components/ui/primitives";

/** Raises today's reminders while the app is open. Renders nothing. */
export function Reminders() {
  const { plan, status } = usePlan();

  useEffect(() => {
    if (status !== "ready") return;
    // A suspended tab may have missed the scheduled minute.
    const run = () => { void tell(plan.items).catch(() => undefined); };
    run();
    const timer = setInterval(run, 60_000);
    window.addEventListener("focus", run);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", run);
    };
  }, [plan.items, status]);

  return null;
}

export function NotifyCard() {
  const { plan } = usePlan();
  const [state, setState] = useState<ReturnType<typeof notifyState>>("off");
  const [message, setMessage] = useState("");

  useEffect(() => setState(notifyState()), []);

  async function check() {
    try {
      await tell(plan.items);
      const due = dueNow(plan.items);
      setMessage(due.length ? due.map((i) => i.title).join(", ") : "No reminders due right now.");
    } catch {
      setMessage("This browser could not show a notification. Check your notification settings.");
    }
  }

  return (
    <Card>
      <CardHead
        title="Reminders"
        subtitle="On this device, and on your phone"
        right={
          state === "on" ? (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-success/30 bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success">
              <BellRing size={12} /> On
            </span>
          ) : undefined
        }
      />
      <div className="px-5 py-5">
        <div className="flex items-start gap-3">
          <CalendarClock size={16} className="mt-0.5 shrink-0 text-primary" />
          <p className="text-[13px] leading-[1.7] text-muted-foreground">
            For alerts when Anno is closed, add the plan to your calendar and enable
            notifications there. Update the calendar event after changing a reminder.
          </p>
        </div>

        <div className="mt-4 flex items-start gap-3">
          <Bell size={16} className="mt-0.5 shrink-0 text-primary" />
          <p className="text-[13px] leading-[1.7] text-muted-foreground">
            While Anno is open it checks reminders in the selected year. If your tab was
            asleep, you can still get the alert later that day. Completed plans stay quiet.
          </p>
        </div>

        {state === "blocked" ? (
          <p className="mt-5 rounded-lg bg-accent/10 px-3 py-2.5 text-[12.5px] leading-relaxed text-accent">
            This browser is blocking notifications for the site. Turn them back on in the
            browser&apos;s own site settings; a page cannot ask twice once it has been refused.
          </p>
        ) : state === "unavailable" ? (
          <p className="mt-5 text-[12.5px] leading-relaxed text-muted-foreground">
            This browser has no notification support. The calendar reminders above still work.
          </p>
        ) : state === "on" ? (
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Button
              onClick={() => {
                turnOff();
                setState(notifyState());
              }}
            >
              <BellOff size={15} /> Turn them off
            </Button>
            <Button
              variant="outline"
              onClick={() => void check()}
            >
              Check reminders
            </Button>
            {message && <p role="status" className="text-[12.5px] text-muted-foreground">{message}</p>}
          </div>
        ) : (
          <Button
            variant="primary"
            className="mt-5"
            onClick={async () => {
              if (await turnOn()) await check();
              setState(notifyState());
            }}
          >
            <Bell size={15} /> Turn on device reminders
          </Button>
        )}
      </div>
    </Card>
  );
}

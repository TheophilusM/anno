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
    const run = () => tell(plan.items);
    run();
    // Half an hour is often enough to catch a day rolling over on a machine
    // left open, and rare enough not to matter.
    const timer = setInterval(run, 30 * 60 * 1000);
    return () => clearInterval(timer);
  }, [plan.items, status]);

  return null;
}

export function NotifyCard() {
  const { plan } = usePlan();
  const [state, setState] = useState<ReturnType<typeof notifyState>>("off");

  useEffect(() => setState(notifyState()), []);

  const coming = dueNow(plan.items).length;

  return (
    <Card>
      <CardHead
        title="Reminders"
        subtitle="On this device, and on your phone"
        right={
          state === "on" ? (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
              <BellRing size={12} /> On
            </span>
          ) : undefined
        }
      />
      <div className="px-5 py-5">
        <div className="flex items-start gap-3">
          <CalendarClock size={16} className="mt-0.5 shrink-0 text-primary" />
          <p className="text-[13px] leading-[1.7] text-muted-foreground">
            The reminder you set on an item travels with it into Google Calendar, and Google
            alerts your phone. That is the one that reaches you with the screen off, and it
            works because it is not this app doing it - it is an app you already have
            installed and already let interrupt you.
          </p>
        </div>

        <div className="mt-4 flex items-start gap-3">
          <Bell size={16} className="mt-0.5 shrink-0 text-primary" />
          <p className="text-[13px] leading-[1.7] text-muted-foreground">
            Below that, Anno can raise its own notification for what is due today while it is
            open or installed. What it cannot do is reach you when it is closed. That needs a
            server holding a push subscription, and Anno does not have one - which is the same
            decision that keeps your data out of anyone else&apos;s hands.
          </p>
        </div>

        {state === "blocked" ? (
          <p className="mt-5 rounded-lg bg-amber-50 px-3 py-2.5 text-[12.5px] leading-relaxed text-amber-800">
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
              onClick={() => {
                const n = tell(plan.items);
                if (n === 0) new Notification("Nothing due", { body: "Today is clear." });
              }}
            >
              Show me now
            </Button>
            <span className="text-[12.5px] text-muted-foreground">
              {coming} in the next week
            </span>
          </div>
        ) : (
          <Button
            variant="primary"
            className="mt-5"
            onClick={async () => {
              await turnOn();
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

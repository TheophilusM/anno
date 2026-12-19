"use client";

/*
 * Module: calendar-sync
 * Purpose: writing plans out to Google Calendar, and taking events back in.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-19
 *
 * Lifted out of plan-store whole. It owns the two pieces of state that only
 * it ever set - whether a calendar call is in flight, and the one line of
 * feedback it shows - so the store no longer carries them.
 *
 * The mapping from a calendar event to a plan is a plain function below,
 * because that is where the decisions are: an event with a time becomes an
 * appointment, one without takes the category its kind implies. The rest of
 * this file is network calls and the messages they produce.
 */

import { useCallback, useState } from "react";
import * as calendar from "./calendar";
import { KIND_CATEGORY, newId, type Item } from "./types";

type Mutate = (fn: (items: Item[]) => Item[]) => void;

const reason = (e: unknown, fallback = "Could not reach Calendar.") =>
  e instanceof Error ? e.message : fallback;

/**
 * Turns picked calendar events into plans. An event with a time is an
 * appointment whatever kind it was matched to; one without follows its kind.
 */
export function plansFromEvents(picked: calendar.Candidate[], now: string): Item[] {
  return picked.map((c) => ({
    id: newId(),
    kind: c.kind,
    title: c.title,
    date: c.date,
    end: c.end,
    where: c.where,
    time: c.time,
    minutes: c.minutes,
    category: c.time ? ("appointment" as const) : KIND_CATEGORY[c.kind],
    weight: "normal" as const,
    budget: 0,
    spent: 0,
    people: [],
    note: c.note,
    checklist: [],
    links: [],
    remind: "none",
    sourceCalendarId: c.calendarId,
    sourceEventId: c.eventId,
    createdAt: now,
    updatedAt: now,
  }));
}

export function useCalendarSync(mutate: Mutate, items: Item[]) {
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [calendarNote, setCalendarNote] = useState<string | null>(null);

  const adoptFromCalendar = useCallback(
    (picked: calendar.Candidate[]) => {
      const made = plansFromEvents(picked, new Date().toISOString());
      mutate((existing) => [...existing, ...made]);
      return picked.length;
    },
    [mutate],
  );

  const pushToCalendar = useCallback(
    async (itemId: string) => {
      const item = items.find((i) => i.id === itemId);
      if (!item) return;
      if (!item.date) {
        setCalendarNote("Give this plan a date before putting it on a calendar.");
        return;
      }
      setCalendarBusy(true);
      setCalendarNote(null);
      try {
        const eventId = await calendar.pushItem(item);
        mutate((list) => list.map((i) => (i.id === itemId ? { ...i, calendarEventId: eventId } : i)));
        setCalendarNote(`${item.title} is in your Anno calendar.`);
      } catch (e) {
        setCalendarNote(reason(e));
      } finally {
        setCalendarBusy(false);
      }
    },
    [mutate, items],
  );

  const syncYearToCalendar = useCallback(async () => {
    setCalendarBusy(true);
    setCalendarNote(null);
    try {
      const written = await calendar.pushYear(items.filter(calendar.canSync), (done, total, saved) => {
        setCalendarNote(`Writing ${done} of ${total}`);
        mutate((list) =>
          list.map((i) => (i.id === saved.id ? { ...i, calendarEventId: saved.eventId } : i)),
        );
      });
      setCalendarNote(
        `${written.length} item${written.length === 1 ? "" : "s"} written to your Anno calendar.`,
      );
    } catch (e) {
      setCalendarNote(reason(e));
    } finally {
      setCalendarBusy(false);
    }
  }, [mutate, items]);

  return {
    calendarBusy,
    calendarNote,
    clearCalendarNote: useCallback(() => setCalendarNote(null), []),
    adoptFromCalendar,
    pushToCalendar,
    syncYearToCalendar,
  };
}

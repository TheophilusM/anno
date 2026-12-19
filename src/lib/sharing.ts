"use client";

/*
 * Module: sharing
 * Purpose: who can see this year, and which plans they see.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-19
 *
 * Lifted out of plan-store whole, with the four pieces of state only it ever
 * set: the people with access, what has been shared with you, whether a call
 * is in flight and the line of feedback.
 *
 * Sharing rides on a calendar rather than on Drive, because drive.file cannot
 * see a file it did not create. That is why a plan needs a date before it can
 * be shared, and why nearly every failure here reads as a Calendar problem.
 */

import { useCallback, useState } from "react";
import * as share from "./share";
import { destinationCosts, type AskAmounts } from "./currency";
import type { Item, YearPlan } from "./types";
import type { YearFile } from "./year-storage";

type Mutate = (fn: (items: Item[]) => Item[]) => void;

const reason = (e: unknown, fallback = "Could not reach Calendar.") =>
  e instanceof Error ? e.message : fallback;

export function useSharing({
  mode,
  year,
  plan,
  mutate,
  addItem,
  askAmounts,
  currentFile,
}: {
  mode: string;
  year: number;
  plan: YearPlan;
  mutate: Mutate;
  addItem: (draft: Omit<Item, "id" | "createdAt" | "updatedAt">) => void;
  askAmounts: AskAmounts;
  currentFile: () => YearFile | null;
}) {
  const [people, setPeople] = useState<share.Person[]>([]);
  const [sharedWithMe, setSharedWithMe] = useState<share.SharedIn[]>([]);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  const loadSharing = useCallback(async () => {
    if (mode !== "drive") return false;
    setShareBusy(true);
    setShareNote(null);
    try {
      const [who, theirs] = await Promise.all([share.listPeople(), share.readSharedWithMe(year)]);
      setPeople(who);
      setSharedWithMe(share.hydrateShared(theirs, year));
      return true;
    } catch (e) {
      setShareNote(reason(e));
      return false;
    } finally {
      setShareBusy(false);
    }
  }, [mode, year]);

  const addPerson = useCallback(async (email: string, reviewed: share.Invitation) => {
    setShareBusy(true);
    setShareNote(null);
    try {
      const made = await share.addPerson(email, reviewed);
      setPeople((p) => [...p.filter((x) => x.email !== made.email), made]);
      setShareNote(`${made.email} can now see the shared calendar.`);
      return true;
    } catch (e) {
      setShareNote(reason(e, "Could not add them."));
      return false;
    } finally {
      setShareBusy(false);
    }
  }, []);

  const removePerson = useCallback(async (ruleId: string) => {
    setShareBusy(true);
    setShareNote(null);
    try {
      await share.removePerson(ruleId);
      setPeople((p) => p.filter((x) => x.ruleId !== ruleId));
      setShareNote("Access removed. Copies already made stay with them.");
    } catch (e) {
      setShareNote(reason(e, "Could not remove them."));
    } finally {
      setShareBusy(false);
    }
  }, []);

  const setShared = useCallback(
    async (ids: string[], shared: boolean, hides: ("money" | "note")[] = []) => {
      // Sharing rides on a calendar, and a calendar needs a day.
      if (shared && plan.items.some((i) => ids.includes(i.id) && !i.date)) {
        setShareNote("A plan with no date cannot be shared, because sharing works through a calendar. Give it a date first.");
        return;
      }
      setShareBusy(true);
      setShareNote(null);
      try {
        const picked = plan.items.filter((i) => ids.includes(i.id));
        // Only worth a listing when something actually lost its event id.
        const orphans = shared && picked.some((i) => !i.sharedEventId);
        const index = orphans ? await share.sharedIndex() : null;
        for (const raw of picked) {
          if (shared) {
            const resolved = index ? index.get(raw.id) ?? null : null;
            const eventId = await share.shareItem({ ...raw, shareHides: hides }, year, resolved, plan.currency);
            mutate((items) => items.map((i) =>
              i.id === raw.id ? { ...i, sharedEventId: eventId, shareHides: hides } : i,
            ));
          } else {
            await share.unshareItem(raw);
            mutate((items) => items.map((i) =>
              i.id === raw.id ? { ...i, sharedEventId: undefined } : i,
            ));
          }
        }
        const count = `${picked.length} item${picked.length === 1 ? "" : "s"}`;
        setShareNote(shared
          ? count + " shared." + (people.length ? "" : " Add someone to give them access.")
          : count + " removed from the shared calendar. Existing copies are unaffected.");
      } catch (e) {
        setShareNote(reason(e));
      } finally {
        setShareBusy(false);
      }
    },
    [mutate, plan.items, year, people.length, plan.currency],
  );

  const copyShared = useCallback(
    async (incoming: share.SharedIn) => {
      setShareNote(null);
      try {
        const copy = await destinationCosts(share.asMyOwn(incoming), incoming.currency ?? "", plan.currency ?? "USD", year, askAmounts);
        if (!copy) return;
        if (currentFile()?.plan !== plan) throw new Error("The year changed. Check it before copying this plan.");
        addItem(copy);
        setShareNote(`${incoming.item.title} is now yours as well, and theirs is untouched.`);
      } catch (e) {
        setShareNote(reason(e, "Could not copy this plan."));
      }
    },
    [addItem, askAmounts, currentFile, plan, year],
  );

  const forgetSharing = useCallback(() => {
    setPeople([]);
    setSharedWithMe([]);
    setShareNote(null);
  }, []);

  return {
    people,
    sharedWithMe,
    shareBusy,
    shareNote,
    loadSharing,
    addPerson,
    removePerson,
    setShared,
    copyShared,
    forgetSharing,
  };
}

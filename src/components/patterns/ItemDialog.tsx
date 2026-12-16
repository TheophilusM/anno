"use client";

/*
 * Module: ItemDialog
 * Purpose: add something to the year, or change what is already there.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * One form for both, because an edit that looks different from an add teaches
 * people the app twice.
 */

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import {
  CATEGORIES,
  CATEGORY_KEYS,
  KINDS,
  KIND_CATEGORY,
  KIND_KEYS,
  WEIGHTS,
  WEIGHT_KEYS,
  type Category,
  type Item,
  type Kind,
  type Weight,
} from "@/lib/types";
import { KIND_COLOR } from "@/lib/colors";
import { usePlan } from "@/lib/plan-store";
import { cn } from "@/lib/utils";
import { Button, Input, Label, Select, Textarea } from "@/components/ui/primitives";

const REMINDERS = [
  "none",
  "1 week before",
  "2 weeks before",
  "1 month before",
  "3 months before",
  "On the day",
];

type Draft = {
  kind: Kind;
  time: string;
  minutes: string;
  category: Category;
  weight: Weight;
  title: string;
  date: string;
  end: string;
  where: string;
  budget: string;
  spent: string;
  people: string;
  note: string;
  remind: string;
};

function toDraft(item: Item | null, year: number): Draft {
  if (!item) {
    return {
      kind: "celebration",
      time: "",
      minutes: "",
      category: "event",
      weight: "normal",
      title: "",
      date: `${year}-01-01`,
      end: "",
      where: "",
      budget: "",
      spent: "",
      people: "",
      note: "",
      remind: "1 month before",
    };
  }
  return {
    kind: item.kind,
    time: item.time ?? "",
    minutes: item.minutes ? String(item.minutes) : "",
    category: item.category,
    weight: item.weight,
    title: item.title,
    date: item.date,
    end: item.end ?? "",
    where: item.where ?? "",
    budget: item.budget ? String(item.budget) : "",
    spent: item.spent ? String(item.spent) : "",
    people: item.people.join(", "),
    note: item.note,
    remind: item.remind,
  };
}

export function ItemDialog({
  open,
  editing,
  onClose,
}: {
  open: boolean;
  editing: Item | null;
  onClose: () => void;
}) {
  const { year, addItem, patchItem } = usePlan();
  const [draft, setDraft] = useState<Draft>(() => toDraft(editing, year));

  useEffect(() => {
    if (open) setDraft(toDraft(editing, year));
  }, [open, editing, year]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) =>
    setDraft((d) => ({ ...d, [k]: v }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.title.trim()) return;
    const shared = {
      kind: draft.kind,
      time: draft.time || null,
      minutes: draft.time ? Number(draft.minutes) || 60 : null,
      category: draft.category,
      weight: draft.weight,
      title: draft.title.trim(),
      date: draft.date,
      end: draft.end || null,
      where: draft.where.trim() || null,
      budget: Number(draft.budget) || 0,
      spent: Number(draft.spent) || 0,
      people: draft.people
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      note: draft.note.trim(),
      remind: draft.remind,
    };
    if (editing) patchItem(editing.id, shared);
    else addItem({ ...shared, checklist: [], links: [] });
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-sm sm:items-center sm:p-5"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        onSubmit={submit}
        className="yp-rise max-h-[92vh] w-full max-w-[560px] overflow-y-auto rounded-t-[16px] border border-primary/20 bg-white shadow-2xl sm:rounded-[14px]"
      >
        <div className="sticky top-0 flex items-center justify-between border-b border-primary/10 bg-white px-5 py-4">
          <h2 className="text-[15px] font-bold tracking-tight text-slate-900">
            {editing ? "Edit this" : `Add to ${year}`}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X size={17} />
          </button>
        </div>

        <div className="space-y-4 px-5 py-5">
          <div className="space-y-2">
            <Label>What kind of thing is it</Label>
            <div className="grid grid-cols-3 gap-2">
              {KIND_KEYS.map((k) => {
                const on = draft.kind === k;
                const hex = KIND_COLOR[k]!;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() =>
                      setDraft((d) => ({
                        ...d,
                        kind: k,
                        category: d.category === KIND_CATEGORY[d.kind] ? KIND_CATEGORY[k] : d.category,
                      }))
                    }
                    className={cn(
                      "flex flex-col items-center gap-1.5 rounded-lg border px-2 py-2.5 text-[12px] font-semibold transition-all",
                      on ? "text-slate-900" : "border-primary/15 bg-white text-slate-500 hover:bg-slate-50",
                    )}
                    style={on ? { borderColor: hex, backgroundColor: `${hex}0F` } : undefined}
                  >
                    <span className="text-[16px] leading-none">{KINDS[k].emoji}</span>
                    {KINDS[k].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="f-title">Title</Label>
            <Input
              id="f-title"
              autoFocus
              value={draft.title}
              onChange={(e) => set("title", e.target.value)}
              placeholder={draft.kind === "trip" ? "Cape Town, family week" : "Tendai's eighth birthday"}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="f-date">Date</Label>
              <Input id="f-date" type="date" value={draft.date} onChange={(e) => set("date", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-end">Ends, if it runs</Label>
              <Input id="f-end" type="date" value={draft.end} onChange={(e) => set("end", e.target.value)} />
            </div>
          </div>

          {draft.category === "appointment" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="f-time">Time</Label>
                <Input
                  id="f-time"
                  type="time"
                  value={draft.time}
                  onChange={(e) => set("time", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="f-minutes">How long, in minutes</Label>
                <Input
                  id="f-minutes"
                  type="number"
                  inputMode="numeric"
                  placeholder="60"
                  value={draft.minutes}
                  onChange={(e) => set("minutes", e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="f-category">Category</Label>
              <Select
                id="f-category"
                className="w-full"
                value={draft.category}
                onChange={(e) => set("category", e.target.value as Category)}
              >
                {CATEGORY_KEYS.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORIES[c].label}
                  </option>
                ))}
              </Select>
              <p className="text-[11.5px] leading-snug text-slate-400">
                {CATEGORIES[draft.category].hint}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-weight">How big</Label>
              <Select
                id="f-weight"
                className="w-full"
                value={draft.weight}
                onChange={(e) => set("weight", e.target.value as Weight)}
              >
                {WEIGHT_KEYS.map((w) => (
                  <option key={w} value={w}>
                    {WEIGHTS[w].label}
                  </option>
                ))}
              </Select>
              <p className="text-[11.5px] leading-snug text-slate-400">
                {WEIGHTS[draft.weight].hint}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="f-where">Where</Label>
              <Input id="f-where" value={draft.where} onChange={(e) => set("where", e.target.value)} placeholder="Optional" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-budget">Budget</Label>
              <Input
                id="f-budget"
                type="number"
                inputMode="decimal"
                value={draft.budget}
                onChange={(e) => set("budget", e.target.value)}
                placeholder="0"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="f-people">Who is in it</Label>
              <Input
                id="f-people"
                value={draft.people}
                onChange={(e) => set("people", e.target.value)}
                placeholder="Comma separated"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-remind">Remind me</Label>
              <Select
                id="f-remind"
                className="w-full"
                value={draft.remind}
                onChange={(e) => set("remind", e.target.value)}
              >
                {REMINDERS.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="f-note">Notes</Label>
            <Textarea
              id="f-note"
              rows={3}
              value={draft.note}
              onChange={(e) => set("note", e.target.value)}
              placeholder="Why it matters, and what you have decided so far"
            />
          </div>
        </div>

        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-primary/10 bg-white px-5 py-4">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={!draft.title.trim()}>
            {editing ? "Save changes" : "Add it"}
          </Button>
        </div>
      </form>
    </div>
  );
}

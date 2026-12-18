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

import { useEffect, useRef, useState } from "react";
import { formatISO } from "date-fns";
import { ChevronDown, X } from "lucide-react";
import {
  CATEGORIES,
  CATEGORY_KEYS,
  KINDS,
  newId,
  KIND_CATEGORY,
  KIND_KEYS,
  WEIGHTS,
  WEIGHT_KEYS,
  type Category,
  type Item,
  type Kind,
  type Weight,
} from "@/lib/types";
import { currencySymbol, money } from "@/lib/format";
import { usePlan } from "@/lib/plan-store";
import { Button, Input, Label, Textarea } from "@/components/ui/primitives";
import { Select } from "@/components/ui/Select";
import { REPEATS, REPEAT_KEYS, type Repeat } from "@/lib/repeat";
import { templates, preparation, type Template } from "@/lib/templates";
import { ConflictNotes } from "./ConflictNotes";
import { REMINDERS } from "@/lib/reminders";

type Draft = {
  kind: Kind;
  repeat: Repeat;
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

function toDraft(item: Item | null, year: number, initialDate?: string): Draft {
  if (!item) {
    const today = new Date();
    return {
      kind: "celebration",
      repeat: "none",
      time: "",
      minutes: "",
      category: "event",
      weight: "normal",
      title: "",
      date: initialDate ?? (today.getFullYear() === year ? formatISO(today, { representation: "date" }) : `${year}-01-01`),
      end: "",
      where: "",
      budget: "",
      spent: "",
      people: "",
      note: "",
      remind: "4 weeks before",
    };
  }
  return {
    kind: item.kind,
    repeat: (item.repeat ?? "none") as Repeat,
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

/*
 * A new plan that starts from an old one. Everything the form holds comes
 * across, but what the original actually did does not: money already spent,
 * and tasks already ticked, belong to the plan that did them.
 */
function seeded(editing: Item | null, basedOn: Item | null | undefined, year: number, initialDate?: string): Draft {
  const base = toDraft(editing ?? basedOn ?? null, year, initialDate);
  return editing ? base : { ...base, spent: "" };
}

export function ItemDialog({
  open,
  editing,
  basedOn,
  initialDate,
  onSaved,
  onClose,
}: {
  open: boolean;
  editing: Item | null;
  /** Fill the form from this plan, but save a new one. */
  basedOn?: Item | null;
  initialDate?: string;
  /** The second argument is set only when a new plan was created. */
  onSaved?: (date: string, created?: Item) => void;
  onClose: () => void;
}) {
  const { year, addItemForDate, patchItem, patchSeries } = usePlan();
  const [draft, setDraft] = useState<Draft>(() => seeded(editing, basedOn, year, initialDate));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [template, setTemplate] = useState<Template | null>(null);
  const [tasks, setTasks] = useState<Template["tasks"]>([]);
  const [estimates, setEstimates] = useState<string[]>([]);
  const [applyLater, setApplyLater] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!open || !el) return;
    setDraft(seeded(editing, basedOn, year, initialDate));
    setApplyLater(false);
    setTemplate(null);
    setTasks([]);
    setEstimates([]);
    setError("");
    el.showModal();
    el.querySelector<HTMLInputElement>("#f-title")?.focus();
    return () => el.close();
  }, [open, editing, basedOn, year, initialDate]);

  if (!open) return null;

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) =>
    setDraft((d) => ({ ...d, [k]: v }));

  const noDate = !draft.date;
  /*
   * Unticking Someday has to put a day back, and it should be the day a fresh
   * plan would have started on rather than whatever the browser defaults to.
   */
  const firstDay = initialDate || (new Date().getFullYear() === year
    ? formatISO(new Date(), { representation: "date" })
    : `${year}-01-01`);

  /*
   * A copy brings the steps but not their deadlines: those were measured
   * against the original's date, and this plan is usually on another one.
   * Choosing a template instead means the template wins.
   */
  const copied = !editing && basedOn
    ? basedOn.checklist.map((t) => ({ id: t.id, text: t.text, done: false, due: null }))
    : null;
  const checklist = editing?.checklist ?? (tasks.length ? preparation(tasks, draft.date) : copied ?? preparation(tasks, draft.date));
  const estimate = estimates.reduce((sum, value) => sum + Math.round(Number(value) * 100), 0) / 100;
  const breakdown = template?.costs.flatMap((name, index) => Number(estimates[index]) > 0
    ? [{ label: name, amount: Number(estimates[index]) }] : [])
    ?? (!editing && basedOn ? (basedOn.estimates ?? []).map((e) => ({ label: e.label, amount: e.amount })) : []);
  const recurring = editing?.repeat && editing.repeat !== "none";
  const cadenceChanged = recurring && draft.repeat !== editing.repeat;
  const expenses = (editing?.expenses ?? []).reduce((sum, x) => sum + Math.round(x.amount * 100), 0) / 100;
  const reminders = REMINDERS.includes(draft.remind) ? REMINDERS : [...REMINDERS, draft.remind];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving || !draft.title.trim()) return;
    if (noDate && (editing?.sharedEventId || editing?.calendarEventId || editing?.seriesId || recurring)) {
      return setError("Calendar plans and existing series need a date.");
    }
    if (noDate && draft.repeat !== "none") {
      return setError("A plan with no date cannot repeat. Give it a date, or set repeating to none.");
    }
    if (editing?.repeat === "monthly" && draft.date && draft.date.slice(0, 7) !== editing.date.slice(0, 7)) {
      return setError("Choose a date in the same month for this monthly plan.");
    }
    if (Number(draft.spent) < expenses) {
      return setError(`The expenses already add up to ${money(expenses)}. Edit the expenses first.`);
    }
    const shared = {
      kind: draft.kind,
      repeat: draft.repeat,
      time: draft.time || null,
      minutes: draft.time ? Number(draft.minutes) || 60 : null,
      category: draft.category,
      weight: draft.weight,
      title: draft.title.trim(),
      date: draft.date,
      end: noDate ? null : draft.end || null,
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
    setSaving(true);
    setError("");
    try {
      let created: Item | undefined;
      if (!editing) created = await addItemForDate({
        ...shared, estimates: breakdown.map((row) => ({ ...row, id: newId("e") })),
        checklist: checklist.map((t) => ({ ...t, id: newId("c") })), links: [],
      });
      else if (cadenceChanged || applyLater) await patchSeries(editing.id, shared);
      else await patchItem(editing.id, shared);
      onSaved?.(draft.date, created);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this plan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      data-modal-open
      aria-labelledby="plan-dialog-title"
      className="fixed inset-0 mx-auto mt-auto mb-0 max-h-[94dvh] w-full max-w-[540px] overflow-visible rounded-t-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm sm:my-auto sm:rounded-2xl"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) onClose();
      }}
      onMouseDown={(e) => !saving && e.target === e.currentTarget && onClose()}
    >
      <form
        onSubmit={submit}
        className="yp-rise flex max-h-[92dvh] flex-col"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <h2 id="plan-dialog-title" className="text-base font-bold tracking-tight">
            {editing ? "Edit plan" : `Add to ${year}`}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
            className="rounded-lg p-1.5 text-muted-foreground/75 hover:bg-muted hover:text-foreground/85"
          >
            <X size={17} />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-4 py-5 sm:px-5">
          {!editing && (
            <Select aria-label="Plan template" className="w-full" value={template?.label ?? ""}
              options={[{ value: "", label: "Start without a template" }, ...templates.map((t) => ({ value: t.label, label: t.label }))]}
              onChange={(label) => {
                const picked = templates.find((t) => t.label === label) ?? null;
                setTemplate(picked);
                setTasks(picked?.tasks ?? []);
                setEstimates(picked?.costs.map(() => "") ?? []);
                setDraft((d) => ({
                  ...d, title: !d.title || d.title === template?.label ? label : d.title,
                  kind: picked?.kind ?? "celebration", category: picked?.category ?? "event",
                  budget: estimate > 0 && Number(d.budget) === estimate ? "" : d.budget,
                }));
              }} />
          )}
          <div className="space-y-1.5">
            <Label htmlFor="f-title">Title</Label>
            <Input
              id="f-title"
              required
              value={draft.title}
              onChange={(e) => set("title", e.target.value)}
              placeholder={draft.kind === "trip" ? "Cape Town, family week" : "Tendai's eighth birthday"}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <Label htmlFor="f-date">Date</Label>
                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-muted-foreground hover:text-primary">
                  <input
                    type="checkbox"
                    aria-label="Someday, no date yet"
                    className="size-3.5 cursor-pointer accent-primary"
                    checked={noDate}
                    onChange={(e) => set("date", e.target.checked ? "" : firstDay)}
                  />
                  Someday
                </label>
              </div>
              <Input
                id="f-date"
                required={!noDate}
                disabled={noDate}
                type="date"
                className="min-w-0 px-2 disabled:opacity-50"
                value={draft.date}
                placeholder="No date yet"
                onChange={(e) => set("date", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-kind">Kind</Label>
              <Select
                id="f-kind"
                value={draft.kind}
                onChange={(v) => {
                  const kind = v as Kind;
                  setDraft((d) => ({
                    ...d, kind,
                    category: d.category === KIND_CATEGORY[d.kind] ? KIND_CATEGORY[kind] : d.category,
                  }));
                }}
                options={KIND_KEYS.map((k) => ({ value: k, label: KINDS[k].label }))}
              />
            </div>
          </div>

          {recurring && (
            <div className="space-y-1.5">
              <Label htmlFor="f-scope">Apply changes to</Label>
              <Select
                id="f-scope"
                value={cadenceChanged || applyLater ? "future" : "this"}
                disabled={!!cadenceChanged}
                onChange={(value) => setApplyLater(value === "future")}
                options={[
                  { value: "this", label: "Only this one" },
                  { value: "future", label: "This and later occurrences" },
                ]}
              />
              {cadenceChanged && (
                <p className="text-xs text-muted-foreground">
                  Future copies with edits, spending or links stay as separate plans. Other future copies will be removed.
                </p>
              )}
            </div>
          )}

          {template && (
            <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-3">
              <div className="flex justify-between gap-2 text-xs font-semibold">
                <span>Preparation</span>{!noDate && <span>Days before</span>}
              </div>
              {tasks.map(([text, days], i) => (
                <div key={i} className="flex items-center gap-2">
                  <Input aria-label={"Preparation task " + (i + 1)} value={text} placeholder="Clear to omit"
                    onChange={(e) => setTasks(tasks.map((t, j) => i === j ? [e.target.value, days] : t))} />
                  {!noDate && <Input type="number" aria-label={"Days before task " + (i + 1)} value={days} min={0} max={3650} className="w-20 shrink-0"
                    onChange={(e) => setTasks(tasks.map((t, j) => i === j ? [text, Number(e.target.value)] : t))} />}
                </div>
              ))}
              <p className="text-xs text-muted-foreground">Clear a task to skip it. {noDate ? "Tasks will have no deadline." : "Deadlines follow the start date until you save."}</p>
              <p className="text-xs font-semibold">Estimated costs</p>
              {template.costs.map((name, i) => (
                <label key={name} className="flex items-center justify-between gap-2 text-[13px]">{name} ({currencySymbol().trim()})
                  <Input type="number" step="0.01" min={0} placeholder="0" className="w-28 shrink-0" value={estimates[i]}
                    onChange={(e) => {
                      const values = estimates.map((v, j) => j === i ? e.target.value : v);
                      setEstimates(values);
                      const sum = values.reduce((total, v) => total + Math.round(Number(v) * 100), 0) / 100;
                      if (!draft.budget || Number(draft.budget) === estimate) set("budget", sum ? String(sum) : "");
                    }} />
                </label>
              ))}
              <p className="text-xs text-muted-foreground">Estimates stay separate from spending. Budget {money(Number(draft.budget), true)}. Adjust it under More details.</p>
              {estimate > 0 && Number(draft.budget) !== estimate &&
                <Button type="button" size="sm" onClick={() => set("budget", String(estimate))}>Use {money(estimate)} as budget</Button>}
            </div>
          )}

          <details open={!!editing} className="group space-y-4">
            <summary className="flex cursor-pointer list-none items-center gap-2 text-[13px] font-semibold text-primary">
              <ChevronDown size={16} className="transition-transform group-open:rotate-180" />
              More details
              <span className="ml-auto text-xs font-normal text-muted-foreground group-open:hidden">Budget, reminders, notes</span>
            </summary>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="f-end">End date</Label>
                <Input id="f-end" type="date" className="min-w-0 px-2" min={draft.date} value={draft.end} onChange={(e) => set("end", e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="f-where">Where</Label>
                <Input id="f-where" value={draft.where} onChange={(e) => set("where", e.target.value)} placeholder="Optional" />
              </div>
            </div>

            {/*
              * Any dated plan can carry a time, not just an appointment. The
              * field used to appear only for that one category, so a flight at
              * 06:40 or a call at four had nowhere to put the clock, even
              * though the calendar, the clash check and the assistant could
              * all handle it. Blank still means the whole day.
              */}
            {!noDate && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="f-time">Time</Label>
                  <Input
                    id="f-time"
                    type="time"
                    value={draft.time}
                    onChange={(e) => set("time", e.target.value)}
                  />
                  {!draft.time && (
                    <p className="text-[11.5px] text-muted-foreground">Leave it blank for the whole day.</p>
                  )}
                </div>
                {draft.time && (
                  <div className="space-y-1.5">
                    <Label htmlFor="f-minutes">How long, in minutes</Label>
                    <Input
                      id="f-minutes"
                      type="number"
                      min="1"
                      inputMode="numeric"
                      placeholder="60"
                      value={draft.minutes}
                      onChange={(e) => set("minutes", e.target.value)}
                    />
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="f-category">Category</Label>
                <Select
                  id="f-category"
                  value={draft.category}
                  onChange={(v) => set("category", v as Category)}
                  options={CATEGORY_KEYS.map((c) => ({
                    value: c,
                    label: CATEGORIES[c].label,
                    hint: CATEGORIES[c].hint,
                  }))}
                />
                <p className="text-[11.5px] leading-snug text-muted-foreground/75">
                  {CATEGORIES[draft.category].hint}
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="f-weight">How big</Label>
                <Select
                  id="f-weight"
                  value={draft.weight}
                  onChange={(v) => set("weight", v as Weight)}
                  options={WEIGHT_KEYS.map((w) => ({
                    value: w,
                    label: WEIGHTS[w].label,
                    hint: WEIGHTS[w].hint,
                  }))}
                />
                <p className="text-[11.5px] leading-snug text-muted-foreground/75">
                  {WEIGHTS[draft.weight].hint}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="f-budget">Budget ({currencySymbol().trim()})</Label>
                <Input
                  id="f-budget"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={draft.budget}
                  onChange={(e) => set("budget", e.target.value)}
                  placeholder="0"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="f-spent">Total spent ({currencySymbol().trim()})</Label>
                <Input
                  id="f-spent"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={draft.spent}
                  onChange={(e) => set("spent", e.target.value)}
                  placeholder="0"
                />
                {expenses > 0 && (
                  <p className="text-xs text-muted-foreground">Includes {money(expenses)} in expenses.</p>
                )}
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
                  value={draft.remind}
                  onChange={(v) => set("remind", v)}
                  options={reminders.map((r) => ({ value: r, label: r === "none" ? "No reminder" : r }))}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="f-repeat">Repeats</Label>
              <Select
                id="f-repeat"
                value={draft.repeat}
                onChange={(v) => set("repeat", v as Repeat)}
                options={REPEAT_KEYS.map((r) => ({
                  value: r,
                  label: REPEATS[r].label,
                  hint: REPEATS[r].hint,
                }))}
              />
              {draft.repeat !== "none" && (
                <p className="text-[11.5px] leading-snug text-muted-foreground/75">
                  {draft.repeat === "monthly" ? "Repeats each month from this date. " : "Repeats each year. "}
                  Each copy starts with no spending and an open checklist.
                </p>
              )}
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
          </details>
          <ConflictNotes original={editing} candidate={{
            date: draft.date, end: draft.end || null, time: draft.time, minutes: Number(draft.minutes) || 60,
            budget: Number(draft.budget) || 0, checklist,
          }} />
        </div>

        {error && <p role="alert" className="px-5 pb-3 text-[13px] text-destructive">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-border px-5 py-4">
          <Button type="button" variant="ghost" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={saving || !draft.title.trim()}>
            {saving ? "Saving..." : editing ? "Save changes" : "Add plan"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}

"use client";

/*
 * Module: Item page
 * Purpose: one thing in the year, and everything it still needs.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * A search param rather than a dynamic segment, so the route stays static and
 * the whole app can be served without a server rendering anything.
 */

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useReturnView } from "@/components/layout/PlanNavigation";
import { differenceInCalendarDays, format, subWeeks } from "date-fns";
import {
  ArrowLeft,
  Braces,
  CalendarPlus,
  CheckCircle2,
  Circle,
  EyeOff,
  Link2,
  ListChecks,
  MapPin,
  Pencil,
  Plus,
  Repeat as RepeatIcon,
  Scale,
  Share2,
  Timer,
  Trash2,
  Copy,
  Wallet,
  X,
} from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { CATEGORIES, KINDS } from "@/lib/types";
import { KIND_COLOR } from "@/lib/colors";
import { day, itemStatus, money, progress, whenLabel } from "@/lib/format";
import { unpaid } from "@/lib/payment";
import { budgetLabel } from "@/lib/budget";
import { Button, Card, CardHead, Input } from "@/components/ui/primitives";
import { KPICard, KPIRow } from "@/components/patterns/KPICard";
import { PageActions } from "@/components/patterns/PageActions";
import { StatusPill } from "@/components/ui/StatusPill";
import { KindChip, WeightMark } from "@/components/patterns/ItemRow";
import { REPEATS } from "@/lib/repeat";
import { ItemDialog } from "@/components/patterns/ItemDialog";
import { WhatIfDialog } from "@/components/patterns/WhatIfDialog";
import { JsonDialog } from "@/components/patterns/JsonDialog";
import { folderUrl } from "@/lib/drive";
import { calendarUrl, calendarReminderLabel, downloadIcs } from "@/lib/calendar";
import { Expenses } from "@/components/patterns/Expenses";

export default function ItemPageOuter() {
  return (
    <Suspense fallback={<div className="py-20 text-center text-[13px] text-muted-foreground/75">Opening</div>}>
      <ItemPage />
    </Suspense>
  );
}

function ItemPage() {
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get("id");
  const {
    plan, year, mode, visitYear, toggleCheck, addCheck, renameCheck, removeCheck, removeItem,
    pushToCalendar, calendarBusy, calendarNote, setShared, shareBusy,
    relate, unrelate, budgets, patchItem, setTaskDue, endSeries, shareNote,
  } = usePlan();
  const [editing, setEditing] = useState(false);
  const [copying, setCopying] = useState(false);
  const [task, setTask] = useState("");
  // Which task is being renamed, and the text so far.
  const confirm = useConfirm();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState("");
  const [more, setMore] = useState(false);
  const from = params.get("from");
  const returnYear = Number(params.get("returnYear"));
  const origin = useReturnView(params.get("via"));
  const back = from === "forecast" ? "/money?view=forecast" : from === "all" ? "/all" : from === "money" ? "/money" : from === "review" ? "/review" : from === "shared" ? "/shared" : "/";
  const backLabel = from === "forecast" ? "Forecast" : from === "all" ? "Everything" : from === "money" ? "Money" : from === "review" ? "Review" : from === "shared" ? "Sharing" : returnYear || year;
  async function goBack() {
    if (returnYear >= 1000 && returnYear <= 9999 && Number.isInteger(returnYear) && returnYear !== year) {
      if (!await visitYear(returnYear)) return;
    }
    if (origin) router.back();
    else router.replace(back);
  }
  const [json, setJson] = useState(false);
  const [asking, setAsking] = useState(false);
  const [relating, setRelating] = useState(false);
  const [relateQuery, setRelateQuery] = useState("");

  const item = useMemo(() => plan.items.find((i) => i.id === id) ?? null, [plan.items, id]);

  if (!item) {
    return (
      <Card>
        <div className="px-6 py-16 text-center">
          <div className="text-[14px] font-semibold text-foreground/85">That is not here</div>
          <p className="mt-1.5 text-[13px] text-muted-foreground">
            It may have been deleted, or it belongs to another year.
          </p>
          <div className="mt-5 flex justify-center">
            <Button variant="primary" onClick={goBack}>Back to {backLabel}</Button>
          </div>
        </div>
      </Card>
    );
  }

  const p = progress(item);
  const hex = KIND_COLOR[item.kind]!;

  /*
   * Read both directions. The tie is stored on one side only, so an item that
   * was named by another still shows it, and a delete on either side clears
   * the pair.
   */
  const relatedIds = new Set([
    ...(item.related ?? []),
    ...plan.items.filter((o) => (o.related ?? []).includes(item.id)).map((o) => o.id),
  ]);
  const related = plan.items.filter((o) => relatedIds.has(o.id));
  const others = plan.items.filter((o) => o.id !== item.id && !relatedIds.has(o.id));
  const othersShown = relateQuery.trim()
    ? others.filter((o) => o.title.toLowerCase().includes(relateQuery.trim().toLowerCase()))
    : others;
  const inBudgets = budgets.filter((b) => b.lines.some((l) => l.itemId === item.id));
  const daysAway = item.date ? differenceInCalendarDays(day(item.date), new Date()) : null;
  const pctSpent = item.budget ? Math.round((item.spent / item.budget) * 100) : 0;
  const balance = item.budget - item.spent;
  const balanceText = item.settled ? "Settled" : balance < 0 ? money(-balance) + " over budget" : balance === 0 ? "No balance" : money(balance) + " left";
  const drive = folderUrl();

  return (
    <>
      {/* page header */}
      <div
        className="relative overflow-hidden rounded-[12px] border border-primary/20 bg-card px-4 py-3 shadow-sm sm:px-6 sm:py-5"
        style={{ borderLeftColor: hex, borderLeftWidth: 4 }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <KindChip kind={item.kind} />
              <span className="text-[12px] font-semibold text-muted-foreground">
                {CATEGORIES[item.category].label}
              </span>
              <WeightMark weight={item.weight} />
              {item.repeat && item.repeat !== "none" && (
                <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-muted-foreground">
                  <RepeatIcon size={12} />
                  {REPEATS[item.repeat].label}
                </span>
              )}
              <span className="text-[12px] font-semibold tabular-nums text-muted-foreground">
                {whenLabel(item)}
              </span>
            </div>
            <h1 className="mt-2.5 text-[22px] font-bold tracking-tight text-foreground sm:text-[26px]">
              {item.title}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
              {item.where && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin size={14} /> {item.where}
                </span>
              )}
              {item.people.length > 0 && <span>{item.people.join(", ")}</span>}
            </div>
          </div>
          <span className="hidden text-[30px] leading-none sm:block">{KINDS[item.kind].emoji}</span>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <Link href={back} onNavigate={(e) => {
          e.preventDefault();
          void goBack();
        }} className="inline-flex h-8 items-center gap-1 text-[13px] font-medium text-muted-foreground hover:text-primary">
          <ArrowLeft size={17} /> Back to {backLabel}
        </Link>
        {(item.date || item.completedAt) && <StatusPill status={itemStatus(item)} />}
      </div>
      <KPIRow>
        <KPICard
          index={0}
          title={daysAway === null ? "Date" : daysAway >= 0 ? "Days away" : "Days since"}
          value={daysAway === null ? "Someday" : Math.abs(daysAway)}
          subtitle={item.date ? format(day(item.date), "EEEE d MMMM") : "No date yet"}
          icon={Timer}
        />
        <KPICard index={1} title="Budget" value={money(item.budget)} subtitle={`${pctSpent}% used`} icon={Wallet} />
        <KPICard index={2} title="Spent" value={money(item.spent)} subtitle={balanceText} icon={Wallet} />
        <KPICard
          index={3}
          title="Tasks"
          value={p ? `${p.done}/${p.total}` : "0"}
          subtitle={p ? `${p.pct}% done` : "no checklist yet"}
          icon={ListChecks}
        />
      </KPIRow>

      <PageActions className="[&>div]:flex-row [&>div]:flex-wrap [&>div]:gap-2 max-sm:[&>div:last-child]:grid max-sm:[&>div:last-child]:grid-cols-2 max-sm:[&_button]:px-2">
        <Button onClick={() => setMore(!more)} aria-expanded={more}>More</Button>
        <Button onClick={async () => {
          if (!item.completedAt && unpaid(item) && !(await confirm({
            title: "Mark this activity done?",
            body: <>The balance of <b className="text-foreground">{money(unpaid(item) / 100)}</b> stays open until it is paid or settled.</>,
            action: "Mark done",
          }))) return;
          void patchItem(item.id, { completedAt: item.completedAt ? null : new Date().toISOString() });
        }}>
          <CheckCircle2 size={15} /> {item.completedAt ? "Reopen" : "Mark done"}
        </Button>
        {!!item.date && (
          <Button onClick={() => setAsking(true)}><Scale size={15} /> What if</Button>
        )}
        <Button onClick={() => setCopying(true)}><Copy size={15} /> Duplicate</Button>
        <Button variant="primary" onClick={() => setEditing(true)}>
          <Pencil size={15} /> Edit
        </Button>
      </PageActions>
      {more && (
        <div className="flex flex-wrap gap-2">
          {mode === "drive" && (item.date || item.sharedEventId) && (
            <Button
              onClick={() => item.sharedEventId
                ? void setShared([item.id], false)
                : router.push("/shared?item=" + encodeURIComponent(item.id))}
              disabled={shareBusy}
            >
              {item.sharedEventId ? <EyeOff size={15} /> : <Share2 size={15} />}
              {item.sharedEventId ? "Stop sharing" : "Share this plan"}
            </Button>
          )}
          <Button onClick={() => setJson(true)}><Braces size={15} /> JSON</Button>
          {!!item.date && <Button
            onClick={() => mode === "drive" ? void pushToCalendar(item.id) : downloadIcs(item)}
            disabled={calendarBusy}
          >
            <CalendarPlus size={15} />
            {mode !== "drive" ? "Download calendar file" : item.calendarEventId
              ? "Update in Calendar" : item.sourceEventId ? "Publish a copy in Anno" : "Add to Google Calendar"}
          </Button>}
          {item.repeat && item.repeat !== "none" && !item.repeatUntil && (
            <Button onClick={async () => {
              if (await confirm({
                title: "End this series here?",
                body: "Later unused copies will be removed. Recorded spending and linked plans are kept.",
                action: "End series",
                danger: true,
              })) endSeries(item.id);
            }}>End series here</Button>
          )}
          <Button variant="danger" onClick={() => { setFailure(""); setConfirming(true); }}>
            <Trash2 size={15} /> Delete
          </Button>
          {shareNote && <p role="status" className="w-full text-sm">{shareNote}</p>}
        </div>
      )}

      {calendarNote && (
        <p className="rounded-lg border border-primary/15 bg-card px-4 py-2.5 text-[12.5px] text-muted-foreground">
          {calendarNote}
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-5">
          {item.note && (
            <Card>
              <CardHead title="Notes" />
              <p className="whitespace-pre-line break-words px-5 py-4 text-[13.5px] leading-relaxed text-muted-foreground">{item.note}</p>
            </Card>
          )}

          <Card>
            <CardHead
              title="Checklist"
              subtitle={p ? `${p.done} of ${p.total} done` : "Nothing on it yet"}
              right={
                p ? (
                  <div className="hidden w-28 sm:block">
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${p.pct}%`, backgroundColor: hex }}
                      />
                    </div>
                  </div>
                ) : undefined
              }
            />
            <div className="px-5 py-2">
              {item.checklist.map((c) => (
                <div
                  key={c.id}
                  className="group flex flex-wrap items-center gap-2 border-b border-border py-2 last:border-b-0"
                >
                  <button
                    type="button"
                    onClick={() => toggleCheck(item.id, c.id)}
                    aria-label={`${c.done ? "Reopen" : "Complete"} ${c.text}`}
                    className="shrink-0"
                  >
                    {c.done ? (
                      <CheckCircle2 size={18} style={{ color: hex }} />
                    ) : (
                      <Circle size={18} className="text-muted-foreground/50 hover:text-muted-foreground/75" />
                    )}
                  </button>
                  {renaming === c.id ? (
                    <input
                      autoFocus
                      value={renameDraft}
                      aria-label={`Rename ${c.text}`}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onBlur={() => {
                        if (renameDraft.trim()) renameCheck(item.id, c.id, renameDraft.trim());
                        setRenaming(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.currentTarget.blur();
                        // Escape leaves the task as it was, so a mistyped rename is not a save.
                        if (e.key === "Escape") { setRenaming(null); setRenameDraft(""); }
                      }}
                      className="min-w-0 flex-1 rounded-md border border-border bg-card px-2 py-1 text-[13.5px]"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => { setRenaming(c.id); setRenameDraft(c.text); }}
                      title="Rename this task"
                      className={
                        c.done
                          ? "flex-1 cursor-text text-left text-[13.5px] text-muted-foreground/75 line-through"
                          : "flex-1 cursor-text text-left text-[13.5px] text-foreground/85"
                      }
                    >
                      {c.text}
                    </button>
                  )}
                  <details className="ml-auto open:order-last open:w-full">
                    <summary className="cursor-pointer rounded-md px-2 py-2 text-xs font-medium text-primary hover:bg-muted">
                      {c.due ? "Due " + format(day(c.due), c.due.startsWith(String(year)) ? "d MMM" : "d MMM yyyy") : "Set deadline"}
                    </summary>
                    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted p-2">
                      <input type="date" aria-label={`Due date for ${c.text}`}
                        value={c.due ?? ""}
                        onChange={(event) => setTaskDue(item.id, c.id, event.target.value || null)}
                        className="min-w-0 rounded-md border border-border bg-card px-2 py-2 text-[13px]" />
                      {item.date && [1, 2, 4].map((weeks) => (
                        <button key={weeks} type="button" className="rounded-md bg-card px-2 py-2 text-xs hover:text-primary"
                          onClick={() => setTaskDue(item.id, c.id, format(subWeeks(day(item.date), weeks), "yyyy-MM-dd"))}>
                          {weeks} {weeks === 1 ? "week" : "weeks"} before
                        </button>
                      ))}
                      {c.due && <button className="px-2 py-2 text-xs text-muted-foreground" onClick={() => setTaskDue(item.id, c.id, null)}>Clear</button>}
                    </div>
                  </details>
                  <button
                    type="button"
                    onClick={() => removeCheck(item.id, c.id)}
                    aria-label={`Remove ${c.text}`}
                    className="shrink-0 rounded p-1 text-muted-foreground hover:text-destructive"
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}

              <form
                className="flex items-center gap-2 py-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!task.trim()) return;
                  addCheck(item.id, task.trim());
                  setTask("");
                }}
              >
                <Input
                  value={task}
                  onChange={(e) => setTask(e.target.value)}
                  placeholder="Add a task"
                  className="h-9"
                />
                <Button aria-label="Add task" type="submit" size="sm" variant="outline" disabled={!task.trim()}>
                  <Plus size={15} />
                </Button>
              </form>
            </div>
          </Card>

          <Card>
            <CardHead
              title="Related"
              subtitle="Other things in the year that belong with this one"
              right={
                <Button size="sm" onClick={() => setRelating(!relating)} disabled={others.length === 0}>
                  <Link2 size={14} /> Tie one in
                </Button>
              }
            />
            {relating && (
              <div className="space-y-2.5 border-b border-primary/10 bg-muted/60 px-5 py-3">
                {others.length > 8 && (
                  <Input
                    value={relateQuery}
                    onChange={(e) => setRelateQuery(e.target.value)}
                    placeholder="Narrow it down"
                    aria-label="Search the year"
                    autoFocus
                  />
                )}
                <div className="flex flex-wrap gap-2">
                  {othersShown.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => {
                        relate(item.id, o.id);
                        setRelating(false);
                      }}
                      className="rounded-lg border border-primary/20 bg-card px-3 py-1.5 text-[12.5px] font-semibold text-foreground/85 transition-colors hover:border-primary/40"
                    >
                      {o.title}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="px-5 py-2">
              {related.length ? (
                related.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center gap-3 border-b border-primary/5 py-2.5 last:border-b-0"
                  >
                    <Link
                      href={`/item?id=${r.id}`}
                      className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-primary hover:underline"
                    >
                      {r.title}
                    </Link>
                    <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground/75">
                      {whenLabel(r)}
                    </span>
                    <button
                      type="button"
                      onClick={() => unrelate(item.id, r.id)}
                      aria-label={`Untie ${r.title}`}
                      className="shrink-0 rounded p-1 text-muted-foreground/50 hover:bg-destructive/10 hover:text-destructive"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))
              ) : (
                <p className="py-4 text-[13px] leading-relaxed text-muted-foreground/75">
                  Nothing tied in. A flight belongs to a trip, a cake belongs to a birthday,
                  five tasks belong to the project they are for.
                </p>
              )}
            </div>
          </Card>

          {inBudgets.length > 0 && (
            <Card>
              <CardHead title="Budgeted in" subtitle="This item's figures feed these" />
              <div className="px-5 py-2">
                {inBudgets.map((b) => (
                  <Link
                    key={b.id}
                    href="/money"
                    className="flex items-center gap-3 border-b border-primary/5 py-2.5 text-[13.5px] last:border-b-0 hover:underline"
                  >
                    <span className="font-semibold text-primary">{budgetLabel(b, year)}</span>
                    <span className="ml-auto tabular-nums text-muted-foreground">
                      {money(item.spent)} of {money(item.budget)}
                    </span>
                  </Link>
                ))}
              </div>
            </Card>
          )}

          {item.links.length > 0 && <Card>
            <CardHead title="Filed against this" subtitle="Bookings, quotes and anything else" />
            <div className="px-5 py-2">
              {item.links.map((l) => (
                  <div
                    key={l.id}
                    className="flex items-center gap-3 border-b border-primary/5 py-2.5 text-[13.5px] last:border-b-0"
                  >
                    <span className="truncate text-foreground/85">{l.title}</span>
                    <span className="ml-auto shrink-0 rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                      {l.source}
                    </span>
                  </div>
                ))}
            </div>
          </Card>}
        </div>

        <div className="space-y-5">
          <Expenses key={item.id} item={item} />
          <Card>
            <CardHead title="Detail" />
            <dl className="grid grid-cols-[108px_1fr] gap-x-4 gap-y-3 px-5 py-4 text-[13.5px]">
              <dt className="text-muted-foreground">When</dt>
              <dd className="text-foreground tabular-nums">{whenLabel(item)}</dd>
              <dt className="text-muted-foreground">Where</dt>
              <dd className="text-foreground">{item.where ?? "-"}</dd>
              <dt className="text-muted-foreground">Budget</dt>
              <dd className="text-foreground tabular-nums">{money(item.budget)}</dd>
              <dt className="text-muted-foreground">Spent</dt>
              <dd className="text-foreground tabular-nums">{money(item.spent)}</dd>
              <dt className="text-muted-foreground">People</dt>
              <dd className="text-foreground">{item.people.length ? item.people.join(", ") : "-"}</dd>
              <dt className="text-muted-foreground">Reminder</dt>
              <dd className="text-foreground">{calendarReminderLabel(item.remind)}</dd>
              <dt className="text-muted-foreground">Calendar</dt>
              <dd className="text-foreground">
                {item.calendarEventId ? (
                  <a
                    href={calendarUrl()}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-[var(--info)] hover:underline"
                  >
                    In your Anno calendar
                  </a>
                ) : (
                  item.sourceEventId ? "Imported from Calendar" : "Not published"
                )}
              </dd>
            </dl>
            {item.budget > 0 && (
              <div className="border-t border-primary/5 px-5 py-4">
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.min(pctSpent, 100)}%`, backgroundColor: pctSpent > 90 ? "var(--destructive)" : hex }}
                  />
                </div>
                <p className="mt-2 text-[12px] text-muted-foreground">
                  {pctSpent}% of the budget used. {balanceText}.
                </p>
              </div>
            )}
          </Card>

          <Card>
            <CardHead title="Where this lives" />
            <div className="px-5 py-4">
              {mode === "drive" ? (
                <>
                  <p className="text-[13px] leading-relaxed text-muted-foreground">
                    In <span className="font-semibold">anno-{year}.json</span>, in the
                    Anno folder of your own Google Drive. Check the save status before closing Anno.
                  </p>
                  {drive && (
                    <a
                      href={drive}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 inline-block text-[13px] font-semibold text-[var(--info)] hover:underline"
                    >
                      Open the folder in Drive
                    </a>
                  )}
                </>
              ) : (
                <p className="text-[13px] leading-relaxed text-muted-foreground">
                  Saved in this browser only. Export a backup from Settings before changing devices.
                </p>
              )}
            </div>
          </Card>
        </div>
      </div>

      <WhatIfDialog
        open={asking}
        plan={plan}
        item={item}
        onClose={() => setAsking(false)}
        onApply={(patch) => patchItem(item.id, patch)}
      />

      <ItemDialog open={editing} editing={item} onClose={() => setEditing(false)} />
      {/* Land on the copy once it is saved, since nothing else would say it worked. */}
      <ItemDialog
        open={copying}
        editing={null}
        basedOn={item}
        onClose={() => setCopying(false)}
        onSaved={(_, created) => created && router.push(`/item?id=${encodeURIComponent(created.id)}`)}
      />
      <JsonDialog open={json} subjects={[item]} onClose={() => setJson(false)} />

      {confirming && (
        <div
          role="dialog" aria-label="Delete plan" data-modal-open
          className="fixed inset-0 z-50 grid place-items-center bg-[#0b0e14]/60 p-5 backdrop-blur-sm"
          onMouseDown={(e) => e.target === e.currentTarget && setConfirming(false)}
        >
          <div className="yp-rise w-full max-w-[400px] rounded-[14px] border border-primary/20 bg-card p-6 shadow-2xl">
            <h2 className="text-[16px] font-bold tracking-tight text-foreground">
              Delete this?
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
              Remove {item.title} from {year} with its checklist and notes?
              {item.sharedEventId && " This also removes the shared copy."}
              {item.calendarEventId && " The event in your Anno calendar will be removed."}
              {inBudgets.length > 0 && " Linked budget lines keep their current amounts."}
              {" "}You can undo this before your next edit or year change. Undo does not republish calendar events.
            </p>
            {failure && <p role="alert" className="mt-2 text-sm text-destructive">{failure}</p>}
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="ghost" disabled={deleting} onClick={() => setConfirming(false)}>Keep it</Button>
              <Button
                variant="danger"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  try {
                    await removeItem(item.id);
                    await goBack();
                  } catch (error) {
                    setFailure(error instanceof Error ? error.message : "Could not delete the plan.");
                    setDeleting(false);
                  }
                }}
              >
                <Trash2 size={15} /> Delete
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

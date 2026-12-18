"use client";

/*
 * Module: Sharing page
 * Purpose: decide who sees which parts of your year, and read what others share.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Two tabs because there are genuinely two jobs here and they have nothing to
 * do with each other: granting access once, and picking items from then on.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CopyPlus,
  Eye,
  Inbox,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  Share2,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import { heldBack, readInvitation, type Invitation } from "@/lib/share";
import { PlanLink } from "@/components/layout/PlanNavigation";
import { calendarConnected } from "@/lib/google-auth";
import { CATEGORIES } from "@/lib/types";
import { day, initials, money } from "@/lib/format";
import { format } from "date-fns";
import { Button, Card, CardHead, Input } from "@/components/ui/primitives";
import { Select } from "@/components/ui/Select";
import { PageBanner } from "@/components/patterns/PageBanner";
import { KPICard, KPIRow } from "@/components/patterns/KPICard";
import { Filter, PageActions } from "@/components/patterns/PageActions";
import { EmptyState, KindChip } from "@/components/patterns/ItemRow";
import { TabNavigation, type Tab } from "@/components/ui/TabNavigation";
import { PAGE_SIZE, Pager } from "@/components/ui/Pager";

export default function SharingPage() {
  const {
    plan,
    otherYears,
    year,
    mode,
    people,
    sharedWithMe,
    shareBusy,
    shareNote,
    loadSharing,
    addPerson,
    removePerson,
    setShared,
    copyShared,
  } = usePlan();

  const [tab, setTab] = useState("mine");
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState("all");
  const [page, setPage] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  // Held back per share, not globally: "they can see the trip but not what it
  // cost" is a decision about that trip.
  const [hides, setHides] = useState<("money" | "note")[]>([]);
  const [email, setEmail] = useState("");
  const [ready, setReady] = useState(false);
  const [review, setReview] = useState<"invite" | "share" | null>(null);
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [readError, setReadError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);

  const live = mode === "drive";

  useEffect(() => {
    setReady(false);
    setReview(null);
    const item = new URLSearchParams(window.location.search).get("item");
    setPicked(item ? [item] : []);
    if (live && calendarConnected()) void loadSharing().then(setReady);
  }, [live, loadSharing, year]);

  useEffect(() => setPage(0), [tab, query, only, year]);
  useEffect(() => {
    if (review) dialog.current?.showModal();
  }, [review]);

  useEffect(() => {
    if (review !== "invite") return;
    let active = true;
    readInvitation().then(result => {
      if (active) setInvitation(result);
    }, error => {
      if (active) setReadError(error instanceof Error ? error.message : "Could not check the shared calendar.");
    });
    return () => { active = false; };
  }, [review, refresh]);

  function reviewInvitation() {
    setInvitation(null);
    setReadError("");
    setRefresh(value => value + 1);
    setReview("invite");
  }

  const mine = useMemo(
    () =>
      plan.items.filter((i) => i.date || i.sharedEventId)
        .sort((a, b) => a.date.localeCompare(b.date))
        .filter((i) => {
          if (only === "shared" && !i.sharedEventId) return false;
          if (only === "private" && i.sharedEventId) return false;
          if (!query) return true;
          return `${i.title} ${i.where ?? ""}`.toLowerCase().includes(query.toLowerCase());
        }),
    [plan.items, only, query],
  );

  const theirs = useMemo(
    () =>
      sharedWithMe.filter((s) =>
        query ? s.item.title.toLowerCase().includes(query.toLowerCase()) : true,
      ),
    [sharedWithMe, query],
  );

  const sharedCount = plan.items.filter((i) => i.sharedEventId).length;
  const selected = plan.items.filter((i) => picked.includes(i.id));
  const sharedSelection = selected.filter((i) => i.sharedEventId);
  const originals = new Map([plan, ...otherYears].flatMap(p => p.items.flatMap(i =>
    i.sharedEventId ? [[i.sharedEventId, { year: p.year, id: i.id }] as const] : [])));
  const owners = new Set(sharedWithMe.map((s) => s.owner)).size;

  const tabs: Tab[] = [
    { id: "mine", label: "What you share", icon: Share2, count: sharedCount },
    { id: "theirs", label: "Shared with you", icon: Inbox, count: sharedWithMe.length },
  ];

  const rows = tab === "mine" ? mine : theirs;
  const paged = rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  function toggle(id: string) {
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }

  async function reviewShare(items = selected) {
    setHides(heldBack(items));
    // Someone may have changed access directly in Google since this page opened.
    if (await loadSharing()) setReview("share");
    else setReady(false);
  }

  async function apply(on: boolean) {
    const items = on ? selected : sharedSelection;
    if (!items.length) return;
    await setShared(items.map((i) => i.id), on, hides);
    setPicked([]);
    setPage(0);
  }

  if (!live || !ready) {
    return (
      <>
        <PageBanner title="Sharing" description="Choose which plans to share with family or friends." icon={Users} />
        <Card>
          <EmptyState
            title={live ? "Connect Google Calendar" : "Sharing needs a Google account"}
            body={live
              ? "Google asks for calendar access. Anno uses a separate calendar called Anno shared. Connecting does not share any plans."
              : "Your plans stay in this browser. Sign in with Google to share selected plans and see what others share with you."}
            action={live && (
              <Button variant="primary" onClick={() => void loadSharing().then(setReady)} disabled={shareBusy}>
                {shareBusy && <Loader2 size={15} className="animate-spin" />}
                {shareBusy ? "Checking access" : calendarConnected() ? "Check access" : "Connect Google Calendar"}
              </Button>
            )}
          />
          {live && shareNote && <p role="status" className="px-5 pb-5 text-center text-sm text-muted-foreground">{shareNote}</p>}
        </Card>
      </>
    );
  }

  return (
    <>
      <PageBanner
        title="Sharing"
        description="Everyone invited sees the same shared calendar, across all years. You choose what goes on it."
        icon={Users}
      />

      <KPIRow>
        <KPICard index={0} title="People" value={people.length} subtitle="can see your shared items" icon={Users} />
        <KPICard index={1} title="You share" value={sharedCount} subtitle={`of ${plan.items.length} items in ${year}`} icon={Share2} />
        <KPICard index={2} title="Shared with you" value={sharedWithMe.length} subtitle={`from ${owners} ${owners === 1 ? "person" : "people"}`} icon={Inbox} />
        <KPICard index={3} title="Private" value={plan.items.length - sharedCount} subtitle="outside the shared calendar" icon={Eye} />
      </KPIRow>

      <PageActions
        search={
          <div className="space-y-1.5">
            <label
              htmlFor="sh-search"
              className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
            >
              Search
            </label>
            <div className="relative">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/75"
              />
              <Input
                id="sh-search"
                className="pl-9"
                placeholder="Title or place"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
        }
      >
        {/*
          * This reloads the people and the shared calendar, which is not what
          * the refresh in the top bar does. Two identical icons doing two
          * different things is worse than one button that says which.
          */}
        <Button
          onClick={() => { if (!shareBusy) void loadSharing().then(setReady); }}
          disabled={shareBusy}
        >
          <RefreshCw size={14} className={shareBusy ? "animate-spin" : undefined} />
          Reload sharing
        </Button>
        {tab === "mine" && (
          <>
            <Filter label="Showing" htmlFor="sh-only" active={only !== "all"}>
              <Select
                id="sh-only"
                value={only}
                onChange={setOnly}
                className="w-full sm:w-40"
                options={[
                  { value: "all", label: "Everything" },
                  { value: "shared", label: "Only shared" },
                  { value: "private", label: "Only private" },
                ]}
              />
            </Filter>
            {selected.length > 0 && (
              <>
                <Button variant="ghost" onClick={() => setPicked([])} disabled={shareBusy}>Clear</Button>
                {sharedSelection.length > 0 && (
                  <Button onClick={() => void apply(false)} disabled={shareBusy}>
                    Stop sharing {sharedSelection.length}
                  </Button>
                )}
                <Button variant="primary" onClick={() => void reviewShare()} disabled={shareBusy}>
                  <Share2 size={15} /> Review {selected.length} to share
                </Button>
              </>
            )}
            {selected.length === 0 && (
              <Button
                variant="primary"
                disabled={shareBusy || mine.length === 0}
                onClick={() => {
                  setPicked(mine.map((i) => i.id));
                  void reviewShare(mine);
                }}
              >
                <Share2 size={15} /> Review {mine.length} to share
              </Button>
            )}
          </>
        )}
      </PageActions>

      <TabNavigation tabs={tabs} activeTab={tab} onTabChange={setTab} />

      {shareNote && (
        <p role="status" className="rounded-xl border border-primary/15 bg-muted px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
          {shareNote}
        </p>
      )}

      {tab === "mine" && (
        <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
          <Card>
            <CardHead
              title={`${mine.length} item${mine.length === 1 ? "" : "s"}`}
              subtitle="Select dated plans to share. Give a Someday plan a date first."
            />
            {paged.length === 0 ? (
              <EmptyState title="Nothing here" body="Nothing in the year matches what you are filtering on." />
            ) : (
              <>
                <div>
                  {paged.map((item) => {
                    const i = item as (typeof mine)[number];
                    const on = picked.includes(i.id);
                    return (
                      <label
                        key={i.id}
                        className="flex cursor-pointer items-center gap-3 border-b border-primary/5 px-4 py-3 last:border-b-0 hover:bg-muted sm:px-5"
                      >
                        <input
                          type="checkbox"
                          className="h-4 w-4 shrink-0 accent-[var(--primary)]"
                          checked={on}
                          onChange={() => toggle(i.id)}
                        />
                        <div className="w-[52px] shrink-0 text-center">
                          <div className="text-[15px] font-bold leading-none tabular-nums text-foreground">
                            {i.date ? format(day(i.date), "d") : "-"}
                          </div>
                          <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            {i.date ? format(day(i.date), "MMM") : "TBD"}
                          </div>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13.5px] font-semibold text-foreground">
                            {i.title}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
                            <KindChip kind={i.kind} />
                            <span>{CATEGORIES[i.category].label}</span>
                          </div>
                        </div>
                        {i.sharedEventId ? (
                          <span className="shrink-0 rounded-md border border-success/30 bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success">
                            Shared
                          </span>
                        ) : (
                          <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/50">
                            Private
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
                <Pager page={page} total={mine.length} onPage={setPage} noun="items" />
              </>
            )}
          </Card>

          <Card>
            <CardHead title="Who has access" subtitle="One list for every year" />
            <div className="px-5 py-5">
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!email.includes("@")) return;
                  reviewInvitation();
                }}
              >
                <div className="relative flex-1">
                  <Mail
                    size={15}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/75"
                  />
                  <Input
                    className="pl-9"
                    type="email"
                    aria-label="Google address"
                    placeholder="Their Google address"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <Button type="submit" variant="primary" aria-label="Review invitation" disabled={shareBusy || !email.trim()}>
                  {shareBusy ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />}
                </Button>
              </form>

              {people.length === 0 ? (
                <p className="mt-4 text-[12.5px] leading-relaxed text-muted-foreground">
                  Nobody has access yet. Enter a Google address to invite someone.
                </p>
              ) : (
                <ul className="mt-4 space-y-2">
                  {people.map((p) => (
                    <li
                      key={p.ruleId}
                      className="flex items-center gap-2.5 rounded-lg border border-primary/15 bg-muted/60 px-3 py-2"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-[10.5px] font-bold text-white">
                        {initials(p.email)}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[12.5px] text-foreground/85">
                        {p.email}
                      </span>
                      <button
                        type="button"
                        disabled={shareBusy}
                        onClick={() => void removePerson(p.ruleId)}
                        aria-label={`Remove ${p.email}`}
                        className="rounded p-1 text-muted-foreground/75 hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <p className="mt-5 border-t border-primary/5 pt-4 text-[12.5px] leading-[1.7] text-muted-foreground">
                People can copy shared plans into their own year. Removing access leaves
                those copies with them.
              </p>
            </div>
          </Card>
        </div>
      )}

      {tab === "theirs" && (
        <Card>
          <CardHead
            title={`${theirs.length} shared with you`}
            subtitle={owners === 0 ? "Nobody is sharing yet" : `From ${owners} ${owners === 1 ? "person" : "people"}`}
          />
          {theirs.length === 0 ? (
            <EmptyState
              title="Nothing shared with you yet"
              body="When someone shares part of their year, it turns up here once Google has added their calendar to your account. Ask them to add your Google address on their own sharing page."
              action={
                <Button onClick={() => void loadSharing().then(setReady)} disabled={shareBusy}>
                  <RefreshCw size={15} className={shareBusy ? "animate-spin" : ""} /> Look again
                </Button>
              }
            />
          ) : (
            <>
              <div>
                {(paged as typeof theirs).map((s) => (
                  <div
                    key={`${s.calendarId}-${s.item.id}`}
                    className="flex items-start gap-3.5 border-b border-primary/5 px-4 py-3.5 last:border-b-0 sm:px-5"
                  >
                    <div className="w-[52px] shrink-0 text-center">
                      <div className="text-[16px] font-bold leading-none tabular-nums text-foreground">
                        {format(day(s.item.date), "d")}
                      </div>
                      <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {format(day(s.item.date), "MMM")}
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14px] font-semibold text-foreground">
                        {s.item.title}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[12px] text-muted-foreground">
                        <KindChip kind={s.item.kind} />
                        <span className="font-semibold text-muted-foreground">{s.owner}</span>
                        {s.item.where && <span className="truncate">{s.item.where}</span>}
                        {s.item.budget > 0 && (
                          <span className="tabular-nums">
                            {s.currency ? money(s.item.budget, true, s.currency) + " " + s.currency
                              : s.item.budget.toLocaleString() + " (currency unknown)"}
                          </span>
                        )}
                      </div>
                    </div>
                    <Button size="sm" disabled={shareBusy} onClick={() => void copyShared(s)}>
                      <CopyPlus size={14} /> Copy to mine
                    </Button>
                  </div>
                ))}
              </div>
              <Pager page={page} total={theirs.length} onPage={setPage} noun="items" />
            </>
          )}
        </Card>
      )}
      {review && (
        <dialog
          ref={dialog}
          data-modal-open
          aria-labelledby="share-title"
          onClose={() => setReview(null)}
          className="m-auto max-h-[90dvh] w-[min(32rem,92vw)] rounded-2xl border border-border bg-card p-5 text-sm text-foreground shadow-xl backdrop:bg-black/60"
        >
          <h2 id="share-title" className="text-lg font-bold">
            {review === "invite" ? "Review invitation" : "Review shared items"}
          </h2>
          {review === "invite" ? (
            <p className="mt-3 break-words">
              <strong>{email.trim()}</strong> will get read access to everything on Anno shared,
              including past years and anything you share later. Google will send an invitation.
            </p>
          ) : (
            <p className="mt-3 break-words">
              {people.length > 0
                ? <>Visible to <strong>{people.map((p) => p.email).join(", ")}</strong> and anyone you invite later.</>
                : "Nobody has access yet. Anyone you invite later will see these items."}
            </p>
          )}
          {review === "share" && <p className="mt-3 leading-relaxed text-muted-foreground">
            Each copy includes dates, times, place, kind, category, size, people,
            checklist, links, reminders and repeat settings
            {hides.length === 2
              ? ""
              : hides.includes("money")
                ? ", and your notes"
                : hides.includes("note")
                  ? ", what it costs and what you have spent"
                  : ", what it costs, what you have spent and your notes"}
            . Anyone with access can keep a copy.
          </p>}

          {review === "share" && (
            <fieldset className="mt-4 space-y-2 rounded-lg border border-border px-3 py-3">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Keep back
              </legend>
              {([
                ["money", "What it costs and what you have spent"],
                ["note", "Your notes"],
              ] as const).map(([key, label]) => (
                <label key={key} className="flex cursor-pointer items-center gap-2.5 text-[13px]">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--primary)]"
                    checked={hides.includes(key)}
                    onChange={() =>
                      setHides((h) => (h.includes(key) ? h.filter((x) => x !== key) : [...h, key]))
                    }
                  />
                  {label}
                </label>
              ))}
              <p className="pt-1 text-xs leading-relaxed text-muted-foreground">
                These settings apply to every selected plan. Anything held back before starts checked.
                Check task names, links and other text for details you want to keep private.
              </p>
            </fieldset>
          )}
          {review === "invite" ? (
            <div className="mt-4 space-y-2">
              {readError ? <p role="alert">{readError} No invitation sent.</p> : !invitation ?
                <p role="status">Checking all years on Google Calendar...</p> : (
                <>
                  <p className="font-semibold">{invitation.entries.length} shared {invitation.entries.length === 1 ? "entry" : "entries"} across all years</p>
                  <div className="max-h-[38dvh] overflow-y-auto rounded-lg bg-muted px-3">
                    {invitation.entries.map((entry, index) => {
                      const original = originals.get(entry.id);
                      const past = Number(entry.year) < new Date().getFullYear();
                      return (
                        <div key={entry.id} className="border-b border-border py-2 last:border-0">
                          {invitation.entries[index - 1]?.year !== entry.year &&
                            <h3 className="mb-1 font-bold">{entry.year}{past && " / Earlier year"}</h3>}
                          <p className="break-words font-semibold">{entry.title}</p>
                          <p className="text-xs text-muted-foreground">{entry.date ?? "Date unknown"}
                            {entry.money === null ? " / Check details in Calendar" : entry.money ? " / Costs visible" : " / No cost figures"}
                            {entry.notes ? " / Notes visible" : entry.money !== null && " / No notes"}
                          </p>
                          <div className="mt-1 flex flex-wrap gap-x-4 text-xs font-semibold text-primary underline">
                            <a href={entry.link} target="_blank" rel="noreferrer">View in Calendar</a>
                            {original && <PlanLink href={`/item?id=${encodeURIComponent(original.id)}&from=shared`} sourceYear={original.year}>
                              Review or stop sharing
                            </PlanLink>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-xs text-muted-foreground">Check older entries and text such as task names and links. To withdraw a plan, open it and choose More, then Stop sharing. Manage unlinked events in Calendar.</p>
                </>
              )}
              {(invitation || readError) && <Button size="sm" onClick={reviewInvitation}>Refresh preview</Button>}
            </div>
          ) : <>
          <p className="mt-4 font-semibold">Selected in {year} ({selected.length})</p>
          <ul className="mt-2 max-h-[28dvh] divide-y divide-border overflow-y-auto rounded-lg bg-muted px-3">
            {selected.map((item) => (
              <li key={item.id} className="flex justify-between gap-3 py-2">
                <span className="break-words">{item.title}</span>
                <span className="shrink-0 text-muted-foreground">{item.date ? format(day(item.date), "d MMM") : "Someday"}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            To send later edits, share the updated items again.
          </p>
          </>}
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => dialog.current?.close()}>Cancel</Button>
            <Button
              variant="primary"
              disabled={shareBusy || (review === "invite" && !invitation)}
              onClick={async () => {
                dialog.current?.close();
                if (review === "invite") {
                  if (invitation && await addPerson(email.trim(), invitation)) setEmail("");
                } else {
                  await apply(true);
                }
              }}
            >
              {review === "invite" ? "Send invitation" : `Share ${selected.length}`}
            </Button>
          </div>
        </dialog>
      )}
    </>
  );
}

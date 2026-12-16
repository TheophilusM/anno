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

import { useEffect, useMemo, useState } from "react";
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
import { CATEGORIES, KINDS } from "@/lib/types";
import { day, initials, money } from "@/lib/format";
import { format } from "date-fns";
import { Button, Card, CardHead, Input } from "@/components/ui/primitives";
import { Select } from "@/components/ui/Select";
import { PageBanner } from "@/components/patterns/PageBanner";
import { KPICard, KPIRow } from "@/components/patterns/KPICard";
import { Filter, PageActions } from "@/components/patterns/PageActions";
import { EmptyState, ItemRow, KindChip } from "@/components/patterns/ItemRow";
import { TabNavigation, type Tab } from "@/components/ui/TabNavigation";
import { PAGE_SIZE, Pager } from "@/components/ui/Pager";

export default function SharingPage() {
  const {
    plan,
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
    refresh,
    sync,
  } = usePlan();

  const [tab, setTab] = useState("mine");
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState("all");
  const [page, setPage] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [email, setEmail] = useState("");

  const live = mode === "drive";

  useEffect(() => {
    if (live) void loadSharing();
  }, [live, loadSharing]);

  useEffect(() => setPage(0), [tab, query, only]);

  const mine = useMemo(
    () =>
      [...plan.items]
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

  async function apply(on: boolean) {
    if (!picked.length) return;
    await setShared(picked, on);
    setPicked([]);
  }

  return (
    <>
      <PageBanner
        title="Sharing"
        description="Grant someone access once. After that you decide item by item what they see, and everything you do not tick stays yours alone."
        icon={Users}
        onRefresh={() => void refresh()}
        isSyncing={sync === "saving"}
      />

      <KPIRow>
        <KPICard index={0} title="People" value={people.length} subtitle="can see your shared items" icon={Users} />
        <KPICard index={1} title="You share" value={sharedCount} subtitle={`of ${plan.items.length} items in ${year}`} icon={Share2} />
        <KPICard index={2} title="Shared with you" value={sharedWithMe.length} subtitle={`from ${owners} ${owners === 1 ? "person" : "people"}`} icon={Inbox} />
        <KPICard index={3} title="Kept private" value={plan.items.length - sharedCount} subtitle="nobody else can see these" icon={Eye} />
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
        {tab === "mine" && (
          <>
            <Filter label="Showing" htmlFor="sh-only">
              <Select
                id="sh-only"
                value={only}
                onChange={setOnly}
                className="w-40"
                options={[
                  { value: "all", label: "Everything" },
                  { value: "shared", label: "Only shared" },
                  { value: "private", label: "Only private" },
                ]}
              />
            </Filter>
            {picked.length > 0 && (
              <>
                <Button onClick={() => void apply(false)} disabled={shareBusy}>
                  Keep {picked.length} private
                </Button>
                <Button variant="primary" onClick={() => void apply(true)} disabled={shareBusy}>
                  <Share2 size={15} /> Share {picked.length}
                </Button>
              </>
            )}
            {picked.length === 0 && (
              <Button
                variant="primary"
                disabled={!live || shareBusy || plan.items.length === 0}
                onClick={() => void setShared(plan.items.map((i) => i.id), true)}
              >
                <Share2 size={15} /> Share the whole year
              </Button>
            )}
          </>
        )}
      </PageActions>

      <TabNavigation tabs={tabs} activeTab={tab} onTabChange={setTab} />

      {!live && (
        <Card>
          <EmptyState
            title="Sharing needs your Google account"
            body="It works by granting someone access to a calendar in your account, so there is nothing to grant while you are looking at the demo."
          />
        </Card>
      )}

      {live && shareNote && (
        <p className="rounded-xl border border-primary/15 bg-muted px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
          {shareNote}
        </p>
      )}

      {live && tab === "mine" && (
        <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
          <Card>
            <CardHead
              title={`${mine.length} item${mine.length === 1 ? "" : "s"}`}
              subtitle="Tick what they should see"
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
                            {format(day(i.date), "d")}
                          </div>
                          <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            {format(day(i.date), "MMM")}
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
            <CardHead title="Who can see them" subtitle="Granted once, then it stays" />
            <div className="px-5 py-5">
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!email.includes("@")) return;
                  void addPerson(email);
                  setEmail("");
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
                    placeholder="Their Google address"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <Button type="submit" variant="primary" disabled={shareBusy}>
                  {shareBusy ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />}
                </Button>
              </form>

              {people.length === 0 ? (
                <p className="mt-4 text-[12.5px] leading-relaxed text-muted-foreground">
                  Nobody yet. It has to be a Google address, because the permission is granted
                  through Google rather than held by this app - which is also why revoking it
                  works even if Anno never runs again.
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
                They see what you tick and nothing else - not the year, not the file, not the
                items you leave alone. They cannot edit yours either. If they want one in their
                own year they copy it, and the copy is theirs.
              </p>
            </div>
          </Card>
        </div>
      )}

      {live && tab === "theirs" && (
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
                <Button onClick={() => void loadSharing()} disabled={shareBusy}>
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
                          <span className="tabular-nums">{money(s.item.budget)}</span>
                        )}
                      </div>
                    </div>
                    <Button size="sm" onClick={() => copyShared(s)}>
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
    </>
  );
}

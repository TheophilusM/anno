"use client";

/*
 * Module: Storage page
 * Purpose: what Anno is connected to, and where the data actually sits.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * This page exists because the ownership claim on the sign-in screen is only
 * worth something if the user can check it. Every statement here comes with the
 * link that proves it.
 */

import { useMemo, useState } from "react";
import {
  CalendarCheck,
  CalendarSync,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FolderOpen,
  HardDriveDownload,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import { folderUrl } from "@/lib/drive";
import { calendarUrl } from "@/lib/calendar";
import { CURRENCIES, CURRENCY_KEYS, initials, money } from "@/lib/format";
import { Select } from "@/components/ui/Select";
import { Button, Card, CardHead } from "@/components/ui/primitives";
import { PageBanner } from "@/components/patterns/PageBanner";
import { KPICard, KPIRow } from "@/components/patterns/KPICard";
import { PageActions } from "@/components/patterns/PageActions";
import { GeminiCard } from "@/components/patterns/GeminiCard";
import { NotifyCard } from "@/components/patterns/NotifyCard";
import { InstallCard } from "@/components/patterns/InstallPrompt";
import { CalendarPullDialog } from "@/components/patterns/CalendarPullDialog";

export default function StoragePage() {
  const {
    plan, year, years, mode, account, lastSaved, sync,
    signOut, syncYearToCalendar, calendarBusy, calendarNote, setCurrencyCode,
  } = usePlan();
  const [copied, setCopied] = useState(false);
  const [pulling, setPulling] = useState(false);

  const onCalendar = useMemo(
    () => plan.items.filter((i) => i.calendarEventId).length,
    [plan.items],
  );
  const committed = useMemo(
    () => plan.items.reduce((s, i) => s + i.budget, 0),
    [plan.items],
  );

  const drive = folderUrl();
  const live = mode === "drive";

  function exportJson() {
    const blob = new Blob([JSON.stringify(plan, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `anno-${year}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  const services = [
    {
      icon: FolderOpen,
      hex: "var(--info)",
      name: "Google Drive",
      state: live ? "Connected" : "Not connected",
      body: live
        ? `One folder called Anno holding anno-${year}.json and a file for every other year you plan. Open it, read it, copy it, take it elsewhere. Nothing is locked to this app.`
        : "You are looking around rather than signed in, so nothing has been written to Drive. Sign in and the folder is created on your first save.",
      link: live && drive ? { href: drive, label: "Open the folder in Drive" } : null,
    },
    {
      icon: CalendarCheck,
      hex: "var(--success)",
      name: "Google Calendar",
      state: live ? (onCalendar ? `${onCalendar} written` : "Connected, nothing written") : "Not connected",
      body: live
        ? "A calendar of its own, named Anno, so your plans show up beside your normal appointments on every device without mixing into them. Hide it or delete it and nothing else of yours is touched."
        : "Sign in to write the year into a calendar that follows you onto your phone.",
      link: live ? { href: calendarUrl(), label: "Open it in Google Calendar" } : null,
    },
    {
      icon: Mail,
      hex: "var(--warning)",
      name: "Gmail",
      state: "Not yet",
      body: "The one that will earn its keep: read-only access that finds the booking confirmation, the quote and the receipt, and files them against the thing they belong to. It needs a Google review before anyone other than the developer can switch it on, so it comes after the rest is being used.",
      link: null,
    },
  ];

  return (
    <>
      <PageBanner
        title="Your Google account"
        description="Anno has no database and no server of its own. Everything it knows lives in your account, in files and a calendar you can open yourself."
        icon={ShieldCheck}
      />

      <KPIRow>
        <KPICard index={0} title="Items held" value={plan.items.length} subtitle={`in ${year}`} icon={HardDriveDownload} />
        <KPICard index={1} title="Years on file" value={years.length} subtitle={years.join(", ")} icon={Clock} />
        <KPICard index={2} title="On your calendar" value={onCalendar} subtitle={`of ${plan.items.length} items`} icon={CalendarCheck} />
        <KPICard index={3} title="Committed" value={money(committed)} subtitle="across this year" icon={CheckCircle2} />
      </KPIRow>

      <PageActions>
        <Button onClick={exportJson}>
          <Download size={15} /> {copied ? "Downloaded" : "Export this year"}
        </Button>
        {drive && (
          <a href={drive} target="_blank" rel="noreferrer">
            <Button>
              <FolderOpen size={15} /> Open in Drive
            </Button>
          </a>
        )}
        <Button onClick={() => setPulling(true)} disabled={!live}>
          <CalendarSync size={15} /> Pull from Calendar
        </Button>
        <Button
          variant="primary"
          onClick={() => void syncYearToCalendar()}
          disabled={!live || calendarBusy || plan.items.length === 0}
        >
          <RefreshCw size={15} className={calendarBusy ? "animate-spin" : undefined} />
          Sync {plan.items.length} to Calendar
        </Button>
      </PageActions>

      {calendarNote && (
        <p className="rounded-lg border border-primary/15 bg-card px-4 py-2.5 text-[12.5px] text-muted-foreground">
          {calendarNote}
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-5">
          <GeminiCard />
          <NotifyCard />
          <InstallCard />
          {services.map(({ icon: Icon, hex, name, state, body, link }) => (
            <Card key={name}>
              <div className="flex items-start gap-4 px-5 py-5">
                <div
                  className="shrink-0 rounded-xl p-3"
                  style={{ backgroundColor: `${hex}14`, color: hex }}
                >
                  <Icon size={19} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-[15px] font-bold tracking-tight text-foreground">{name}</h3>
                    <span
                      className="rounded-md border px-2 py-0.5 text-[11px] font-semibold"
                      style={{ color: hex, backgroundColor: `${hex}0D`, borderColor: `${hex}33` }}
                    >
                      {state}
                    </span>
                  </div>
                  <p className="mt-2 text-[13px] leading-[1.7] text-muted-foreground">{body}</p>
                  {link && (
                    <a
                      href={link.href}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--info)] hover:underline"
                    >
                      {link.label}
                      <ExternalLink size={13} />
                    </a>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>

        <div className="space-y-5">
          <Card>
            <CardHead
              title="Currency"
              subtitle="What every figure in Anno is counted in."
            />
            <div className="px-5 py-5">
              <Select
                aria-label="Currency"
                value={plan.currency ?? "USD"}
                onChange={setCurrencyCode}
                className="w-full sm:w-72"
                options={CURRENCY_KEYS.map((c) => ({
                  value: c,
                  label: `${CURRENCIES[c].label} (${CURRENCIES[c].symbol.trim()})`,
                  hint: c,
                }))}
              />
              <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">
                This only changes how amounts are written. Anno does not convert
                anything, because it has no rate to convert at and inventing one
                would be worse than leaving the number alone.
              </p>
            </div>
          </Card>

          <Card>
            <CardHead title="Signed in as" />
            <div className="px-5 py-5">
              {account ? (
                <div className="flex items-center gap-3">
                  <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-primary text-[13px] font-bold text-white">
                    {account.picture ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={account.picture} alt="" className="h-full w-full object-cover" />
                    ) : (
                      initials(account.name)
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-semibold text-foreground">
                      {account.name}
                    </div>
                    <div className="truncate text-[12.5px] text-muted-foreground">{account.email}</div>
                  </div>
                </div>
              ) : (
                <p className="text-[13px] leading-relaxed text-muted-foreground">
                  Nobody. You are looking around with a worked year that lives in this browser
                  and goes no further.
                </p>
              )}

              <div className="mt-5 border-t border-primary/5 pt-4">
                <dl className="grid grid-cols-[92px_1fr] gap-x-4 gap-y-2.5 text-[13px]">
                  <dt className="text-muted-foreground">Storing in</dt>
                  <dd className="text-foreground">{live ? "Google Drive" : "This browser"}</dd>
                  <dt className="text-muted-foreground">Last saved</dt>
                  <dd className="text-foreground tabular-nums">
                    {sync === "error"
                      ? "failed"
                      : lastSaved
                        ? lastSaved.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                        : "nothing changed yet"}
                  </dd>
                  <dt className="text-muted-foreground">File</dt>
                  <dd className="truncate text-foreground">anno-{year}.json</dd>
                </dl>
              </div>

              <Button variant="ghost" className="mt-5 w-full justify-start px-0" onClick={signOut}>
                <LogOut size={15} /> {account ? "Sign out" : "Leave the demo"}
              </Button>
            </div>
          </Card>

          <Card>
            <CardHead title="What Anno can see" />
            <div className="space-y-3 px-5 py-5 text-[13px] leading-[1.7] text-muted-foreground">
              <p>
                The Drive permission is the narrow one: it only ever shows this app files it
                created itself. The rest of your Drive is invisible to it, and always was.
              </p>
              <p>
                The Calendar permission is broader because Google does not offer a narrow one,
                so Anno keeps itself to the calendar it made and never writes to your primary.
              </p>
              <p>
                Revoking either at myaccount.google.com stops the app dead and leaves every file
                and event exactly where it is. That is the whole arrangement.
              </p>
              <a
                href="https://myaccount.google.com/permissions"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-[var(--info)] hover:underline"
              >
                Review what you have granted
                <ExternalLink size={13} />
              </a>
            </div>
          </Card>
        </div>
      </div>
      <CalendarPullDialog open={pulling} onClose={() => setPulling(false)} />
    </>
  );
}

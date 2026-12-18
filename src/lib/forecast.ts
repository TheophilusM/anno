import { addDays, addMonths, differenceInCalendarDays, differenceInCalendarMonths, format, parseISO } from "date-fns";
import { paymentDate, unpaid, funding } from "./payment";
import type { YearPlan } from "./types";

export type Frequency = "monthly" | "fortnightly" | "weekly";

function preference(key: string) {
  return localStorage.getItem(key) ?? sessionStorage.getItem(key);
}

export function saveSchedule(scope: string, anchor: string, frequency: Frequency) {
  localStorage.setItem(scope + ".first", anchor);
  localStorage.setItem(scope + ".frequency", frequency);
}

export function paySchedule(scope: string, today: string) {
  const saved = preference(scope + ".first");
  const cadence = preference(scope + ".frequency");
  const frequency: Frequency = cadence === "weekly" || cadence === "fortnightly" ? cadence : "monthly";
  const confirmed = !!saved && /^\d{4}-\d{2}-\d{2}$/.test(saved) && Number.isFinite(parseISO(saved).getTime()) && cadence === frequency;
  const anchor = confirmed ? saved : today;
  if (confirmed && !localStorage.getItem(scope + ".first")) saveSchedule(scope, anchor, frequency);
  if (anchor >= today) return { first: anchor, frequency, anchor, confirmed };
  const start = parseISO(anchor);
  const now = parseISO(today);
  const step = frequency === "weekly" ? 7 : 14;
  let next: Date;
  if (frequency === "monthly") {
    const months = differenceInCalendarMonths(now, start);
    next = addMonths(start, months);
    if (next < now) next = addMonths(start, months + 1);
  } else {
    next = addDays(start, Math.ceil(differenceInCalendarDays(now, start) / step) * step);
  }
  return { first: format(next, "yyyy-MM-dd"), frequency, anchor, confirmed };
}

export function forecastHorizons(years: YearPlan[], year: number) {
  return [...new Set(years.flatMap((p) => [p.year, ...p.items.map((i) => Number(i.paymentDue?.slice(0, 4)))]))]
    .filter((y) => y >= year).sort((a, b) => a - b);
}

export function forecastThrough(scope: string, year: number, horizons: number[]) {
  const key = scope + ".through." + year;
  const end = Number(preference(key));
  if (!horizons.includes(end)) return year;
  if (!localStorage.getItem(key)) localStorage.setItem(key, String(end));
  return end;
}

export function forecast(years: YearPlan[], currency: string, today: string, first: string, frequency: Frequency, through?: number, anchor = first) {
  const rows = years.flatMap((p) => p.items
    .filter((i) => paymentDate(i) && (!through || paymentDate(i) <= through + "-12-31") && unpaid(i))
    .map((item) => ({
      item, year: p.year, currency: p.currency ?? "USD",
      due: paymentDate(item), cents: funding(item).needed, unpaid: unpaid(item),
    })));
  const plans = rows.filter((r) => r.currency === currency).sort((a, b) => a.due.localeCompare(b.due));
  const start = parseISO(first);
  const original = parseISO(anchor);
  const months = differenceInCalendarMonths(start, original);
  const paydays: { date: string; cents: number }[] = [];
  const last = plans.filter((p) => p.cents > 0).at(-1)?.due ?? "";
  if (first >= today && Number.isFinite(start.getTime())) {
    for (let n = 0; ; n++) {
      // Anchor to the original day so a 31st payday recovers after February.
      const day = frequency === "monthly" ? addMonths(original, months + n) : addDays(start, n * (frequency === "weekly" ? 7 : 14));
      const date = format(day, "yyyy-MM-dd");
      if (date > last) break;
      paydays.push({ date, cents: 0 });
    }
  }
  let count = 0;
  let now = 0;
  let total = 0;
  const lines = plans.map((row) => {
    while (count < paydays.length && paydays[count].date <= row.due) count++;
    total += row.cents;
    if (!count) now += row.cents;
    const share = count ? Math.floor(row.cents / count) : 0;
    const extra = row.cents % (count || 1);
    for (let i = 0; i < count; i++) paydays[i].cents += share + Number(i < extra);
    return { ...row, count, next: share + Number(extra > 0) };
  });
  return { lines, paydays, now, total, excluded: rows.length - plans.length };
}

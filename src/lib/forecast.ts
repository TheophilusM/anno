import { addDays, addMonths, format, parseISO } from "date-fns";
import type { YearPlan } from "./types";

export type Frequency = "monthly" | "fortnightly" | "weekly";

export function paySchedule(scope: string, today: string) {
  const saved = sessionStorage.getItem(scope + ".first");
  const cadence = sessionStorage.getItem(scope + ".frequency");
  const frequency: Frequency = cadence === "weekly" || cadence === "fortnightly" ? cadence : "monthly";
  return { first: saved && saved >= today ? saved : today, frequency };
}

export function forecast(years: YearPlan[], currency: string, today: string, first: string, frequency: Frequency) {
  const rows = years.flatMap((p) => p.items
    .filter((i) => !i.completedAt && i.date && i.budget > i.spent)
    .map((item) => ({
      item, year: p.year, currency: p.currency ?? "USD",
      cents: Math.round(item.budget * 100) - Math.round(item.spent * 100),
    }))).filter((r) => r.cents > 0);
  const plans = rows.filter((r) => r.currency === currency).sort((a, b) => a.item.date.localeCompare(b.item.date));
  const start = parseISO(first);
  const paydays: { date: string; cents: number }[] = [];
  const last = plans.at(-1)?.item.date ?? "";
  if (first >= today && Number.isFinite(start.getTime())) {
    for (let n = 0; ; n++) {
      // Anchor to the original day so a 31st payday recovers after February.
      const day = frequency === "monthly" ? addMonths(start, n) : addDays(start, n * (frequency === "weekly" ? 7 : 14));
      const date = format(day, "yyyy-MM-dd");
      if (date > last) break;
      paydays.push({ date, cents: 0 });
    }
  }
  let count = 0;
  let now = 0;
  let total = 0;
  const lines = plans.map((row) => {
    while (count < paydays.length && paydays[count].date <= row.item.date) count++;
    total += row.cents;
    if (!count) now += row.cents;
    const share = count ? Math.floor(row.cents / count) : 0;
    const extra = row.cents % (count || 1);
    for (let i = 0; i < count; i++) paydays[i].cents += share + Number(i < extra);
    return { ...row, count, next: share + Number(extra > 0) };
  });
  return { lines, paydays, now, total, excluded: rows.length - plans.length };
}

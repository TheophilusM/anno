import { addDays, addMonths, format, parseISO } from "date-fns";
import { paymentDate, unpaid, funding } from "./payment";
import type { YearPlan } from "./types";

export type Frequency = "monthly" | "fortnightly" | "weekly";

export function paySchedule(scope: string, today: string) {
  const saved = sessionStorage.getItem(scope + ".first");
  const cadence = sessionStorage.getItem(scope + ".frequency");
  const frequency: Frequency = cadence === "weekly" || cadence === "fortnightly" ? cadence : "monthly";
  return { first: saved && saved >= today ? saved : today, frequency };
}

export function forecast(years: YearPlan[], currency: string, today: string, first: string, frequency: Frequency, through?: number) {
  const rows = years.flatMap((p) => p.items
    .filter((i) => paymentDate(i) && (!through || paymentDate(i) <= through + "-12-31") && unpaid(i))
    .map((item) => ({
      item, year: p.year, currency: p.currency ?? "USD",
      due: paymentDate(item), cents: funding(item).needed, unpaid: unpaid(item),
    })));
  const plans = rows.filter((r) => r.currency === currency).sort((a, b) => a.due.localeCompare(b.due));
  const start = parseISO(first);
  const paydays: { date: string; cents: number }[] = [];
  const last = plans.filter((p) => p.cents > 0).at(-1)?.due ?? "";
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

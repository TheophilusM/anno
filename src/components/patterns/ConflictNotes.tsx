import { format } from "date-fns";
import { usePlan } from "@/lib/plan-store";
import { conflicts, nextOpening, type Candidate } from "@/lib/conflicts";
import { day, money, whenLabel } from "@/lib/format";
import type { Item } from "@/lib/types";

export function ConflictNotes({ candidate, original, suggest, limit }: {
  candidate: Candidate;
  original: Item | null;
  suggest?: (date: string) => void;
  limit?: string;
}) {
  const { plan, otherYears, incomplete } = usePlan();
  if (!candidate.date || (candidate.end && candidate.end < candidate.date)) return null;
  const today = format(new Date(), "yyyy-MM-dd");
  const years = [plan, ...otherYears];
  const { clashes, late, shortfalls } = conflicts(candidate, original, years, today);
  if (!clashes.length && !late.length && !shortfalls.length && !incomplete) return null;
  const opening = clashes.length && suggest && limit && !incomplete
    ? nextOpening(candidate, years.flatMap((p) => p.items.filter((i) => i !== original)), limit, today)
    : null;
  const currency = years.find((p) => p.year === Number(candidate.date.slice(0, 4)))?.currency ?? "USD";
  return (
    <div role="status" className="space-y-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 text-[13px]">
      {incomplete && <p>Some years were unavailable for conflict checks.</p>}
      {clashes.length > 0 && <p>Overlaps {clashes.map((i) => i.title + " (" + whenLabel(i) + ")").join(", ")}.</p>}
      {opening && suggest && <button type="button" className="font-semibold text-primary hover:underline"
        onClick={() => suggest(opening)}>Try {format(day(opening), "EEE d MMM")} instead</button>}
      {late.length > 0 && <p>Check the preparation dates for {late.map((t) => t.text).join(", ")}. They fall in the past or after the start.</p>}
      {shortfalls.map((b) => <p key={b.id}>Plans and separate expenses exceed expected income in {b.name} by {currency === (plan.currency ?? "USD") ? money(b.gap) : currency + " " + b.gap.toFixed(2)}.</p>)}
    </div>
  );
}

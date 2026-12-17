import { addDays, format, parseISO, startOfWeek, subDays } from "date-fns";
import type { Item } from "./types";

export const topics = {
  tasks: "Preparation deadlines",
  payments: "Unpaid plans with a budget",
  weekly: "Monday summary",
};
export type Topic = keyof typeof topics;
export type Alert = { id: string; date: string; title: string; detail: string };

export function agenda(items: Item[], enabled: Topic[], from: string, to: string): Alert[] {
  const alerts: Alert[] = [];
  if (!enabled.length) return alerts;
  const weeks = new Map<string, string[]>();
  const iso = (d: Date) => format(d, "yyyy-MM-dd");
  const last = iso(addDays(parseISO(to), 6));
  function include(date: string, title: string, id: string, topic?: Topic) {
    if (!date || date < from || date > last) return;
    const day = parseISO(date);
    const label = format(day, "EEE d MMM");
    if (topic && enabled.includes(topic)) {
      const before = iso(subDays(day, 1));
      if (before >= from && before <= to) {
        alerts.push({ id, date: before, title, detail: "Due " + label });
      }
    }
    if (!enabled.includes("weekly")) return;
    const monday = iso(startOfWeek(day, { weekStartsOn: 1 }));
    if (monday < from || monday > to) return;
    const list = weeks.get(monday) ?? [];
    list.push(label + " - " + title);
    weeks.set(monday, list);
  }
  for (const item of items) {
    if (item.completedAt) continue;
    const payment = item.budget > item.spent;
    include(item.date, (payment ? "Payment for " : "") + item.title, "pay-" + item.id, payment ? "payments" : undefined);
    for (const task of item.checklist) {
      if (!task.done && task.due) include(task.due, task.text + " / " + item.title, "task-" + item.id + "-" + task.id, "tasks");
    }
  }
  for (const [date, entries] of weeks) {
    alerts.push({ id: "week-" + date, date, title: "This week in Anno", detail: entries.join("\n") });
  }
  return alerts.sort((a, b) => a.date.localeCompare(b.date));
}

/*
 * Module: reminders
 * Purpose: keep the form, imports, assistant and calendar on the same reminder times.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */

export const REMINDERS = [
  "none",
  "On the day",
  "15 minutes before",
  "30 minutes before",
  "1 hour before",
  "1 day before",
  "1 week before",
  "2 weeks before",
  "4 weeks before",
];

const MINUTES = { minute: 1, hour: 60, day: 1440, week: 10080, month: 43200 };
const MAX_LEAD = 4 * MINUTES.week;

// Older plans allowed months and free text. Google accepts at most four weeks.
export function leadMinutes(remind: string): number | null {
  if (/^on the day$/i.test(remind)) return 0;
  const match = /^(\d+)\s*(minute|hour|day|week|month)s? before$/i.exec(remind.trim());
  if (!match) return null;
  const unit = match[2].toLowerCase() as keyof typeof MINUTES;
  return Math.min(Number(match[1]) * MINUTES[unit], MAX_LEAD);
}

export function calendarReminderLabel(remind: string): string {
  const minutes = leadMinutes(remind);
  if (minutes === null) return remind === "none" ? "None" : "Choose a reminder time";
  if (minutes === MAX_LEAD) return "4 weeks before";
  return minutes === 0 ? "At the start" : remind;
}

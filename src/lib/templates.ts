import { format, parseISO, subDays } from "date-fns";
import type { Kind, Category } from "./types";

export type Template = {
  label: string;
  kind: Kind;
  category: Category;
  tasks: [string, number][];
  costs: string[];
};

export const templates: Template[] = [
  {
    label: "Family holiday", kind: "trip", category: "event",
    tasks: [["Check passports and leave", 60], ["Book travel and accommodation", 42], ["Arrange travel insurance", 14], ["Pack and check in", 1]],
    costs: ["Travel", "Accommodation", "Meals and activities"],
  },
  {
    label: "School term and fees", kind: "money", category: "task",
    tasks: [["Confirm fees and payment dates", 28], ["Buy uniforms and stationery", 14], ["Pay fees and keep the receipt", 7], ["Confirm transport", 2]],
    costs: ["Fees", "Uniforms and stationery", "Transport"],
  },
  {
    label: "Birthday", kind: "celebration", category: "event",
    tasks: [["Choose a venue and guest list", 28], ["Send invitations", 21], ["Order a cake", 7], ["Collect the gift", 2]],
    costs: ["Venue", "Food and cake", "Gift"],
  },
  {
    label: "Wedding", kind: "celebration", category: "event",
    tasks: [["Book the venue", 180], ["Confirm suppliers", 120], ["Send invitations", 90], ["Confirm guest numbers", 21], ["Settle balances", 7]],
    costs: ["Venue and catering", "Outfits", "Photography and music"],
  },
  {
    label: "Vehicle service and insurance", kind: "routine", category: "appointment",
    tasks: [["Compare renewal quotes", 30], ["Book a service", 14], ["Renew cover", 3]],
    costs: ["Service", "Parts", "Insurance"],
  },
  {
    label: "Home improvements", kind: "project", category: "project",
    tasks: [["List the work and take measurements", 42], ["Compare quotes", 28], ["Order materials", 14], ["Confirm the start date", 3]],
    costs: ["Materials", "Labour", "Contingency"],
  },
  {
    label: "Professional qualification", kind: "milestone", category: "goal",
    tasks: [["Check entry requirements", 120], ["Register and pay", 90], ["Set a study schedule", 84], ["Take a practice exam", 14]],
    costs: ["Registration", "Study materials", "Exam fees"],
  },
];

export function preparation(tasks: Template["tasks"], date: string) {
  return tasks.map(([text, days], index) => ({
    id: String(index), text: text.trim(), done: false,
    due: date ? format(subDays(parseISO(date), days), "yyyy-MM-dd") : null,
  })).filter((task) => task.text);
}

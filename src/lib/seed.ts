/*
 * Module: seed
 * Purpose: a worked year, for the demo and for an empty account that asks.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */

import { KIND_CATEGORY, newId, type Category, type Item, type Weight, type YearPlan } from "./types";

function item(
  partial: Omit<Item, "id" | "createdAt" | "updatedAt" | "checklist" | "links" | "category" | "weight"> & {
    category?: Category;
    weight?: Weight;
    checklist?: [string, boolean, string?][];
    links?: [string, Item["links"][number]["source"]][];
  },
): Item {
  const now = new Date().toISOString();
  const { checklist = [], links = [], category, weight, ...rest } = partial;
  return {
    ...rest,
    category: category ?? KIND_CATEGORY[rest.kind],
    weight: weight ?? "normal",
    id: newId(),
    createdAt: now,
    updatedAt: now,
    checklist: checklist.map(([text, done, due]) => ({ id: newId("c"), text, done, due })),
    links: links.map(([title, source]) => ({ id: newId("l"), title, source })),
  };
}

export function seedYear(year: number): YearPlan {
  const y = String(year);
  return {
    schemaVersion: 1,
    year,
    updatedAt: new Date().toISOString(),
    items: [
      item({
        kind: "money",
        title: "School fees, term one",
        weight: "minor",
        date: `${y}-01-09`,
        end: null,
        where: null,
        budget: 1600,
        spent: 0,
        people: [],
        note: "Due the week before term opens. Set the transfer on the Friday before so it clears in time.",
        remind: "1 week before",
        checklist: [["Confirm the amount with the bursar", false], ["Make the transfer", false]],
        links: [["Fee structure", "Gmail"]],
      }),
      item({
        kind: "milestone",
        title: "Anesu starts Grade 1",
        date: `${y}-01-11`,
        end: null,
        where: null,
        budget: 300,
        spent: 180,
        people: ["Anesu"],
        note: "Uniform, shoes, the whole list. Photograph on the first morning.",
        remind: "2 weeks before",
        checklist: [["Uniform", true], ["Shoes", false], ["Stationery list", false]],
        links: [["Grade 1 welcome pack", "Gmail"]],
      }),
      item({
        kind: "routine",
        title: "Study block, Tuesday and Thursday",
        date: `${y}-01-12`,
        end: `${y}-05-14`,
        where: null,
        budget: 0,
        spent: 0,
        people: [],
        note: "Two hours after the kids are down. Protect it. If a week gets eaten, make it up on the Saturday rather than skipping.",
        remind: "1 day before",
      }),
      item({
        kind: "celebration",
        title: "Tendai's eighth birthday",
        repeat: "yearly" as const,
        date: `${y}-02-14`,
        end: null,
        where: "Home, Borrowdale",
        budget: 450,
        spent: 120,
        people: ["Tendai", "Rumbi", "Gogo"],
        note: "Keep it small this year. He asked for a dinosaur cake and the trampoline place, so book the slot early - February half term fills up.",
        remind: "2 weeks before",
        checklist: [
          ["Book the trampoline slot", true],
          ["Order the cake", true],
          ["Send invites to the class group", false],
          ["Buy party bags", false],
          ["Collect balloons on the morning", false],
        ],
        links: [["Cake quote", "Gmail"], ["Booking confirmation", "Gmail"], ["Invite list", "Drive"]],
      }),
      item({
        kind: "trip",
        title: "Cape Town, family week",
        weight: "major",
        date: `${y}-02-27`,
        end: `${y}-03-06`,
        where: "Cape Town",
        budget: 4200,
        spent: 1850,
        people: ["Rumbi", "Tendai", "Anesu"],
        note: "Flying out of Harare, Saturday to Saturday. Half term overlaps so the kids miss nothing. Still deciding between the apartment in town and the place in Muizenberg - Muizenberg is cheaper but we would need a car the whole week.",
        remind: "4 weeks before",
        checklist: [
          ["Book flights", true],
          ["Renew Anesu's passport", true],
          ["Choose accommodation", false, `${y}-01-25`],
          ["Car hire", false],
          ["Travel insurance", false, `${y}-02-20`],
          ["Tell the bank about the card", false],
        ],
        links: [["Flight booking", "Gmail"], ["Muizenberg listing", "Link"], ["Packing list", "Drive"]],
      }),
      item({
        kind: "project",
        title: "Finish the garden room",
        weight: "major",
        date: `${y}-04-01`,
        end: `${y}-06-30`,
        where: "Home",
        budget: 3000,
        spent: 400,
        people: ["Mr Chuma"],
        note: "Slab is down. Walls and roof over the Easter break, then wiring and plaster through May. Not in a rush, but it should be usable by winter.",
        remind: "1 week before",
        checklist: [
          ["Get three quotes for the roof", true],
          ["Order timber", false],
          ["Electrician for the wiring", false],
          ["Paint", false],
        ],
        links: [["Roof quotes", "Drive"]],
      }),
      item({
        kind: "milestone",
        title: "Certification exam",
        date: `${y}-05-20`,
        end: null,
        where: "Online, proctored",
        budget: 150,
        spent: 0,
        people: [],
        note: "Booked for a Thursday morning. The study blocks in January are what pay for this one.",
        remind: "4 weeks before",
        checklist: [
          ["Book the exam slot", false],
          ["Finish the course", false],
          ["Two practice exams above 80", false],
        ],
      }),
      item({
        kind: "money",
        title: "Car service and insurance renewal",
        weight: "minor",
        date: `${y}-07-15`,
        end: null,
        where: null,
        budget: 700,
        spent: 0,
        people: [],
        note: "Both fall in the same month. Shop the insurance rather than letting it auto-renew.",
        remind: "2 weeks before",
        checklist: [["Get two insurance quotes", false], ["Book the service", false]],
      }),
      item({
        kind: "celebration",
        title: "Our anniversary, ten years",
        repeat: "yearly" as const,
        weight: "major",
        date: `${y}-08-21`,
        end: null,
        where: "To be decided",
        budget: 800,
        spent: 0,
        people: ["Rumbi"],
        note: "Ten years is worth more than dinner. Two nights away, kids with Gogo. Start looking in April, not August.",
        remind: "4 weeks before",
        checklist: [
          ["Ask Gogo about the weekend", false],
          ["Shortlist three places", false],
          ["Book", false],
        ],
      }),
      item({
        kind: "trip",
        title: "Nyanga, long weekend",
        date: `${y}-10-02`,
        end: `${y}-10-05`,
        where: "Nyanga",
        budget: 600,
        spent: 0,
        people: ["Rumbi", "Tendai", "Anesu"],
        note: "Three nights at the cottage if it is free.",
        remind: "4 weeks before",
        checklist: [["Check cottage availability", false]],
      }),
    ],
  };
}

/*
 * Module: Calendar adoption tests
 * Purpose: what a calendar event becomes when it is brought into a year.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-19
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const { plansFromEvents } = load("lib/calendar-sync");

const NOW = "2026-12-19T00:00:00.000Z";

const event = (over = {}) => ({
  kind: "celebration", title: "Tendai's birthday", date: "2027-02-14",
  calendarId: "cal-1", eventId: "ev-1", ...over,
});

test("an all-day event takes the category its kind implies", () => {
  const [made] = plansFromEvents([event()], NOW);
  assert.equal(made.category, "event", "a celebration is an event, per KIND_CATEGORY");
  assert.equal(made.title, "Tendai's birthday");
});

test("an event with a time is an appointment whatever kind it matched", () => {
  const [made] = plansFromEvents([event({ kind: "project", time: "09:30", minutes: 45 })], NOW);
  assert.equal(made.category, "appointment", "a time is the thing that makes it an appointment");
  assert.equal(made.kind, "project", "the kind it was matched to is kept");
  assert.equal(made.time, "09:30");
});

test("an adopted plan remembers where it came from, so it is not pulled in twice", () => {
  const [made] = plansFromEvents([event()], NOW);
  assert.equal(made.sourceCalendarId, "cal-1");
  assert.equal(made.sourceEventId, "ev-1");
});

test("an adopted plan costs nothing and reminds about nothing until asked", () => {
  const [made] = plansFromEvents([event()], NOW);
  assert.equal(made.budget, 0);
  assert.equal(made.spent, 0);
  assert.equal(made.remind, "none");
  assert.equal(made.weight, "normal");
  assert.deepEqual(made.checklist, []);
});

test("every adopted plan gets its own id", () => {
  const made = plansFromEvents([event({ eventId: "a" }), event({ eventId: "b" })], NOW);
  assert.equal(made.length, 2);
  assert.notEqual(made[0].id, made[1].id);
});

test("both stamps are the moment of adoption", () => {
  const [made] = plansFromEvents([event()], NOW);
  assert.equal(made.createdAt, NOW);
  assert.equal(made.updatedAt, NOW);
});

test("nothing picked makes nothing", () => {
  assert.deepEqual(plansFromEvents([], NOW), []);
});

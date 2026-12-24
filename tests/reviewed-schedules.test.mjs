import test from "node:test";
import assert from "node:assert/strict";
import { reviewedSchedule } from "../site/reviewed-schedules.mjs";
import { dailyMarkup, dailySanghas } from "../public/assets/sangha-schedule.js";
import { matchesSangha } from "../public/assets/sangha-filters.js";

const path = {
  id: "path-of-peace-sangha",
  modality: "hybrid",
  name: "Path of Peace",
  location: "Franklin",
  meetingScheduleMode: "text",
  meetings: [],
  meetingDescription:
    "We meet Mondays: The 2nd week of the month in-person, all other weeks of the month on Zoom. contact us for an invitation.",
};
const lotus = {
  id: "lotus-pond-sangha",
  modality: "virtual",
  name: "Lotus Pond",
  location: "Online",
  meetingScheduleMode: "text",
  meetings: [],
  meetingDescription: "Thu 19:15 America/New_York fortnightly",
};
const tree = {
  id: "tree-house-sangha",
  modality: "in-person",
  meetingScheduleMode: "structured",
  description: "Meetings are hybrid. Contact Frances for the Zoom link.",
  meetings: [{ format: "in-person", days: ["monday"] }],
};
const on = (group, date) => dailySanghas([group], date + "T16:00:00Z");
const matches = (group, params) => matchesSangha(group, new URLSearchParams(params));

test("the second Monday is in Franklin and every other Monday is online, including a fifth Monday", () => {
  const group = reviewedSchedule(path);
  for (const date of [
    "2026-11-02",
    "2026-11-09",
    "2026-11-16",
    "2026-11-23",
    "2026-11-30",
    "2027-03-08",
    "2027-03-15",
  ]) {
    const { scheduled } = on(group, date);
    assert.equal(scheduled.length, 1);
    assert.equal(scheduled[0].time, "7:00–8:30 PM");
    assert.equal(
      scheduled[0].location,
      ["2026-11-09", "2027-03-08"].includes(date) ? "Franklin" : "Online",
    );
  }
  assert.equal(on(group, "2026-11-10").scheduled.length, 0);
  for (const modality of ["virtual", "in-person"])
    assert.ok(matches(group, { day: "monday", timeBand: "evening", modality }));
  assert.ok(!matches(group, { day: "tuesday" }));
});
test("Lotus Pond appears in Thursday evening searches without assigning an unverified date", () => {
  const group = reviewedSchedule(lotus);
  assert.ok(matches(group, { day: "thursday", timeBand: "evening", modality: "virtual" }));
  assert.ok(!matches(group, { day: "thursday", timeBand: "morning" }));
  for (const date of ["2026-12-17", "2026-12-24"]) {
    const model = on(group, date);
    assert.equal(model.scheduled.length, 0);
    assert.deepEqual(model.uncertain, [group]);
    assert.match(dailyMarkup(model), /Every other Thursday · Date unconfirmed/);
    assert.match(dailyMarkup(model), /7:15–9:15 PM/);
  }
  assert.equal(on(group, "2026-12-25").uncertain.length, 0);
});
test("Tree House uses the organizer’s explicit hybrid format for the meeting and filter", () => {
  const group = reviewedSchedule(tree);
  assert.equal(group.modality, "hybrid");
  assert.ok(matches(group, { day: "monday", modality: "hybrid" }));
  assert.equal(tree.meetings[0].format, "in-person");
});
test("new upstream details supersede reviews and unrelated groups pass through unchanged", () => {
  for (const input of [
    { ...path, meetingDescription: "Paused until spring." },
    { ...lotus, meetingScheduleMode: "structured", meetings: [{ format: "virtual" }] },
    { ...lotus, meetingDescription: "Thu 18:15 America/New_York fortnightly" },
    { ...lotus, id: "another-group" },
    { ...tree, description: "Meetings are in person." },
    { ...tree, meetings: [...tree.meetings, { format: "virtual" }] },
  ])
    assert.equal(reviewedSchedule(input), input);
});

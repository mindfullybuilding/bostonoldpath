import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { directoryView } from "../site/pages/find-a-sangha.mjs";
import { matchesSangha, weekdayOrder } from "../public/assets/sangha-filters.js";

const card = await readFile(
  new URL("../site/pages/partials/sangha-card.html", import.meta.url),
  "utf8",
);
const sangha = {
  id: "example-sangha",
  name: "Example Sangha",
  location: "Cambridge",
  address: "Example Street, Cambridge, MA",
  latLng: [42.37, -71.1],
  day: "Tuesday and Sunday",
  days: ["tuesday", "sunday"],
  time: "Varies by sitting",
  timeBand: "morning",
  modality: "hybrid",
  meetings: [
    { format: "in-person", days: ["tuesday"], timeBand: "morning", summary: "Tuesday morning" },
    { format: "virtual", days: ["sunday"], timeBand: "evening", summary: "Sunday evening" },
  ],
  description: "A group for weekly practice",
  meetingDescription: "Check with the organizer about holiday sittings.",
  registerUrl: "https://www.plumline.org/sanghas/example-sangha",
};

function filters(values) {
  const form = new FormData();
  for (const [key, value] of values) form.append(key, value);
  return form;
}

test("finder applies all schedule filters to one sitting and includes all groups by default", () => {
  assert.equal(matchesSangha(sangha, filters([])), true);
  assert.equal(matchesSangha(sangha, filters([["search", "  Cambridge  "]])), true);
  assert.equal(matchesSangha(sangha, filters([["search", "Somerville"]])), false);
  assert.equal(
    matchesSangha(
      sangha,
      filters([
        ["modality", "in-person"],
        ["day", "sunday"],
      ]),
    ),
    false,
  );
  assert.equal(
    matchesSangha(
      sangha,
      filters([
        ["day", "tuesday"],
        ["timeBand", "evening"],
      ]),
    ),
    false,
  );
  assert.equal(
    matchesSangha(
      sangha,
      filters([
        ["modality", "virtual"],
        ["day", "sunday"],
        ["timeBand", "evening"],
      ]),
    ),
    true,
  );
  assert.equal(
    matchesSangha(
      sangha,
      filters([
        ["day", "thursday"],
        ["day", "tuesday"],
      ]),
    ),
    true,
  );
});

test("text-only schedule is searchable without invented weekday or time metadata", () => {
  const textOnly = { ...sangha, meetings: [], days: [], timeBand: null };
  assert.equal(matchesSangha(textOnly, filters([["search", "weekly practice"]])), true);
  assert.equal(matchesSangha(textOnly, filters([["day", "tuesday"]])), false);
  assert.equal(matchesSangha(textOnly, filters([["timeBand", "evening"]])), false);
  assert.ok(weekdayOrder(undefined) > weekdayOrder("saturday"));
});

test("map and directions use reviewed venues, preserving links to local cards", () => {
  const venue = { ...sangha, publicVenue: true };
  const noPin = [
    { ...sangha, id: "withheld" },
    { ...venue, id: "approximate", approximate: true },
    { ...venue, id: "online", modality: "virtual" },
    { ...venue, id: "unknown", modality: null },
    { ...venue, id: "invalid", latLng: [95, -71] },
  ];
  const view = directoryView([venue, ...noPin], card, { useDirectoryMap: true });
  assert.deepEqual(view.mapVenues, [
    {
      id: venue.id,
      name: venue.name,
      location: venue.address,
      meetingTimes: ["In person · Tuesday morning", "Online · Sunday evening"],
      format: "",
      lat: 42.37,
      lng: -71.1,
    },
  ]);
  const singleMeeting = { ...venue, meetings: [{ dayLabel: "Tuesday", timeLabel: "7:00 PM" }] };
  assert.deepEqual(
    directoryView([singleMeeting], card, { useDirectoryMap: true }).mapVenues[0].meetingTimes,
    ["Tuesday, 7:00 PM"],
  );
  const textOnly = { ...venue, meetingScheduleMode: "text" };
  assert.deepEqual(
    directoryView([textOnly], card, { useDirectoryMap: true }).mapVenues[0].meetingTimes,
    [sangha.meetingDescription],
  );
  assert.match(view.groupsHTML, /id="example-sangha"/);
  assert.match(view.groupsHTML, /data-sort-day="sunday"/);
  assert.match(view.groupsHTML, /Tuesday morning/);
  assert.match(view.groupsHTML, /Sunday evening/);
  assert.match(view.groupsHTML, /Check with the organizer about holiday sittings/);
  assert.match(view.groupsHTML, /Get Directions/);
  const withheld = directoryView([noPin[0]], card, { useDirectoryMap: true });
  assert.doesNotMatch(withheld.groupsHTML, /Example Street|Get Directions/);
  for (const group of noPin.slice(1, 3)) {
    assert.doesNotMatch(
      directoryView([group], card, { useDirectoryMap: true }).groupsHTML,
      /Get Directions/,
    );
  }
});

test("Hybrid identifies a single hybrid sitting, not separate online and in-person meetings", () => {
  const hybrid = {
    ...sangha,
    publicVenue: true,
    meetings: [{ ...sangha.meetings[0], format: "hybrid" }],
  };
  const { mapVenues, groupsHTML } = directoryView([hybrid], card, { useDirectoryMap: true });
  const filter = filters([["modality", "hybrid"]]);
  assert.equal(matchesSangha(sangha, filter), false);
  assert.equal(matchesSangha(hybrid, filter), true);
  assert.equal(mapVenues[0].format, "Hybrid");
  assert.deepEqual(mapVenues[0].meetingTimes, ["Tuesday morning"]);
  assert.match(groupsHTML, /<dt>Format<\/dt>\s*<dd>Hybrid<\/dd>/);
});

test("town-level pins give joining guidance instead of directions to a town center", () => {
  for (const address of [
    "Bedford, Massachusetts 01730,  United States",
    "Belmont, Massachusetts 02478 United States",
    "Rockport, MA",
  ]) {
    const venue = { ...sangha, publicVenue: true, location: address, address };
    const view = directoryView([venue], card, { useDirectoryMap: true });
    assert.equal(view.mapVenues.length, 1);
    const guidance =
      address.split(",")[0] + ", MA · Contact the organizer for the meeting address.";
    assert.equal(view.mapVenues[0].location, guidance);
    assert.ok(view.groupsHTML.includes(guidance));
    assert.doesNotMatch(view.groupsHTML, /Get Directions|maps\/dir/);
  }
  const venue = {
    ...sangha,
    publicVenue: true,
    address: "Orange Door Collaborative, Cambridge, MA 02139",
  };
  const view = directoryView([venue], card, { useDirectoryMap: true });
  assert.match(view.groupsHTML, /Get Directions/);
  assert.equal(view.mapVenues[0].location, venue.address);
});

test("preview cards escape upstream content and reject unsafe contact URLs", () => {
  const raw = {
    ...sangha,
    description: "<img onerror=alert(1)>",
    registerUrl: "javascript:alert(2)",
  };
  const { groupsHTML } = directoryView([raw], card, { useDirectoryMap: true });
  assert.doesNotMatch(groupsHTML, /<img|href="javascript:/);
  assert.match(groupsHTML, /&lt;img/);
  assert.match(groupsHTML, /Ask MCGB for Organizer Contact/);
});

test("Songbird pairs each format with one readable recurrence and time range", async () => {
  const { sanghas } = JSON.parse(
    await readFile(new URL("../site/plumline-directory.json", import.meta.url), "utf8"),
  );
  const group = sanghas.find(({ id }) => id === "peaceful-songbird-sangha");
  const { groupsHTML, mapVenues } = directoryView([group], card, { useDirectoryMap: true });
  assert.deepEqual(mapVenues[0].meetingTimes, [
    "In person · Third Saturday of the month, 9:30 AM–11:30 AM",
    "Online · Saturday, 9:30 AM–11:00 AM · weekly",
  ]);
  assert.equal(mapVenues[0].format, "");

  assert.match(
    groupsHTML,
    /<strong>In person<\/strong>\s*<span>Third Saturday of the month, 9:30 AM–11:30 AM<\/span>/,
  );
  assert.match(
    groupsHTML,
    /<strong>Online<\/strong>\s*<span>Saturday, 9:30 AM–11:00 AM · weekly<\/span>/,
  );
  assert.doesNotMatch(groupsHTML, /America\/New_York|<h3>Schedule Notes<\/h3>|Hybrid/);
  assert.match(
    groupsHTML,
    /<dt>Where<\/dt>[\s\S]*68 Bradeen St[\s\S]*Get Directions[\s\S]*<dt>When<\/dt>/,
  );
  assert.match(
    groupsHTML,
    /<details[\s\S]*<h3>About<\/h3>[\s\S]*<dt>Languages<\/dt>\s*<dd>English<\/dd>/,
  );
  assert.match(groupsHTML, /<dt>Supported by<\/dt>\s*<dd>bostonoldpath\.org<\/dd>/);
});

test("schedule notes preserve organizer guidance and partial cards omit empty details", () => {
  const group = {
    ...sangha,
    meetings: [{ ...sangha.meetings[0], description: "Holiday times vary." }],
  };
  const { groupsHTML } = directoryView(
    [
      {
        ...group,
        meetingDescription: "Tuesday morning; Holiday times vary.; Please arrive early.",
      },
    ],
    card,
  );
  assert.equal(groupsHTML.match(/Tuesday morning/g)?.length, 1);
  assert.equal(groupsHTML.match(/Holiday times vary\./g)?.length, 1);
  assert.match(groupsHTML, /Please arrive early\./);
  const partial = directoryView(
    [{ id: "partial", name: "Partial listing", modality: "virtual" }],
    card,
  );
  assert.doesNotMatch(partial.groupsHTML, /<details|<dt>When|<dt>Where/);
  assert.match(partial.groupsHTML, /<dt>Format<\/dt>\s*<dd>Online<\/dd>/);
});

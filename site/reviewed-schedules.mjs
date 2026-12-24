// Apply local reviews only while the upstream data still says what was reviewed.
// Never write these display adjustments back into the synced Plumline snapshot.
const pathText =
  "We meet Mondays: The 2nd week of the month in-person, all other weeks of the month on Zoom. contact us for an invitation.";

function pathMeeting(format, dayLabel, positions) {
  return {
    format,
    days: ["monday"],
    dayLabel,
    timeLabel: "7:00 PM–8:30 PM",
    timeBand: "evening",
    durationMinutes: 90,
    rule: {
      freq: "monthly",
      interval: 1,
      // First month reviewed by MCGB. Ordinal positions select the actual Mondays.
      dtstart: "2026-11-01T19:00",
      tzid: "America/New_York",
      byweekday: ["mo"],
      bysetpos: positions,
    },
  };
}

export function reviewedSchedule(group) {
  const { id, modality, meetings, meetingScheduleMode, meetingDescription } = group;
  const textOnly = meetingScheduleMode === "text" && !meetings?.length;

  // https://fusf.org/community/programs-activities/path-peace-sangha/
  if (
    textOnly &&
    id === "path-of-peace-sangha" &&
    modality === "hybrid" &&
    meetingDescription === pathText
  ) {
    return {
      ...group,
      day: "Monday",
      days: ["monday"],
      time: "7:00 PM–8:30 PM",
      timeBand: "evening",
      meetingScheduleMode: "structured",
      meetingDescription: "Contact the organizer for an invitation.",
      meetings: [
        pathMeeting("in-person", "Second Monday of the month", [2]),
        pathMeeting("virtual", "All other Mondays on Zoom", [1, 3, 4, 5]),
      ],
    };
  }

  // https://plumline.org/sanghas/lotus-pond-sangha publishes the duration but no anchor.
  if (
    textOnly &&
    id === "lotus-pond-sangha" &&
    modality === "virtual" &&
    meetingDescription === "Thu 19:15 America/New_York fortnightly"
  ) {
    return {
      ...group,
      day: "Every other Thursday",
      days: ["thursday"],
      time: "7:15–9:15 PM",
      timeBand: "evening",
      meetingDescription: "Every other Thursday, 7:15–9:15 PM",
      unconfirmedWeek: true,
    };
  }

  // The organizer explicitly offers Zoom for this otherwise in-person listing.
  if (
    id === "tree-house-sangha" &&
    modality === "in-person" &&
    meetingScheduleMode === "structured" &&
    meetings?.length === 1 &&
    meetings[0].format === "in-person" &&
    group.description?.endsWith("Meetings are hybrid. Contact Frances for the Zoom link.")
  ) {
    return {
      ...group,
      modality: "hybrid",
      meetings: [{ ...meetings[0], format: "hybrid" }],
    };
  }
  return group;
}

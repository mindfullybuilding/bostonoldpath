import Mustache from "mustache";
import { config } from "../config.mjs";
import { calendarDateKey, monthModel, monthTable } from "../../public/assets/calendar-view.js";
import { firstMeetingDay } from "../../public/assets/sangha-filters.js";
const calendarToday = calendarDateKey(new Date());
const [calendarYear, calendarMonth] = calendarToday.split("-").map(Number);
const initialMonth = monthModel(calendarYear, calendarMonth - 1, [], "");
const filters = [
  [
    "modality",
    "Meeting Format",
    [
      ["in-person", "In person"],
      ["hybrid", "Hybrid"],
      ["virtual", "Online"],
    ],
  ],
  [
    "day",
    "Day",
    ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((x) => [
      x,
      x[0].toUpperCase() + x.slice(1),
    ]),
  ],
  [
    "timeBand",
    "Time of Day",
    [
      ["morning", "Morning"],
      ["afternoon", "Afternoon"],
      ["evening", "Evening"],
    ],
  ],
];

const meetingFormats = { "in-person": "In person", virtual: "Online", hybrid: "Hybrid" };

function isPublicVenue(sangha) {
  return (
    sangha.publicVenue === true &&
    ["in-person", "hybrid"].includes(sangha.modality) &&
    !sangha.approximate
  );
}

function venueCoordinates(sangha) {
  const [lat, lng] = sangha.latLng || [];
  if (Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180)
    return { lat, lng };
  return null;
}

// Plumline may supply a town center as the pin even when the venue is private.
function townOnlyLocation(value) {
  const match = value
    ?.trim()
    .match(
      /^([^,\d]+),\s*(?:MA|Massachusetts)(?:\s+\d{5}(?:-\d{4})?)?(?:,?\s+(?:United States|USA))?$/i,
    );
  return match?.[1].trim();
}

function organizerLink(value) {
  try {
    const url = new URL(value);
    if (["https:", "http:", "mailto:"].includes(url.protocol)) return url.href;
  } catch {
    return "";
  }
  return "";
}

const languageNames = new Intl.DisplayNames(["en"], { type: "language" });

function displayLanguage(code) {
  if (!code) return "";
  if (!/^[a-z]{2,3}(?:-[a-z0-9]+)*$/i.test(code)) return code;
  try {
    return languageNames.of(code);
  } catch {
    return code;
  }
}

function sanghaCardView(sangha, useDirectoryMap) {
  const { access, modality } = sangha;
  const registerUrl = organizerLink(sangha.registerUrl);
  const organizerLabel =
    {
      plumline: "Message via Plumline",
      profile: "View Plumline listing",
      group: "Visit sangha website",
    }[sangha.contactKind] || "Contact Organizer";
  const address = useDirectoryMap && sangha.publicVenue !== true ? "" : sangha.address;
  const town = modality !== "virtual" && townOnlyLocation(address || sangha.location);
  const coordinates = isPublicVenue(sangha) && venueCoordinates(sangha);
  const directionsDestination = address || (coordinates && `${coordinates.lat},${coordinates.lng}`);
  const canShowDirections = useDirectoryMap ? isPublicVenue(sangha) : modality !== "virtual";
  const directionsUrl =
    canShowDirections && !town && directionsDestination
      ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(directionsDestination)}`
      : "";
  const usesContactFallback =
    sangha.contactKind === "mcgb" || !registerUrl || /email[12]@gmail/.test(registerUrl);
  const showAccessDetails =
    access &&
    access.trim().toLowerCase() !== (address || sangha.location || "").trim().toLowerCase();
  const groupLanguages = [
    ...new Set((sangha.languages || []).map(displayLanguage).filter(Boolean)),
  ];
  const publishedSchedule = sangha.meetingDescription?.trim() || "";
  const meetings = sangha.meetingScheduleMode === "text" ? [] : sangha.meetings || [];
  const sessions = meetings
    .map((meeting) => {
      const { dayLabel, timeLabel, rule, summary } = meeting;
      const readableSchedule = [dayLabel, timeLabel].filter(Boolean).join(", ");
      const when = dayLabel && timeLabel ? readableSchedule : summary || readableSchedule;
      const weekly =
        when === readableSchedule && when && rule?.freq === "weekly" && rule.interval === 1;
      const language = displayLanguage(meeting.language);
      return {
        when: weekly ? when + " · weekly" : when,
        format: meetingFormats[meeting.format],
        language: groupLanguages.length === 1 && groupLanguages[0] === language ? "" : language,
      };
    })
    .filter(({ when }) => when);
  const firstFormat = sessions[0]?.format;
  const hasMixedFormats = sessions.some(({ format }) => format !== firstFormat);
  const groupFormat =
    modality === "hybrid" && sangha.meetingScheduleMode
      ? "In person and online"
      : meetingFormats[modality];
  const legacySchedule = [sangha.day, sangha.time].filter(Boolean).join(", ");
  const fallbackSchedule =
    !sessions.length &&
    (sangha.meetingScheduleMode === "text"
      ? publishedSchedule || legacySchedule
      : legacySchedule || publishedSchedule);
  const notes = [
    ...new Set(meetings.map(({ description }) => description?.trim()).filter(Boolean)),
  ];
  // Plumline's generated meetingDescription can include the summaries and their notes.
  const generatedParts = meetings.map(({ summary, description }) =>
    [summary, description].filter(Boolean).join("; "),
  );
  const comparable = (value) => value.replace(/\s+/g, " ").trim();
  const publishedText = comparable(publishedSchedule);
  const generatedSchedules = [
    generatedParts.filter(Boolean).join(", and "),
    meetings
      .map(({ summary }) => summary)
      .filter(Boolean)
      .join(", and "),
  ].map(comparable);
  const matchedPrefix = generatedSchedules.find(
    (text) => text && publishedText.startsWith(text + "; "),
  );
  const additionalNote = matchedPrefix
    ? publishedText.slice(matchedPrefix.length + 2)
    : publishedSchedule;
  const alreadyShown = [
    fallbackSchedule || "",
    ...meetings.map(({ summary }) => summary || ""),
    ...generatedSchedules,
    ...notes,
  ].some((text) => comparable(text) === comparable(additionalNote));
  const scheduleNotes = [...notes, ...(additionalNote && !alreadyShown ? [additionalNote] : [])];
  const location = town
    ? town + ", MA · Contact the organizer for the meeting address."
    : modality === "virtual"
      ? ""
      : address || (sangha.location !== "Online" && sangha.location);
  const affinityList = sangha.affinities?.join(", ");
  const dayOrder = sangha.meetings?.length
    ? firstMeetingDay(sangha.meetings.flatMap(({ days }) => days || []))
    : firstMeetingDay(sangha.days || []);
  const encodedEmail =
    !usesContactFallback && registerUrl.startsWith("mailto:") && registerUrl.slice(7);
  let organizerEmail = "";
  if (encodedEmail) {
    try {
      organizerEmail = decodeURIComponent(encodedEmail).replace("?cc=", ", ");
    } catch {
      organizerEmail = encodedEmail;
    }
  }

  const hasLocation = Boolean(location || directionsUrl);
  const hasSchedule = sessions.length > 0 || Boolean(fallbackSchedule);
  const meetingFormat = hasMixedFormats ? "" : firstFormat || groupFormat;
  const accessDetails = showAccessDetails ? access : "";
  const websiteUrl = sangha.website === registerUrl ? "" : organizerLink(sangha.website);
  const hasDetailsMetadata = Boolean(groupLanguages.length || sangha.supportedBy || affinityList);
  const hasDetails = Boolean(
    sangha.description ||
    scheduleNotes.length ||
    accessDetails ||
    hasDetailsMetadata ||
    websiteUrl ||
    organizerEmail,
  );

  return {
    ...sangha,
    location,
    hasLocation,
    hasOverview: Boolean(hasLocation || hasSchedule || meetingFormat),
    sortDay: dayOrder,
    meetingFormat,
    sessions: sessions.map((session) => ({
      ...session,
      format: hasMixedFormats ? session.format || "Format not specified" : "",
    })),
    hasSchedule,
    fallbackSchedule,
    scheduleNotes,
    hasScheduleNotes: scheduleNotes.length > 0,
    affinityList,
    languageList: groupLanguages.join(", "),
    hasDetails,
    hasDetailsMetadata,
    websiteUrl,
    accessDetails,
    directionsUrl,
    usesContactFallback,
    contactUrl: usesContactFallback ? `mailto:${config.contactEmail}` : registerUrl,
    contactLabel: usesContactFallback ? "Ask MCGB for Organizer Contact" : organizerLabel,
    organizerEmail,
  };
}

export function directoryView(sanghas, cardTemplate, { useDirectoryMap = false } = {}) {
  const sorted = [...sanghas].sort((a, b) => a.name.localeCompare(b.name, "en"));
  const cards = sorted.map((sangha) => sanghaCardView(sangha, useDirectoryMap));
  const mapVenues = [];
  if (useDirectoryMap) {
    for (const sangha of cards) {
      const coordinates = isPublicVenue(sangha) && venueCoordinates(sangha);
      if (!coordinates) continue;
      const meetingTimes = sangha.sessions.map(({ format, when }) =>
        format ? format + " · " + when : when,
      );
      if (!meetingTimes.length && sangha.fallbackSchedule)
        meetingTimes.push(sangha.fallbackSchedule);
      mapVenues.push({
        id: sangha.id,
        name: sangha.name,
        location: sangha.location,
        meetingTimes,
        format: sangha.meetingFormat,
        ...coordinates,
      });
    }
  }
  return {
    useDirectoryMap,
    hasMapVenues: mapVenues.length > 0,
    mapVenues,
    filterOptions: filters
      .map(
        ([key, title, opts]) =>
          `<details><summary>${title}</summary><fieldset><legend class="sr-only">${title}</legend>${opts.map(([value, label]) => `<label><input type="checkbox" name="${key}" value="${value}"> ${label}</label>`).join("")}</fieldset></details>`,
      )
      .join(""),
    sanghaCount: sanghas.length,
    groupsHTML: cards.map((sangha) => Mustache.render(cardTemplate, sangha)).join(""),
    monthLabel: initialMonth.label,
    monthTable: monthTable(initialMonth),
  };
}

import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const base = process.env.TEST_BASE || "http://127.0.0.1:4173";
const finderUrl = base + "/find-a-sangha.html";
const browser = await chromium.launch();
try {
  const desktop = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  const page = await desktop.newPage();
  await page.route("https://tile.openstreetmap.org/**", (route) => route.abort());
  await page.route("**/api/events", (route) => route.fulfill({ json: { events: [] } }));
  await page.goto(`${base}/find-a-sangha.html`);
  const opening = page.locator(".finder-heading");
  await expect(opening.locator("p")).toHaveText(
    "Sangha offers an opportunity to connect authentically with others and to feel safe enough to look at our own suffering in order to change it. We’ve learned “what we don’t transform, we transmit.” We each take in the Dharma through our own filters and, happily, it manifests in each of us differently.",
  );
  await expect(opening.locator("a")).toHaveText(["Browse Sanghas", "Community Events"]);
  await expect(opening.getByRole("link", { name: "Browse Sanghas" })).toHaveAttribute(
    "href",
    "#directory",
  );
  await expect(opening.locator("details")).toHaveCount(0);
  await expect(page.locator(".region-map iframe")).toHaveCount(0);
  const map = page.getByRole("region", { name: "Map of public sangha venues" });
  await page.getByRole("heading", { name: "In-person Sanghas" }).scrollIntoViewIfNeeded();
  await expect(map).toBeVisible();
  await expect(page.getByText("Map tiles are unavailable", { exact: false })).toBeVisible();
  const rail = page.locator(".finder-aside");
  const directory = page.locator("#directory");
  const calendar = page.locator("#calendar");
  await expect(rail).toHaveCSS("position", "sticky");
  const railBounds = await rail.boundingBox();
  const directoryBounds = await directory.boundingBox();
  const calendarBounds = await calendar.boundingBox();
  expect(railBounds.x).toBeGreaterThanOrEqual(directoryBounds.x + directoryBounds.width);
  expect(calendarBounds.width).toBeGreaterThan(directoryBounds.width);
  expect(calendarBounds.y).toBeGreaterThan(directoryBounds.y + directoryBounds.height);
  const dayCell = await calendar.locator(".month-grid td").first().boundingBox();
  expect(dayCell.width / dayCell.height).toBeLessThan(1.25);
  expect(dayCell.width / dayCell.height).toBeGreaterThan(0.75);
  await expect(rail.locator("[data-events-preview-status]")).toHaveText(
    "No upcoming events are listed.",
  );
  const mapFrame = await map.locator(".sangha-map-frame").boundingBox();
  const canvas = await map.locator("[data-map-canvas]").boundingBox();
  const attribution = map.getByRole("link", { name: "© OpenStreetMap", exact: true });
  await expect(attribution).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");
  const credit = await attribution.boundingBox();
  expect(credit.y).toBeGreaterThanOrEqual(canvas.y + canvas.height);
  for (const name of ["Zoom in", "Zoom out"]) {
    const bounds = await map.getByRole("button", { name }).boundingBox();
    expect(bounds.width).toBeGreaterThanOrEqual(44);
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    expect(bounds.y).toBeGreaterThanOrEqual(canvas.y + canvas.height);
    expect(bounds.x).toBeGreaterThan(mapFrame.x + mapFrame.width / 2);
    expect(bounds.x).toBeGreaterThan(credit.x + credit.width);
    expect(bounds.y + bounds.height).toBeLessThan(mapFrame.y + mapFrame.height);
  }
  await expect(map.getByRole("button", { name: /Dandelions|Mountain Bell/ })).toHaveCount(0);
  const mapList = page.locator(".sangha-map-list");
  const name = "Wake Up Boston";
  const target = "#wake-up-boston";
  // At the fixture's regional scale, the Boston-area venues would overlap.
  const pin = map.getByRole("button", { name: /^View 3 Nearby Sanghas:.*Wake Up Boston/ });
  const details = map.getByRole("region", { name: "3 Nearby Sanghas", exact: true });
  await expect(pin).toBeVisible();
  const search = page.locator("#group-search");
  const query = "no group matches this name";
  let dataRequests = 0;
  await page.route("**/assets/site-data.json", (route) => {
    dataRequests++;
    if (dataRequests === 1) return route.fulfill({ status: 503 });
    if (dataRequests === 2) return route.fulfill({ json: { sanghas: [] } });
    return route.continue();
  });
  await search.fill(query);
  await expect(page.locator("#group-count")).toHaveText(
    "All sanghas are shown. Change a filter to retry.",
  );
  await expect(page.locator(target)).toBeVisible();
  await search.fill(query + " again");
  await expect.poll(() => dataRequests).toBe(2);
  await expect(page.locator("#group-count")).toHaveText(
    "All sanghas are shown. Change a filter to retry.",
  );
  await expect(page.locator(target)).toBeVisible();
  await search.fill(query + " once more");
  await expect(page.getByRole("heading", { name: "No Matching Sanghas" })).toBeVisible();
  await expect(page.locator(target)).toBeHidden();
  await search.fill(query);
  const pointerPin = map.getByRole("button", { name: "View Green Fields Sangha" });
  await pointerPin.click();
  const pointerDetails = map.getByRole("region", { name: "Green Fields Sangha", exact: true });
  await expect(pointerDetails).toBeVisible();
  await expect(pointerDetails.getByText("Green Fields Sangha", { exact: true })).toHaveCount(1);
  await expect(pointerDetails).toBeInViewport();
  await expect(pointerDetails.getByRole("link", { name: "View in directory" })).toHaveAttribute(
    "href",
    "#green-fields-sangha",
  );
  await expect(page).toHaveURL(`${base}/find-a-sangha.html`);
  await pointerDetails.getByRole("button", { name: "Close map details" }).click();
  await expect(pointerPin).toBeFocused();

  const pathPin = map.getByRole("button", { name: "View Path of Peace Sangha", exact: true });
  await pathPin.click();
  const pathDetails = map.getByRole("region", { name: "Path of Peace Sangha", exact: true });
  await expect(pathDetails.getByText("Online · Monday, 7:00 PM–8:30 PM · weekly")).toBeVisible();
  await expect(
    pathDetails.getByText("In person · Second Monday of the month, 7:00 PM–8:30 PM"),
  ).toBeVisible();
  await expect(pathDetails.getByText("Hybrid", { exact: true })).toHaveCount(0);
  await pathDetails.getByRole("button", { name: "Close map details" }).click();

  await pin.focus();
  await pin.press("Enter");
  await expect(details).toBeFocused();
  await expect(pin).toHaveAttribute("aria-controls", "sangha-map-selection");
  await expect(pin).toHaveAttribute("aria-expanded", "true");
  await expect(page).toHaveURL(`${base}/find-a-sangha.html`);
  await expect(search).toHaveValue(query);
  await expect(page.locator(target)).toBeHidden();
  await expect(details.getByRole("link")).toHaveText([
    "Joyful Lotus Sangha",
    "Peaceful Garden Sangha",
    name,
  ]);
  for (const link of await details.getByRole("link").all()) {
    expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  const rectangles = await map
    .locator(".sangha-map-marker")
    .evaluateAll((markers) => markers.map((marker) => marker.getBoundingClientRect().toJSON()));
  for (const [index, rectangle] of rectangles.entries()) {
    expect(rectangle.width).toBeGreaterThanOrEqual(44);
    expect(rectangle.height).toBeGreaterThanOrEqual(44);
    for (const other of rectangles.slice(index + 1)) {
      expect(
        rectangle.right <= other.left ||
          other.right <= rectangle.left ||
          rectangle.bottom <= other.top ||
          other.bottom <= rectangle.top,
      ).toBe(true);
    }
  }
  const accessibility = await new AxeBuilder({ page })
    .include(".region-map")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    accessibility.violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map(({ target }) => target),
    })),
  ).toEqual([]);

  await page.keyboard.press("Escape");
  await expect(details).toBeHidden();
  await expect(pin).toBeFocused();
  await expect(pin).toBeInViewport();
  await expect(pin).toHaveAttribute("aria-expanded", "false");
  await pin.press("Space");
  await expect(details).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(details.getByRole("button", { name: "Close map details" })).toBeFocused();
  const directoryLink = details.getByRole("link", { name });
  await directoryLink.focus();
  await directoryLink.press("Enter");
  await expect(page.locator(target)).toBeVisible();
  await expect(page.locator(target)).toBeFocused();
  await expect(page).toHaveURL(`${base}/find-a-sangha.html${target}`);
  await expect(search).toHaveValue("");
  await details.getByRole("button", { name: "Zoom to these venues" }).click();
  const brooklinePin = map.getByRole("button", {
    name: "View Peaceful Garden Sangha",
    exact: true,
  });
  await expect(brooklinePin).toBeVisible();
  await expect(
    map.getByRole("button", { name: /^View 2 Nearby Sanghas:.*Wake Up Boston/ }),
  ).toBeVisible();
  await brooklinePin.focus();
  await page.setViewportSize({ width: 899, height: 900 });
  await expect
    .poll(() => map.evaluate((element) => element.contains(document.activeElement)))
    .toBe(true);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(brooklinePin).toBeVisible();
  await mapList.locator("summary").click();
  await expect(rail).toHaveCSS("position", "static");
  await expect(mapList.locator(`a[href="${target}"]`)).toBeVisible();
  await expect(page.getByRole("link", { name: "Community Events", exact: true })).toHaveAttribute(
    "href",
    "#calendar",
  );
  await expect(page.locator("#calendar")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mindful Lunch" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Lazy Tea", exact: false })).toHaveCount(0);

  await mapList.locator("summary").click();
  await map.getByRole("button", { name: "Close map details" }).click();
  await expect(rail).toHaveCSS("position", "sticky");
  await page.setViewportSize({ width: 1440, height: 620 });
  await expect(rail).toHaveCSS("position", "static");

  const resizing = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  let releaseLeaflet;
  const pendingLeaflet = new Promise((resolve) => {
    releaseLeaflet = resolve;
  });
  await resizing.route("**/assets/leaflet/leaflet-src.esm.js", async (route) => {
    const response = await route.fetch();
    await pendingLeaflet;
    await route.fulfill({ response });
  });
  await resizing.route("https://tile.openstreetmap.org/**", (route) => route.abort());
  await resizing.route("**/api/events", (route) => route.fulfill({ json: { events: [] } }));
  const leafletRequested = resizing.waitForRequest("**/assets/leaflet/leaflet-src.esm.js");
  await resizing.goto(finderUrl, { waitUntil: "domcontentloaded" });
  await leafletRequested;
  await resizing.setViewportSize({ width: 390, height: 844 });
  releaseLeaflet();
  await expect(resizing.locator("[data-map-canvas] .sangha-map-marker").first()).toBeVisible();
  await resizing.close();

  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  await mobile.route("https://tile.openstreetmap.org/**", (route) => route.abort());
  await mobile.route("**/api/events", (route) => route.fulfill({ json: { events: [] } }));
  await mobile.goto(finderUrl);
  const mobileCanvas = mobile.locator("[data-map-canvas]");
  await expect(mobileCanvas.locator(".sangha-map-marker").first()).toBeVisible();
  const mobileCanvasBounds = await mobileCanvas.boundingBox();
  expect(mobileCanvasBounds.height).toBeGreaterThanOrEqual(240);
  expect(mobileCanvasBounds.height).toBeLessThanOrEqual(280);
  const filterToggle = mobile.getByRole("button", { name: "Filters" });
  expect((await filterToggle.boundingBox()).y).toBeGreaterThan(
    mobileCanvasBounds.y + mobileCanvasBounds.height,
  );
  for (const name of ["Zoom in", "Zoom out"]) {
    const bounds = await mobile.getByRole("button", { name }).boundingBox();
    expect(bounds.width).toBeGreaterThanOrEqual(44);
    expect(bounds.height).toBeGreaterThanOrEqual(44);
  }
  await expect(mobileCanvas).toHaveCSS("touch-action", "pan-y");
  const touch = await mobile.context().newCDPSession(mobile);
  const x = mobileCanvasBounds.x + 16;
  const y = mobileCanvasBounds.y + mobileCanvasBounds.height - 24;
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y }],
  });
  for (const offset of [20, 40, 80, 120]) {
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: y - offset }],
    });
  }
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(() => mobile.evaluate(() => window.scrollY)).toBeGreaterThan(20);
  await touch.detach();

  await mobile.getByRole("link", { name: "Browse Sanghas" }).press("Enter");
  await expect(mobile).toHaveURL(finderUrl + "#directory");
  await expect(mobile.locator("#directory")).toBeFocused();
  await mobile.keyboard.press("Tab");
  await expect(filterToggle).toBeFocused();
  await filterToggle.click();
  const mobileSearch = mobile.getByRole("searchbox", { name: "Search name or place" });
  await expect(mobileSearch).toBeFocused();
  await mobileSearch.fill("Peaceful Garden");
  await mobileSearch.press("Enter");
  await expect(mobile).toHaveURL(finderUrl + "#directory");
  await expect(mobile.locator("#group-count")).toHaveText("1 of 13 Sanghas");
  await mobileSearch.press("Escape");
  await expect(filterToggle).toBeFocused();
  await expect(mobile.locator(target)).toBeHidden();
  await mobile.getByRole("link", { name: "Community Events", exact: true }).press("Enter");
  await expect(mobile).toHaveURL(finderUrl + "#calendar");
  await expect(mobile.locator("#calendar")).toBeFocused();
  await expect(mobile.locator("#calendar > h2")).toBeInViewport();
  expect(
    await mobile
      .locator("#calendar")
      .evaluate(
        (section) =>
          section.getBoundingClientRect().top >=
          document.querySelector(".site-header").getBoundingClientRect().bottom,
      ),
  ).toBe(true);
  await mobile.keyboard.press("Tab");
  await expect(mobile.getByRole("link", { name: "Subscribe to Calendar" })).toBeFocused();
  await expect(mobile.locator(".finder-events-preview")).toBeHidden();

  const mobilePin = mobileCanvas.getByRole("button", { name: /Wake Up Boston/ });
  await mobilePin.tap();
  const mobileDetails = mobile.locator("#sangha-map-selection");
  await expect(mobileDetails).toBeFocused();
  await mobileDetails.locator(`a[href="${target}"]`).tap();
  await expect(mobile).toHaveURL(finderUrl + target);
  await expect(mobile.locator(target)).toBeFocused();
  await expect(mobile.locator("#group-count")).toHaveText("13 of 13 Sanghas");

  const fallback = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await fallback.route("**/assets/leaflet/leaflet-src.esm.js", (route) => route.abort());
  await fallback.route("**/api/events", (route) => route.fulfill({ json: { events: [] } }));
  await fallback.goto(finderUrl);
  await expect(fallback.getByText("The map is unavailable.", { exact: false })).toBeVisible();
  await fallback.locator(".sangha-map-list summary").click();
  const fallbackVenue = fallback.locator(`.sangha-map-list a[href="${target}"]`);
  expect((await fallbackVenue.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await fallbackVenue.click();
  await expect(fallback).toHaveURL(finderUrl + target);
  await expect(fallback.locator(target)).toBeInViewport();
  await expect(fallback.locator(target)).toBeFocused();

  const eventsPage = await desktop.newPage();
  await eventsPage.clock.setFixedTime(new Date("2026-12-02T17:00:00Z"));
  await eventsPage.route("https://tile.openstreetmap.org/**", (route) => route.abort());
  let eventRequests = 0;
  const events = [
    { title: "December retreat", start: "2026-12-01", end: "2026-12-04", allDay: true },
    { title: "January practice day", start: "2027-01-08", end: "2027-01-09", allDay: true },
    { title: "February gathering", start: "2027-02-06", end: "2027-02-07", allDay: true },
  ];
  await eventsPage.route("**/api/events", (route) => {
    eventRequests++;
    return eventRequests === 2
      ? route.fulfill({ json: { events } })
      : route.fulfill({ status: 503 });
  });
  await eventsPage.goto(finderUrl);
  const preview = eventsPage.locator("[data-events-preview]");
  const previewStatus = preview.locator("[data-events-preview-status]");
  const previewEvents = preview.locator("li");
  await expect(previewStatus).toHaveText("Upcoming events are unavailable.");
  expect(eventRequests).toBe(1);
  const refresh = eventsPage.getByRole("button", { name: "Refresh events" });
  await refresh.click();
  await expect(previewEvents).toHaveText([/December retreat/, /January practice day/]);
  await expect(previewStatus).toBeHidden();
  await eventsPage.getByRole("button", { name: "Next month" }).click();
  await expect(eventsPage.locator(".agenda-list h3")).toHaveText("January practice day");
  await expect(previewEvents).toHaveText([/December retreat/, /January practice day/]);
  expect(eventRequests).toBe(2);
  await refresh.click();
  await expect(previewStatus).toHaveText("Events could not refresh.");
  await expect(previewEvents).toHaveText([/December retreat/, /January practice day/]);
  await expect(eventsPage.locator(".agenda-list h3")).toHaveText("January practice day");
  expect(eventRequests).toBe(3);

  await eventsPage.setViewportSize({ width: 1280, height: 720 });
  const eventsRail = eventsPage.locator(".finder-aside");
  const railFits = await eventsRail.evaluate((element) => {
    const headerOffset = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
    return element.getBoundingClientRect().height + headerOffset + 24 <= window.innerHeight;
  });
  await expect(eventsRail).toHaveCSS("position", railFits ? "sticky" : "static");
  await preview.getByRole("link", { name: "View Full Calendar" }).click();
  await expect(eventsPage).toHaveURL(finderUrl + "#calendar");
  await expect(eventsPage.locator("#calendar")).toBeFocused();

  const noScript = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
  });
  await noScript.goto(`${base}/find-a-sangha.html`);
  await expect(
    noScript.getByRole("heading", { name: "Dandelions of the Heart Sangha" }),
  ).toBeVisible();
  await expect(
    noScript.locator("#joyful-lotus-sangha").getByRole("link", { name: "Message via Plumline" }),
  ).toHaveAttribute("href", "https://plumline.org/sanghas/joyful-lotus-sangha#intro");
  await expect(
    noScript
      .locator("#wake-up-boston")
      .getByRole("link", { name: /^(View Plumline listing|Message via Plumline)$/ }),
  ).toBeVisible();
  await noScript.locator(".sangha-map-list summary").click();
  await noScript.locator(`.sangha-map-list a[href="${target}"]`).click();
  await expect(noScript).toHaveURL(`${base}/find-a-sangha.html${target}`);
  await expect(noScript.locator(`${target} .organizer-contact`)).toBeVisible();
  const wakeUpRow = page.locator('[data-today-sanghas] a[href$="#wake-up-boston"]');
  await page.clock.setFixedTime(new Date("2026-11-25T17:00:00Z"));
  await page.goto(base);
  await expect(page.locator(".today-status")).toContainText("Wednesday, Nov 25");
  await expect(wakeUpRow).toBeVisible();
  await page.clock.setFixedTime(new Date("2026-12-09T17:00:00Z"));
  await page.goto(base);
  await expect(wakeUpRow).toBeVisible();
  await page.goto(`${base}/photo-credits.html`);
  await expect(page.locator("#map-credits + p")).toContainText("Open Database License");
  await expect(page.getByRole("link", { name: "OpenStreetMap contributors" })).toHaveAttribute(
    "href",
    "https://www.openstreetmap.org/copyright",
  );
  console.log("Plumline finder opening, map controls, credits, fallbacks and schedule passed.");
} finally {
  await browser.close();
}

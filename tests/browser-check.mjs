import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs/promises";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
const page = await context.newPage();
const base = process.env.TEST_BASE || "http://127.0.0.1:4173";
const titles = JSON.parse(await fs.readFile("site/page-titles.json", "utf8"));
const pages = Object.keys(titles).map((name) => (name === "home" ? "/" : `/${name}.html`));
await context.route("https://tile.openstreetmap.org/**", (route) => route.abort());
await context.route("**/api/events", (route) => route.fulfill({ json: { events: [] } }));
await fs.mkdir("outputs/release-verification", { recursive: true });
const results = [];
for (const url of pages) {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const response = await page.goto(base + url);
  if (!response?.ok()) throw new Error(`Failed to load ${url} (${response?.status()})`);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  if (url === "/") await page.locator("[data-sangha-date] time").waitFor();
  if (url === "/find-a-sangha.html")
    await page.locator(".agenda-status", { hasText: "No upcoming community events" }).waitFor();
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .exclude("iframe")
    .analyze();
  const widths = [];
  for (const width of [320, 390, 430, 768, 820, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(() => ({
      width: innerWidth,
      scroll: document.documentElement.scrollWidth,
      offenders: [...document.querySelectorAll("body *")]
        .filter(
          (el) =>
            el.getBoundingClientRect().right > innerWidth + 2 &&
            getComputedStyle(el).display !== "none",
        )
        .slice(0, 8)
        .map((el) => `${el.tagName}.${el.className}`),
    }));
    widths.push(overflow);
  }
  results.push({
    url,
    scope: "First-party HTML and map controls",
    violations: axe.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })),
    })),
    widths,
  });
}
await page.setViewportSize({ width: 1440, height: 1000 });
await page.goto(base + "/");
await page.screenshot({ path: "outputs/release-verification/home-desktop.png", fullPage: true });
await page.setViewportSize({ width: 390, height: 844 });
await page.screenshot({ path: "outputs/release-verification/home-mobile.png", fullPage: true });
await fs.writeFile("outputs/release-verification/automated.json", JSON.stringify(results, null, 2));
const failures = results
  .filter((r) => r.violations.length || r.widths.some((w) => w.scroll > w.width))
  .map((r) => ({
    url: r.url,
    violations: r.violations,
    overflow: r.widths.filter((w) => w.scroll > w.width),
  }));
console.log(JSON.stringify(failures, null, 2));
if (failures.length) process.exitCode = 1;
await browser.close();

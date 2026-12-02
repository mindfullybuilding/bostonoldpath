import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { fetchPlumlineDirectory } from "../lib/plumline-fetch.mjs";
import { normalizePlumlineSnapshot, reviewPlumlineMatches } from "../lib/plumline.mjs";

const fixtureFile = "site/fixtures/plumline-v1.json";
const rosterFile = "site/fixtures/plumline-roster.json";
const load = async (filename) => JSON.parse(await readFile(filename, "utf8"));
const [payload, roster, baseline] = await Promise.all([
  load(fixtureFile),
  load(rosterFile),
  load("site/sanghas.json"),
]);

test("reviewed IDs produce a curated listing and names never decide membership", () => {
  const renamed = structuredClone(payload);
  const wake = renamed.sanghas.find(({ id }) => id === "fixture-wake-up-boston");
  wake.name = "Wake Up Greater Boston";
  const result = normalizePlumlineSnapshot(renamed, roster, baseline);
  assert.equal(result.sanghas.length, 13);
  assert.equal(result.sanghas.find(({ id }) => id === "wake-up-boston").name, wake.name);
  assert.ok(result.sanghas.every(({ id }) => id !== "mindful-lunch" && id !== "quarry-sangha"));
  assert.equal(result.review.matched.length, 5);
  assert.equal(result.review.localOnly.length, 8);
  const matches = reviewPlumlineMatches(payload, roster, baseline).find(
    ({ localId }) => localId === "wake-up-boston",
  );
  assert.equal(matches.candidates.length, 2);
  assert.equal(matches.approvedId, "fixture-wake-up-boston");
});

test("ignored legacy rows and unapproved venue fields stay out of the snapshot", () => {
  const result = normalizePlumlineSnapshot(payload, roster, baseline);
  const byId = new Map(result.sanghas.map((group) => [group.id, group]));
  const dandelions = byId.get("dandelions-of-the-heart-sangha");
  assert.deepEqual(dandelions.meetings, []);
  assert.deepEqual(dandelions.days, []);
  assert.equal(dandelions.location, "Newton");
  const textMode = payload.sanghas.find(
    ({ id }) => id === "fixture-dandelions-of-the-heart-sangha",
  );
  assert.equal(dandelions.meetingDescription, textMode.meetingDescription);
  assert.equal(dandelions.day, "");
  assert.equal(dandelions.time, "");
  assert.equal(dandelions.publicVenue, false);
  for (const id of [
    "dandelions-of-the-heart-sangha",
    "mountain-bell-sangha",
    "peaceful-songbird-sangha",
  ]) {
    assert.equal(byId.get(id).address, undefined);
    assert.equal(byId.get(id).latLng, undefined);
    assert.equal(byId.get(id).publicVenue, false);
  }
  assert.equal(byId.get("joyful-lotus-sangha").publicVenue, true);
  assert.equal(byId.get("joyful-lotus-sangha").latLng.length, 2);
  assert.doesNotMatch(JSON.stringify(result.sanghas), /withheld fixture address/i);
});

test("public structured meetings retain upstream recurrence and availability", () => {
  const { sanghas } = normalizePlumlineSnapshot(payload, roster, baseline);
  const joyful = sanghas.find(({ id }) => id === "joyful-lotus-sangha");
  assert.deepEqual(
    joyful.meetings.map(({ days }) => days),
    [["wednesday"], ["sunday"]],
  );
  const wake = sanghas.find(({ id }) => id === "wake-up-boston");
  assert.deepEqual(wake.meetings[0].rule.bysetpos, [2, 4]);
  assert.equal(wake.meetings[0].excludeDates, undefined);
  assert.deepEqual(wake.meetings[1].days, ["sunday"]);
  const pathOfPeace = sanghas.find(({ id }) => id === "path-of-peace-sangha");
  assert.equal(pathOfPeace.modality, "hybrid");
  assert.deepEqual(
    pathOfPeace.meetings.map(({ format }) => format),
    ["virtual", "in-person"],
  );
  assert.equal(
    pathOfPeace.registerUrl,
    "https://plumline.org/sanghas/path-of-peace-sangha-franklin#intro",
  );
});

test("only a documented introduction capability and listing produce a Plumline message link", () => {
  const upstream = structuredClone(payload);
  const row = upstream.sanghas.find(({ id }) => id === "fixture-joyful-lotus-sangha");
  row.website = "https://www.cambridgezen.org/bipoc-zen";
  const joyful = () =>
    normalizePlumlineSnapshot(upstream, roster, baseline).sanghas.find(
      ({ id }) => id === "joyful-lotus-sangha",
    );
  assert.equal(joyful().contactKind, "plumline");
  assert.equal(joyful().registerUrl, "https://plumline.org/sanghas/joyful-lotus-sangha#intro");

  row.url = null;
  assert.equal(joyful().registerUrl, row.website);
  row.url = "https://plumline.org/sanghas/joyful-lotus-sangha";
  row.canReceiveIntro = false;
  assert.equal(joyful().registerUrl, row.website);
  row.website = null;
  assert.equal(joyful().registerUrl, row.url);
});

test("missing listings are reported and duplicate meetings are deduplicated", () => {
  const missing = structuredClone(payload);
  missing.sanghas = missing.sanghas.filter(({ id }) => id !== "fixture-wake-up-boston");
  missing.count = missing.sanghas.length;
  const rejected = normalizePlumlineSnapshot(missing, roster, baseline);
  assert.deepEqual(rejected.review.missing, ["wake-up-boston"]);
  assert.deepEqual(rejected.review.blocked, ["wake-up-boston"]);

  const approvedFallback = structuredClone(roster);
  approvedFallback.entries.find(({ localId }) => localId === "wake-up-boston").onMissing = "local";
  const held = normalizePlumlineSnapshot(missing, approvedFallback, baseline);
  assert.equal(held.sanghas.find(({ id }) => id === "wake-up-boston").time, "Evening");
  assert.deepEqual(held.review.missing, ["wake-up-boston"]);
  assert.deepEqual(held.review.blocked, []);

  const ambiguous = structuredClone(payload);
  const selected = ambiguous.sanghas.find(({ id }) => id === "fixture-wake-up-boston");
  selected.meetings.push(selected.meetings[0]);
  const wake = normalizePlumlineSnapshot(ambiguous, roster, baseline).sanghas.find(
    ({ id }) => id === "wake-up-boston",
  );
  assert.equal(wake.meetings.length, 2);
});

test("invalid v1 responses, recurrence fields, and escaping contact URLs are rejected or sanitized", () => {
  assert.throws(
    () => normalizePlumlineSnapshot({ apiVersion: "v1", count: 0, sanghas: [] }, roster, baseline),
    /empty/,
  );
  assert.throws(
    () => normalizePlumlineSnapshot({ ...payload, count: payload.count + 1 }, roster, baseline),
    /Invalid/,
  );
  const rejected = structuredClone(payload);
  const joy = rejected.sanghas.find(({ id }) => id === "fixture-joyful-lotus-sangha");
  joy.meetings[0].recurrenceRule.dtstart = "2026-02-30T08:00";
  assert.throws(() => normalizePlumlineSnapshot(rejected, roster, baseline), /recurrence start/);
  const unsafe = structuredClone(payload);
  const pathOfPeace = unsafe.sanghas.find(({ id }) => id === "fixture-path-of-peace-sangha");
  pathOfPeace.url = "https://plumline.org.attacker.invalid/sanghas/wrong";
  const result = normalizePlumlineSnapshot(unsafe, roster, baseline);
  assert.equal(
    result.sanghas.find(({ id }) => id === "path-of-peace-sangha").registerUrl,
    baseline.find(({ id }) => id === "path-of-peace-sangha").registerUrl,
  );
});

test("approved imported coordinates replace local values and unknown fields stay private", () => {
  const upstream = structuredClone(payload);
  const local = structuredClone(baseline);
  const joyful = upstream.sanghas.find(({ id }) => id === "fixture-joyful-lotus-sangha");
  joyful.latitude = 42.3644;
  joyful.contactEmail = "private@example.invalid";
  const joyfulLocal = local.find(({ id }) => id === "joyful-lotus-sangha");
  joyfulLocal.internalNote = "private review note";
  joyfulLocal.approximate = true;
  const rule = joyful.meetings[0].recurrenceRule;
  rule.until = rule.dtstart;
  rule.dtstart += ":00";
  const { sanghas } = normalizePlumlineSnapshot(upstream, roster, local);
  const candidate = sanghas.find(({ id }) => id === "joyful-lotus-sangha");
  assert.equal(candidate.latLng[0], 42.3644);
  assert.equal(candidate.approximate, undefined);
  assert.equal(candidate.meetings[0].rule.until, "2026-01-07T17:00");
  assert.equal(candidate.contactEmail, undefined);
  assert.equal(candidate.internalNote, undefined);
});

test("a public pin follows changes to the API meeting format and coordinates", () => {
  const updated = structuredClone(payload);
  const row = updated.sanghas.find(({ id }) => id === "fixture-joyful-lotus-sangha");
  row.meetingScheduleMode = "text";
  const normalize = () =>
    normalizePlumlineSnapshot(updated, roster, baseline).sanghas.find(
      ({ id }) => id === "joyful-lotus-sangha",
    );

  row.types = ["Online"];
  assert.equal(normalize().publicVenue, false);
  assert.equal(normalize().latLng, undefined);

  for (const type of ["In person", "Hybrid"]) {
    row.types = [type];
    const result = normalize();
    assert.equal(result.publicVenue, true);
    assert.deepEqual(result.latLng, [row.latitude, row.longitude]);
  }

  delete row.latitude;
  assert.equal(normalize().latLng, undefined);
});

test("transport pins the authenticated endpoint and handles conditional updates", async () => {
  const optionsSeen = {};
  const fresh = await fetchPlumlineDirectory({
    key: "test-secret",
    etag: '"older"',
    fetcher: async (url, options) => {
      Object.assign(optionsSeen, { url, ...options });
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { etag: '"fresh"' },
      });
    },
  });
  assert.equal(optionsSeen.url, "https://plumline.org/api/v1/sanghas");
  assert.equal(optionsSeen.redirect, "error");
  assert.equal(optionsSeen.headers.Authorization, "Bearer test-secret");
  assert.equal(optionsSeen.headers["If-None-Match"], '"older"');
  assert.equal(fresh.etag, '"fresh"');
  assert.equal(fresh.payload.count, payload.count);
  const unchanged = await fetchPlumlineDirectory({
    key: "test-secret",
    etag: fresh.etag,
    fetcher: async () => new Response(null, { status: 304 }),
  });
  assert.deepEqual(unchanged, { unchanged: true, etag: '"fresh"' });
  const updatedValidator = await fetchPlumlineDirectory({
    key: "test-secret",
    etag: 'W/"fresh"',
    fetcher: async () => new Response(null, { status: 304, headers: { ETag: '"fresh"' } }),
  });
  assert.deepEqual(updatedValidator, { unchanged: true, etag: '"fresh"' });
  await assert.rejects(
    fetchPlumlineDirectory({
      key: "test-secret",
      fetcher: async () => new Response(null, { status: 304 }),
    }),
    /HTTP 304/,
  );
});

test("transport surfaces Retry-After without revealing an upstream response or key", async () => {
  await assert.rejects(
    fetchPlumlineDirectory({
      key: "test-secret",
      fetcher: async () =>
        new Response("test-secret", { status: 429, headers: { "retry-after": "30" } }),
    }),
    (error) =>
      error.retryAfter === 30 &&
      error.message.includes("30") &&
      !error.message.includes("test-secret"),
  );
  await assert.rejects(
    fetchPlumlineDirectory({
      key: "test-secret",
      fetcher: async () => {
        throw new Error("test-secret");
      },
    }),
    /^Error: Unable to reach Plumline\.$/,
  );
  await assert.rejects(
    fetchPlumlineDirectory({
      key: "test-secret",
      fetcher: async () => new Response("test-secret"),
    }),
    /^Error: Unable to read the Plumline directory response\.$/,
  );
});

test("the CLI builds a private candidate from fixtures without a key", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "mcgb-plumline-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const output = path.join(directory, "candidate.json");
  await promisify(execFile)(
    process.execPath,
    [
      "scripts/refresh-plumline.mjs",
      "--fixture",
      fixtureFile,
      "--roster",
      rosterFile,
      "--output",
      output,
    ],
    { env: { ...process.env, PLUMLINE_API_KEY: "" } },
  );
  const fixture = await load(output);
  assert.equal(fixture.sanghas.length, baseline.length);
  assert.equal(fixture.source.kind, "fixture");
  assert.equal((await stat(output)).mode & 0o777, 0o600);
});

test("the CLI syncs changed listings and reuses ETags for the published snapshot", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "mcgb-plumline-etag-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const inDirectory = (...parts) => path.join(directory, ...parts);
  const responseFile = inDirectory("response.json");
  const mockFetch = inDirectory("mock-fetch.mjs");
  await mkdir(inDirectory("site"));
  await writeFile(inDirectory("site", "plumline-roster.json"), JSON.stringify(roster));
  await writeFile(inDirectory("site", "sanghas.json"), JSON.stringify(baseline));
  await writeFile(
    mockFetch,
    `import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const responses = JSON.parse(await readFile(process.env.MCGB_TEST_RESPONSE));
globalThis.fetch = async (url, { headers }) => {
  const { status, etag, expected, payload } = responses.shift();
  assert.equal(url, "https://plumline.org/api/v1/sanghas");
  assert.equal(headers.Authorization, "Bearer fixture-key");
  assert.equal(headers["If-None-Match"] ?? null, expected);
  return new Response(status === 304 ? null : JSON.stringify(payload), {
    status,
    headers: etag ? { ETag: etag } : {},
  });
};
`,
  );
  const script = path.resolve("scripts/refresh-plumline.mjs");
  async function run(args, response, key = "fixture-key") {
    const responses = Array.isArray(response) ? response : [response];
    await writeFile(responseFile, JSON.stringify(responses));
    return promisify(execFile)(process.execPath, ["--import", mockFetch, script, ...args], {
      cwd: directory,
      env: {
        ...process.env,
        PLUMLINE_API_KEY: key,
        MCGB_TEST_RESPONSE: responseFile,
      },
    });
  }

  const original = { status: 200, expected: null, etag: '"original"', payload };
  await run(["--review-matches"], original);
  const matches = inDirectory(".cache", "plumline", "matches.json");
  const originalMatches = await readFile(matches, "utf8");
  const reuse = { status: 304, expected: '"original"', etag: '"original"' };
  assert.match((await run(["--review-matches"], reuse)).stdout, /HTTP 304/);
  assert.equal(await readFile(matches, "utf8"), originalMatches);

  const published = inDirectory("site", "plumline-directory.json");
  const state = inDirectory(".cache", "plumline", "sync-state.json");
  await writeFile(published, JSON.stringify({ sanghas: baseline }));
  const sync = ["--publish"];
  await assert.rejects(run(sync, [], ""), /Set a valid PLUMLINE_API_KEY/);
  await assert.rejects(run([...sync, "--fixture", fixtureFile], []), /requires the live API/);
  await run(sync, original);
  const first = await readFile(published, "utf8");
  assert.equal((await load(published)).sanghas.length, 13);
  assert.deepEqual(Object.keys(await load(published)), ["sanghas"]);
  await run(sync, reuse);
  assert.equal(await readFile(published, "utf8"), first);
  assert.equal((await load(state)).etag, '"original"');

  const changed = structuredClone(payload);
  const wake = changed.sanghas.find(({ id }) => id === "fixture-wake-up-boston");
  wake.meetings[0].recurrenceRule.bysetpos = [1, 3];
  const originalId = wake.id;
  const revised = { status: 200, expected: '"original"', etag: '"changed"', payload: changed };
  await run(sync, revised);
  const second = await readFile(published, "utf8");
  const listings = (await load(published)).sanghas;
  assert.deepEqual(
    listings.find(({ id }) => id === "wake-up-boston").meetings[0].rule.bysetpos,
    [1, 3],
  );
  const notModified = { status: 304, expected: '"changed"', etag: '"changed"' };
  assert.match((await run(sync, notModified)).stdout, /HTTP 304/);
  assert.equal(await readFile(published, "utf8"), second);

  // A reverted output must be rebuilt even if the saved ETag is current upstream.
  await writeFile(published, first);
  await run(sync, { ...revised, expected: null });
  assert.equal(await readFile(published, "utf8"), second);

  const unrelated = structuredClone(changed);
  unrelated.sanghas.push({ id: "unrelated-global-record" });
  unrelated.count++;
  const globallyChanged = {
    status: 200,
    expected: '"changed"',
    etag: '"global"',
    payload: unrelated,
  };
  assert.match((await run(sync, globallyChanged)).stdout, /MCGB directory is unchanged/);
  assert.equal(await readFile(published, "utf8"), second);
  await assert.rejects(run(sync, { status: 503, expected: '"global"' }), /HTTP 503/);
  assert.equal(await readFile(published, "utf8"), second);
  assert.equal((await load(state)).etag, '"global"');

  unrelated.sanghas = unrelated.sanghas.filter(({ id }) => id !== originalId);
  unrelated.count--;
  await run(sync, { ...globallyChanged, expected: '"global"' });
  assert.equal(
    (await load(published)).sanghas.some(({ id }) => id === "wake-up-boston"),
    false,
  );
  assert.equal((await load(published)).sanghas.length, 12);
});

import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { fetchPlumlineDirectory } from "../lib/plumline-fetch.mjs";
import { normalizePlumlineSnapshot, reviewPlumlineMatches } from "../lib/plumline.mjs";

const publishedFile = "site/plumline-directory.json";
const stateFile = ".cache/plumline/sync-state.json";
const baselineFile = "site/sanghas.json";
const jsonFile = async (filename) => JSON.parse(await readFile(filename, "utf8"));
const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

async function readCache(filename) {
  try {
    return await jsonFile(filename);
  } catch (error) {
    if (error.code === "ENOENT" || error instanceof SyntaxError) return null;
    throw error;
  }
}

async function writeJson(filename, value) {
  const target = path.resolve(filename);
  await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
  const pending = target + "." + randomUUID() + ".tmp";
  try {
    await writeFile(pending, JSON.stringify(value, null, 2) + "\n", { mode: 0o600, flag: "wx" });
    await rename(pending, target);
  } finally {
    await rm(pending, { force: true });
  }
}

async function refresh() {
  const { values } = parseArgs({
    options: {
      fixture: { type: "string" },
      roster: { type: "string", default: "site/plumline-roster.json" },
      output: { type: "string" },
      publish: { type: "boolean" },
      "review-matches": { type: "boolean" },
    },
  });
  const { fixture, roster: rosterFile, publish } = values;
  const reviewMatches = values["review-matches"];
  if (
    publish &&
    (fixture || reviewMatches || values.output || values.roster !== "site/plumline-roster.json")
  )
    throw new Error("Publishing requires the live API and the MCGB roster.");
  const output =
    values.output ??
    (reviewMatches ? ".cache/plumline/matches.json" : ".cache/plumline/candidate.json");
  if (
    [rosterFile, baselineFile, fixture, publishedFile, stateFile]
      .filter(Boolean)
      .some((file) => path.resolve(file) === path.resolve(output))
  )
    throw new Error("Write candidates to a separate output file.");

  const [roster, baseline, importer] = await Promise.all([
    jsonFile(rosterFile),
    jsonFile(baselineFile),
    Promise.all(
      [
        "./refresh-plumline.mjs",
        "../lib/plumline.mjs",
        "../lib/plumline-fetch.mjs",
        "../site/config.mjs",
      ].map((file) => readFile(new URL(file, import.meta.url), "utf8")),
    ),
  ]);
  if (!fixture && !reviewMatches && !roster.entries?.some(({ plumlineId }) => plumlineId))
    throw new Error("The MCGB roster needs at least one Plumline listing ID.");
  const inputRevision = digest([importer, roster, baseline]);
  const published = publish ? await jsonFile(publishedFile) : null;
  const cache = fixture ? null : await readCache(publish ? stateFile : output);
  // A validator is usable only for the code and on-disk snapshot it produced.
  const etag = publish
    ? cache?.inputRevision === inputRevision && cache?.directoryRevision === digest(published)
      ? cache.etag
      : null
    : cache?.source?.kind === "live" && cache.source.inputRevision === inputRevision
      ? cache.source.etag
      : null;
  const result = fixture
    ? { payload: await jsonFile(fixture), etag: null }
    : await fetchPlumlineDirectory({ key: process.env.PLUMLINE_API_KEY, etag });
  const saveState = (directory) =>
    writeJson(stateFile, {
      etag: result.etag,
      inputRevision,
      directoryRevision: digest(directory),
    });

  if (result.unchanged) {
    if (publish) await saveState(published);
    console.log("Plumline is unchanged (HTTP 304).");
    return;
  }
  if (!fixture) console.log("Plumline returned HTTP 200" + (result.etag ? " with an ETag." : "."));
  const source = { kind: fixture ? "fixture" : "live", etag: result.etag, inputRevision };
  if (reviewMatches) {
    await writeJson(output, {
      matches: reviewPlumlineMatches(result.payload, roster, baseline),
      source,
    });
    console.log("Wrote roster matches to a local file.");
    return;
  }

  const { sanghas, review } = normalizePlumlineSnapshot(result.payload, roster, baseline);
  if (!publish) {
    await writeJson(output, { sanghas, review, source });
    console.log("Wrote the normalized directory to a local file.");
    return;
  }

  if (!review.matched.length)
    throw new Error("None of the MCGB listings were present in Plumline.");
  const directory = { sanghas };
  if (digest(directory) !== digest(published)) {
    await writeJson(publishedFile, directory);
    console.log("Updated the public directory for " + sanghas.length + " sanghas.");
  } else {
    console.log("The public MCGB directory is unchanged.");
  }
  if (review.missing.length)
    console.log(
      review.missing.length + " MCGB listings were absent from the public Plumline feed.",
    );
  const unmapped = sanghas.filter(
    ({ modality, publicVenue, latLng, approximate }) =>
      ["in-person", "hybrid"].includes(modality) && (!publicVenue || !latLng || approximate),
  );
  if (unmapped.length)
    console.log(
      "In-person or hybrid listings without an approved map pin: " +
        unmapped.map(({ id }) => id).join(", ") +
        ".",
    );
  await saveState(directory);
}

try {
  await refresh();
} catch (error) {
  const fsError = error.code && !error.code.startsWith("ERR_PARSE_ARGS");
  console.error(fsError ? "Unable to access a local Plumline file." : error.message);
  process.exitCode = 1;
}

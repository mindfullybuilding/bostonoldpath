# Mindfulness Communities of Greater Boston

The [Boston Mindfulness website](https://bostonmindfulness.vercel.app) is a static HTML site with a Vercel function for the community calendar.

## Local development

Use Node.js 24 and npm. If you use nvm, run `nvm use` from the repository root.

```sh
npm ci
npm run dev
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). After changing content or assets, run `npm run build` to refresh the running preview. `npm run preview` serves an existing build.

| Path                                                                     | What to edit                                                                                               |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `site/pages/`                                                            | One HTML template per page. Edit `home.html` for the homepage or the file that matches another page’s URL. |
| `site/layouts/`                                                          | Shared HTML, header, footer, navigation, and breadcrumbs                                                   |
| `site/page-titles.json`                                                  | Page registration and browser tab titles                                                                   |
| `site/plumline-roster.json`                                              | Approved Plumline IDs and venue permissions. The daily sync writes `site/plumline-directory.json`.          |
| `site/resources.json`, `site/config.mjs`                                  | Resource listings and shared links                                                                          |
| `scripts/build-site.mjs`                                                 | Reads the templates and data and writes the website                                                        |
| `public/assets/`                                                         | Styles, browser JavaScript, images, and public documents                                                   |
| `api/events.js` and `lib/events.mjs`                                     | Calendar endpoint and Groups.io feed processing                                                            |
| `vercel.json`                                                            | Build settings, legacy redirects, and response headers                                                     |
| `tests/`                                                                 | Unit tests and browser checks                                                                              |
| `dist/`                                                                  | Generated website, rebuilt by `npm run build` and ignored by Git                                           |

Page templates use [Mustache](https://github.com/janl/mustache.js/#templates). Edit ordinary HTML for copy and layout. Leave placeholders such as `{{{monthTable}}}` in place unless you’re changing that feature. A matching `.mjs` file contains the data or rendering logic for pages that need it. Repeated sangha cards use `site/pages/partials/sangha-card.html`. To add a page, add its HTML file and an entry in `site/page-titles.json`.

[DESIGN.md](DESIGN.md) covers shared design conventions. [Release notes](docs/), [artwork provenance](docs/homepage-forest-2026-10-20/ARTWORK.md) and [accessibility evidence](docs/release-2026-10-19/ACCESSIBILITY-VERIFICATION.md) record earlier work. Git history retains the [old prototypes](https://github.com/mindfullybuilding/bostonoldpath/tree/92a0780e463627cf1622c954d20b473ea51cdadd/design-prototypes) and the [original design audits and screenshots](https://github.com/mindfullybuilding/bostonoldpath/tree/92a0780e463627cf1622c954d20b473ea51cdadd/docs). The calligraphy assets used by the site are in `public/assets/`.

## Working on a change

Create a short-lived branch from current `main`, push it, and open a pull request into `main`.

```sh
git switch main
git pull --ff-only
git switch -c fix/example
# Make the change and commit it.
git push -u origin fix/example
```

GitHub Actions checks dependencies for high and critical advisories and runs lint, unit tests, the build, internal link checks, browser checks with published data, and the Plumline fixture test for pull requests into `main` and pushes to `main`. Review the diff and checks before squash-merging. For visual changes, record the tested commit, build mode, pages, and screen sizes. The repository's GitHub plan currently requires this review convention to be followed manually.

## Plumline directory

Edit meeting information in Plumline. The **Sync Plumline directory** workflow checks the API daily at 10:17 UTC. A maintainer can also run it from the Actions tab. The workflow uses the repository secret `PLUMLINE_API_KEY` and selects the MCGB listings by their stable IDs in `site/plumline-roster.json`.

The workflow sends the previous ETag in `If-None-Match`. HTTP 304 leaves the public data as it is. On HTTP 200 the importer normalizes the selected listings and compares them against `site/plumline-directory.json`. Changes to a selected listing produce a data-only commit to `main` after tests and a production build pass. Vercel rebuilds from that commit. API and validation failures preserve the last successful deployment. A listing that disappears from Plumline leaves the snapshot on the next successful sync.

Find a Sangha and Today’s Sanghas use the same snapshot. Structured meetings drive the daily schedule and date filters. Text schedules normally display only on the group card. The build applies [reviewed schedules](site/reviewed-schedules.mjs) to both the cards and browser data while the relevant Plumline fields match. [Path of Peace’s host](https://fusf.org/community/programs-activities/path-peace-sangha/) confirms its Monday hours and alternating formats. [Lotus Pond](https://plumline.org/sanghas/lotus-pond-sangha) has no starting date for its fortnightly schedule, so Thursday rows remain unconfirmed. Tree House lists Zoom in its organizer description. Remove each adjustment when the corresponding structured record is corrected upstream. A profile or group website provides a way to join.

Use `node scripts/refresh-plumline.mjs --review-matches` with the private API key to find IDs when adding a sangha to the roster. Roster entries control directory membership and approve public locations. A roster listing with `venue: "plumline"` and `publicVenue: true` appears on the map whenever the sync reports an in-person or hybrid format and valid coordinates. Online-only groups and entries without an approved mappable location stay in the directory. The sync log lists in-person or hybrid entries that could not be mapped.

### Local fixture preview

```sh
npm run build:plumline-preview
MCGB_PREVIEW_PORT=4175 npm run preview
```

Open [Find a Sangha](http://127.0.0.1:4175/find-a-sangha.html) or run `TEST_BASE=http://127.0.0.1:4175 node tests/plumline-finder-browser.mjs` against the fixture preview.

## Verification

Run `npm audit --audit-level=high`, `npm run lint`, `npm test`, and `npm run build`. For browser checks, install Chromium and WebKit with `npx playwright install chromium webkit`, start `npm run preview`, and run `npm run test:browser` in a second terminal. Rebuild with `npm run build` after a fixture preview so these checks use the published directory.

With the built preview running and Chromium installed, run `npm run test:links` to repeat the CI page and link check. Keep local screenshots and verification reports under `outputs/`, which Git ignores. The calendar reads the public Groups.io feed. Browser fixtures simulate calendar responses without publishing events.

## Deployment

The GitHub-linked [bostonoldpath Vercel project](https://vercel.com/mindfullybuildings-projects/bostonoldpath) builds the repository root with `npm ci` and `npm run build`. Vercel uses `main` for production and feature branches for previews. The project serves `dist/` and runs `api/events.js` directly.

The public domain points to the Git-backed `bostonoldpath` project. After a production merge, check the public homepage, directory, calendar API, and any affected redirects.

# bendrucker.me

Personal website/blog: Astro → Cloudflare Workers. TailwindCSS v4, Vue, npm workspaces (`packages/*`, `workers/*`).

## Structure

- `src/config.ts` — `SITE` constant (metadata, feature flags)
- `src/content/blog/*.md` — posts (frontmatter: `title`, `pubDatetime` required; `description`, `tags`, `modDatetime`, `ogImage` optional)
- `src/pages/` — routes: `posts/`, `activity/code.astro`, `activity/cycling.astro`, `tags/`, `archives/`, `about.md`, `rss.xml.ts`, `og.png.ts`, `map/`
- `src/map/` — vector basemap rendering for the route cards
- `src/layouts/` — `Layout`, `PostDetails`, `AboutLayout`, `Main`
- `src/styles/global.css` — theme variables + Tailwind `@theme inline`
- `static/` — images, fonts (copied to `public/` at build)
- `packages/logger` — shared pino logger; `packages/github` — GitHub API client
- `workers/github` — cron (hourly): GitHub API → D1
- `terraform/` — Terraform root: Cloudflare DNS and redirect rules

## Commands

```bash
npm run dev                # Astro dev server
npm run dev:json           # Astro dev server with JSON logs
npm run build              # packages → wrangler types → astro check → astro build
npm test                   # vitest, whole suite
npm run lint               # oxlint + ESLint
npm run lint:types         # oxlint's type-aware rules, via tsgolint
npm run format             # oxfmt
npm run story:dev          # Histoire component stories on :6006
npm run story:build        # Static story book into .histoire/dist
npm run preview -- deploy  # Build and deploy this branch as a Worker Preview
npm run preview -- delete  # Remove this branch's previews and database
```

The suite is the cheapest check here, a few seconds for the whole of it, and
`src/test/db.ts` is why: `createTestDb()` runs the migrations into in-memory
SQLite and `testStore()` supplies the `ActivityStore` seam the write path takes,
so a D1-backed query is testable in milliseconds with no D1 anywhere. Prefer it
over a real database when reproducing a data bug.

`lint` is the tight local loop. `lint:types` runs that same rule set with a type
checker attached, several seconds rather than a fraction of one, so CI runs it
in place of `lint` rather than after it. A fresh checkout lacks the types it
reads, so `prelint:types` builds the workspace packages and runs `astro sync`
first. Without them every import of `@workspace/*` or `astro:content` reads as
an error type and the `no-unsafe-*` rules fire on all of it.

`.oxlintrc.json` extends the `base.json` and `typescript.json` presets from
`@bendrucker/oxlint-config`, which turn on the correctness, suspicious,
pedantic, and perf categories plus a set of style rules. The file holds only
what this repository adds or turns back off, each with its reason. A change
that would suit every project belongs in the presets instead.

Two type-aware rules shape how code gets written. `no-unsafe-type-assertion`:
data arriving from KV, a GraphQL response, or a file is parsed with a zod schema
and typed from it via `z.infer`, rather than asserted with `as`.
`strict-boolean-expressions`: a string or number is compared (`!== ""`,
`=== 0`, `!== undefined`) rather than tested for truthiness, while a nullable
object can still be tested directly. The type-aware rules are off for `.js`
files, which sit outside the TypeScript program with no `allowJs`.

`noUncheckedIndexedAccess` is on, so `items[i]` is `T | undefined`. Source
narrows it with a check, `.at()`, or a destructuring default; tests assert it
with `!`, which `no-unnecessary-type-assertion` flags once it is no longer
needed.

tsgolint reads only `.ts`, so `lint:types` also runs ESLint with
typescript-eslint's copies of nine of those rules over `.vue` script blocks and
`.astro` files, gated on `ESLINT_TYPE_AWARE` because building those TypeScript
programs takes ESLint from about two seconds to about fifteen. A `.vue`
`<template>` is still outside the type checker, so a cast in an event handler
there is the reviewer's to catch.

### Async

Asynchronous work is written with `await`. `promise/prefer-await-to-then` bans
`then`, `catch`, and `finally` chains, including after an `await`, and
`promise/avoid-new` bans the executor form, so a delay comes from
`node:timers/promises` and a deferred from `Promise.withResolvers`. Wrapping a
callback API with no promise form of its own is what the inline disable is for.

A function that returns a promise says `async`, and a promise passed where a
`void` return is expected is either awaited or prefixed with `void` to say the
drop is deliberate.

Only `scripts/` may use top-level await, which `unicorn/prefer-top-level-await`
requires there. A worker rejects it in the global scope, and a `.vue` script
block that uses it turns the component async.

### Component Stories

Vue components are developed against Histoire (`*.story.vue`, colocated with the
component). `histoire.config.ts` restates the parts of `astro.config.ts` that
Histoire's own Vite server needs: `@vitejs/plugin-vue` for the SFC compiler,
Tailwind, and the `@` alias. `src/histoire.setup.ts` imports `global.css` and
mirrors Histoire's dark-mode class onto `data-theme`, so stories render in the
site's real light and dark palettes.

Every pull request deploys the story book to a Cloudflare preview alias,
reachable from the PR's deployments, so a component can be reviewed from a phone
with nothing checked out. `workers/stories/wrangler.toml` serves `.histoire/dist`
with a single-page-application fallback, since a story deep link has no HTML of
its own.

Histoire hides its side panel below 640px, so a story declares its controls once
in `src/stories/controls.ts` terms and renders them through both
`PreviewControls` (inside the story, reachable on a phone) and `PanelControls`
(in the `#controls` slot).

`.claude/skills/component-stories/SKILL.md` covers how to write one, including
the layout widths that survive a phone and the several ways a story fails without
reporting anything.

Three gotchas:

- Its ignore globs are matched without micromatch's `dot` option. Worktrees live
  under `.worktrees/`, and a leading `**/` cannot cross that dot segment, so
  `storyIgnored` also lists root-anchored absolute patterns. Without them the
  watcher walks `node_modules` and dies with `EMFILE`.
- Those anchored patterns cover directories only. `.git` is a file in a worktree,
  and globby throws `ENOTDIR` statting a path beneath it, which fails the build
  rather than the dev server.
- Vite's recursive watch needs the macOS FSEvents service, which the Claude
  Code sandbox blocks unless `.claude/settings.json` lists `com.apple.FSEvents`
  under `sandbox.network.allowMachLookup`. Without it the watch fails with the
  same `EMFILE`, chokidar swallows the error, and the server keeps serving the
  page it started with.

### Tabbed Code Blocks

Adjacent fences that each carry a `tab` label render as one block with a tab
per fence. Anything between two fences, including an HTML comment, starts a new
block.

````md
```sh tab="npm"
npm install
```

```sh tab="Bun"
bun install
```
````

A label can carry a short one, as in `tab="JavaScript" short="js"`. In a
narrow block only the open tab shows its full label.

`src/markdown/codeTabs.ts` writes the tabs at build time and
`src/scripts/code-tabs.ts` switches them. Without JavaScript, every example
shows in full under its label.

The "Code tabs" story renders the Markdown in `src/markdown/examples/` through
`src/markdown/config.ts`, the config `astro.config.ts` uses, and runs the same
scripts a post page does.

### Background Dev Server

Two servers, and they render different sites. Use `astro dev` when the change
is styling or client-side behavior, where HMR pays for itself. Use
`npm run dev:worker` for anything server-rendered, D1-backed, cached,
hydration-sensitive, or wrapped in reka: the comment at `astro.config.ts:120-124`
is the reason, and it comes down to islands wrapping reka server-rendering
empty under `astro dev`. `SegmentedControl.vue` is the cycling page's view
switcher, so that page in particular is a different page under each server.

`npm run dev` holds the terminal. To drive the server without blocking, call
the Astro CLI directly:

```bash
astro dev --background    # start detached
astro dev status          # is one running?
astro dev logs --follow   # tail its output
astro dev stop            # shut it down
curl localhost:4321/_astro/status
```

Astro detects agents and turns on background mode plus JSON logging by itself,
so these flags are usually unnecessary. Set `ASTRO_DEV_BACKGROUND=0` to force a
foreground run, which is the only way to see startup errors that kill the
process before it is ready.

`dev:worker` builds the site, applies pending local migrations, seeds the local
database when the feed table is empty, and serves `dist` through workerd:

```bash
npm run dev:worker              # build, migrate, seed if empty, start
npm run dev:worker -- status    # is one running, and where
npm run dev:worker -- logs -f   # follow its output
npm run dev:worker -- stop      # shut it down
```

The port comes from a hash of the worktree path, because wrangler's own
default is 8787 for every checkout and a second `wrangler dev` on a taken port
dies rather than falling back.

It serves the production build, so a rebuild while it runs changes nothing: the
running worker holds the bundle it started with and has to be restarted. It
also passes `--var LOCAL_ERRORS:true`, which is what makes `src/fallback.ts`
re-throw a failed query instead of rendering the empty page a reader would get.

Each sandboxed Bash call is its own sandbox, and one cannot signal a process
another started. `status` still reports a server started in an earlier call,
but `astro dev stop` claims nothing is running and `dev:worker -- stop` exits
with an error. Stop those from outside the sandbox.

The scripts run through `node --import tsx` rather than the `tsx` CLI, which
listens on a Unix socket the sandbox refuses.

`.claude/skills/local-loop/SKILL.md` covers the rest of getting a change on
screen: seeding, the URLs worth requesting, and screenshotting both themes at
both widths.

### Dependency Patches

`patches/` holds `patch-package` patches that speed up dev reloads, applied on
every install. `patches/README.md` covers what each one changes and how to
regenerate one when a bump fails the install.

### New Worktrees

`.config/wt.toml` seeds a worktree from its base branch's checkout when
`wt switch --create` makes it. Before the worktree opens, it clones the base's
`node_modules`, built packages, and local database. Those are the paths
`.worktreeinclude` lists, plus `.wrangler/state`. Then, in the background, it
runs `npm install` against this branch's lockfile, rebuilds the packages, and
applies migrations. `npm ci` would delete the cloned `node_modules` while an
agent is using it.

Worktrunk reads `.worktreeinclude` from the base checkout, so an edit to it
takes effect once it reaches `main`.

## UI Feedback

The Agentation toolbar lets the user comment on an element in the browser, and the `agentation` server in `.mcp.json` delivers each comment to Claude. `.claude/skills/feedback/SKILL.md` runs the hands-free loop. The toolbar renders under `astro dev`, and under `dev:worker` when started as `AGENTATION=1 npm run dev:worker`. `src/feedback/integration.ts` gates both on the Astro command, so a production build doesn't include either.

Agentation finds source files only through React's fiber tree. In its place, a Vue template transform stamps every element with `data-source="<file>.vue:<line>"`, which the toolbar captures into each comment's `attributes`. Markup from an `.astro` file carries no attribute and is identified by selector and text alone.

## Writing

`npm run new-post -- <slug>` starts `src/content/blog/<slug>.md` dated now,
with a title made from the slug unless `--title` gives one. A post lives on a
branch until it is ready, and its pull request's `pr-<number>` Worker Preview
is where it is read first. `--draft` prefixes the file with `_`, which the
collection's glob leaves out of every build, previews included.

A description is optional so a short post costs only a title. `postSummary` in
`src/blog/summary.ts` falls back to the opening paragraph for every reader of
one: the meta and Open Graph tags, RSS, the archive cards, and `llms.txt`.

A post's body is set in the system sans and everything around it in the site's
mono, through `.post-prose` in `typography.css`. A post keeps the default
header every page but home uses, and its text holds to a 40rem measure inside
that header's column. A header that changed between pages would crossfade two
different bars on every client-side navigation. Reading time leaves fenced
code out, so a post that is mostly a listing doesn't read as long.

## Ride Media

A ride's `photoKeys` carry videos alongside photos, separated only by the file
extension, so `isVideoKey` in `src/photos.ts` is what tells the two apart and
`RideMedia.kind` is what the components branch on.

The Images binding rejects a video, so `[media]`'s `MEDIA` binding cuts the
poster frame the card's thumbnail shows. When it fails the thumbnail route
answers 404 rather than redirecting to the original: a 48px `<img>` pointed at
an eleven megabyte MP4 downloads all of it and paints nothing. `MediaStrip.vue`
draws its scrim and play glyph over whatever poster it got, or over nothing.

`/photos/<key>` answers `Range` so a `<video>` can seek. R2 parses the header
itself and reports the range it resolved, which `contentRange` formats. A `206`
skips `cache.set()`, since those bytes must not be served to the next reader
asking for the whole object.

Media Transformations has no local simulator, so the Cloudflare Vite plugin
opens a remote proxy session for the binding and wants a `CLOUDFLARE_API_TOKEN`
in any non-interactive shell. Nothing calls the binding at build time, so the
`build` script sets `CLOUDFLARE_VITE_FORCE_LOCAL=true` and CI needs no
credentials. `astro dev` still proxies it, along with R2 and D1, and needs a
`wrangler login`.

## Stop Hook

`.claude/hooks/verify.sh` runs on turns touching a file oxfmt, a linter, or
the build reads: `.js`, `.mjs`, `.cjs`, `.ts`, `.astro`, `.vue`, `.css`, `.md`,
`.json`. It formats with oxfmt, runs oxlint and ESLint, runs the suite, and
builds (cached against a marker). Exit 2 blocks Claude until fixed.

The build runs only once the four cheap checks pass. Together they cost about
seven seconds against the build's twenty-five, and a turn with a lint error or a
red test has something to fix without waiting for one.

## Cloud Sessions

`.claude/hooks/session-start.sh` runs only when `CLAUDE_CODE_REMOTE` is set. It
installs dependencies with `npm ci`, since the image's npm 10 would rewrite this
npm 11 lockfile, and installs a pinned agent-browser that drives the image's
Playwright Chromium. The local-loop skill's commands then run unchanged.
`dev:worker` needs no Cloudflare credentials. `astro dev` runs with
`CLOUDFLARE_VITE_FORCE_LOCAL`, which the hook sets when no token is present.

## Route Maps

`RouteMap.vue` draws a route line over a basemap PNG that the worker renders
from CARTO vector tiles. `src/pages/map/[id]/[hash]/[spec].png.ts` reads the
ride's polyline from D1, frames it with the same `fitRoute` the component uses,
fetches the covering tiles, and rasterizes an SVG through the `@cf-wasm/resvg`
pipeline that already backs the OG images.

CARTO's raster basemaps are retired and stamp "API KEY REQUIRED" across every
tile they serve, keyed or not. Nothing builds a raster tile URL any more. The
vector tiles serve unkeyed today, so `CARTO_BASEMAP_KEY` is an optional worker
secret that gets appended once CARTO extends the requirement to vector. Set it
with `wrangler secret put`, which keeps it out of the client bundle.

The free tier is granted in exchange for keeping CARTO's and OpenStreetMap's
credits visible, which `CyclingActivity.vue` renders once beneath the views. A
card at 150px cannot carry them itself.

Three constraints shape the design:

- The source publishes to zoom 14 and `fitRoute` frames a short ride at 15, so
  those tiles come from their zoom 14 parent and get drawn at twice the size
  into a clipped quadrant. `src/map/tiles.test.ts` pins that math.
- A vector tile is 165KB against 55KB for the equivalent PNG, and a cycling feed
  draws a map per card. Rendering server-side is what keeps a page from pulling
  several megabytes of tiles.
- Rules are drawn across every tile before the next rule, so one tile's water
  cannot land on the roads its neighbour already drew.

Images are addressed by a hash of the ride's track and `BASEMAP_VERSION`, which
makes them immutable: a re-synced ride or a restyle moves to a new URL rather
than waiting out a cache. The browser gets `Cache-Control` and `ETag` from the
route, and Cloudflare's edge gets `Cloudflare-CDN-Cache-Control` from
`cache.set()`. A conditional request is answered before any tile is fetched.
Upstream tile fetches ask for `cacheEverything`, which keeps repeat renders off
CARTO's quota.

The endpoint is public and a render costs several tile fetches, so it only
draws a URL whose hash names the track it holds. A page cached before the ride
was re-synced asks for a hash that no longer matches and is redirected to the
current image, which leaves no URL a caller can vary to make the worker draw on
demand. Sizes are checked against `RIDE_MAP` and `HIGHLIGHT_MAP`, which the
cards also take their defaults from, and ids that would need escaping are
refused rather than guessed at, since Astro decodes a path param with
`decodeURI`. A request the route turns down, like an image that fails to load,
leaves the route line on the card's own ground. The story book has no worker and
renders every card that way.

A render that throws answers 500. The card falls back as it does for a 404. The
edge never caches the error, so the next deploy redraws the map, and the failure
shows in the worker's `/map/` status rate. A placeholder PNG would hide the bug
for a year behind an immutable cache.

A card carries both themes as separate images and swaps them with CSS, because
the site's theme is an attribute a reader toggles rather than an OS setting.
That costs two image requests where one is shown, in exchange for a toggle that
needs no JavaScript and no round trip. The hidden image is never painted, so
the second theme costs a request and an element.

The numbers in the route's URL are CSS pixels and `@2x` asks for the same card
rasterized at twice that, which a card offers through `srcset`. A display at
one device pixel per CSS pixel takes the 1x image and holds a quarter of the
bitmap the 2x one decodes to.

`src/map/spec.ts` owns the grammar, apart from the route, because the route
imports `cloudflare:workers` at module scope and Vitest cannot resolve it.

Only the root `<svg>` element scales. The `viewBox`, the background, and every
projected path stay in card pixels, and `fitRoute` picks the zoom from the card
size, so both scales frame the same map. A test asserts the two renders differ
in nothing but the root element's `width` and `height`.

## Log Window

The log pages backwards to the first ride ever recorded, so its length is the
whole archive rather than a screenful. Rendered whole, that is over a hundred
thousand elements and around a gigabyte of decoded basemaps, which is enough
for Chrome to warn about the tab.

`useMonthWindow` keeps only the months within two viewports mounted. A month on
its way out is measured from the rect its `IntersectionObserver` entry already
carries, and its section holds that height while the rides are gone, so nothing
above the viewport changes size and the reader keeps their place. A month
starts mounted and is unmounted only once the observer has placed it outside
the window. Starting the other way round would leave a new page reserving no
height, and the collapsed page would keep the loading sentinel on screen and
pull every remaining page at once.

`useLogPages` holds the months in a `shallowRef`. A ride never changes once it
has been read, and a deep ref wraps every ride, badge, fact and photo in a
proxy that costs more than the data. Pages are appended by replacing the array.

`useScrollSpy` and `useMonthWindow` both track `[data-month-key]` sections
through `monthSections.ts`, which reconciles observers against the sections
incrementally. Rebuilding them on every load would cost one `observe` per
month already mounted, quadratic across the twenty-odd pages a full scroll
fetches.

The fetched pages live in `CyclingActivity`, so the log is hidden rather than
unmounted when the reader switches to highlights or records. Unmounting it
would drop the window's record of which months are collapsed while keeping the
months themselves, and coming back would mount every month fetched so far at
once. A hidden section measures zero, so a month keeps the last height it
actually stood at. The loading sentinel measures zero too, which reads as on
screen, so pagination checks it has a box before asking for another page.
Without that check, switching views while a page is in flight fetches the rest
of the archive behind whatever the reader is looking at.

A rail jump is instant. The page sets `scroll-smooth`, and animating to a
month years back carries the viewport across every month in between, each one
mounting its rides as it enters the window and dropping them as it leaves.

Windowing trades away in-page search and linear screen-reader access to months
the reader has scrolled past. The rail and `scrollToSection` still reach every
month, and a section mounts as soon as it is scrolled to.

## Cycling Page Reads

The page ranks records across every ride ever recorded, but reads only the
rows that can place: the last year of rides, the few per UTC year within a
rounding step of each list's cut, and every ride within a day of New Year,
whose local year SQLite cannot know. `src/activity/candidates.ts` does that in
one statement, and the same ranking code runs over the result.
`candidates.test.ts` holds the two reads equal over randomized archives piled
onto New Year and onto ties, so a new ranked list or a change to how one
ranks belongs in both the query and that test's generator.

D1 serves one query at a time and each costs a round trip to its region, so a
page that needs another read folds it into a statement it already makes rather
than awaiting it beside one.

## Biggest Climbs

The PRs tab ranks climbs from `activity_climb`, one row per climb, so a ride
over Diablo and then Hamilton places twice. The rows are written at publish
time because a name costs an Overpass request, which a page render can't make.

A climb is a segment of the walk `climbSpans` in `src/activity/climb.ts`
performs over the stored profile: a dip deeper than 5% of the ride's altitude
range ends one segment and starts the next. A segment gaining at least 150 m is
stored. Climbs come from the thinned profile and route that the feed already
stores, so a backfilled ride and a freshly published one rank the same.

`pickClimbName` names a climb after the tallest OpenStreetMap peak or pass
within a kilometre of its summit, less a directional suffix like "West Peak".
A ride often tops out below the summit its climb is known by, beside a lesser
knoll, so the tallest peak in reach beats the nearest. Failing that, it takes
the nearest drivable road within 60 m, less a trailing " Road". A climb OSM
can't name is labeled with its ride and never merged with another. The list
keeps each name's biggest effort. The OSM credit beneath the cycling views
covers these names.

`publishActivity` reuses a stored name for an unchanged summit, asking Overpass
again for a changed route or a summit that came back unnamed. After a change to
the climb or naming rule, `npm run backfill:climbs` recomputes every ride's
climbs from production D1. `-- --dry-run` prints them first.

## Indoor Rides

activity-hub flags trainer and Zwift rides as `indoor`. They stay in the log,
its monthly highlights, and the year totals, and are left out of every record
on the PRs tab: `records` in `src/activity/feed.ts` drops them before any list
or power ladder is ranked. A null flag reads as outdoor.

## Partial Updates

`Publish.updateActivity` sets whitelisted scalar columns on an existing row
without rewriting the rest of it, and does nothing for an activity that was
never published. A new scalar field goes in `activityUpdate` in
`src/activity/publish.ts`, whose strict schema rejects any field it does not
list. activity-hub backfills the field through `updateActivity` once this site
deploys. A change that needs the whole payload rebuilt still goes through a
version bump of activity-hub's publish schema, which replays every activity.

## GitHub Backfill

The hourly cron reads only the current year, plus the authored pull requests
and issues it names and every one still stored open. `npm run backfill:github`
reads every year since 2008 through `gh auth token` and imports the
repositories and their authored pull requests and issues, with `-- --remote`
for production D1. Run it once against production after migration 0008 reaches
it. Past years are cached in `tmp/backfill/<year>.json`, and a year cached
without pull request and issue ids is fetched again rather than imported empty.
The current year is always fetched.

## Theme

CSS vars in `global.css` → Tailwind: `bg-background`, `text-foreground`, `bg-accent`, `text-accent`, `bg-muted`, `text-muted`, `border-border`. Dark mode via `data-theme="dark"` / `dark:` prefix. No `skin-*` classes.

## Icons

Every icon comes from an Iconify collection through `@iconify/tailwind4`, as a
class like `icon-[lucide--flame]`. Never an emoji, and never a Unicode glyph
standing in for an icon: both inherit the reader's font and land at whatever
weight and baseline that font gives them.

Lucide is the collection for the cycling components, Phosphor (`ph`) for the
about page. Stay within the collection already in use on a page.

Tailwind extracts class candidates from source text, so an interpolated class
name generates no CSS. Data carries a semantic name and a component maps it to a
class written out in full. `src/components/cycling/LucideIcon.vue` is the
pattern, and `IconName` in `types.ts` is the list of names it accepts.

## Workers

All deploy via GitHub Actions matrix on push to `main`, and a pull request
deploys Worker Previews of them (below). Use `@workspace/logger` for logging.

| Worker  | Config                          | Purpose              |
| ------- | ------------------------------- | -------------------- |
| www     | `wrangler.toml`                 | Main site, reads D1  |
| github  | `workers/github/wrangler.toml`  | GitHub activity → D1 |
| stories | `workers/stories/wrangler.toml` | Component story book |

### Previews

A pull request deploys `www` and `stories` as Worker Previews named
`pr-<number>`, and `npm run preview -- deploy` previews `www` for the current
branch. A preview takes only assets, routes, and compatibility settings from the
top level of `wrangler.toml`, so a new binding goes in the `previews` block too.

Each preview gets its own D1 database, `bendrucker-activity-<name>`, seeded from
production and migrated by the branch. `cleanup.yml` deletes a pull request's
previews and database when it closes, and `sweep-previews.yml` nightly deletes
any whose pull request has closed. A branch preview with no pull request is
never swept. A worker added to the deploy matrix with `previews: true` also goes
in the script's `WORKERS` list, or its previews are never deleted.

### Generated Types

`worker-configuration.d.ts` at the root and in each worker is generated, not
committed. `postinstall` runs `wrangler types` in each after `patch-package`,
and `build` regenerates the root one, so run `npm run types:generate` only after
editing a `wrangler.toml` without reinstalling.

Committing them made every `wrangler` bump need a types commit on the bot's
branch. Renovate stops rebasing a branch carrying someone else's commit, so the
next lockfile change on `main` left the bump conflicting until it was redone by
hand. Untracked, a bump is Renovate's own commit alone, and it rebases and
auto-merges like any other. The cost is that a bump's type changes no longer
show in its diff; `astro check`, `lint:types`, and the `types` job's `tsc` run
against the regenerated file instead.

The `types` job installs, which generates the types, and type-checks the GitHub
worker. It stays a job of its own because the ruleset on `main` requires a check
by that name.

## Infrastructure

`terraform/` is a Terraform root holding the apex A record and the apex→www redirect
ruleset. `.github/workflows/terraform.yml` plans it on pull requests and applies
it on merge to `main`, through bendrucker/infrastructure's reusable
`terraform-run.yml`, with state in S3. There is no local apply path.
`terraform fmt`, `terraform validate`, and `terraform init -backend=false` all
work locally.

Its Cloudflare token covers Zone Read, DNS Write, and Dynamic URL Redirects
Write on the `bendrucker.me` zone. Account-scoped resources (Workers, R2, D1)
need a wider token, minted in
[bendrucker/infrastructure](https://github.com/bendrucker/infrastructure), which
also creates the roles these runs assume and holds the zone and its other
records.

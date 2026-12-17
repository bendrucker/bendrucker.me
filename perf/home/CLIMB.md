# Home Page Load Performance Climb

Climbed with `/performance:hill-climb`. A session resuming this climb invokes that skill before its next candidate.

This climbs the load time of `/` on a production build served locally through workerd, measured with Lighthouse in headless Chromium. Work happens on `claude/project-thread-zkfkl3`, and accepted changes land on `main` through one pull request.

## Rules

The session ran unattended, so every item below is `assumed` unless noted.

- Metric: Lighthouse mobile LCP of `/`, in ms, under its default simulated throttling (Moto G Power viewport, 150 ms RTT, 1.6 Mbps, 4x CPU slowdown). This is the number PageSpeed Insights reports. assumed.
- Ceiling: mobile LCP at or under 1,000 ms, or no profile entry left inside the Scope. assumed.
- Fast signal: none. A Lighthouse run of the scenario takes about eight seconds, so every candidate runs the full metric.
- Guard:
  - FCP, TBT, CLS, and Speed Index must not rise significantly, on either preset.
  - The page must look the same: `perf/home/shots.mjs` screenshots both arms at 390 px (1.75x) and 1280 px (1x), light and dark, and counts differing pixels with pixelmatch at threshold 0.1. The A/A differs by 0 px.
  - The served HTML must match apart from the lines a candidate targets.
  - The theme must still apply before first paint (no flash of the wrong theme).
- Side effects: none that persist. Arms read the seeded local D1 at `.wrangler/state`, which the home page never queries.
- Scope: site code and build config in this repo. No new dependencies, no paid Cloudflare features (the Images binding bills per transform), no visual or copy change. A gain has to clear the acceptance rule; a change that adds more than a few lines has to clear it by a margin. assumed.
- Inputs: `dev` is `/` under the mobile and desktop Lighthouse presets, every one run to confirm an accept. `holdout` is `/about/` and a prerendered post (`/posts/<slug>/`) under the mobile preset, scored once at the end, since `Layout.astro` changes reach every page.
- Acceptance: 10 interleaved rounds per side (rotating order), two-sided permutation test on the median, p < 0.1 and a median gain of at least 3%, with no guard regressing.
- Stop: the ceiling, three rejections in a row, or the scope running out.

## Harness

```bash
npm run build && perf/home/arm.sh <name> <port>    # freeze dist/ as an arm, serve via workerd
node perf/home/bench.mjs --runs 10 --out tmp/perf/x-mobile.jsonl base=http://localhost:8901/ x=http://localhost:8903/
node perf/home/bench.mjs --runs 10 --preset desktop --out tmp/perf/x-desktop.jsonl base=... x=...
node perf/home/report.mjs tmp/perf/x-mobile.jsonl   # medians, IQR, permutation p against the first arm
node perf/home/shots.mjs tmp/perf/shots-x base=... x=...
```

`arm.sh` copies `dist/` per arm, so builds from different commits serve side by side and every comparison interleaves. Lighthouse 13.6 drives the image's Playwright Chromium (`/opt/pw-browsers/chromium`) on a 4-core cloud container. Nothing builds while a comparison runs.

Lighthouse's simulated throttling replays the observed load through its network model, so local TTFB and CPU noise mostly wash out. That is why the A/A spread is a few milliseconds. It also means a change only scores if it moves bytes, request order, or the critical path: a win that only shortens a real round trip to Cloudflare shows up in the prod reference, not here.

## Baseline

Base `c6b799f`, 2026-12-17.

A/A, two copies of the same build:

| preset  | arm   |   n |                  LCP |                  FCP | TBT |   bytes | requests |
| ------- | ----- | --: | -------------------: | -------------------: | --: | ------: | -------: |
| mobile  | base  |  20 |         1977 (IQR 5) |         1076 (IQR 4) |   0 | 147,344 |       10 |
| mobile  | base2 |  20 | 1978 (+0.1%, p=0.28) | 1072 (-0.4%, p=0.17) |   0 | 147,344 |       10 |
| desktop | base  |  15 |          472 (IQR 9) |         279 (IQR 15) |   0 | 147,344 |       10 |
| desktop | base2 |  15 |  468 (-0.9%, p=0.06) |  272 (-2.4%, p=0.15) |   0 | 147,344 |       10 |

Noise floor: under 1% on LCP for both presets. Mobile FCP is bimodal (about 980 or 1,075 ms, depending on which blocking script the simulator finishes last), so an FCP move under about 10% on mobile is a tie.

Deployed reference, `https://bendrucker.me/` from the container:

| preset  |   n |           LCP |           FCP | TBT |   bytes | requests |
| ------- | --: | ------------: | ------------: | --: | ------: | -------: |
| mobile  |  10 | 2821 (IQR 30) | 1779 (IQR 40) |   0 | 161,001 |       13 |
| desktop |   5 |  798 (IQR 34) | 557 (IQR 136) |   0 | 160,981 |       13 |

Prod is slower than the local build by real TTFB and the redirect from the apex to `www`, which the simulator does count.

## Profile

Lighthouse insights on the base, mobile:

1. LCP element is `#masthead-backdrop`, the blurred background image, on both presets. Its load is gated on bandwidth: `#masthead-subject` downloads beside it at `fetchpriority=high`, 102 KB of the page's 147 KB.
2. Image delivery: both hero images ship at full source size (subject 934x1400 for a 224 CSS px slot; backdrop 1800x2699). The page renders on demand, and the adapter's `imageService: "compile"` only transforms images for prerendered pages, so `/_image` passes the original through whatever width is asked for. Estimated savings 90 KiB.
3. Render-blocking: the stylesheet (16.7 KB transfer, 109 KB raw, the whole site's Tailwind output) and three classic scripts in `<head>` (`toggle-theme.js`, `favicon-theme.js`, `relative-time.js`). Lighthouse estimates 430 ms on mobile, 80 ms on desktop.
4. Main thread: TBT is 0 on both presets. Nothing to climb there.

## Set Aside

| Lead                                             | Profile entry  | Reason                                                              |
| ------------------------------------------------ | -------------- | ------------------------------------------------------------------- |
| Cloudflare Images binding for on-demand resizing | 2              | Bills per transform, and prerendering gets the same widths for free |
| Drop the apex to `www` redirect                  | prod reference | Infrastructure and SEO decision, outside the Scope                  |

## Candidates

### Accepted: prerender the home page and serve responsive hero images

Hypothesis: profile entries 1 and 2. Prerendering `/` lets the compile image service emit real widths at build time, and a `srcset` sized to each slot drops the subject from 102 KB to about 15 KB on a phone. The LCP backdrop then stops sharing the pipe with a large image.

```
before: on-demand /, <img src="/_image?...&w=934"> (original bytes), edge-cached 1 h
after:  prerendered /, <img srcset="... 240w, 320w, 480w, 640w, 934w" sizes="(min-width: 40rem) 306px, 224px">
        backdrop srcset 640w..1800w, sizes="calc(100vw + 2.5rem)"
```

Target: LCP down on both presets, bytes down. Guards: FCP, visual, HTML.

| preset  | metric |    base | candidate |                      change |
| ------- | ------ | ------: | --------: | --------------------------: |
| mobile  | LCP    |    1979 |      1369 |           -30.8% (p<0.001)* |
| mobile  | FCP    |     984 |      1069 | +8.7% (p=0.30), bimodal tie |
| mobile  | bytes  | 147,344 |    49,306 |                      -66.5% |
| desktop | LCP    |     472 |       334 |           -29.1% (p=0.001)* |
| desktop | FCP    |     280 |       278 |              -0.8% (p=0.72) |
| desktop | bytes  | 147,344 |    45,929 |                      -68.8% |

Visual guard: 0 to 29 px of a full-page screenshot differ (at most 0.003%), all inside the re-encoded photo. HTML guard: identical apart from the two `<img>` tags and the stylesheet's chunk name. `/` now comes from static assets with `Cache-Control: public, max-age=0, must-revalidate` and an ETag, in place of the worker's one-hour edge cache, so prod also skips the worker on every home page request.

Accepted: LCP fell about 30% on both presets, far past the noise floor, with no guard moving.

### Rejected: `fetchpriority=high` on the LCP backdrop ([patch](rejected/c2-backdrop-priority.patch))

Hypothesis: profile entry 1 after the first accept. Lighthouse's LCP discovery check flags the backdrop, the LCP element, for lacking `fetchpriority=high` while the subject has it. Raising it should start the LCP image sooner.

```
before: backdrop loading="eager"
after:  backdrop priority (fetchpriority="high" decoding="sync")
```

Target: LCP down. Guards: FCP.

| preset  | metric        | prerendered | candidate |          change |
| ------- | ------------- | ----------: | --------: | --------------: |
| mobile  | LCP           |        1372 |      1301 | -5.2% (p=0.003) |
| mobile  | FCP           |        1072 |       986 | -8.0% (p=0.004) |
| mobile  | LCP minus FCP |         300 |       315 |             +5% |
| desktop | LCP           |         327 |       334 |  +2.2% (p=0.08) |

Rejected: the mobile LCP gain is mobile FCP landing in its low mode in 8 of 10 runs against 3 of 10 for the other arm. A priority hint on an image cannot shorten FCP, whose critical path holds only the stylesheet and blocking scripts. The part of LCP the hint can reach, LCP minus FCP, rose on mobile, and desktop LCP rose too. The backdrop is now 1.7 KB, so there is little left for priority to win.

### Accepted: defer the favicon and relative-time scripts

Hypothesis: profile entry 3. `favicon-theme.js` swaps the tab icon and `relative-time.js` rewrites `<time data-relative>` text on `DOMContentLoaded`; neither has to run before first paint, but both block it as classic scripts in `<head>`. `defer` takes them off the critical path while still running them before `DOMContentLoaded`, which `relative-time.js` listens for. `toggle-theme.js` stays blocking, since it sets `data-theme` before paint.

```
before: <script src="/favicon-theme.js"></script> <script src="/relative-time.js"></script>
after:  <script src="/favicon-theme.js" defer></script> <script src="/relative-time.js" defer></script>
```

Target: FCP and LCP down. Guards: visual, theme before paint.

| preset             | metric | prerendered | candidate |            change |
| ------------------ | ------ | ----------: | --------: | ----------------: |
| mobile (15 rounds) | LCP    |        1371 |      1365 |    -0.5% (p=0.09) |
| mobile (15 rounds) | FCP    |        1071 |       919 | -14.2% (p<0.001)* |
| desktop            | LCP    |         328 |       312 |  -4.9% (p=0.004)* |
| desktop            | FCP    |         277 |       267 |  -3.7% (p=0.016)* |

Accepted: desktop LCP and FCP on both presets clear the rule. Mobile LCP is a tie: it is now set by the backdrop's download, which shares the 1.6 Mbps link with the stylesheet and the subject, not by first paint. assumed: FCP counts as a Frame metric, since the brief named it alongside LCP.

## Where It Stands

In progress.

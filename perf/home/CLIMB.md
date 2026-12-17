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

Each arm is then put behind `node perf/home/h2proxy.mjs <https-port> <arm-port>` and measured at `https://localhost:<https-port>/`; see the HTTP/2 harness change below, which every number after it rests on.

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

Prod is slower than the local build by real TTFB and the redirect from the apex to `www`, which the simulator does count. Measured at `https://www.bendrucker.me/` directly (8 runs, mobile), with no redirect and over HTTP/2: LCP 2017 (IQR 11), FCP 970, 160,826 bytes, 12 requests. That sits close to the HTTP/2 harness's base of 1,519 ms plus real server latency, which supports the harness change below.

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

Accepted: LCP fell about 30% on both presets, far past the noise floor, with no guard moving. The subject's encode was later raised to quality 70 from 480w up, when a closer look at the face found it softer than the original (see Guard fix).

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

### Kept, unconfirmed: defer the favicon and relative-time scripts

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

Accepted over HTTP/1.1, where desktop LCP and FCP on both presets clear the rule; see the HTTP/2 re-measure below, which demotes it. Mobile LCP is a tie: it is now set by the backdrop's download, which shares the 1.6 Mbps link with the stylesheet and the subject, not by first paint. assumed: FCP counts as a Frame metric, since the brief named it alongside LCP.

### Harness change: HTTP/2 and TLS

wrangler dev answers HTTP/1.1 only. Lighthouse's network model gives an HTTP/1.1 origin six connections, each paying its own TCP handshake at the simulated 150 ms RTT, while Cloudflare serves production over one multiplexed HTTP/2 or HTTP/3 connection. The HTTP/1.1 harness therefore overpriced every extra request, which is the lever the last two candidates pulled. From here every arm is measured through `perf/home/h2proxy.mjs`, a TLS HTTP/2 proxy in front of its workerd port (self-signed, Chrome launched with `--ignore-certificate-errors`).

Re-baseline, all four builds interleaved in one run, 10 rounds each:

| preset  | arm                      |                     LCP |                 FCP |   bytes |
| ------- | ------------------------ | ----------------------: | ------------------: | ------: |
| mobile  | base                     |            1519 (IQR 6) |         919 (IQR 6) | 145,641 |
| mobile  | base2 (A/A)              |    1522 (+0.2%, p=0.37) | 922 (+0.3%, p=0.36) | 145,635 |
| mobile  | prerendered + responsive | 1066 (-29.8%, p=0.001)* |         916 (-0.3%) |  47,683 |
| mobile  | + deferred scripts       | 1060 (-30.2%, p=0.001)* |         910 (-1.0%) |  47,692 |
| desktop | base                     |             338 (IQR 6) |         261 (IQR 4) | 145,637 |
| desktop | base2 (A/A)              |     339 (+0.2%, p=0.83) | 260 (-0.4%, p=0.73) | 145,630 |
| desktop | prerendered + responsive |  297 (-12.2%, p=0.001)* |         258 (-1.1%) |  44,305 |
| desktop | + deferred scripts       |  292 (-13.8%, p<0.001)* |         254 (-2.7%) |  44,323 |

Mobile FCP is no longer bimodal over HTTP/2, and the A/A noise floor is under 0.5% on both presets.

The first accept holds. Deferring the scripts, measured against the prerendered build, is now -0.6% mobile LCP (p=0.001) and -1.9% desktop LCP (p=0.001): real, but under the 3% bar. It moves to **kept, unconfirmed**. It stays because it is two attributes, it removes two requests from the critical path that Lighthouse flags, and its HTTP/1.1 gain still applies to any client that falls back to HTTP/1.1. assumed: keep; drop commit `f9656b8` if the bar should be strict. It is left out of the reported gain.

### Rejected: inline the blocking theme script ([patch](rejected/c4-inline-theme-script.patch))

Hypothesis: profile entry 3, what is left of it. `toggle-theme.js` is the one script that must stay blocking, so inlining it through a `?raw` import removes a request from the path to first paint.

```
before: <script src="/toggle-theme.js"></script>
after:  <script>{contents of static/toggle-theme.js}</script>
```

Target: FCP and LCP down. Guards: theme before paint, bytes.

| preset  | metric | deferred scripts | candidate |          change |
| ------- | ------ | ---------------: | --------: | --------------: |
| mobile  | LCP    |             1060 |      1067 | +0.6% (p<0.001) |
| mobile  | FCP    |              910 |       917 | +0.7% (p=0.001) |
| desktop | LCP    |              294 |       296 |  +0.9% (p=0.12) |

Rejected: over HTTP/2 the script downloads in parallel with the larger stylesheet, so it was never the last thing first paint waited for, and inlining it only grows the document every page fetches.

### Rejected: inline every stylesheet ([patch](rejected/c5-inline-stylesheets.patch))

Hypothesis: profile entry 3. The stylesheet is the last render-blocking request, and Lighthouse prices it at 150 ms on mobile. `build.inlineStylesheets: "always"` puts it in the document, so first paint waits on one response rather than two. Astro bundles `global.css` into every page through `Layout.astro`, so the option cannot be scoped to `/` without moving that import into every page.

```
before: <link rel="stylesheet" href="/_astro/Layout.*.css">   (16.6 KB gzip, cached across pages)
after:  <style>…109 KB…</style>                               (document 5 KB -> 21 KB gzip on every page)
```

Target: FCP and LCP down. Guards: bytes on other pages.

| preset  | metric | deferred scripts | candidate |          change |
| ------- | ------ | ---------------: | --------: | --------------: |
| mobile  | LCP    |             1061 |      1112 | +4.8% (p=0.003) |
| mobile  | FCP    |              911 |       984 | +8.0% (p=0.002) |
| desktop | LCP    |              291 |       302 | +3.6% (p<0.001) |
| desktop | FCP    |              251 |       270 | +7.6% (p=0.001) |

Rejected: slower on both presets. Over HTTP/2 the stylesheet costs no extra connection, and the browser starts it as soon as the head is parsed; inlined, the 128 KB document has to arrive and parse before anything paints, which costs more than the request saved. It would also have cost every other page 16 KB and every client-side navigation a re-parse.

### Rejected: 400w and 720w hero subject widths ([patch](rejected/c6-finer-subject-widths.patch))

Hypothesis: profile entry 2, what is left of it. Lighthouse's 1.75x phone needs a 392 px subject and gets the 480w file; a 3x phone needs 672 px and gets the full 934w file (42.5 KB). Two more widths fit those slots more closely. If LCP is still bandwidth-bound, the 3 KB saved on the emulated phone should show in LCP too.

```
before: widths={[240, 320, 480, 640, 934]}
after:  widths={[240, 320, 400, 480, 640, 720, 934]}
```

Target: bytes down on mobile, LCP down if bandwidth still sets it. Guards: visual.

| preset  | metric | deferred scripts | candidate |           change |
| ------- | ------ | ---------------: | --------: | ---------------: |
| mobile  | LCP    |             1059 |      1061 |   +0.2% (p=0.04) |
| mobile  | bytes  |           47,697 |    44,419 | -6.9% (p=0.006)* |
| desktop | LCP    |              292 |       292 |   +0.2% (p=0.73) |
| desktop | bytes  |           44,323 |    44,337 |               0% |

Rejected, after first being kept on its bytes: LCP does not move, which says the subject no longer sets it, and the closer fit cost sharpness. The face in the 390 px screenshot measured 1.76 (sharp's Laplacian sharpness) against 2.17 for the original, because the browser no longer downscales a larger source. See the guard fix below.

### Guard fix: encode the subject at quality 70, from 480w up

The pixelmatch guard passed every candidate, but at threshold 0.1 it ignores loss of fine detail. Comparing crops of the face showed the prerendered build's subject visibly smoother than the original on a 1x desktop: Astro's default AVIF quality smooths skin texture, and at 1x the 320w file stands in for the browser's own downscale of the 934 px original. Sharpness (sharp's `stats().sharpness` on a crop of the face):

| build                                                                    | 390 px at 1.75x | 1280 px at 1x | subject bytes (1.75x / 1x) |
| ------------------------------------------------------------------------ | --------------: | ------------: | -------------------------: |
| base (original 934w)                                                     |            2.17 |          2.31 |            102 KB / 102 KB |
| prerendered, default quality, 240w up                                    |            1.97 |          1.62 |           15.4 KB / 9.2 KB |
| quality 80, finer widths ([patch](rejected/c7-subject-quality-80.patch)) |            1.99 |          1.76 |          28.7 KB / 20.4 KB |
| quality 70, 240w up                                                      |            2.18 |          1.75 |          28.9 KB / 15.9 KB |
| **quality 70, 480w up**                                                  |        **2.18** |      **2.41** |      **28.9 KB / 28.9 KB** |

Quality 70 from 480w up is the first setting that matches the original at both densities, so it replaces the subject's encode. A 3x phone now gets the 934w file at 97.7 KB, about what it downloaded before.

| preset  | metric | deferred scripts | guard fix |         change |
| ------- | ------ | ---------------: | --------: | -------------: |
| mobile  | LCP    |             1061 |      1062 | +0.1% (p=0.10) |
| mobile  | bytes  |           47,701 |    61,202 |         +28.3% |
| desktop | LCP    |              291 |       292 | +0.4% (p=0.30) |
| desktop | bytes  |           44,319 |    64,073 |         +44.6% |

LCP does not move, consistent with the rejected widths candidate: the subject's bytes no longer set it. The page gives back some of the byte savings to look the same as before.

## Stop

Three candidates in a row (inline theme script, inline stylesheets, finer widths) failed to move LCP after the HTTP/2 re-baseline, and the re-profile at head leaves:

- Connection setup for the document: about 600 ms of the 1,060 ms mobile LCP is the simulated DNS, TCP, and TLS round trips before the first byte. Nothing in the page changes that.
- The stylesheet, 16.6 KB gzip, the one render-blocking request left. Lighthouse prices it at 150 ms. It is the whole site's Tailwind output, including the about page's Phosphor icons as data URIs (18 KB raw) and the cycling components' utilities. Splitting it per route means moving the `global.css` import out of `Layout.astro` into per-page entry points: a structural change, past the few lines the Scope allows a gain of this size.
- TBT is 0 and CLS is 0 throughout.

The climb stops on three non-accepts in a row, with the one lead left outside the Scope. The ceiling (1,000 ms) is 60 ms away.

## Where It Stands

Base `c6b799f` against head `ae15864`, HTTP/2 harness, 10 interleaved rounds per side:

| scenario                                | metric |    base |   head |            change |
| --------------------------------------- | ------ | ------: | -----: | ----------------: |
| `/` mobile (dev)                        | LCP    |    1521 |   1062 | -30.2% (p<0.001)* |
| `/` mobile (dev)                        | FCP    |     921 |    912 |   -1.0% (p=0.002) |
| `/` mobile (dev)                        | bytes  | 145,637 | 61,202 |           -58.0%* |
| `/` desktop (dev)                       | LCP    |     341 |    292 | -14.4% (p=0.001)* |
| `/` desktop (dev)                       | FCP    |     261 |    253 |  -3.3% (p=0.005)* |
| `/` desktop (dev)                       | bytes  | 145,641 | 64,073 |           -56.0%* |
| `/about/` mobile (holdout)              | LCP    |     912 |    909 |    -0.3% (p=0.02) |
| `/posts/joining-eaze/` mobile (holdout) | LCP    |     912 |    907 |   -0.5% (p=0.003) |

TBT and CLS are 0 on every arm. The holdout pages share only the deferred scripts with the home page and moved by under 1%, with no case worse. The holdout ran against the build before the guard fix, which touches only the home page's markup.

Visual guard on head: full-page screenshots at 390 px and 1280 px in both themes differ from base by at most 15 px (0.001%), and the face matches the original's sharpness. Behavior guard: with a dark OS preference, `data-theme` is `dark` by `DOMContentLoaded`, the favicon swaps to the dark variant, and the theme toggle works before and after a client-side navigation to `/activity/code` and back, identically to base.

Over the HTTP/1.1 harness the same base measured 1,977 ms mobile LCP. The deployed site measures 2,017 ms at `www` and 2,821 ms through the apex redirect.

Stop reason: three non-accepts in a row after a re-profile, with the remaining lead (splitting the site-wide stylesheet) outside the Scope. The mobile ceiling of 1,000 ms is 60 ms away.

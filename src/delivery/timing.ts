/**
 * The fields of `PerformanceNavigationTiming` the waterfall reads, as plain
 * data so a story or a test can hand one in without a browser.
 */
export interface NavigationTiming {
  startTime: number;
  redirectStart: number;
  redirectEnd: number;
  fetchStart: number;
  domainLookupStart: number;
  domainLookupEnd: number;
  connectStart: number;
  secureConnectionStart: number;
  connectEnd: number;
  requestStart: number;
  responseStart: number;
  responseEnd: number;
  domInteractive: number;
  domContentLoadedEventEnd: number;
  loadEventEnd: number;
  nextHopProtocol: string;
  transferSize: number;
  encodedBodySize: number;
  decodedBodySize: number;
  /** Chrome only: `"cache"` when the HTTP cache answered. */
  deliveryType?: string;
  name: string;
}

export interface ServerTiming {
  name: string;
  duration: number;
  description: string;
}

export type PhaseKey =
  | "before"
  | "cache"
  | "dns"
  | "tcp"
  | "tls"
  | "wait"
  | "download"
  | "parse"
  | "dom"
  | "load";

export interface Phase {
  key: PhaseKey;
  label: string;
  start: number;
  end: number;
}

export interface Marker {
  key: "fcp" | "lcp";
  label: string;
  at: number;
}

const LABELS: Record<PhaseKey, string> = {
  before: "Redirect & unload",
  cache: "Browser cache",
  dns: "DNS",
  tcp: "TCP",
  tls: "TLS",
  wait: "First byte",
  download: "Download",
  parse: "Parse",
  dom: "DOMContentLoaded",
  load: "Load",
};

/** Under a millisecond is a phase that didn't happen, rounded. */
const NOISE_MS = 0.5;

/**
 * The navigation's phases in order, each from its own start to its own end.
 * A phase the browser skipped (a reused connection has no DNS, TCP or TLS)
 * reads as zero length and is left out. So is a phase whose end hasn't
 * happened yet, like `load` when the panel opens before the page finishes.
 *
 * A cross-origin redirect, such as the apex to `www`, zeroes
 * `redirectStart` and `redirectEnd`, so the time before `fetchStart` is
 * reported as one phase rather than attributed to the redirect alone.
 */
export function navigationPhases(nav: NavigationTiming): Phase[] {
  const tlsStart =
    nav.secureConnectionStart > 0 ? nav.secureConnectionStart : nav.connectEnd;
  const spans: [PhaseKey, number, number][] = [
    ["before", nav.startTime, nav.fetchStart],
    ["cache", nav.fetchStart, nav.domainLookupStart],
    ["dns", nav.domainLookupStart, nav.domainLookupEnd],
    ["tcp", nav.connectStart, tlsStart],
    ["tls", tlsStart, nav.connectEnd],
    ["wait", nav.requestStart, nav.responseStart],
    ["download", nav.responseStart, nav.responseEnd],
    ["parse", nav.responseEnd, nav.domInteractive],
    ["dom", nav.domInteractive, nav.domContentLoadedEventEnd],
    ["load", nav.domContentLoadedEventEnd, nav.loadEventEnd],
  ];

  return spans
    .filter(([, start, end]) => start > 0 || end > 0)
    .filter(([, start, end]) => end - start >= NOISE_MS)
    .map(([key, start, end]) => ({ key, label: LABELS[key], start, end }));
}

export interface Markers {
  fcp?: number;
  lcp?: number;
}

export function navigationMarkers({ fcp, lcp }: Markers): Marker[] {
  const markers: Marker[] = [];
  if (fcp !== undefined) markers.push({ key: "fcp", label: "FCP", at: fcp });
  if (lcp !== undefined) markers.push({ key: "lcp", label: "LCP", at: lcp });
  return markers;
}

export type Delivery = "browser-cache" | "network" | "unknown";

/**
 * Whether the bytes came over the network at all. A `transferSize` of zero
 * with a body means the HTTP cache answered without a revalidation. Safari
 * reports zero for every cross-origin entry and for some same-origin ones, so
 * a zero without `deliveryType` to confirm it stays unknown.
 */
export function navigationDelivery(nav: NavigationTiming): Delivery {
  if (nav.deliveryType === "cache") return "browser-cache";
  if (nav.transferSize > 0) return "network";
  if (nav.decodedBodySize > 0 && nav.deliveryType !== undefined)
    return "browser-cache";
  return "unknown";
}

export function connectionReused(nav: NavigationTiming): boolean {
  return (
    nav.connectEnd - nav.connectStart < NOISE_MS &&
    nav.domainLookupEnd - nav.domainLookupStart < NOISE_MS
  );
}

/**
 * Cloudflare's own metrics, when RUM or a rule turns them on: `edge` counts
 * the whole time on Cloudflare, `origin` the fetch behind it, and `cfWorker`
 * the Worker less its origin fetch. `cdn-cache` carries the cache status in
 * its description.
 *
 * The rest are the site's own, from `src/middleware/timing.ts`: `app` is the
 * Worker's time to headers, `d1` its wait on D1 with the query count in the
 * description, `d1-sql` D1's own execution time, and `rendered` when it ran.
 */
export interface EdgeSplit {
  cache?: string;
  edge?: number;
  origin?: number;
  worker?: number;
  app?: number;
  d1?: number;
  d1Queries?: string;
  sql?: number;
  renderedAt?: number;
}

export function edgeSplit(entries: readonly ServerTiming[]): EdgeSplit {
  const split: EdgeSplit = {};
  for (const { name, duration, description } of entries) {
    switch (name) {
      case "cdn-cache":
        if (description !== "") split.cache = description;
        break;
      case "edge":
        split.edge = duration;
        break;
      case "origin":
        split.origin = duration;
        break;
      case "cfWorker":
        split.worker = duration;
        break;
      case "app":
        split.app = duration;
        break;
      case "d1":
        split.d1 = duration;
        if (description !== "") split.d1Queries = description;
        break;
      case "d1-sql":
        split.sql = duration;
        break;
      case "rendered": {
        const at = Date.parse(description);
        if (!Number.isNaN(at)) split.renderedAt = at;
        break;
      }
      default:
        break;
    }
  }
  return split;
}

/**
 * The browser's wait for the first byte, less the time the server says it
 * spent, is the round trip plus whatever queued on the way. Cloudflare's
 * `edge` is the better subtrahend since it includes the Worker; the Worker's
 * own `app` misses the time before it started. Undefined with neither, or
 * when the response is a cached copy whose metrics describe an older request.
 */
export function networkShare(
  waitMs: number,
  split: EdgeSplit,
  cached: boolean,
): number | undefined {
  const server = split.edge ?? (cached ? undefined : split.app);
  if (server === undefined) return undefined;
  return Math.max(0, waitMs - server);
}

/**
 * How long before the request the Worker rendered the response, when it says.
 * Seconds of skew between the reader's clock and Cloudflare's are normal, so
 * anything under `freshMs` counts as rendered for this request.
 */
export function renderAge(
  split: EdgeSplit,
  requestedAt: number,
  freshMs = 5000,
): { ageMs: number; cached: boolean } | undefined {
  if (split.renderedAt === undefined) return undefined;
  const ageMs = Math.max(0, requestedAt - split.renderedAt);
  return { ageMs, cached: ageMs > freshMs };
}

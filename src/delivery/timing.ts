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

/** A phase that rounds to 0 ms is treated as one that didn't happen. */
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
 * The rest are the site's own: `app` is the Worker's time to headers, `d1` its
 * wait on D1 with the query count in the description, `d1-sql` D1's own
 * execution time, and `rendered` when it ran.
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
  /** The Worker's own spans, from the start of its request. */
  spans?: ServerSpan[];
}

export interface ServerSpan {
  name: string;
  start: number;
  dur: number;
  detail?: string;
}

/** A `span` metric's description is `start|name|detail`. */
export function parseSpan(
  duration: number,
  description: string,
): ServerSpan | undefined {
  const [start = "", name = "", detail = ""] = description.split("|");
  const offset = Number(start);
  if (start === "" || !Number.isFinite(offset) || name === "") return undefined;
  return {
    name,
    start: offset,
    dur: duration,
    ...(detail !== "" && { detail }),
  };
}

export function edgeSplit(entries: readonly ServerTiming[]): EdgeSplit {
  const split: EdgeSplit = {};
  for (const { name, duration, description } of entries) {
    switch (name) {
      case "cdn-cache":
        if (description !== "") split.cache = description;
        break;
      case "edge":
      case "cf-edge":
        split.edge = duration;
        break;
      case "origin":
      case "cf-origin":
        split.origin = duration;
        break;
      case "cfWorker":
      case "cf-worker":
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
      case "span": {
        const parsed = parseSpan(duration, description);
        if (parsed) (split.spans ??= []).push(parsed);
        break;
      }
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
 * The browser's wait for the first byte less the server's reported time, which
 * leaves the round trip plus any queueing. The server's time is the larger of
 * Cloudflare's edge plus origin and the Worker's own `app`, which misses the
 * time before the Worker started. A cached response's `app` describes an older
 * request, so it is ignored. Undefined when neither applies.
 */
export function networkShare(
  waitMs: number,
  split: EdgeSplit,
  cached: boolean,
): number | undefined {
  const edge =
    split.edge === undefined ? undefined : split.edge + (split.origin ?? 0);
  const app = cached ? undefined : split.app;
  if (edge === undefined && app === undefined) return undefined;
  return Math.max(0, waitMs - Math.max(edge ?? 0, app ?? 0));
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

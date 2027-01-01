import { type EdgeReport, edgeReportSchema } from "./edge";
import type { Resource } from "./flame";
import type { NavigationTiming, ServerTiming } from "./timing";
import { type Trace, parseTrace } from "./trace";

export type Loadable<T> =
  | { state: "loading" }
  | { state: "ok"; value: T }
  | { state: "error"; message: string };

/** The debug endpoint's answer, with the browser's view of fetching it. */
export interface EdgeProbe {
  report: EdgeReport;
  /** `requestStart` to `responseStart` for the probe itself. */
  waitMs?: number;
  protocol?: string;
  serverTiming: ServerTiming[];
}

export interface DeliverySnapshot {
  url: string;
  nav?: NavigationTiming;
  /** `performance.timeOrigin`, to place the navigation on the wall clock. */
  timeOrigin?: number;
  fcp?: number;
  lcp?: number;
  serverTiming: ServerTiming[];
  resources: Resource[];
  trace: Loadable<Trace>;
  edge: Loadable<EdgeProbe>;
}

export const TRACE_URL = "/cdn-cgi/trace";
export const EDGE_URL = "/debug/edge.json";

export function readNavigation(): Pick<
  DeliverySnapshot,
  "url" | "nav" | "timeOrigin" | "fcp" | "serverTiming" | "resources"
> {
  const [entry] = performance.getEntriesByType("navigation");
  const paint = performance.getEntriesByName("first-contentful-paint").at(0);
  const fcp = paint?.startTime;
  if (!(entry instanceof PerformanceNavigationTiming)) {
    return {
      url: location.href,
      timeOrigin: performance.timeOrigin,
      fcp,
      serverTiming: [],
      resources: readResources(),
    };
  }
  return {
    url: entry.name,
    nav: copyNavigation(entry),
    timeOrigin: performance.timeOrigin,
    fcp,
    serverTiming: copyServerTiming(entry.serverTiming),
    resources: readResources(),
  };
}

// The panel's own probes are fetched after it opens and aren't part of the
// page load.
const PROBES = [TRACE_URL, EDGE_URL];
const MAX_RESOURCES = 60;

function readResources(): Resource[] {
  return performance
    .getEntriesByType("resource")
    .filter((entry) => entry instanceof PerformanceResourceTiming)
    .filter((entry) => !PROBES.some((probe) => entry.name.includes(probe)))
    .slice(0, MAX_RESOURCES)
    .map((entry) => ({
      name: entry.name,
      initiatorType: entry.initiatorType,
      start: entry.startTime,
      end: entry.responseEnd,
      transferSize: entry.transferSize,
    }));
}

function copyNavigation(entry: PerformanceNavigationTiming): NavigationTiming {
  const deliveryType: unknown = Reflect.get(entry, "deliveryType");
  return {
    name: entry.name,
    startTime: entry.startTime,
    redirectStart: entry.redirectStart,
    redirectEnd: entry.redirectEnd,
    fetchStart: entry.fetchStart,
    domainLookupStart: entry.domainLookupStart,
    domainLookupEnd: entry.domainLookupEnd,
    connectStart: entry.connectStart,
    secureConnectionStart: entry.secureConnectionStart,
    connectEnd: entry.connectEnd,
    requestStart: entry.requestStart,
    responseStart: entry.responseStart,
    responseEnd: entry.responseEnd,
    domInteractive: entry.domInteractive,
    domContentLoadedEventEnd: entry.domContentLoadedEventEnd,
    loadEventEnd: entry.loadEventEnd,
    nextHopProtocol: entry.nextHopProtocol,
    transferSize: entry.transferSize,
    encodedBodySize: entry.encodedBodySize,
    decodedBodySize: entry.decodedBodySize,
    ...(typeof deliveryType === "string" && { deliveryType }),
  };
}

function copyServerTiming(
  entries: readonly PerformanceServerTiming[] | undefined,
): ServerTiming[] {
  return (entries ?? []).map(({ name, duration, description }) => ({
    name,
    duration,
    description,
  }));
}

// Each probe gets a unique query so its Resource Timing entry is its own and
// no cache, anywhere, answers it.
function probeURL(path: string): string {
  return `${path}?t=${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function resourceEntry(url: string): PerformanceResourceTiming | undefined {
  const absolute = new URL(url, location.href).href;
  const entry = performance.getEntriesByName(absolute, "resource").at(-1);
  return entry instanceof PerformanceResourceTiming ? entry : undefined;
}

function failure(error: unknown): { state: "error"; message: string } {
  return {
    state: "error",
    message: error instanceof Error ? error.message : String(error),
  };
}

export async function fetchTrace(): Promise<Loadable<Trace>> {
  try {
    const response = await fetch(probeURL(TRACE_URL), { cache: "no-store" });
    if (!response.ok)
      return { state: "error", message: `HTTP ${response.status}` };
    const trace = parseTrace(await response.text());
    return trace
      ? { state: "ok", value: trace }
      : { state: "error", message: "not a trace" };
  } catch (error) {
    return failure(error);
  }
}

export async function fetchEdge(): Promise<Loadable<EdgeProbe>> {
  const url = probeURL(EDGE_URL);
  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok)
      return { state: "error", message: `HTTP ${response.status}` };
    const parsed = edgeReportSchema.safeParse(await response.json());
    if (!parsed.success) return { state: "error", message: "unexpected body" };

    // The entry is queued once the body is read, which the await above did.
    const entry = resourceEntry(url);
    const probe: EdgeProbe = {
      report: parsed.data,
      serverTiming: copyServerTiming(entry?.serverTiming),
    };
    if (entry && entry.responseStart > 0 && entry.requestStart > 0) {
      probe.waitMs = entry.responseStart - entry.requestStart;
    }
    if (entry && entry.nextHopProtocol !== "")
      probe.protocol = entry.nextHopProtocol;
    return { state: "ok", value: probe };
  } catch (error) {
    return failure(error);
  }
}

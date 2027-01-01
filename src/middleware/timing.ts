// Server-Timing for the responses the Worker renders. Prerendered pages are
// served from assets before the Worker runs, so they never carry it.
//
// Workers advance their clock only across I/O, so these durations measure
// waiting on D1 and other bindings. A render that is all CPU reads as zero.
import { AsyncLocalStorage } from "node:async_hooks";

export interface Span {
  name: string;
  /** Milliseconds from the start of the request. */
  start: number;
  dur: number;
  detail?: string;
}

export interface RequestTimings {
  /** `performance.now()` when the request started. */
  origin: number;
  spans: Span[];
  /** Wall time spent awaiting D1, summed across queries. */
  d1: number;
  /** D1's own report of time spent executing SQL. */
  sql: number;
  queries: number;
}

// A page makes a handful of queries. The cap keeps a pathological one from
// growing the header past what a proxy will forward.
const MAX_SPANS = 24;

const requests = new AsyncLocalStorage<RequestTimings>();

function push(timings: RequestTimings, entry: Span): void {
  if (timings.spans.length < MAX_SPANS) timings.spans.push(entry);
}

/** `select activity_feed` from the statement, for a span's name. */
export function queryLabel(sql: string): string {
  const verb = /^\s*(\w+)/.exec(sql)?.[1]?.toLowerCase() ?? "query";
  const table = /\b(?:from|into|update)\s+["`[]?(\w+)/i.exec(sql)?.[1];
  return table === undefined ? verb : `${verb} ${table}`;
}

/** Adds one D1 query to the request being rendered, if any. */
export function recordQuery(
  startedAt: number,
  wallMs: number,
  sqlMs: number | undefined,
  sql: string,
): void {
  const timings = requests.getStore();
  if (!timings) return;
  timings.d1 += wallMs;
  timings.sql += sqlMs ?? 0;
  timings.queries += 1;
  push(timings, {
    name: `D1 ${queryLabel(sql)}`,
    start: startedAt - timings.origin,
    dur: wallMs,
    ...(sqlMs !== undefined && { detail: `${sqlMs.toFixed(1)} ms executing` }),
  });
}

/** Times `run` as a named span of the current request. */
export async function span<T>(name: string, run: () => Promise<T>): Promise<T> {
  const timings = requests.getStore();
  if (!timings) return run();
  const started = performance.now();
  try {
    return await run();
  } finally {
    push(timings, {
      name,
      start: started - timings.origin,
      dur: performance.now() - started,
    });
  }
}

export async function trackTimings<T>(
  render: () => Promise<T>,
): Promise<{ value: T; timings: RequestTimings; totalMs: number }> {
  const timings: RequestTimings = {
    origin: performance.now(),
    spans: [],
    d1: 0,
    sql: 0,
    queries: 0,
  };
  const value = await requests.run(timings, render);
  return { value, timings, totalMs: performance.now() - timings.origin };
}

function dur(ms: number): string {
  return ms.toFixed(1);
}

// A quoted-string may not hold a bare quote or backslash, and `|` separates
// the fields of a span's description.
function safe(text: string): string {
  return text.replaceAll(/["\\|]/g, "");
}

/**
 * `app` runs until the response's headers exist, which for a page is its
 * frontmatter and for an endpoint its whole body. `rendered` stamps when that
 * happened: a response the edge cached replays these same values, so a stamp
 * older than the navigation says the reader got a cached copy, and how old.
 *
 * Each `span` carries `start|name|detail` in its description, with the start
 * in milliseconds from the beginning of the request.
 */
export function serverTiming(
  { d1, sql, queries, spans }: RequestTimings,
  totalMs: number,
  renderedAt: Date,
): string {
  const metrics = [`app;dur=${dur(totalMs)}`];
  if (queries > 0) {
    metrics.push(
      `d1;dur=${dur(d1)};desc="${queries} ${queries === 1 ? "query" : "queries"}"`,
      `d1-sql;dur=${dur(sql)}`,
    );
  }
  for (const { name, start, dur: length, detail } of spans) {
    const fields = [dur(start), safe(name), safe(detail ?? "")];
    metrics.push(`span;dur=${dur(length)};desc="${fields.join("|")}"`);
  }
  metrics.push(`rendered;desc="${renderedAt.toISOString()}"`);
  return metrics.join(", ");
}

/**
 * Sets the header where the response allows it. A response passed through
 * from a binding or `fetch` can have immutable headers, and timing is not
 * worth failing the request over.
 */
export function addServerTiming(headers: Headers, value: string): void {
  try {
    headers.append("Server-Timing", value);
  } catch {
    // Immutable headers.
  }
}

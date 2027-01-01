// Server-Timing for the responses the Worker renders. Prerendered pages are
// served from assets before the Worker runs, so they never carry it.
//
// Workers advance their clock only across I/O, so these durations measure
// waiting on D1 and other bindings. A render that is all CPU reads as zero.
import { AsyncLocalStorage } from "node:async_hooks";

export interface RequestTimings {
  /** Wall time spent awaiting D1, summed across queries. */
  d1: number;
  /** D1's own report of time spent executing SQL. */
  sql: number;
  queries: number;
}

const requests = new AsyncLocalStorage<RequestTimings>();

/** Adds one D1 query to the request being rendered, if any. */
export function recordQuery(wallMs: number, sqlMs: number | undefined): void {
  const timings = requests.getStore();
  if (!timings) return;
  timings.d1 += wallMs;
  timings.sql += sqlMs ?? 0;
  timings.queries += 1;
}

export async function trackTimings<T>(
  render: () => Promise<T>,
): Promise<{ value: T; timings: RequestTimings; totalMs: number }> {
  const timings: RequestTimings = { d1: 0, sql: 0, queries: 0 };
  const started = performance.now();
  const value = await requests.run(timings, render);
  return { value, timings, totalMs: performance.now() - started };
}

function dur(ms: number): string {
  return ms.toFixed(1);
}

/**
 * `app` runs until the response's headers exist, which for a page is its
 * frontmatter and for an endpoint its whole body. `rendered` stamps when that
 * happened: a response the edge cached replays these same values, so a stamp
 * older than the navigation says the reader got a cached copy, and how old.
 */
export function serverTiming(
  { d1, sql, queries }: RequestTimings,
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

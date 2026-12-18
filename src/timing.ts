// Per-request D1 timings, reported in a Server-Timing header. Temporary
// instrumentation for measuring the cycling page's first byte.
import { AsyncLocalStorage } from "node:async_hooks";

export interface QueryTiming {
  sql: string;
  start: number;
  wall: number;
  server: number;
  rowsRead: number;
  bytes: number;
}

const requests = new AsyncLocalStorage<{
  queries: QueryTiming[];
  t0: number;
}>();

export async function timed<T>(
  run: () => Promise<T>,
): Promise<{ value: T; header: () => string }> {
  const state = { queries: [] as QueryTiming[], t0: performance.now() };
  const value = await requests.run(state, run);
  const total = performance.now() - state.t0;
  return {
    value,
    header: () =>
      [
        `app;dur=${total.toFixed(1)}`,
        ...state.queries.map(
          (q, i) =>
            `q${i};dur=${q.wall.toFixed(1)};desc="at=${(q.start - state.t0).toFixed(0)} server=${q.server.toFixed(1)} read=${q.rowsRead} kb=${(q.bytes / 1024).toFixed(0)} ${q.sql.slice(0, 60).replaceAll(/["\\]/g, "")}"`,
        ),
      ].join(", "),
  };
}

export function recordQuery(timing: QueryTiming): void {
  requests.getStore()?.queries.push(timing);
}

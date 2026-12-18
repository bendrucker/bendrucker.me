// Per-request D1 timings, reported in a Server-Timing header. Temporary
// instrumentation for measuring the cycling page's first byte.
import { AsyncLocalStorage } from "node:async_hooks";

import {
  observeQueries,
  type QueryObservation as QueryTiming,
} from "./d1-dialect";

let served = 0;
const loadedAt = Date.now();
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
        `isolate;desc="served=${served++} age=${Date.now() - loadedAt}"`,
        ...state.queries.map(
          (q, i) =>
            `q${i};dur=${q.wall.toFixed(1)};desc="at=${(q.start - state.t0).toFixed(0)} server=${q.server.toFixed(1)} read=${q.rowsRead} kb=${(q.bytes / 1024).toFixed(0)} region=${q.region} ${q.sql.replaceAll(/\s+/g, " ").trim().slice(0, 60).replaceAll(/["\\]/g, "")}"`,
        ),
      ].join(", "),
  };
}

observeQueries((timing) => {
  requests.getStore()?.queries.push(timing);
});

import { setTimeout as delay } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import {
  addServerTiming,
  recordQuery,
  serverTiming,
  trackTimings,
} from "./timing";

describe("trackTimings", () => {
  it("sums the queries recorded inside the render", async () => {
    const { value, timings } = await trackTimings(async () => {
      recordQuery(40, 2);
      await delay(1);
      recordQuery(50, undefined);
      return "page";
    });
    expect(value).toBe("page");
    expect(timings).toEqual({ d1: 90, sql: 2, queries: 2 });
  });

  it("keeps concurrent renders apart", async () => {
    const [a, b] = await Promise.all([
      trackTimings(async () => {
        await delay(1);
        recordQuery(10, 1);
      }),
      trackTimings(async () => delay(2)),
    ]);
    expect(a.timings.queries).toBe(1);
    expect(b.timings.queries).toBe(0);
  });

  it("ignores a query outside any render", () => {
    expect(() => {
      recordQuery(1, 1);
    }).not.toThrow();
  });
});

describe("serverTiming", () => {
  const at = new Date("2027-01-01T04:30:00.000Z");

  it("reports D1 only when the render queried it", () => {
    expect(serverTiming({ d1: 0, sql: 0, queries: 0 }, 3, at)).toBe(
      'app;dur=3.0, rendered;desc="2027-01-01T04:30:00.000Z"',
    );
    expect(serverTiming({ d1: 181.25, sql: 12, queries: 2 }, 240, at)).toBe(
      'app;dur=240.0, d1;dur=181.3;desc="2 queries", d1-sql;dur=12.0, rendered;desc="2027-01-01T04:30:00.000Z"',
    );
  });
});

describe("addServerTiming", () => {
  it("appends to an existing header", () => {
    const headers = new Headers({ "Server-Timing": "cfWorker;dur=7" });
    addServerTiming(headers, "app;dur=1");
    expect(headers.get("Server-Timing")).toBe("cfWorker;dur=7, app;dur=1");
  });

  it("gives up quietly on immutable headers", () => {
    const { headers } = Response.redirect("https://example.com/");
    expect(() => {
      addServerTiming(headers, "app;dur=1");
    }).not.toThrow();
  });
});

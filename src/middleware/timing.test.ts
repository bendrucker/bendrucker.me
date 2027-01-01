import { setTimeout as delay } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import {
  addServerTiming,
  queryLabel,
  recordQuery,
  serverTiming,
  span,
  trackTimings,
} from "./timing";

describe("trackTimings", () => {
  it("sums the queries recorded inside the render and keeps each as a span", async () => {
    const { value, timings } = await trackTimings(async () => {
      recordQuery(performance.now(), 40, 2, "select * from activity_feed");
      await delay(1);
      recordQuery(performance.now(), 50, undefined, "SELECT 1");
      return "page";
    });
    expect(value).toBe("page");
    expect(timings).toMatchObject({ d1: 90, sql: 2, queries: 2 });
    expect(timings.spans.map((s) => [s.name, s.dur, s.detail])).toEqual([
      ["D1 select activity_feed", 40, "2.0 ms executing"],
      ["D1 select", 50, undefined],
    ]);
  });

  it("times named spans relative to the request", async () => {
    const { timings } = await trackTimings(async () => {
      await delay(2);
      await span("Render", async () => delay(2));
    });
    const [render] = timings.spans;
    expect(render?.name).toBe("Render");
    expect(render?.start).toBeGreaterThan(0);
    expect(render?.dur).toBeGreaterThan(0);
  });

  it("keeps concurrent renders apart", async () => {
    const [a, b] = await Promise.all([
      trackTimings(async () => {
        await delay(1);
        recordQuery(performance.now(), 10, 1, "select 1");
      }),
      trackTimings(async () => delay(2)),
    ]);
    expect(a.timings.queries).toBe(1);
    expect(b.timings.queries).toBe(0);
  });

  it("ignores work outside any render", async () => {
    expect(() => {
      recordQuery(0, 1, 1, "select 1");
    }).not.toThrow();
    expect(await span("x", async () => "ran")).toBe("ran");
  });
});

describe("queryLabel", () => {
  it.each([
    ['select "a"."id" from "activity_feed" as "a"', "select activity_feed"],
    ["WITH ranked AS (SELECT 1) SELECT * FROM ranked", "with ranked"],
    ["insert into sync_state (id) values (?)", "insert sync_state"],
    ["update repos set x = 1", "update repos"],
    ["pragma foo", "pragma"],
  ])("%s", (sql, label) => {
    expect(queryLabel(sql)).toBe(label);
  });
});

describe("serverTiming", () => {
  const at = new Date("2027-01-01T04:30:00.000Z");

  it("reports D1 only when the render queried it", () => {
    expect(
      serverTiming({ origin: 0, spans: [], d1: 0, sql: 0, queries: 0 }, 3, at),
    ).toBe('app;dur=3.0, rendered;desc="2027-01-01T04:30:00.000Z"');
  });

  it("writes each span as start|name|detail", () => {
    const header = serverTiming(
      {
        origin: 0,
        spans: [
          { name: 'D1 select "feed"|x', start: 12.34, dur: 90, detail: "2 ms" },
        ],
        d1: 90,
        sql: 2,
        queries: 1,
      },
      120,
      at,
    );
    expect(header).toBe(
      'app;dur=120.0, d1;dur=90.0;desc="1 query", d1-sql;dur=2.0, span;dur=90.0;desc="12.3|D1 select feedx|2 ms", rendered;desc="2027-01-01T04:30:00.000Z"',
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

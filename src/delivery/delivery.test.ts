import { describe, expect, it } from "vitest";
import { edgeReport } from "./edge";
import { coldNavigation, warmNavigation } from "./fixtures";
import {
  connectionReused,
  edgeSplit,
  navigationDelivery,
  navigationPhases,
  networkShare,
  renderAge,
} from "./timing";
import { normalizeProtocol, parseTrace } from "./trace";

describe("parseTrace", () => {
  it("reads the known fields and keeps the rest", () => {
    const trace = parseTrace(
      "fl=1\ncolo=IAD\nhttp=http/2\nts=1798763405.000\nbext=off\n",
    );
    expect(trace).toMatchObject({
      colo: "IAD",
      http: "http/2",
      ts: 1_798_763_405,
    });
    expect(trace?.fields.bext).toBe("off");
  });

  it("tolerates CRLF, blank lines and junk lines", () => {
    const trace = parseTrace("\r\ncolo=LHR\r\nnot a pair\r\n=x\r\nloc=GB\r\n");
    expect(trace).toMatchObject({ colo: "LHR", loc: "GB" });
    expect(Object.keys(trace?.fields ?? {})).toEqual(["colo", "loc"]);
  });

  it("refuses a body with no colo", () => {
    expect(
      parseTrace("<!doctype html><title>Not Found</title>"),
    ).toBeUndefined();
    expect(parseTrace("")).toBeUndefined();
    expect(parseTrace("colo=")).toBeUndefined();
  });

  it("leaves a non-numeric ts out", () => {
    expect(parseTrace("colo=IAD\nts=soon")?.ts).toBeUndefined();
  });
});

describe("normalizeProtocol", () => {
  it.each([
    ["h2", "HTTP/2"],
    ["http/2", "HTTP/2"],
    ["HTTP/2", "HTTP/2"],
    ["h3", "HTTP/3"],
    ["h3-29", "HTTP/3"],
    ["http/1.1", "HTTP/1.1"],
  ])("%s reads as %s", (input, expected) => {
    expect(normalizeProtocol(input)).toBe(expected);
  });

  it("leaves an empty protocol undefined", () => {
    expect(normalizeProtocol("")).toBeUndefined();
  });
});

describe("navigationPhases", () => {
  it("orders a cold load from redirect to load", () => {
    expect(navigationPhases(coldNavigation).map((p) => p.key)).toEqual([
      "before",
      "cache",
      "dns",
      "tcp",
      "tls",
      "wait",
      "download",
      "parse",
      "dom",
      "load",
    ]);
  });

  it("drops the connection phases of a reused connection", () => {
    const keys = navigationPhases(warmNavigation).map((p) => p.key);
    expect(keys).not.toContain("dns");
    expect(keys).not.toContain("tcp");
    expect(keys).not.toContain("tls");
    expect(connectionReused(warmNavigation)).toBe(true);
  });

  it("leaves out a load that hasn't finished", () => {
    const keys = navigationPhases({ ...coldNavigation, loadEventEnd: 0 }).map(
      (p) => p.key,
    );
    expect(keys.at(-1)).toBe("dom");
  });

  it("counts a handshake without secureConnectionStart as TCP", () => {
    const phases = navigationPhases({
      ...coldNavigation,
      secureConnectionStart: 0,
    });
    expect(phases.find((p) => p.key === "tls")).toBeUndefined();
    expect(phases.find((p) => p.key === "tcp")).toMatchObject({
      start: 21.7,
      end: 61.4,
    });
  });
});

describe("navigationDelivery", () => {
  it("reads transferred bytes as the network", () => {
    expect(navigationDelivery(coldNavigation)).toBe("network");
  });

  it("trusts deliveryType", () => {
    expect(
      navigationDelivery({ ...coldNavigation, deliveryType: "cache" }),
    ).toBe("browser-cache");
  });

  it("won't call a bare zero a cache hit", () => {
    const { deliveryType: _, ...safari } = coldNavigation;
    expect(navigationDelivery({ ...safari, transferSize: 0 })).toBe("unknown");
  });
});

describe("edgeSplit", () => {
  it("reads Cloudflare's metrics", () => {
    const split = edgeSplit([
      { name: "cdn-cache", duration: 0, description: "HIT" },
      { name: "edge", duration: 20, description: "" },
      { name: "origin", duration: 100, description: "" },
      { name: "cfWorker", duration: 7, description: "" },
      { name: "other", duration: 1, description: "" },
    ]);
    expect(split).toEqual({ cache: "HIT", edge: 20, origin: 100, worker: 7 });
    expect(networkShare(156.7, split, false)).toBeCloseTo(36.7);
  });

  it("reads the zone rule's names and adds origin to edge", () => {
    const split = edgeSplit([
      { name: "cf-edge", duration: 4, description: "" },
      { name: "cf-origin", duration: 30, description: "" },
      { name: "cf-worker", duration: 0, description: "" },
    ]);
    expect(split).toEqual({ edge: 4, origin: 30, worker: 0 });
    expect(networkShare(50, split, false)).toBe(16);
  });

  it("subtracts whichever server time is larger", () => {
    const split = edgeSplit([
      { name: "cf-edge", duration: 3, description: "" },
      { name: "app", duration: 240, description: "" },
    ]);
    expect(networkShare(300, split, false)).toBe(60);
    expect(networkShare(30, split, true)).toBe(27);
  });

  it("can't split a wait without an edge metric", () => {
    expect(networkShare(56.7, edgeSplit([]), false)).toBeUndefined();
  });
});

describe("edgeReport", () => {
  const headers = new Headers({ "cf-ray": "a72d69d60c92b964-SJC" });

  it("reports the transport fields", () => {
    const report = edgeReport(
      {
        colo: "SJC",
        country: "US",
        asn: 7922,
        asOrganization: "Comcast",
        httpProtocol: "HTTP/2",
        clientTcpRtt: 17,
        edgeL4: { deliveryRate: 4_812_000 },
        city: "San Jose",
      },
      headers,
    );
    expect(report).toEqual({
      ray: "a72d69d60c92b964",
      colo: "SJC",
      country: "US",
      asn: 7922,
      asOrganization: "Comcast",
      httpProtocol: "HTTP/2",
      rtt: 17,
      rttSource: "tcp",
      deliveryRate: 4_812_000,
    });
  });

  it("prefers the QUIC RTT and ignores an unsampled zero", () => {
    expect(
      edgeReport({ clientTcpRtt: 0, clientQuicRtt: 22 }, headers),
    ).toMatchObject({
      rtt: 22,
      rttSource: "quic",
    });
    expect(edgeReport({ clientTcpRtt: 0 }, headers).rtt).toBeUndefined();
  });

  it("survives a missing or malformed cf", () => {
    expect(edgeReport(undefined, new Headers())).toEqual({});
    expect(edgeReport({ asn: "7922" }, new Headers())).toEqual({});
  });
});

describe("the Worker's own metrics", () => {
  const entries = [
    { name: "app", duration: 240, description: "" },
    { name: "d1", duration: 181, description: "2 queries" },
    { name: "d1-sql", duration: 12, description: "" },
    { name: "rendered", duration: 0, description: "2027-01-01T04:30:00.000Z" },
  ];
  const renderedAt = Date.parse("2027-01-01T04:30:00.000Z");

  it("reads app, D1 and the render stamp", () => {
    expect(edgeSplit(entries)).toEqual({
      app: 240,
      d1: 181,
      d1Queries: "2 queries",
      sql: 12,
      renderedAt,
    });
  });

  it("subtracts the Worker from a fresh render's wait", () => {
    expect(networkShare(300, edgeSplit(entries), false)).toBe(60);
  });

  it("won't subtract a cached copy's stale Worker time", () => {
    expect(networkShare(30, edgeSplit(entries), true)).toBeUndefined();
  });

  it("calls a render older than the skew allowance cached", () => {
    const split = edgeSplit(entries);
    expect(renderAge(split, renderedAt + 1200)).toEqual({
      ageMs: 1200,
      cached: false,
    });
    expect(renderAge(split, renderedAt + 600_000)?.cached).toBe(true);
    expect(renderAge({}, renderedAt)).toBeUndefined();
  });
});

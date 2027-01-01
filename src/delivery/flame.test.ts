import { describe, expect, it } from "vitest";
import { buildFlame } from "./flame";
import { coldNavigation, sampleResources } from "./fixtures";
import { edgeSplit } from "./timing";

const workerTiming = edgeSplit([
  { name: "app", duration: 40, description: "" },
  { name: "span", duration: 30, description: "2.0|Render|" },
  {
    name: "span",
    duration: 12,
    description: "5.0|D1 select feed|3.1 ms executing",
  },
  { name: "span", duration: 10, description: "18.0|D1 select repos|" },
]);

function byId(flame: ReturnType<typeof buildFlame>, id: string) {
  return flame.nodes.find((n) => n.id === id);
}

describe("buildFlame", () => {
  it("roots the browser's phases under the page load", () => {
    const flame = buildFlame({
      nav: coldNavigation,
      split: {},
      cached: false,
      resources: [],
      markers: [318.4],
    });
    expect(byId(flame, "page")).toMatchObject({
      start: 0,
      end: 412.8,
      depth: 0,
    });
    expect(flame.nodes.filter((n) => n.depth === 1).map((n) => n.id)).toContain(
      "phase:wait",
    );
    expect(flame.resourceDepth).toBeUndefined();
  });

  it("centres the Worker in the wait and nests its spans by containment", () => {
    const flame = buildFlame({
      nav: coldNavigation,
      split: workerTiming,
      cached: false,
      resources: [],
      markers: [],
    });
    // Wait runs 61.6 to 118.3: 56.7 ms, less 40 of Worker, halved.
    const worker = byId(flame, "server:worker");
    expect(worker?.start).toBeCloseTo(61.6 + 8.35);
    expect(worker?.depth).toBe(2);
    expect(byId(flame, "server:span:0")?.depth).toBe(3);
    expect(byId(flame, "server:span:1")).toMatchObject({
      depth: 4,
      kind: "d1",
    });
    expect(byId(flame, "server:span:2")?.depth).toBe(4);
  });

  it("puts the Worker under Cloudflare's edge when both report", () => {
    const flame = buildFlame({
      nav: coldNavigation,
      split: { ...workerTiming, edge: 44, cache: "DYNAMIC" },
      cached: false,
      resources: [],
      markers: [],
    });
    expect(byId(flame, "server:edge")).toMatchObject({
      depth: 2,
      detail: "cache DYNAMIC",
    });
    expect(byId(flame, "server:worker")?.depth).toBe(3);
  });

  it("leaves a cached copy's Worker out", () => {
    const flame = buildFlame({
      nav: coldNavigation,
      split: workerTiming,
      cached: true,
      resources: [],
      markers: [],
    });
    expect(flame.nodes.some((n) => n.id.startsWith("server:"))).toBe(false);
  });

  it("packs concurrent resources into lanes below the tree", () => {
    const flame = buildFlame({
      nav: coldNavigation,
      split: {},
      cached: false,
      resources: sampleResources,
      markers: [],
    });
    const resources = flame.nodes.filter((n) => n.kind === "resource");
    expect(resources).toHaveLength(sampleResources.length);
    expect(Math.min(...resources.map((n) => n.depth))).toBe(
      flame.resourceDepth,
    );
    const overlapping = resources.filter((a) =>
      resources.some(
        (b) =>
          a !== b && a.depth === b.depth && a.start < b.end && b.start < a.end,
      ),
    );
    expect(overlapping).toEqual([]);
    expect(resources[0]?.label).toBe("index.Cx2fLw.css");
  });
});

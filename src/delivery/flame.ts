import {
  type EdgeSplit,
  type NavigationTiming,
  type PhaseKey,
  navigationPhases,
} from "./timing";

export type FlameKind =
  | "page"
  | "client"
  | "connect"
  | "network"
  | "edge"
  | "worker"
  | "d1"
  | "resource";

export interface FlameNode {
  id: string;
  label: string;
  start: number;
  end: number;
  depth: number;
  kind: FlameKind;
  detail?: string;
  /**
   * Server time placed on the browser's clock. The two clocks share no
   * origin, so the server's spans are centred in the wait for the first byte,
   * as if the request and response crossed the network in equal time.
   */
  placed?: boolean;
}

export interface Resource {
  name: string;
  initiatorType: string;
  start: number;
  end: number;
  transferSize: number;
}

export interface FlameInput {
  nav: NavigationTiming;
  split: EdgeSplit;
  /** The response is an edge copy, so the Worker's spans are not this request's. */
  cached: boolean;
  resources: readonly Resource[];
  markers: readonly number[];
}

export interface Flame {
  nodes: FlameNode[];
  end: number;
  /** The first row of subresources, which sit outside the navigation's tree. */
  resourceDepth?: number;
}

const PHASE_KIND: Record<PhaseKey, FlameKind> = {
  before: "client",
  cache: "client",
  dns: "connect",
  tcp: "connect",
  tls: "connect",
  wait: "network",
  download: "network",
  parse: "client",
  dom: "client",
  load: "client",
};

function resourceLabel(url: string): string {
  try {
    const { pathname, host } = new URL(url);
    const file = pathname.split("/").findLast((part) => part !== "");
    return file ?? host;
  } catch {
    return url;
  }
}

function kb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

/**
 * Greedy interval packing: each resource takes the first lane whose last
 * resource has ended. Concurrent fetches don't nest, so they stack instead.
 */
function lanes(resources: readonly Resource[]): Resource[][] {
  const packed: Resource[][] = [];
  for (const resource of resources.toSorted((a, b) => a.start - b.start)) {
    const lane = packed.find((l) => (l.at(-1)?.end ?? 0) <= resource.start);
    if (lane) lane.push(resource);
    else packed.push([resource]);
  }
  return packed;
}

/**
 * Depths for spans by containment: a span sits one row below the latest
 * earlier span that still encloses it.
 */
function nest<T extends { start: number; end: number }>(
  spans: readonly T[],
): (T & { level: number })[] {
  const sorted = spans.toSorted((a, b) =>
    a.start === b.start ? b.end - a.end : a.start - b.start,
  );
  const open: T[] = [];
  return sorted.map((span) => {
    while (open.length > 0 && (open.at(-1)?.end ?? 0) <= span.start) open.pop();
    const level = open.length;
    open.push(span);
    return { ...span, level };
  });
}

function serverNodes(
  wait: { start: number; end: number },
  split: EdgeSplit,
  cached: boolean,
): FlameNode[] {
  const nodes: FlameNode[] = [];
  const edgeTotal =
    split.edge === undefined ? undefined : split.edge + (split.origin ?? 0);
  const app = cached ? undefined : split.app;
  const server = Math.max(edgeTotal ?? 0, app ?? 0);
  if (server === 0) return nodes;

  const waitMs = wait.end - wait.start;
  const offset = wait.start + Math.max(0, (waitMs - server) / 2);
  let depth = 2;

  if (edgeTotal !== undefined) {
    nodes.push({
      id: "server:edge",
      label: "Cloudflare",
      start: offset,
      end: offset + edgeTotal,
      depth,
      kind: "edge",
      detail: split.cache === undefined ? undefined : `cache ${split.cache}`,
      placed: true,
    });
    if (split.origin !== undefined && split.origin > 0) {
      nodes.push({
        id: "server:origin",
        label: "Origin",
        start: offset + edgeTotal - split.origin,
        end: offset + edgeTotal,
        depth: depth + 1,
        kind: "edge",
        placed: true,
      });
    }
    depth += 1;
  }

  if (app !== undefined) {
    const workerStart = offset + Math.max(0, ((edgeTotal ?? app) - app) / 2);
    nodes.push({
      id: "server:worker",
      label: "Worker",
      start: workerStart,
      end: workerStart + app,
      depth,
      kind: "worker",
      detail: "time spent waiting on I/O",
      placed: true,
    });
    const spans = (split.spans ?? []).map((s, index) => ({
      ...s,
      index,
      end: s.start + s.dur,
    }));
    for (const s of nest(spans)) {
      nodes.push({
        id: `server:span:${s.index}`,
        label: s.name,
        start: workerStart + s.start,
        end: workerStart + s.end,
        depth: depth + 1 + s.level,
        kind: s.name.startsWith("D1 ") ? "d1" : "worker",
        detail: s.detail,
        placed: true,
      });
    }
  }
  return nodes;
}

export function buildFlame({
  nav,
  split,
  cached,
  resources,
  markers,
}: FlameInput): Flame {
  const phases = navigationPhases(nav);
  const end = Math.max(
    1,
    ...phases.map((p) => p.end),
    ...resources.map((r) => r.end),
    ...markers,
  );

  const nodes: FlameNode[] = [
    { id: "page", label: "Page load", start: 0, end, depth: 0, kind: "page" },
  ];
  for (const phase of phases) {
    nodes.push({
      id: `phase:${phase.key}`,
      label: phase.label,
      start: phase.start,
      end: phase.end,
      depth: 1,
      kind: PHASE_KIND[phase.key],
    });
  }

  const wait = phases.find((p) => p.key === "wait");
  if (wait) nodes.push(...serverNodes(wait, split, cached));

  const packed = lanes(resources);
  if (packed.length === 0) return { nodes, end };

  const resourceDepth = Math.max(...nodes.map((n) => n.depth)) + 1;
  for (const [index, lane] of packed.entries()) {
    for (const resource of lane) {
      nodes.push({
        id: `resource:${resource.name}:${resource.start}`,
        label: resourceLabel(resource.name),
        start: resource.start,
        end: resource.end,
        depth: resourceDepth + index,
        kind: "resource",
        detail:
          resource.transferSize > 0
            ? `${resource.initiatorType}, ${kb(resource.transferSize)}`
            : `${resource.initiatorType}, cached or opaque`,
      });
    }
  }
  return { nodes, end, resourceDepth };
}

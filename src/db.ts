import { CamelCasePlugin, Kysely, type Generated } from "kysely";
import { D1Dialect } from "./d1-dialect";

export interface ReposTable {
  id: Generated<number>;
  owner: string;
  name: string;
  description: string;
  url: string;
  primaryLanguageName: string | null;
  primaryLanguageColor: string | null;
  stargazerCount: number;
  createdAt: string | null;
  updatedAt: Generated<string>;
}

export interface RepoActivityTable {
  id: Generated<number>;
  repoId: number;
  year: Generated<number>;
  prCount: number;
  reviewCount: number;
  issueCount: number;
  mergeCount: number;
  hasMergedPrs: 0 | 1;
  lastActivity: number;
}

export interface LanguageExtensionsTable {
  name: string;
  extension: string;
}

export interface SyncStateTable {
  id: Generated<number>;
  version: Generated<number>;
  payloadHash: string | null;
  changedAt: Generated<string>;
  syncedAt: Generated<string>;
}

// Written only by activity-hub through the Publish entrypoint. Distances are
// metres, durations seconds, elevations metres. `elevationProfile`,
// `photoKeys` and `photoSizes` are JSON text because D1 has no array type.
export interface ActivityFeedTable {
  activityId: string;
  stravaId: string | null;
  name: string | null;
  /** What the rider wrote on the activity, or null where the activity has none. */
  description: string | null;
  sport: string;
  startedAt: string;
  timezone: string;
  distanceM: number | null;
  movingS: number | null;
  elevationM: number | null;
  averageWatts: number | null;
  /** Coggan normalized power in watts, computed by the hub from the 1 Hz record. */
  normalizedWatts: number | null;
  averageHeartRate: number | null;
  /** The moving temperature range in Celsius, trimmed by `temperatureRange`. */
  temperatureLowC: number | null;
  temperatureHighC: number | null;
  powerSource: string;
  polyline: string | null;
  elevationProfile: string | null;
  photoKeys: string;
  /**
   * `{ [key]: [width, height] }` for the photos the hub sent a size for, or
   * null for a row published before it sent any.
   */
  photoSizes: string | null;
  /** 1 for a trainer or Zwift ride, 0 outdoors, null when the hub never said. */
  indoor: number | null;
  updatedAt: Generated<string>;
}

export interface ActivityPowerCurveTable {
  activityId: string;
  durationS: number;
  watts: number;
}

// Timestamps are ISO strings. A merged or closed row is never rewritten.
export interface PullRequestsTable {
  id: string;
  repoId: number;
  number: number;
  title: string;
  state: "OPEN" | "CLOSED" | "MERGED";
  isDraft: 0 | 1;
  createdAt: string;
  mergedAt: string | null;
  additions: number;
  deletions: number;
  reactions: number;
}

export interface IssuesTable {
  id: string;
  repoId: number;
  number: number;
  title: string;
  state: "OPEN" | "CLOSED";
  stateReason: string | null;
  createdAt: string;
  closedAt: string | null;
  reactions: number;
}

export interface ActivityClimbTable {
  activityId: string;
  position: number;
  gainM: number;
  summitLat: number;
  summitLng: number;
  name: string | null;
}

export interface Database {
  repos: ReposTable;
  repoActivity: RepoActivityTable;
  pullRequests: PullRequestsTable;
  issues: IssuesTable;
  languageExtensions: LanguageExtensionsTable;
  syncState: SyncStateTable;
  activityFeed: ActivityFeedTable;
  activityPowerCurve: ActivityPowerCurveTable;
  activityClimb: ActivityClimbTable;
}

export function createDb(d1: D1Database): Kysely<Database> {
  return new Kysely<Database>({
    dialect: new D1Dialect({ database: d1 }),
    plugins: [new CamelCasePlugin()],
  });
}

export async function getDb(): Promise<Kysely<Database>> {
  const { env } = await import("cloudflare:workers");
  return createDb(env.ACTIVITY_DB);
}

/**
 * A `TEXT` timestamp as D1 holds it. The site writes ISO strings, and a
 * column's `datetime('now')` default writes `YYYY-MM-DD HH:MM:SS`, which
 * `Date.parse` would read in local time.
 */
export function readTimestamp(text: string | null): Date | null {
  if (text === null) return null;
  const sqlite = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/.exec(text);
  const iso = sqlite ? `${sqlite[1]}T${sqlite[2]}Z` : text;
  if (!/^\d{4}-\d{2}-\d{2}T/.test(iso)) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

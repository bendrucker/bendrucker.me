import { describe, expect, it } from "vitest";
import type { Kysely } from "kysely";
import type { Database } from "@/db";
import { createTestDb } from "@/test/db";
import { buildCyclingActivity, queryCyclingActivity } from "./feed";

const NOW = new Date("2026-08-15T12:00:00Z");

const ZONES = [
  "America/Los_Angeles",
  "Pacific/Kiritimati",
  "Pacific/Pago_Pago",
  "Europe/Berlin",
  "UTC",
];
const NAMES = ["Diablo", "Hamilton", "Tam", "Kings", null, null];

function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

function chunks<T>(rows: readonly T[]): T[][] {
  return Array.from({ length: Math.ceil(rows.length / 40) }, (_, index) =>
    rows.slice(index * 40, index * 40 + 40),
  );
}

/**
 * Rides piled onto New Year, onto month ends, and onto a few repeated values,
 * so the cuts land on ties and on rides whose local year is not their UTC one.
 */
async function seedArchive(db: Kysely<Database>, seed: number): Promise<void> {
  const next = random(seed);
  const pick = <T>(values: readonly T[]): T =>
    values[Math.floor(next() * values.length)]!;
  const rides = Array.from({ length: 400 }, (_, index) => {
    const year = 2015 + Math.floor(next() * 12);
    const date =
      next() < 0.25
        ? pick([`${year}-12-31`, `${year}-01-01`, `${year}-06-30`])
        : `${year}-${String(1 + Math.floor(next() * 12)).padStart(2, "0")}-${String(1 + Math.floor(next() * 28)).padStart(2, "0")}`;
    const hour = String(Math.floor(next() * 24)).padStart(2, "0");
    // Distinct instants: the page orders climbs by start, and two rides
    // starting together would order differently in any two queries.
    const minute = String(index % 60).padStart(2, "0");
    const second = String(Math.floor(index / 60)).padStart(2, "0");
    const startedAt = `${date}T${hour}:${minute}:${second}.000Z`;
    const measured = next() < 0.7;
    return {
      activityId: `a${index}`,
      stravaId: next() < 0.9 ? `s${index}` : null,
      name: `Ride ${index}`,
      sport: next() < 0.95 ? "ride" : "run",
      startedAt:
        startedAt > NOW.toISOString()
          ? startedAt.replace(/^\d{4}/, "2025")
          : startedAt,
      timezone: pick(ZONES),
      distanceM:
        next() < 0.05
          ? null
          : pick([5_000, 80_000, 80_005, 120_000]) +
            Math.floor(next() * 40_000),
      movingS:
        next() < 0.05 ? null : pick([3_600, 18_000]) + Math.floor(next() * 3),
      elevationM:
        next() < 0.05
          ? null
          : pick([500, 1_500, 1_500.2]) + Math.floor(next() * 3),
      averageWatts: next() < 0.1 ? null : pick([200, 250.4, 250.6]),
      powerSource: measured ? "measured" : "estimated",
      polyline: null,
      elevationProfile: null,
      photoKeys: "[]",
      photoSizes: null,
      indoor: pick([null, 0, 0, 1]),
    };
  });
  for (const chunk of chunks(rides)) {
    await db.insertInto("activityFeed").values(chunk).execute();
  }

  const curve = rides.flatMap((ride) =>
    [60, 300, 1200, 3600, 5].map((durationS) => ({
      activityId: ride.activityId,
      durationS,
      watts: pick([300, 300.4, 301, 350]) + Math.floor(next() * 2),
    })),
  );
  for (const chunk of chunks(curve)) {
    await db.insertInto("activityPowerCurve").values(chunk).execute();
  }

  const climbs = rides.flatMap((ride) =>
    Array.from({ length: Math.floor(next() * 3) }, (_, position) => ({
      activityId: ride.activityId,
      position,
      gainM: pick([150, 400, 400, 650]) + Math.floor(next() * 2),
      summitLat: 37,
      summitLng: -122,
      name: pick(NAMES),
    })),
  );
  for (const chunk of chunks(climbs)) {
    await db.insertInto("activityClimb").values(chunk).execute();
  }
}

/** The page as it read before: every ride, every point, every climb. */
async function everyRow(db: Kysely<Database>) {
  const rides = await db
    .selectFrom("activityFeed")
    .selectAll()
    .where("sport", "=", "ride")
    .execute();
  const curve = await db
    .selectFrom("activityPowerCurve")
    .innerJoin(
      "activityFeed",
      "activityFeed.activityId",
      "activityPowerCurve.activityId",
    )
    .where("activityFeed.sport", "=", "ride")
    .where("activityFeed.powerSource", "=", "measured")
    .where("activityPowerCurve.durationS", "in", [60, 300, 1200, 3600])
    .select([
      "activityPowerCurve.activityId",
      "activityPowerCurve.durationS",
      "activityPowerCurve.watts",
    ])
    .execute();
  const climbs = await db
    .selectFrom("activityClimb")
    .innerJoin(
      "activityFeed",
      "activityFeed.activityId",
      "activityClimb.activityId",
    )
    .where("activityFeed.sport", "=", "ride")
    .select([
      "activityClimb.activityId",
      "activityClimb.position",
      "activityClimb.gainM",
      "activityClimb.name",
    ])
    .orderBy("activityFeed.startedAt")
    .orderBy("activityClimb.position")
    .execute();
  return buildCyclingActivity({ rides, tracks: rides }, curve, climbs, NOW);
}

describe("candidate rows", () => {
  it.each(Array.from({ length: 24 }, (_, index) => index + 1))(
    "render the same page as every row (seed %i)",
    async (seed) => {
      const db = createTestDb();
      await seedArchive(db, seed);
      expect(await queryCyclingActivity(db, NOW)).toEqual(await everyRow(db));
    },
  );
});

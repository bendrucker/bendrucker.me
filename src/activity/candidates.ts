// The cycling page reads every ride ever recorded to rank its records, but
// only a handful of rows per year can place. This query keeps the rows that
// can still matter and leave the rest in D1, so the page pays for the last
// year of rides plus a few per year before it rather than for the archive.
//
// Each set is a superset of what the page's own ranking would pick from the
// whole table, and the same code then ranks it. Three things make that hold:
//
// - A ride's year is its local one, which SQLite cannot compute without the
//   zone rules. A ride more than a day from New Year in UTC sits in the same
//   year in every zone, so it ranks within its UTC year. A ride within a day
//   of it is kept whatever its numbers.
// - The page ranks rounded values and breaks ties by order, so a row within
//   one rounding step of the cut is kept too.
// - A named climb places once, by its best effort, and among equal bests by
//   the ride it was first climbed on. Each year keeps both for every name
//   that places in any year.
//
// A ride that only ranks still reaches the page with no track, the same as
// it did when every ride was read.
import { sql, type Kysely, type RawBuilder } from "kysely";
import type { Database } from "@/db";
import type { ClimbRow, PowerCurvePoint, RideRow } from "./feed";

export interface CandidateOptions {
  /** Rows each ranked list shows. */
  ranked: number;
  /** The power ladder's durations, in seconds. */
  durations: readonly number[];
}

/**
 * Months back from the latest ride that every ride is read for: the twelve
 * the highlights cover, and one more for a ride whose local month is behind
 * its UTC one.
 */
const WINDOW_MONTHS = 12;

/**
 * One rounding step of each ranked measure, rounded up: the page ranks
 * distance to a hundredth of a mile, climbing to the foot, time to the second
 * and power to the watt.
 */
const MARGIN = { distanceM: 20, elevationM: 1, movingS: 1, watts: 1 };

function common({ ranked, durations }: CandidateOptions): RawBuilder<unknown> {
  return sql`
    with outdoor as materialized (
      select
        activity_id,
        started_at,
        power_source,
        distance_m,
        elevation_m,
        moving_s,
        average_watts,
        case
          when substr(started_at, 6, 5) in ('12-31', '01-01') then activity_id
          else substr(started_at, 1, 4)
        end as bucket
      from activity_feed
      where sport = 'ride' and (indoor is null or indoor <> 1)
    ),
    power_points as (
      select
        p.activity_id,
        p.duration_s,
        p.watts,
        max(p.watts) over (partition by p.duration_s, o.bucket) as top
      from activity_power_curve p
      join outdoor o on o.activity_id = p.activity_id
      where o.power_source = 'measured'
        and p.duration_s in (${sql.join(durations)})
    ),
    power as (
      select activity_id, duration_s, watts
      from power_points
      where watts >= top - ${MARGIN.watts}
    ),
    climb_points as materialized (
      select c.activity_id, c.position, c.gain_m, c.name, o.started_at, o.bucket
      from activity_climb c
      join outdoor o on o.activity_id = c.activity_id
    ),
    unnamed_climbs as (
      select activity_id, position, gain_m, name, started_at
      from (
        select
          climb_points.*,
          ${cut("gain_m", ranked)} as cut
        from climb_points
        where name is null
      )
      where cut is null or gain_m >= cut
    ),
    -- A name's best in each year, and the ride it was first climbed on that
    -- year, which is where the page's list places it among equal bests.
    name_years as (
      select name, bucket, max(gain_m) as best, min(started_at) as first_at
      from climb_points
      where name is not null
      group by name, bucket
    ),
    kept_names as (
      select distinct name
      from (select name, best, ${cut("best", ranked)} as cut from name_years)
      where cut is null or best >= cut
    ),
    climbs as (
      select * from unnamed_climbs
      union all
      select p.activity_id, p.position, p.gain_m, p.name, p.started_at
      from climb_points p
      join name_years y on y.name = p.name and y.bucket = p.bucket
      where p.name in (select name from kept_names)
        and (p.gain_m = y.best or p.started_at = y.first_at)
    ),
    ranked_rides as (
      select
        activity_id,
        distance_m,
        elevation_m,
        moving_s,
        average_watts,
        power_source,
        ${cut("distance_m", ranked)} as distance_cut,
        ${cut("elevation_m", ranked)} as elevation_cut,
        ${cut("moving_s", ranked)} as moving_cut,
        max(case when power_source = 'measured' then average_watts end)
          over (partition by bucket) as watts_top
      from outdoor
    ),
    window_start as (
      select strftime(
        '%Y-%m-%dT%H:%M:%fZ',
        max(started_at),
        'start of month',
        ${`-${WINDOW_MONTHS} months`},
        '-2 days'
      ) as at
      from activity_feed
      where sport = 'ride'
    ),
    before_window as (
      select strftime('%Y-%m-%dT%H:%M:%fZ', max(started_at), '-2 days') as at
      from activity_feed
      where sport = 'ride' and started_at < (select at from window_start)
    )`;
}

function cut(column: string, ranked: number): RawBuilder<unknown> {
  return sql`nth_value(${sql.ref(column)}, ${ranked}) over (
    partition by bucket
    order by ${sql.ref(column)} desc
    rows between unbounded preceding and unbounded following
  )`;
}

type CandidateRow =
  | ({ kind: "ride" } & RideRow)
  | ({ kind: "power" } & PowerCurvePoint)
  | ({ kind: "climb"; climbName: string | null } & Omit<ClimbRow, "name">);

export interface Candidates {
  /**
   * Every ride in the last year, the newest few before it for the log's first
   * page boundary, and every outdoor ride that can place in a ranked list or
   * that a kept power point or climb belongs to.
   */
  rides: RideRow[];
  curve: PowerCurvePoint[];
  /** In the order the page reads them: a named climb's earliest effort first. */
  climbs: ClimbRow[];
}

/**
 * One statement, so the ranking runs once and the three sets cost one round
 * trip. They share no columns, so each row carries every set's and leaves the
 * other sets' null.
 */
export async function queryCandidates(
  db: Kysely<Database>,
  options: CandidateOptions,
): Promise<Candidates> {
  const { rows } = await sql<CandidateRow>`
    ${common(options)}
    select
      'ride' as kind, activity_id, strava_id, name, sport, started_at,
      timezone, distance_m, moving_s, elevation_m, average_watts,
      power_source, indoor, updated_at,
      null as duration_s, null as watts,
      null as position, null as gain_m, null as climb_name
    from activity_feed
    where activity_id in (
      select activity_id from activity_feed
      where sport = 'ride'
        and started_at >= coalesce(
          (select at from before_window),
          (select at from window_start)
        )
      union
      select activity_id from ranked_rides
      where (distance_cut is null or distance_m >= distance_cut - ${MARGIN.distanceM})
        or (elevation_cut is null or elevation_m >= elevation_cut - ${MARGIN.elevationM})
        or (moving_cut is null or moving_s >= moving_cut - ${MARGIN.movingS})
        or (power_source = 'measured' and average_watts >= watts_top - ${MARGIN.watts})
      union
      select activity_id from power
      union
      select activity_id from climbs
    )
    union all
    select
      'power', activity_id, null, null, null, null, null, null, null, null,
      null, null, null, null, duration_s, watts, null, null, null
    from power
    union all
    select
      'climb', activity_id, null, null, null, started_at, null, null, null,
      null, null, null, null, null, null, null, position, gain_m, name
    from climbs
    order by kind, started_at, position
  `.execute(db);

  const candidates: Candidates = { rides: [], curve: [], climbs: [] };
  for (const row of rows) {
    if (row.kind === "ride") candidates.rides.push(row);
    else if (row.kind === "power") candidates.curve.push(row);
    else candidates.climbs.push({ ...row, name: row.climbName });
  }
  return candidates;
}

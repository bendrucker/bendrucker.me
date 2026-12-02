// What a ride's recorded track becomes on the way into the feed. The hub
// publishes every point the head unit logged, which is far more than a card
// can draw and, across a season, more than a request can hold in memory. The
// write side thins each track once, so the read side never sees the full one.
import type { Coordinate } from "./types";

/** Points a stored route keeps. A card's map is too small to show more. */
export const MAX_ROUTE_POINTS = 300;

/** Samples a stored profile keeps. A card's chart draws at a width where more is invisible. */
export const MAX_PROFILE_SAMPLES = 100;

const EARTH_RADIUS_MI = 3959;
export const DEGREES_TO_RADIANS = Math.PI / 180;

/** The top of the range a sample quantizes to: a byte, which two hex digits spell. */
const PROFILE_TOP = 255;

/**
 * At most `max` items spread evenly across the series, both endpoints
 * included, so a sample's index stays a fixed share of the whole.
 */
export function thin<T>(items: readonly T[], max: number): T[] {
  if (items.length <= max) return [...items];
  const last = items.length - 1;
  // More items than slots puts the picks over a unit apart, so no two round
  // to the same index and filtering keeps exactly `max` of them.
  const picks = new Set(
    Array.from({ length: max }, (_, index) =>
      Math.round((index * last) / (max - 1)),
    ),
  );
  return items.filter((_, index) => picks.has(index));
}

/** A stored route bounded to `MAX_ROUTE_POINTS`, in both forms it is read in. */
export interface Track {
  /** Re-encoded only when thinning dropped points, so a bounded route is untouched. */
  route: string;
  coordinates: Coordinate[];
}

/**
 * Decoding is the expensive half, and a caller that wants the points as well
 * as the encoded form would otherwise pay for it twice.
 */
export function thinTrack(encoded: string): Track {
  const coordinates = decodePolyline(encoded);
  if (coordinates.length <= MAX_ROUTE_POINTS)
    return { route: encoded, coordinates };
  const kept = thin(coordinates, MAX_ROUTE_POINTS);
  return { route: encodePolyline(kept), coordinates: kept };
}

/** The encoded route with at most `MAX_ROUTE_POINTS`, untouched when already within it. */
export function thinPolyline(encoded: string): string {
  return thinTrack(encoded).route;
}

export function decodePolyline(encoded: string): Coordinate[] {
  const coordinates: Coordinate[] = [];
  let index = 0;
  let lat = 0;
  let lon = 0;

  /**
   * Reads one delta, or null once the input runs out mid-value. Each delta is a
   * chain of five-bit groups, least significant first, offset by 63 to stay
   * printable. Bit 6 signals another group follows, and the assembled value is
   * zig-zag encoded: bit 0 marks a negative stored as its complement.
   */
  const readDelta = (): number | null => {
    let shift = 0;
    let result = 0;
    let group: number;
    do {
      if (index >= encoded.length) return null;
      group = (encoded.codePointAt(index++) ?? 63) - 63;
      result |= (group & 31) << shift;
      shift += 5;
    } while (group >= 32);
    return (result & 1) === 1 ? ~(result >> 1) : result >> 1;
  };

  while (index < encoded.length) {
    const latDelta = readDelta();
    if (latDelta === null) break;
    const lonDelta = readDelta();
    if (lonDelta === null) break;
    lat += latDelta;
    lon += lonDelta;
    coordinates.push([lat / 1e5, lon / 1e5]);
  }

  return coordinates;
}

/** The inverse of `decodePolyline`, at the same five-decimal precision. */
export function encodePolyline(coordinates: readonly Coordinate[]): string {
  let output = "";
  let lastLat = 0;
  let lastLon = 0;
  for (const [lat, lon] of coordinates) {
    const latE5 = Math.round(lat * 1e5);
    const lonE5 = Math.round(lon * 1e5);
    output += encodeDelta(latE5 - lastLat) + encodeDelta(lonE5 - lastLon);
    lastLat = latE5;
    lastLon = lonE5;
  }
  return output;
}

// Zig-zag the sign into bit 0, then emit five bits at a time with bit 6 set on
// every group but the last, each offset by 63 to stay printable.
function encodeDelta(delta: number): string {
  let value = delta < 0 ? ~(delta << 1) : delta << 1;
  let output = "";
  while (value >= 32) {
    output += String.fromCodePoint((32 | (value & 31)) + 63);
    value >>= 5;
  }
  return output + String.fromCodePoint(value + 63);
}

/**
 * Normalized samples as two hex digits each. A profile crosses to the browser
 * inside an island's serialized props, where a JSON number costs five times
 * what one sample is worth to a chart drawn at the height of a line of text.
 */
export function encodeProfile(samples: readonly number[]): string {
  let output = "";
  for (const sample of samples) {
    const bounded = Number.isFinite(sample)
      ? Math.min(1, Math.max(0, sample))
      : 0;
    output += Math.round(bounded * PROFILE_TOP)
      .toString(16)
      .padStart(2, "0");
  }
  return output;
}

/**
 * One sample, tested whole. `parseInt` reads as many leading digits as it can
 * and ignores the rest, so it takes "1g" for 1 rather than refusing it.
 */
const PROFILE_SAMPLE = /^[0-9a-f]{2}$/i;

/** The inverse of `encodeProfile`. A trailing half-sample is dropped. */
export function decodeProfile(encoded: string): number[] {
  const samples: number[] = [];
  for (let index = 0; index + 2 <= encoded.length; index += 2) {
    const pair = encoded.slice(index, index + 2);
    if (!PROFILE_SAMPLE.test(pair)) break;
    samples.push(Number.parseInt(pair, 16) / PROFILE_TOP);
  }
  return samples;
}

export function haversineMiles(a: Coordinate, b: Coordinate): number {
  const latDelta = (b[0] - a[0]) * DEGREES_TO_RADIANS;
  const lonDelta = (b[1] - a[1]) * DEGREES_TO_RADIANS;
  const chord =
    Math.sin(latDelta / 2) ** 2 +
    Math.cos(a[0] * DEGREES_TO_RADIANS) *
      Math.cos(b[0] * DEGREES_TO_RADIANS) *
      Math.sin(lonDelta / 2) ** 2;
  return 2 * EARTH_RADIUS_MI * Math.asin(Math.sqrt(chord));
}

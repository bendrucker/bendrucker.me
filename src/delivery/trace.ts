/**
 * `/cdn-cgi/trace` is served by every Cloudflare-proxied hostname but has no
 * published contract, so nothing here assumes a field is present or well
 * formed. An unknown key is kept, a missing one reads as undefined, and a body
 * that isn't `key=value` lines at all (the dev server's 404 page, a captive
 * portal) parses to nothing rather than to garbage.
 */
export interface Trace {
  colo?: string;
  http?: string;
  tls?: string;
  kex?: string;
  sni?: string;
  warp?: string;
  loc?: string;
  ip?: string;
  /** Seconds since the epoch, as Cloudflare's edge clock read it. */
  ts?: number;
  /** Every pair the body carried, including the ones named above. */
  fields: Record<string, string>;
}

const KNOWN = [
  "colo",
  "http",
  "tls",
  "kex",
  "sni",
  "warp",
  "loc",
  "ip",
] as const;

// Keys are short lowercase identifiers today. Anything wider is a sign the body
// is not a trace.
const LINE = /^([a-z][a-z0-9_]{0,31})=(.{0,512})$/;

export function parseTrace(body: string): Trace | undefined {
  const fields: Record<string, string> = {};
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "") continue;
    const match = LINE.exec(line);
    if (match === null) continue;
    const [, key = "", value = ""] = match;
    fields[key] = value.trim();
  }

  // A trace without its colo is not one worth showing.
  if (fields.colo === undefined || fields.colo === "") return undefined;

  const trace: Trace = { fields };
  for (const key of KNOWN) {
    const value = fields[key];
    if (value !== undefined && value !== "") trace[key] = value;
  }
  const ts = Number(fields.ts);
  if (fields.ts !== undefined && Number.isFinite(ts)) trace.ts = ts;
  return trace;
}

/**
 * Trace spells protocols `http/2` and `http/3`, the Resource Timing API `h2`
 * and `h3`, and `request.cf` `HTTP/2`. One spelling lets the panel say when
 * two requests disagree.
 */
export function normalizeProtocol(
  value: string | undefined,
): string | undefined {
  if (value === undefined || value === "") return undefined;
  const lower = value.toLowerCase();
  if (lower === "h2" || lower === "http/2" || lower === "http/2.0")
    return "HTTP/2";
  if (lower === "h3" || lower.startsWith("h3-") || lower === "http/3")
    return "HTTP/3";
  if (lower === "http/1.1") return "HTTP/1.1";
  if (lower === "http/1.0") return "HTTP/1.0";
  return value;
}

export const PRODUCES = ["text/html", "text/markdown"] as const;

export function prefersMarkdown(request: Request): boolean {
  return negotiate(request.headers.get("accept"), PRODUCES) === "text/markdown";
}

interface AcceptEntry {
  type: string;
  subtype: string;
  q: number;
  specificity: 0 | 1 | 2;
}

function parseEntry(part: string): AcceptEntry | null {
  const [mediaRange = "", ...paramParts] = part.split(";").map((s) => s.trim());
  const [type, subtype] = mediaRange.toLowerCase().split("/");
  if (
    type === undefined ||
    type === "" ||
    subtype === undefined ||
    subtype === ""
  ) {
    return null;
  }

  let q = 1;
  for (const param of paramParts) {
    const [k, v] = param.split("=").map((s) => s.trim());
    if (k?.toLowerCase() !== "q" || v === undefined) continue;
    const parsed = Number.parseFloat(v);
    if (Number.isFinite(parsed)) {
      q = Math.max(0, Math.min(1, parsed));
    }
  }

  let specificity: AcceptEntry["specificity"] = 2;
  if (subtype === "*") specificity = type === "*" ? 0 : 1;

  return { type, subtype, q, specificity };
}

// The entry that governs a candidate: the most specific range, then the
// highest q among equally specific ones, first listed on a tie.
function moreSpecific(entries: AcceptEntry[]): AcceptEntry | undefined {
  let best: AcceptEntry | undefined;
  for (const entry of entries) {
    if (
      best === undefined ||
      entry.specificity > best.specificity ||
      (entry.specificity === best.specificity && entry.q > best.q)
    ) {
      best = entry;
    }
  }
  return best;
}

function parseAccept(header: string): AcceptEntry[] {
  return header
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => parseEntry(part))
    .filter((entry): entry is AcceptEntry => entry !== null);
}

function matches(candidate: string, entry: AcceptEntry): boolean {
  const [type, subtype] = candidate.toLowerCase().split("/");
  if (entry.type === "*" && entry.subtype === "*") return true;
  if (entry.subtype === "*") return entry.type === type;
  return entry.type === type && entry.subtype === subtype;
}

export function negotiate(
  acceptHeader: string | null,
  produces: readonly string[],
): string | null {
  if (produces.length === 0) return null;
  if (acceptHeader === null || acceptHeader.trim() === "") {
    return produces[0] ?? null;
  }

  const entries = parseAccept(acceptHeader);
  if (entries.length === 0) return produces[0] ?? null;

  interface Best {
    candidate: string;
    q: number;
    index: number;
  }
  let best: Best | null = null;

  for (const [index, candidate] of produces.entries()) {
    const matching = entries.filter((e) => matches(candidate, e));
    if (matching.length === 0) continue;

    const mostSpecific = moreSpecific(matching);
    if (mostSpecific === undefined || mostSpecific.q === 0) continue;

    if (
      best === null ||
      mostSpecific.q > best.q ||
      (mostSpecific.q === best.q && index < best.index)
    ) {
      best = { candidate, q: mostSpecific.q, index };
    }
  }

  return best ? best.candidate : null;
}

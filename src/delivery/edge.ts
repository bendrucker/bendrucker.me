import { z } from "zod";

// Every field is optional: local workerd fills `request.cf` from a canned
// object, the RTTs exist only for their own transport, and Cloudflare has
// added and dropped fields before.
const cfSchema = z
  .object({
    colo: z.string(),
    country: z.string().nullable(),
    asn: z.number(),
    asOrganization: z.string(),
    httpProtocol: z.string(),
    tlsVersion: z.string(),
    tlsCipher: z.string(),
    clientTcpRtt: z.number(),
    clientQuicRtt: z.number(),
    edgeL4: z.object({ deliveryRate: z.number() }).partial(),
  })
  .partial();

export type EdgeCf = z.infer<typeof cfSchema>;

/**
 * What the debug endpoint returns. It carries no IP and no location finer
 * than the country: the panel already has the IP from trace, and the
 * endpoint's job is the transport.
 */
export interface EdgeReport {
  ray?: string;
  colo?: string;
  country?: string;
  asn?: number;
  asOrganization?: string;
  httpProtocol?: string;
  tlsVersion?: string;
  tlsCipher?: string;
  /** Smoothed client RTT in ms, from whichever transport carried the request. */
  rtt?: number;
  rttSource?: "tcp" | "quic";
  /** Bytes per second. */
  deliveryRate?: number;
}

export const edgeReportSchema = z
  .object({
    ray: z.string(),
    colo: z.string(),
    country: z.string(),
    asn: z.number(),
    asOrganization: z.string(),
    httpProtocol: z.string(),
    tlsVersion: z.string(),
    tlsCipher: z.string(),
    rtt: z.number(),
    rttSource: z.enum(["tcp", "quic"]),
    deliveryRate: z.number(),
  })
  .partial();

export function edgeReport(cf: unknown, headers: Headers): EdgeReport {
  const parsed = cfSchema.safeParse(cf ?? {});
  const fields: EdgeCf = parsed.success ? parsed.data : {};
  const report: EdgeReport = {};

  // The ray is `<id>-<colo>`, and the id alone is what support asks for.
  const ray = headers.get("cf-ray");
  if (ray !== null && ray !== "") report.ray = ray.split("-")[0];

  if (fields.colo !== undefined) report.colo = fields.colo;
  if (fields.country != null) report.country = fields.country;
  if (fields.asn !== undefined) report.asn = fields.asn;
  if (fields.asOrganization !== undefined)
    report.asOrganization = fields.asOrganization;
  if (fields.httpProtocol !== undefined)
    report.httpProtocol = fields.httpProtocol;
  if (fields.tlsVersion !== undefined) report.tlsVersion = fields.tlsVersion;
  if (fields.tlsCipher !== undefined) report.tlsCipher = fields.tlsCipher;

  // A zero RTT is what a connection reports before its first sample.
  if (fields.clientQuicRtt !== undefined && fields.clientQuicRtt > 0) {
    report.rtt = fields.clientQuicRtt;
    report.rttSource = "quic";
  } else if (fields.clientTcpRtt !== undefined && fields.clientTcpRtt > 0) {
    report.rtt = fields.clientTcpRtt;
    report.rttSource = "tcp";
  }

  const rate = fields.edgeL4?.deliveryRate;
  if (rate !== undefined && rate > 0) report.deliveryRate = rate;

  return report;
}

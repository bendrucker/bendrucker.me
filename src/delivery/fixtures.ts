import type { DeliverySnapshot } from "./collect";
import type { Resource } from "./flame";
import type { NavigationTiming } from "./timing";
import { parseTrace } from "./trace";

/** A cold HTTP/2 load from a nearby colo, shaped like Chrome reports one. */
export const coldNavigation: NavigationTiming = {
  name: "https://www.bendrucker.me/",
  startTime: 0,
  redirectStart: 0,
  redirectEnd: 0,
  fetchStart: 3.2,
  domainLookupStart: 4.1,
  domainLookupEnd: 21.7,
  connectStart: 21.7,
  secureConnectionStart: 38.9,
  connectEnd: 61.4,
  requestStart: 61.6,
  responseStart: 118.3,
  responseEnd: 124.9,
  domInteractive: 196.4,
  domContentLoadedEventEnd: 201.2,
  loadEventEnd: 412.8,
  nextHopProtocol: "h2",
  transferSize: 9842,
  encodedBodySize: 9542,
  decodedBodySize: 38_410,
  deliveryType: "",
};

/** The same page over a reused HTTP/3 connection. */
export const warmNavigation: NavigationTiming = {
  ...coldNavigation,
  fetchStart: 1.1,
  domainLookupStart: 1.1,
  domainLookupEnd: 1.1,
  connectStart: 1.1,
  secureConnectionStart: 0,
  connectEnd: 1.1,
  requestStart: 1.4,
  responseStart: 24.6,
  responseEnd: 27.2,
  domInteractive: 88.5,
  domContentLoadedEventEnd: 91.0,
  loadEventEnd: 204.3,
  nextHopProtocol: "h3",
};

export const sampleTrace = parseTrace(
  [
    "fl=1501f13",
    "h=www.bendrucker.me",
    "ip=203.0.113.24",
    "ts=1798763405.000",
    "visit_scheme=https",
    "colo=SJC",
    "sliver=none",
    "http=http/2",
    "loc=US",
    "tls=TLSv1.3",
    "sni=plaintext",
    "warp=off",
    "kex=X25519MLKEM768",
  ].join("\n"),
);

export const sampleResources: Resource[] = [
  {
    name: "https://www.bendrucker.me/_astro/index.Cx2fLw.css",
    initiatorType: "link",
    start: 126.1,
    end: 158.4,
    transferSize: 17_020,
  },
  {
    name: "https://www.bendrucker.me/_astro/toggle-theme.B1u0.js",
    initiatorType: "script",
    start: 126.4,
    end: 149.9,
    transferSize: 1_310,
  },
  {
    name: "https://www.bendrucker.me/_astro/ClientRouter.D9xk.js",
    initiatorType: "script",
    start: 127.0,
    end: 171.2,
    transferSize: 6_820,
  },
  {
    name: "https://www.bendrucker.me/_astro/portrait.avif",
    initiatorType: "img",
    start: 164.8,
    end: 262.5,
    transferSize: 24_400,
  },
  {
    name: "https://www.bendrucker.me/fonts/mono.woff2",
    initiatorType: "css",
    start: 172.3,
    end: 221.7,
    transferSize: 31_900,
  },
];

export function sampleSnapshot(
  overrides: Partial<DeliverySnapshot> = {},
): DeliverySnapshot {
  return {
    url: coldNavigation.name,
    nav: coldNavigation,
    fcp: 236.0,
    lcp: 318.4,
    serverTiming: [],
    resources: sampleResources,
    trace: sampleTrace
      ? { state: "ok", value: sampleTrace }
      : { state: "loading" },
    edge: {
      state: "ok",
      value: {
        report: {
          ray: "a72d69d60c92b964",
          colo: "SJC",
          country: "US",
          asn: 7922,
          asOrganization: "Comcast Cable Communications, LLC",
          httpProtocol: "HTTP/2",
          tlsVersion: "TLSv1.3",
          rtt: 17,
          rttSource: "tcp",
          deliveryRate: 4_812_000,
        },
        waitMs: 41.2,
        protocol: "h2",
        serverTiming: [],
      },
    },
    ...overrides,
  };
}

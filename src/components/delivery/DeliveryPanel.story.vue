<script setup lang="ts">
import { sampleSnapshot, warmNavigation } from "@/delivery/fixtures";
import DeliveryPanel from "./DeliveryPanel.vue";

const cold = sampleSnapshot();

const serverTiming = sampleSnapshot({
  serverTiming: [
    { name: "cdn-cache", duration: 0, description: "HIT" },
    { name: "edge", duration: 4, description: "" },
  ],
});

const warmH3 = sampleSnapshot({
  nav: warmNavigation,
  fcp: 120.2,
  lcp: 161.9,
  edge: {
    state: "ok",
    value: {
      report: {
        colo: "LAX",
        httpProtocol: "HTTP/3",
        rtt: 21,
        rttSource: "quic",
      },
      waitMs: 24.1,
      protocol: "h3",
      serverTiming: [],
    },
  },
});

const requestedAt = Date.parse("2027-01-01T04:30:00.000Z");
const workerMetrics = (renderedAt: number) => [
  { name: "app", duration: 212.4, description: "" },
  { name: "d1", duration: 181.3, description: "2 queries" },
  { name: "d1-sql", duration: 11.8, description: "" },
  { name: "span", duration: 61.2, description: "0.4|Cache validators|" },
  {
    name: "span",
    duration: 60.8,
    description: "0.6|D1 select sync_state|1.9 ms executing",
  },
  { name: "span", duration: 150.6, description: "61.8|Render|" },
  {
    name: "span",
    duration: 120.5,
    description: "62.0|D1 with candidates|9.9 ms executing",
  },
  {
    name: "rendered",
    duration: 0,
    description: new Date(renderedAt).toISOString(),
  },
];

const rendered = sampleSnapshot({
  url: "https://www.bendrucker.me/activity/cycling/",
  timeOrigin: requestedAt - 61.6,
  serverTiming: workerMetrics(requestedAt - 900),
});

const cachedCopy = sampleSnapshot({
  url: "https://www.bendrucker.me/activity/cycling/",
  timeOrigin: requestedAt - 61.6,
  serverTiming: workerMetrics(requestedAt - 14 * 60_000),
});

const loading = sampleSnapshot({
  trace: { state: "loading" },
  edge: { state: "loading" },
});

const failed = sampleSnapshot({
  trace: { state: "error", message: "not a trace" },
  edge: { state: "error", message: "HTTP 404" },
});
</script>

<template>
  <Story title="Delivery panel" :layout="{ type: 'grid', width: '100%' }">
    <Variant title="Cold load">
      <DeliveryPanel :snapshot="cold" />
    </Variant>
    <Variant title="Worker-rendered page">
      <DeliveryPanel :snapshot="rendered" />
    </Variant>
    <Variant title="Cached copy of a rendered page">
      <DeliveryPanel :snapshot="cachedCopy" />
    </Variant>
    <Variant title="With Cloudflare Server-Timing">
      <DeliveryPanel :snapshot="serverTiming" />
    </Variant>
    <Variant title="Warm HTTP/3, probe elsewhere">
      <DeliveryPanel :snapshot="warmH3" />
    </Variant>
    <Variant title="Probes in flight">
      <DeliveryPanel :snapshot="loading" />
    </Variant>
    <Variant title="Probes failed (dev server)">
      <DeliveryPanel :snapshot="failed" />
    </Variant>
  </Story>
</template>

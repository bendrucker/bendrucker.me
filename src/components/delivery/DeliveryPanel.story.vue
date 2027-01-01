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
    <Variant title="With Server-Timing">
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

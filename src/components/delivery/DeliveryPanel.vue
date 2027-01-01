<script setup lang="ts">
import { computed, ref } from "vue";
import type { DeliverySnapshot } from "@/delivery/collect";
import {
  type PhaseKey,
  connectionReused,
  edgeSplit,
  navigationDelivery,
  navigationMarkers,
  navigationPhases,
  networkShare,
  renderAge,
} from "@/delivery/timing";
import { normalizeProtocol } from "@/delivery/trace";

const props = defineProps<{ snapshot: DeliverySnapshot }>();
const emit = defineEmits<{ close: [] }>();

const revealIp = ref(false);

const nav = computed(() => props.snapshot.nav);
const phases = computed(() => (nav.value ? navigationPhases(nav.value) : []));
const markers = computed(() =>
  navigationMarkers({ fcp: props.snapshot.fcp, lcp: props.snapshot.lcp }),
);
const scale = computed(() =>
  Math.max(
    1,
    ...phases.value.map((p) => p.end),
    ...markers.value.map((m) => m.at),
  ),
);

const split = computed(() => edgeSplit(props.snapshot.serverTiming));
const wait = computed(() => phases.value.find((p) => p.key === "wait"));
const age = computed(() => {
  const { timeOrigin } = props.snapshot;
  if (timeOrigin === undefined || nav.value === undefined) return undefined;
  return renderAge(split.value, timeOrigin + nav.value.requestStart);
});
const network = computed(() =>
  wait.value
    ? networkShare(
        wait.value.end - wait.value.start,
        split.value,
        age.value?.cached ?? false,
      )
    : undefined,
);
const cacheLabel = computed(() => {
  if (split.value.cache !== undefined) return split.value.cache;
  if (age.value) return age.value.cached ? "cached copy" : "fresh render";
  return "not exposed";
});

function formatAge(ms: number): string {
  const seconds = Math.round(ms / 1000);
  if (seconds < 90) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return `${minutes}m`;
  return `${Math.round(minutes / 60)}h`;
}

const trace = computed(() =>
  props.snapshot.trace.state === "ok" ? props.snapshot.trace.value : undefined,
);
const edge = computed(() =>
  props.snapshot.edge.state === "ok" ? props.snapshot.edge.value : undefined,
);

const delivery = computed(() =>
  nav.value ? navigationDelivery(nav.value) : "unknown",
);
const reused = computed(() =>
  nav.value ? connectionReused(nav.value) : false,
);

const protocols = computed(() => ({
  page: normalizeProtocol(nav.value?.nextHopProtocol),
  trace: normalizeProtocol(trace.value?.http),
  probe: normalizeProtocol(
    edge.value?.protocol ?? edge.value?.report.httpProtocol,
  ),
}));

/** Trace and the probe are separate requests and can land elsewhere. */
const disagreements = computed(() => {
  const notes: string[] = [];
  const { page, trace: traced, probe } = protocols.value;
  if (page !== undefined && traced !== undefined && page !== traced) {
    notes.push(`Page came over ${page}, trace over ${traced}.`);
  }
  if (page !== undefined && probe !== undefined && page !== probe) {
    notes.push(`Page came over ${page}, the edge probe over ${probe}.`);
  }
  const colo = edge.value?.report.colo;
  if (
    trace.value?.colo !== undefined &&
    colo !== undefined &&
    trace.value.colo !== colo
  ) {
    notes.push(
      `Trace answered from ${trace.value.colo}, the probe from ${colo}.`,
    );
  }
  return notes;
});

const BAR: Record<PhaseKey, string> = {
  before: "bg-foreground/20",
  cache: "bg-foreground/20",
  dns: "bg-foreground/45",
  tcp: "bg-foreground/45",
  tls: "bg-foreground/45",
  wait: "bg-accent",
  download: "bg-accent/55",
  parse: "bg-foreground/70",
  dom: "bg-foreground/70",
  load: "bg-foreground/70",
};

function pct(ms: number): string {
  return `${((ms / scale.value) * 100).toFixed(2)}%`;
}

function formatMs(value: number | undefined): string {
  if (value === undefined) return "–";
  return value < 10
    ? `${value.toFixed(1)} ms`
    : `${Math.round(value).toLocaleString()} ms`;
}

function kb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function mbps(bytesPerSecond: number | undefined): string {
  if (bytesPerSecond === undefined) return "–";
  return `${((bytesPerSecond * 8) / 1e6).toFixed(1)} Mbps`;
}

const path = computed(() => {
  try {
    const { pathname, search } = new URL(props.snapshot.url);
    return `${pathname}${search}`;
  } catch {
    return props.snapshot.url;
  }
});

const DELIVERY_LABEL = {
  "browser-cache": "browser cache",
  network: "network",
  unknown: "unknown",
} as const;
</script>

<template>
  <section
    aria-label="How this page reached you"
    class="flex max-h-[min(44rem,85svh)] w-full flex-col overflow-hidden rounded-t-lg border border-border bg-background text-xs text-foreground shadow-2xl sm:w-[30rem] sm:rounded-lg"
  >
    <header
      class="flex items-start justify-between gap-3 border-b border-border px-4 py-3"
    >
      <div class="min-w-0">
        <h2 class="text-sm font-semibold">How this page reached you</h2>
        <p class="truncate opacity-70">Hard load of {{ path }}</p>
      </div>
      <button
        type="button"
        class="-m-1 shrink-0 rounded p-1 hover:bg-muted"
        aria-label="Close"
        @click="emit('close')"
      >
        <span aria-hidden="true" class="icon-[lucide--x] block size-4" />
      </button>
    </header>

    <div class="space-y-4 overflow-y-auto px-4 py-3">
      <dl class="grid grid-cols-3 gap-x-3 gap-y-2">
        <div>
          <dt class="opacity-60">Protocol</dt>
          <dd class="font-semibold">{{ protocols.page ?? "–" }}</dd>
        </div>
        <div>
          <dt class="opacity-60">Edge</dt>
          <dd class="font-semibold">
            {{ trace?.colo ?? edge?.report.colo ?? "–" }}
          </dd>
        </div>
        <div>
          <dt class="opacity-60">Cache</dt>
          <dd class="font-semibold">{{ cacheLabel }}</dd>
        </div>
        <div>
          <dt class="opacity-60">TLS</dt>
          <dd class="font-semibold">
            {{ trace?.tls ?? edge?.report.tlsVersion ?? "–" }}
          </dd>
        </div>
        <div class="col-span-2 min-w-0">
          <dt class="opacity-60">Key exchange</dt>
          <dd class="truncate font-semibold">{{ trace?.kex ?? "–" }}</dd>
        </div>
        <div>
          <dt class="opacity-60">Bytes from</dt>
          <dd class="font-semibold">{{ DELIVERY_LABEL[delivery] }}</dd>
        </div>
        <div>
          <dt class="opacity-60">Connection</dt>
          <dd class="font-semibold">{{ reused ? "reused" : "new" }}</dd>
        </div>
        <div>
          <dt class="opacity-60">HTML</dt>
          <dd class="font-semibold">
            {{ nav && nav.encodedBodySize > 0 ? kb(nav.encodedBodySize) : "–" }}
          </dd>
        </div>
      </dl>

      <div>
        <h3 class="mb-2 font-semibold">Navigation</h3>
        <p v-if="!nav" class="opacity-70">
          This browser doesn't expose navigation timing.
        </p>
        <ol v-else class="space-y-1">
          <li
            v-for="phase in phases"
            :key="phase.key"
            class="grid grid-cols-[7.5rem_1fr_3.75rem] items-center gap-2"
          >
            <span
              class="truncate"
              :class="phase.key === 'wait' && 'font-semibold'"
            >
              {{ phase.label }}
            </span>
            <span class="relative h-3 rounded-sm bg-muted/50">
              <span
                class="absolute inset-y-0 min-w-[2px] rounded-sm"
                :class="BAR[phase.key]"
                :style="{
                  left: pct(phase.start),
                  width: pct(phase.end - phase.start),
                }"
              />
              <span
                v-for="marker in markers"
                :key="marker.key"
                class="absolute -inset-y-0.5 w-px bg-bridge"
                :style="{ left: pct(marker.at) }"
              />
            </span>
            <span class="text-right tabular-nums">{{
              formatMs(phase.end - phase.start)
            }}</span>
          </li>
        </ol>
        <p
          v-if="markers.length > 0"
          class="mt-2 flex flex-wrap gap-x-4 opacity-80"
        >
          <span
            v-for="marker in markers"
            :key="marker.key"
            class="inline-flex items-center gap-1.5"
          >
            <span aria-hidden="true" class="inline-block h-3 w-px bg-bridge" />
            {{ marker.label }} {{ formatMs(marker.at) }}
          </span>
        </p>
      </div>

      <div>
        <h3 class="mb-1 font-semibold">Inside the first byte</h3>
        <dl
          v-if="split.edge !== undefined"
          class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 tabular-nums"
        >
          <dt class="opacity-60">On Cloudflare</dt>
          <dd>{{ formatMs(split.edge) }}</dd>
          <template v-if="split.worker !== undefined">
            <dt class="opacity-60">Worker</dt>
            <dd>{{ formatMs(split.worker) }}</dd>
          </template>
          <template v-if="split.origin !== undefined">
            <dt class="opacity-60">Origin</dt>
            <dd>{{ formatMs(split.origin) }}</dd>
          </template>
          <dt class="opacity-60">Network &amp; queueing</dt>
          <dd>{{ formatMs(network) }}</dd>
        </dl>
        <dl
          v-else-if="split.app !== undefined"
          class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 tabular-nums"
        >
          <template v-if="age">
            <dt class="opacity-60">Rendered</dt>
            <dd>
              {{
                age.cached
                  ? `${formatAge(age.ageMs)} before you asked`
                  : "for this request"
              }}
            </dd>
          </template>
          <dt class="opacity-60">Worker</dt>
          <dd>{{ formatMs(split.app) }}</dd>
          <template v-if="split.d1 !== undefined">
            <dt class="opacity-60">D1 wait</dt>
            <dd>
              {{ formatMs(split.d1)
              }}{{ split.d1Queries ? `, ${split.d1Queries}` : "" }}
            </dd>
            <dt class="opacity-60">D1 SQL</dt>
            <dd>{{ formatMs(split.sql) }}</dd>
          </template>
          <dt class="opacity-60">Everything else</dt>
          <dd>{{ formatMs(network) }}</dd>
        </dl>
        <p
          v-if="split.app !== undefined && age?.cached"
          class="mt-1 opacity-60"
        >
          The edge served a cached copy, so the Worker and D1 times are from the
          request that rendered it. Your
          {{ formatMs(wait ? wait.end - wait.start : undefined) }} wait was the
          edge answering from cache.
        </p>
        <p v-else-if="split.app !== undefined" class="mt-1 opacity-60">
          Workers only advance their clock across I/O, so Worker time is waiting
          on D1 and other bindings. Everything else is the network round trip, a
          cold start, and rendering on the CPU, which the Worker can't time.
        </p>
        <p
          v-if="split.edge === undefined && split.app === undefined"
          class="opacity-70"
        >
          This page is prerendered and served from static assets before the
          Worker runs, so nothing of ours can time it. Only Cloudflare's own
          <code>Server-Timing</code>, which isn't enabled on the zone, could
          split the
          {{ formatMs(wait ? wait.end - wait.start : undefined) }} wait into
          edge and network.
        </p>
      </div>

      <div>
        <h3 class="mb-1 font-semibold">Your connection, as the edge saw it</h3>
        <p v-if="snapshot.edge.state === 'loading'" class="opacity-70">
          Asking the edge…
        </p>
        <p v-else-if="snapshot.edge.state === 'error'" class="opacity-70">
          Edge probe failed: {{ snapshot.edge.message }}
        </p>
        <dl
          v-else-if="edge"
          class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 tabular-nums"
        >
          <dt class="opacity-60">
            Round trip{{
              edge.report.rttSource
                ? ` (${edge.report.rttSource.toUpperCase()})`
                : ""
            }}
          </dt>
          <dd>{{ formatMs(edge.report.rtt) }}</dd>
          <dt class="opacity-60">Delivery rate</dt>
          <dd>{{ mbps(edge.report.deliveryRate) }}</dd>
          <dt class="opacity-60">Probe first byte</dt>
          <dd>{{ formatMs(edge.waitMs) }}</dd>
          <dt class="opacity-60">Network</dt>
          <dd class="min-w-0 truncate">
            {{ edge.report.asOrganization ?? "–"
            }}{{
              edge.report.asn !== undefined ? ` (AS${edge.report.asn})` : ""
            }}
          </dd>
          <dt class="opacity-60">Ray</dt>
          <dd class="truncate">{{ edge.report.ray ?? "–" }}</dd>
        </dl>
      </div>

      <div>
        <h3 class="mb-1 font-semibold">Trace</h3>
        <p v-if="snapshot.trace.state === 'loading'" class="opacity-70">
          Reading /cdn-cgi/trace…
        </p>
        <p v-else-if="snapshot.trace.state === 'error'" class="opacity-70">
          Trace unavailable: {{ snapshot.trace.message }}
        </p>
        <dl
          v-else-if="trace"
          class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5"
        >
          <dt class="opacity-60">Location</dt>
          <dd>{{ trace.loc ?? "–" }}</dd>
          <dt class="opacity-60">HTTP</dt>
          <dd>{{ trace.http ?? "–" }}</dd>
          <dt class="opacity-60">SNI</dt>
          <dd>{{ trace.sni ?? "–" }}</dd>
          <dt class="opacity-60">WARP</dt>
          <dd>{{ trace.warp ?? "–" }}</dd>
          <dt class="opacity-60">IP</dt>
          <dd>
            <button
              v-if="!revealIp && trace.ip"
              type="button"
              class="underline decoration-dotted underline-offset-2"
              @click="revealIp = true"
            >
              show
            </button>
            <span v-else class="break-all">{{ trace.ip ?? "–" }}</span>
          </dd>
        </dl>
      </div>

      <ul
        v-if="disagreements.length > 0"
        class="space-y-0.5 rounded border border-bridge/40 px-3 py-2 text-bridge"
      >
        <li v-for="note in disagreements" :key="note">{{ note }}</li>
      </ul>

      <p class="opacity-60">
        Trace and the edge probe are separate requests, fetched when this panel
        opened. Timings describe the last full page load; client-side
        navigations since then aren't included.
      </p>
    </div>
  </section>
</template>

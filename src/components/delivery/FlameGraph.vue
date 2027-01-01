<script setup lang="ts">
import { computed, ref } from "vue";
import type { Flame, FlameKind, FlameNode } from "@/delivery/flame";
import type { Marker } from "@/delivery/timing";

const props = defineProps<{ flame: Flame; markers: readonly Marker[] }>();

const ROW_PX = 20;

const view = ref<{ start: number; end: number } | undefined>();
const selectedId = ref<string | undefined>();

const range = computed(() => view.value ?? { start: 0, end: props.flame.end });
const visible = computed(() =>
  props.flame.nodes.filter(
    (n) => n.end > range.value.start && n.start < range.value.end,
  ),
);
// Sized to the rows in view, so zooming into the server spans drops the empty
// resource lanes below them.
const depths = computed(
  () => Math.max(0, ...visible.value.map((n) => n.depth)) + 1,
);
const selected = computed(() =>
  props.flame.nodes.find((n) => n.id === selectedId.value),
);

function x(ms: number): number {
  const { start, end } = range.value;
  return ((ms - start) / (end - start)) * 100;
}

function box(node: FlameNode): Record<string, string> {
  const left = Math.max(0, x(node.start));
  const right = Math.min(100, x(node.end));
  return {
    left: `${left}%`,
    width: `max(1px, ${right - left}%)`,
    top: `${node.depth * ROW_PX}px`,
  };
}

const NICE = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];

const ticks = computed(() => {
  const { start, end } = range.value;
  const step = NICE.find((n) => (end - start) / n <= 5) ?? 10_000;
  const first = Math.ceil(start / step) * step;
  const out: number[] = [];
  // A label centred on either edge would be cut in half.
  const margin = (end - start) * 0.06;
  for (let t = first; t <= end - margin; t += step) {
    if (t >= start + margin) out.push(t);
  }
  return out;
});

// Written out whole so Tailwind sees each class.
const KIND: Record<FlameKind, string> = {
  page: "bg-foreground/15 text-foreground",
  client: "bg-foreground/55 text-background",
  connect: "bg-foreground/35 text-foreground",
  network: "bg-accent text-background",
  edge: "bg-accent/70 text-background",
  worker: "bg-accent/45 text-foreground",
  d1: "bg-bridge/75 text-background",
  resource: "bg-muted text-foreground",
};

function select(node: FlameNode): void {
  selectedId.value = node.id;
  const pad = (node.end - node.start) * 0.05;
  view.value = {
    start: Math.max(0, node.start - pad),
    end: Math.min(props.flame.end, node.end + pad),
  };
}

function reset(): void {
  view.value = undefined;
  selectedId.value = undefined;
}

function formatMs(value: number): string {
  return value < 10
    ? `${value.toFixed(1)} ms`
    : `${Math.round(value).toLocaleString()} ms`;
}
</script>

<template>
  <div>
    <div class="relative mb-1 h-4 text-[10px] tabular-nums opacity-60">
      <span
        v-for="tick in ticks"
        :key="tick"
        class="absolute -translate-x-1/2"
        :style="{ left: `${x(tick)}%` }"
      >
        {{ formatMs(tick) }}
      </span>
    </div>
    <div
      class="relative overflow-hidden"
      :style="{ height: `${depths * ROW_PX}px` }"
    >
      <div
        v-if="flame.resourceDepth !== undefined && flame.resourceDepth < depths"
        class="absolute inset-x-0 border-t border-dashed border-foreground/30"
        :style="{ top: `${flame.resourceDepth * ROW_PX - 2}px` }"
      />
      <button
        v-for="node in visible"
        :key="node.id"
        type="button"
        class="absolute h-[18px] overflow-hidden rounded-[2px] px-1 text-left text-[11px] leading-[18px] whitespace-nowrap"
        :class="[
          KIND[node.kind],
          node.id === selectedId &&
            'outline-2 outline-offset-1 outline-foreground',
        ]"
        :style="box(node)"
        :title="`${node.label}: ${formatMs(node.end - node.start)}`"
        @click="select(node)"
      >
        {{ node.label }}
      </button>
      <span
        v-for="marker in markers"
        v-show="marker.at >= range.start && marker.at <= range.end"
        :key="marker.key"
        class="pointer-events-none absolute inset-y-0 w-px bg-bridge"
        :style="{ left: `${x(marker.at)}%` }"
      />
    </div>
    <div class="mt-2 flex min-h-[2.5rem] items-start justify-between gap-3">
      <p v-if="selected" class="min-w-0">
        <span class="font-semibold">{{ selected.label }}</span>
        {{ formatMs(selected.end - selected.start) }}
        <span class="opacity-60">
          at {{ formatMs(selected.start)
          }}{{ selected.detail ? `, ${selected.detail}` : "" }}
        </span>
        <span v-if="selected.placed" class="block opacity-60">
          Server time, centred in the wait for the first byte.
        </span>
      </p>
      <p v-else class="opacity-60">
        Tap a bar to zoom into it.
        <span v-for="marker in markers" :key="marker.key" class="ml-2">
          <span class="text-bridge">|</span> {{ marker.label }}
          {{ formatMs(marker.at) }}
        </span>
      </p>
      <button
        v-if="view"
        type="button"
        class="shrink-0 rounded border border-border px-2 py-0.5 hover:bg-muted"
        @click="reset"
      >
        Reset
      </button>
    </div>
  </div>
</template>

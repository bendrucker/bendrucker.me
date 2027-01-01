import { type App, createApp, h, reactive } from "vue";
import DeliveryPanel from "@/components/delivery/DeliveryPanel.vue";
import {
  type DeliverySnapshot,
  fetchEdge,
  fetchTrace,
  readNavigation,
} from "./collect";

let app: App | undefined;
let host: HTMLElement | undefined;
let paints: PerformanceObserver | undefined;

// ClientRouter replaces <body> on navigation, taking the host with it. The
// panel keeps describing the hard load, so it is carried across unchanged.
document.addEventListener("astro:after-swap", () => {
  if (host && !host.isConnected)
    document.body.insertAdjacentElement("beforeend", host);
});

export function toggle(open = app === undefined): void {
  if (open && app === undefined) mount();
  else if (!open && app !== undefined) unmount();
}

function mount(): void {
  const snapshot = reactive<DeliverySnapshot>({
    ...readNavigation(),
    trace: { state: "loading" },
    edge: { state: "loading" },
  });

  host = document.createElement("div");
  host.dataset.deliveryPanel = "";
  host.className =
    "fixed inset-x-0 bottom-0 z-50 sm:inset-x-auto sm:right-4 sm:bottom-4";
  document.body.insertAdjacentElement("beforeend", host);

  app = createApp({
    render: () => h(DeliveryPanel, { snapshot, onClose: unmount }),
  });
  app.mount(host);

  // Opened by `?debug`, the panel mounts before the page has painted or
  // loaded, so it keeps listening until it has.
  if (document.readyState !== "complete") {
    window.addEventListener(
      "load",
      () => {
        // `loadEventEnd` is set once the load handlers have all returned.
        setTimeout(() => {
          const { nav, serverTiming, resources } = readNavigation();
          Object.assign(snapshot, { nav, serverTiming, resources });
        }, 0);
      },
      { once: true },
    );
  }
  paints = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.name === "first-contentful-paint")
        snapshot.fcp = entry.startTime;
      if (entry.entryType === "largest-contentful-paint")
        snapshot.lcp = entry.startTime;
    }
  });
  for (const type of ["paint", "largest-contentful-paint"]) {
    if (PerformanceObserver.supportedEntryTypes.includes(type)) {
      paints.observe({ type, buffered: true });
    }
  }

  void (async () => {
    snapshot.trace = await fetchTrace();
  })();
  void (async () => {
    snapshot.edge = await fetchEdge();
  })();
}

function unmount(): void {
  paints?.disconnect();
  paints = undefined;
  app?.unmount();
  host?.remove();
  app = undefined;
  host = undefined;
}

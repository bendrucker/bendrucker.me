// Loaded on every page, so it stays a key listener and nothing else. The panel,
// Vue with it, is fetched the first time someone asks for it.

const TOGGLE_KEY = "`";

function editable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
  );
}

async function toggle(open?: boolean): Promise<void> {
  const panel = await import("./mount");
  panel.toggle(open);
}

export function installDeliveryPanel(): void {
  document.addEventListener("keydown", onKey);
  // Fires on the first load and after every client-side navigation.
  document.addEventListener("astro:page-load", onPageLoad);
}

function onKey(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey)
    return;
  if (editable(event.target)) return;
  if (event.key === TOGGLE_KEY) {
    event.preventDefault();
    void toggle();
  } else if (
    event.key === "Escape" &&
    document.querySelector("[data-delivery-panel]")
  ) {
    void toggle(false);
  }
}

function onPageLoad(): void {
  if (new URLSearchParams(location.search).has("debug")) void toggle(true);
}

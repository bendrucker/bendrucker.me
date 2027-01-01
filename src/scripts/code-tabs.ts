/** Where each key moves from a tab, by the APG's tabs pattern. */
const MOVES: Record<string, (index: number, last: number) => number> = {
  ArrowLeft: (index, last) => (index === 0 ? last : index - 1),
  ArrowRight: (index, last) => (index === last ? 0 : index + 1),
  Home: () => 0,
  End: (_, last) => last,
};

const TAB = '.code-tabs [role="tab"]';

const tabFrom = (event: Event): HTMLElement | null =>
  event.target instanceof Element
    ? event.target.closest<HTMLElement>(TAB)
    : null;

const siblings = (tab: HTMLElement): HTMLElement[] => [
  ...(tab.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]') ?? []),
];

function select(selected: HTMLElement): void {
  for (const tab of siblings(selected)) {
    const isSelected = tab === selected;
    tab.setAttribute("aria-selected", `${isSelected}`);
    tab.tabIndex = isSelected ? 0 : -1;
    document
      .querySelector(`#${tab.getAttribute("aria-controls")}`)
      ?.toggleAttribute("data-selected", isSelected);
  }
}

/**
 * Switches the tabs that `remarkCodeTabs` renders anywhere under `root`. On the
 * document, the listeners outlive the page swaps `ClientRouter` makes, so there
 * is nothing to set up per page.
 */
export function listenForCodeTabs(root: GlobalEventHandlers): void {
  root.addEventListener("click", (event) => {
    const tab = tabFrom(event);
    if (tab) select(tab);
  });

  root.addEventListener("keydown", (event) => {
    const tab = tabFrom(event);
    const move = MOVES[event.key];
    if (!tab || !move) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }

    const tabs = siblings(tab);
    const next = tabs[move(tabs.indexOf(tab), tabs.length - 1)];
    if (!next) return;
    event.preventDefault();
    select(next);
    next.focus();
  });
}

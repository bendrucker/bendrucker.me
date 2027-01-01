const LABEL = "Copy";

const BUTTON_CLASS =
  "copy-code absolute end-2 top-2 rounded border border-border bg-muted px-2 py-1 font-mono text-xs leading-4 font-medium text-foreground print:hidden";

async function copy(block: HTMLElement, button: HTMLElement): Promise<void> {
  const code = block.querySelector("code");
  await navigator.clipboard.writeText(code?.innerText ?? "");

  button.textContent = "Copied";
  setTimeout(() => {
    button.textContent = LABEL;
  }, 700);
}

/**
 * Puts a copy button in the corner of each code block under `root`. It sits
 * beside the block rather than inside it, so it stays put when the code scrolls.
 */
export function attachCopyButtons(root: Element): void {
  for (const block of root.querySelectorAll("pre")) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = BUTTON_CLASS;
    button.textContent = LABEL;
    button.addEventListener("click", () => {
      void copy(block, button);
    });

    const wrapper = document.createElement("div");
    wrapper.className = "relative";
    block.replaceWith(wrapper);
    wrapper.replaceChildren(block, button);
    block.tabIndex = 0;
  }
}

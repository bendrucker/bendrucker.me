import type {
  Blockquote,
  Code,
  Nodes,
  Paragraph,
  Root,
  RootContent,
} from "mdast";

type Flow = Blockquote["children"][number];
type Properties = Record<string, string | number>;

const TAB = /(?:^|\s)tab=(?:"([^"]+)"|(\S+))/;

/** The label a fence sets with `tab="Label"`, if it sets one. */
function tabLabel(node: RootContent): string | undefined {
  if (node.type !== "code") return undefined;
  const match = TAB.exec(node.meta ?? "");
  return match?.[1] ?? match?.[2];
}

// A blockquote and a paragraph stand in for elements Markdown has no node for.
// `hName` is what they render as. Raw HTML would be shorter, but MDX rejects it.
function div(hProperties: Properties, children: Flow[]): Blockquote {
  const data = { hName: "div", hProperties };
  return { type: "blockquote", data, children };
}

function text(
  hName: string,
  hProperties: Properties,
  value: string,
): Paragraph {
  const data = { hName, hProperties };
  return { type: "paragraph", data, children: [{ type: "text", value }] };
}

interface Tab {
  label: string;
  code: Code;
}

function tabs(items: Tab[], id: string): Blockquote {
  return div({ className: "code-tabs" }, [
    div(
      { role: "tablist", ariaLabel: "Code examples" },
      items.map(({ label }, index) =>
        text(
          "button",
          {
            type: "button",
            role: "tab",
            id: `${id}-tab-${index}`,
            ariaControls: `${id}-panel-${index}`,
            ariaSelected: index === 0 ? "true" : "false",
            tabIndex: index === 0 ? 0 : -1,
          },
          label,
        ),
      ),
    ),
    ...items.map(({ label, code }, index) =>
      div(
        {
          role: "tabpanel",
          id: `${id}-panel-${index}`,
          ariaLabelledBy: `${id}-tab-${index}`,
          ...(index === 0 && { dataSelected: "" }),
        },
        [text("p", { className: "code-tabs-label" }, label), code],
      ),
    ),
  ]);
}

/** Replaces each run of adjacent labelled fences with one set of tabs. */
function group<Content extends RootContent>(
  children: Content[],
  nextId: () => string,
): (Content | Blockquote)[] {
  const grouped: (Content | Blockquote)[] = [];
  let run: Tab[] = [];

  const endRun = () => {
    if (run.length > 0) grouped.push(tabs(run, nextId()));
    run = [];
  };

  for (const child of children) {
    const label = tabLabel(child);
    if (child.type === "code" && label !== undefined) {
      run.push({ label, code: child });
    } else {
      endRun();
      grouped.push(child);
    }
  }
  endRun();

  return grouped;
}

/**
 * Turns adjacent fences that each carry a `tab="Label"` into one tabbed block.
 * It runs on Markdown nodes, so Shiki highlights every panel as it would a
 * fence standing alone.
 */
export function remarkCodeTabs() {
  return (tree: Root): void => {
    let count = 0;
    const nextId = () => {
      count += 1;
      return `code-tabs-${count}`;
    };

    const visit = (node: Nodes): void => {
      if (!("children" in node)) return;
      for (const child of node.children) visit(child);

      if (node.type === "root") {
        node.children = group(node.children, nextId);
      } else if (node.type === "listItem" || node.type === "blockquote") {
        node.children = group(node.children, nextId);
      }
    };

    visit(tree);
  };
}

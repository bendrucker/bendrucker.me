import type {
  Blockquote,
  Code,
  Emphasis,
  Nodes,
  Paragraph,
  PhrasingContent,
  Root,
  RootContent,
} from "mdast";

type Flow = Blockquote["children"][number];
type Properties = Record<string, string | number>;

const ATTRIBUTES = /(?:^|\s)(tab|short)=(?:"([^"]+)"|(\S+))/g;

interface Tab {
  label: string;
  /** Stands in for the label on a narrow screen while the tab is closed. */
  short: string | undefined;
  code: Code;
}

/** The tab a fence asks for with `tab="Label"`, if it asks for one. */
function tabFor(node: RootContent): Tab | undefined {
  if (node.type !== "code") return undefined;
  const attributes = new Map<string | undefined, string | undefined>();
  for (const match of (node.meta ?? "").matchAll(ATTRIBUTES)) {
    attributes.set(match[1], match[2] ?? match[3]);
  }
  const label = attributes.get("tab");
  if (label === undefined) return undefined;
  return { label, short: attributes.get("short"), code: node };
}

// A blockquote and a paragraph stand in for elements Markdown has no node for.
// `hName` is what they render as. Raw HTML would be shorter, but MDX rejects it.
function div(hProperties: Properties, children: Flow[]): Blockquote {
  const data = { hName: "div", hProperties };
  return { type: "blockquote", data, children };
}

function inline(
  hName: string,
  hProperties: Properties,
  children: PhrasingContent[],
): Paragraph {
  const data = { hName, hProperties };
  return { type: "paragraph", data, children };
}

function span(className: string, value: string): Emphasis {
  const data = { hName: "span", hProperties: { className } };
  return { type: "emphasis", data, children: [{ type: "text", value }] };
}

function tabText({ label, short }: Tab): PhrasingContent[] {
  if (short === undefined) return [{ type: "text", value: label }];
  return [span("code-tabs-full", label), span("code-tabs-short", short)];
}

function tabs(items: Tab[], id: string): Blockquote {
  return div({ className: "code-tabs" }, [
    div(
      { role: "tablist", ariaLabel: "Code examples" },
      items.map((item, index) =>
        inline(
          "button",
          {
            type: "button",
            role: "tab",
            id: `${id}-tab-${index}`,
            ariaControls: `${id}-panel-${index}`,
            ariaSelected: index === 0 ? "true" : "false",
            tabIndex: index === 0 ? 0 : -1,
          },
          tabText(item),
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
        [
          inline("p", { className: "code-tabs-label" }, [
            { type: "text", value: label },
          ]),
          code,
        ],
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
    const tab = tabFor(child);
    if (tab) {
      run.push(tab);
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

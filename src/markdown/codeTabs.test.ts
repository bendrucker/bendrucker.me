import { unified } from "@astrojs/markdown-remark";
import { describe, expect, it } from "vitest";
import { remarkCodeTabs } from "./codeTabs";

async function render(...blocks: string[]): Promise<string> {
  const processor = unified({ remarkPlugins: [remarkCodeTabs] });
  const renderer = await processor.createRenderer({});
  const { code } = await renderer.render(blocks.join("\n\n"));
  return code;
}

const fence = (meta: string, body: string) => `\`\`\`${meta}\n${body}\n\`\`\``;

const go = fence('go tab="Go"', 'fmt.Println("hi")');
const js = fence('js tab="JavaScript"', 'console.log("hi");');

const count = (html: string, pattern: RegExp) =>
  [...html.matchAll(pattern)].length;

describe("remarkCodeTabs", () => {
  it("groups adjacent labelled fences, the first one selected", async () => {
    const html = await render(go, js);

    expect(count(html, /role="tablist"/g)).toBe(1);
    expect(count(html, /role="tab"/g)).toBe(2);
    expect(count(html, /role="tabpanel"/g)).toBe(2);
    expect(html).toMatch(/<button[^>]*aria-selected="true"[^>]*>Go</);
    expect(html).toMatch(/<button[^>]*aria-selected="false"[^>]*>JavaScript</);
    expect(html).toMatch(/id="code-tabs-1-panel-0"[^>]*data-selected/);
    expect(count(html, /data-selected/g)).toBe(1);
  });

  it("points each tab and its panel at each other", async () => {
    const html = await render(go, js);

    for (const index of [0, 1]) {
      const tab = `code-tabs-1-tab-${index}`;
      const panel = `code-tabs-1-panel-${index}`;
      expect(html).toContain(`id="${tab}"`);
      expect(html).toContain(`aria-controls="${panel}"`);
      expect(html).toContain(`id="${panel}"`);
      expect(html).toContain(`aria-labelledby="${tab}"`);
    }
  });

  it("puts the tabs after the panels, in the order they are read", async () => {
    const html = await render(go, js);

    expect(html.indexOf('role="tablist"')).toBeGreaterThan(
      html.lastIndexOf('role="tabpanel"'),
    );
  });

  it("highlights every panel", async () => {
    const html = await render(go, js);

    expect(count(html, /<pre class="astro-code/g)).toBe(2);
    expect(html).toContain('data-language="go"');
    expect(html).toContain('data-language="js"');
  });

  it("starts a new set after anything else", async () => {
    const html = await render(go, js, "Between.", go, js);

    expect(count(html, /role="tablist"/g)).toBe(2);
    expect(html).toContain('id="code-tabs-2-tab-0"');
  });

  it("leaves a fence with no label alone", async () => {
    const html = await render(fence('go file="main.go"', "package main"));

    expect(html).not.toContain("code-tabs");
  });

  it("reads a bare word or a quoted phrase, and escapes it", async () => {
    const html = await render(
      fence("sh tab=npm", "npm ci"),
      fence('sh tab="a <b> & c"', "true"),
    );

    expect(html).toMatch(/<button[^>]*>npm</);
    expect(html).toMatch(/<button[^>]*>a &#x3C;b> &#x26; c</);
  });

  it("carries a short label beside the full one", async () => {
    const html = await render(
      fence('sh tab="JavaScript" short="js"', "true"),
      fence('sh tab="Go"', "true"),
    );

    expect(html).toContain(
      '<span class="code-tabs-full">JavaScript</span><span class="code-tabs-short">js</span></button>',
    );
    expect(html).toContain('<p class="code-tabs-label">JavaScript</p>');
    expect(html).toMatch(/<button[^>]*>Go<\/button>/);
  });

  it("works inside a list item", async () => {
    const indent = (block: string) => block.replaceAll(/^/gm, "  ");
    const html = await render("- Install it:", indent(go), indent(js));

    expect(html).toMatch(/<li>[\s\S]*role="tablist"[\s\S]*<\/li>/);
  });
});

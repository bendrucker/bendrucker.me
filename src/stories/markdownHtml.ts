import { readFile } from "node:fs/promises";
import type { Plugin } from "vite";
import { markdown } from "../markdown/config";

const QUERY = "?html";

/** Imports `example.md?html` as the HTML a post with that body renders to. */
export function markdownHtml(): Plugin {
  return {
    name: "markdown-html",
    async load(id) {
      if (!id.endsWith(`.md${QUERY}`)) return null;
      const file = id.slice(0, -QUERY.length);
      this.addWatchFile(file);

      const renderer = await markdown.processor.createRenderer({
        shikiConfig: markdown.shikiConfig,
      });
      const { code } = await renderer.render(await readFile(file, "utf8"));
      return {
        code: `export default ${JSON.stringify(code)};`,
        moduleType: "js",
      };
    },
  };
}

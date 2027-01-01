import { type ShikiConfig, unified } from "@astrojs/markdown-remark";
import {
  transformerNotationDiff,
  transformerNotationHighlight,
  transformerNotationWordHighlight,
} from "@shikijs/transformers";
import remarkCollapse from "remark-collapse";
import remarkToc from "remark-toc";
import { transformerFileName } from "../shiki/fileName";
import { remarkCodeTabs } from "./codeTabs";

/** How a post renders. Histoire renders its post examples the same way. */
export const markdown = {
  processor: unified({
    remarkPlugins: [
      remarkToc,
      [remarkCollapse, { test: "Table of contents" }],
      remarkCodeTabs,
    ],
  }),
  shikiConfig: {
    // For more themes, visit https://shiki.style/themes
    themes: { light: "min-light", dark: "night-owl" },
    defaultColor: false,
    wrap: false,
    transformers: [
      transformerFileName({ style: "v2", hideDot: false }),
      transformerNotationHighlight(),
      transformerNotationWordHighlight(),
      transformerNotationDiff({ matchAlgorithm: "v3" }),
    ],
  } satisfies Partial<ShikiConfig>,
};

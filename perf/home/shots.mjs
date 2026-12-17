// Visual guard: screenshot two arms at phone and desktop widths in both
// themes, and report the share of pixels that differ.
//
//   node perf/home/shots.mjs <out-dir> base=http://localhost:8901/ cand=http://localhost:8903/
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

const print = (line) => process.stdout.write(`${line}\n`);

// The cloud image installs Playwright globally, resolvable only through require.
const { chromium } = createRequire(import.meta.url)("playwright");

const [out, ...specs] = process.argv.slice(2);
const arms = specs.map((spec) => {
  const [name, url] = spec.split("=");
  return { name, url };
});
mkdirSync(out, { recursive: true });

const views = [
  { width: 390, height: 844, scale: 1.75 },
  { width: 1280, height: 900, scale: 1 },
];
const browser = await chromium.launch();

// Every step is sequential by design: one page at a time, so a screenshot
// never races another arm's load.
/* oxlint-disable no-await-in-loop */
try {
  for (const view of views) {
    for (const theme of ["light", "dark"]) {
      const shots = [];
      for (const arm of arms) {
        const context = await browser.newContext({
          viewport: { width: view.width, height: view.height },
          deviceScaleFactor: view.scale,
        });
        await context.addInitScript((value) => {
          localStorage.setItem("theme", value);
        }, theme);
        const page = await context.newPage();
        await page.goto(arm.url, { waitUntil: "networkidle" });
        await page.evaluate(async () => document.fonts.ready);
        const file = join(out, `${arm.name}-${view.width}-${theme}.png`);
        await page.screenshot({ path: file, fullPage: true });
        shots.push(PNG.sync.read(await page.screenshot({ fullPage: true })));
        await context.close();
      }
      const [a, b] = shots;
      if (a.width !== b.width || a.height !== b.height) {
        print(
          `${view.width} ${theme}: size differs ${a.width}x${a.height} vs ${b.width}x${b.height}`,
        );
        continue;
      }
      const diff = new PNG({ width: a.width, height: a.height });
      const changed = pixelmatch(a.data, b.data, diff.data, a.width, a.height, {
        threshold: 0.1,
      });
      writeFileSync(
        join(out, `diff-${view.width}-${theme}.png`),
        PNG.sync.write(diff),
      );
      const share = (changed / (a.width * a.height)) * 100;
      print(
        `${view.width} ${theme}: ${changed} px differ (${share.toFixed(3)}%)`,
      );
    }
  }
} finally {
  await browser.close();
}
/* oxlint-enable no-await-in-loop */

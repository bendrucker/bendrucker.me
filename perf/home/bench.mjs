// Interleaved Lighthouse runs of the home page against several arms.
//
//   node perf/home/bench.mjs --runs 20 --out tmp/perf/run.jsonl base=http://localhost:8842/ cand=http://localhost:8901/
//
// Each round runs every arm once, in an order that rotates per round, so
// machine load drifts onto all arms alike. One JSON line per run.
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { launch } from "chrome-launcher";
import lighthouse from "lighthouse";
import desktopConfig from "lighthouse/core/config/desktop-config.js";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    runs: { type: "string", default: "10" },
    out: { type: "string", default: "tmp/perf/run.jsonl" },
    preset: { type: "string", default: "mobile" },
  },
});

const arms = positionals.map((arg) => {
  const [name, url] = arg.split("=");
  return { name, url };
});
mkdirSync(dirname(values.out), { recursive: true });

const chrome = await launch({
  chromePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium",
  chromeFlags: [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    // h2proxy.mjs serves a self-signed certificate.
    "--ignore-certificate-errors",
  ],
});

const config = values.preset === "desktop" ? desktopConfig : undefined;
const numeric = (lhr, id) => lhr.audits[id]?.numericValue ?? null;

try {
  for (let round = 0; round < Number(values.runs); round++) {
    const order = arms.map((_, i) => arms[(i + round) % arms.length]);
    for (const arm of order) {
      // Sequential by design: concurrent runs would share the CPU and skew
      // every timing.
      // oxlint-disable-next-line no-await-in-loop
      const result = await lighthouse(
        arm.url,
        {
          port: chrome.port,
          output: "json",
          logLevel: "error",
          onlyCategories: ["performance"],
        },
        config,
      );
      const lhr = result.lhr;
      const items = lhr.audits["network-requests"]?.details?.items ?? [];
      const row = {
        arm: arm.name,
        round,
        preset: values.preset,
        score: lhr.categories.performance.score,
        lcp: numeric(lhr, "largest-contentful-paint"),
        fcp: numeric(lhr, "first-contentful-paint"),
        tbt: numeric(lhr, "total-blocking-time"),
        si: numeric(lhr, "speed-index"),
        cls: numeric(lhr, "cumulative-layout-shift"),
        bytes: numeric(lhr, "total-byte-weight"),
        requests: items.length,
        lcpElement:
          lhr.audits["largest-contentful-paint-element"]?.details?.items?.[0]
            ?.items?.[0]?.node?.selector ?? null,
        errors: lhr.runtimeError?.code ?? null,
      };
      appendFileSync(values.out, `${JSON.stringify(row)}\n`);
      process.stdout.write(
        `${round} ${arm.name.padEnd(6)} lcp=${Math.round(row.lcp)} fcp=${Math.round(row.fcp)} tbt=${Math.round(row.tbt)} bytes=${row.bytes}\n`,
      );
    }
  }
} finally {
  chrome.kill();
}

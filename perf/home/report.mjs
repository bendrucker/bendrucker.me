// Summarize a bench.mjs JSONL file: per-arm medians and a two-sided
// permutation test on the difference of medians against the first arm.
//
//   node perf/home/report.mjs tmp/perf/run.jsonl [base-arm]
import { readFileSync } from "node:fs";

const [file, baseName] = process.argv.slice(2);
const rows = readFileSync(file, "utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line))
  .filter((row) => row.errors === null);

const metrics = ["lcp", "fcp", "tbt", "si", "bytes", "requests"];
const arms = [...new Set(rows.map((row) => row.arm))];
const base = baseName ?? arms[0];

const median = (xs) => {
  const s = [...xs].toSorted((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const quantile = (xs, q) => {
  const s = [...xs].toSorted((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

// Seeded PRNG so a report is reproducible.
let seed = 42;
const random = () => {
  seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
  return seed / 2_147_483_648;
};

const permutation = (a, b, iterations = 5000) => {
  const observed = Math.abs(median(a) - median(b));
  const pooled = [...a, ...b];
  let extreme = 0;
  for (let i = 0; i < iterations; i++) {
    for (let j = pooled.length - 1; j > 0; j--) {
      const k = Math.floor(random() * (j + 1));
      const swap = pooled[j];
      pooled[j] = pooled[k];
      pooled[k] = swap;
    }
    const diff = Math.abs(
      median(pooled.slice(0, a.length)) - median(pooled.slice(a.length)),
    );
    if (diff >= observed) extreme++;
  }
  return (extreme + 1) / (iterations + 1);
};

const values = (arm, metric) =>
  rows.filter((row) => row.arm === arm).map((row) => row[metric]);

const print = (line) => process.stdout.write(`${line}\n`);
print(`| arm | n | ${metrics.join(" | ")} |`);
print(`| --- | ---: | ${metrics.map(() => "---:").join(" | ")} |`);
for (const arm of arms) {
  const cells = metrics.map((metric) => {
    const xs = values(arm, metric);
    const m = median(xs);
    const spread = quantile(xs, 0.75) - quantile(xs, 0.25);
    if (arm === base) return `${Math.round(m)} (IQR ${Math.round(spread)})`;
    const b = median(values(base, metric));
    const change = b === 0 ? 0 : ((m - b) / b) * 100;
    const p = permutation(values(base, metric), xs);
    const star = p < 0.1 && Math.abs(change) >= 3 ? "*" : "";
    return `${Math.round(m)} (${change >= 0 ? "+" : ""}${change.toFixed(1)}%, p=${p.toFixed(3)})${star}`;
  });
  print(`| ${arm} | ${values(arm, "lcp").length} | ${cells.join(" | ")} |`);
}

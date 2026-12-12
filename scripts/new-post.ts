#!/usr/bin/env tsx
// Starts a post: `npm run new-post -- <slug> [--title "..."] [--draft]`.
//
// Writes `src/content/blog/<slug>.md` with the two fields a post needs, dated
// now. A post on a branch is a draft until it merges, and the pull request's
// Worker Preview is where it gets read first. `--draft` prefixes the file
// with `_`, which keeps it out of every build, previews included.

import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { logger } from "@workspace/logger";

const BLOG = join(import.meta.dirname, "..", "src", "content", "blog");
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    title: { type: "string" },
    draft: { type: "boolean", default: false },
  },
});

const [slug] = positionals;
if (slug === undefined || !SLUG.test(slug)) {
  logger.error(
    { slug },
    'Usage: npm run new-post -- <slug> [--title "..."] [--draft], with a lowercase, hyphenated slug',
  );
  process.exit(1);
}

const title =
  values.title ??
  slug
    .split("-")
    .map((word, i) => (i === 0 ? word[0]?.toUpperCase() + word.slice(1) : word))
    .join(" ");

const file = join(BLOG, `${values.draft ? "_" : ""}${slug}.md`);
if (existsSync(file) || existsSync(join(BLOG, `${slug}.md`))) {
  logger.error({ file }, "A post with that slug already exists");
  process.exit(1);
}

// A description is optional: without one, the opening paragraph stands in.
const frontmatter = [
  "---",
  `title: ${JSON.stringify(title)}`,
  `pubDatetime: ${new Date().toISOString()}`,
  "tags: []",
  "---",
  "",
  "",
].join("\n");

writeFileSync(file, frontmatter);
logger.info({ file, draft: values.draft }, "Started a post");

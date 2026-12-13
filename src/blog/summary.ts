/**
 * What a post says about itself where there is no room for the post: the
 * description in its frontmatter, or else its opening paragraph. A short post
 * needs no description of its own, and every reader of one (the meta tags,
 * RSS, the archive, `llms.txt`) still gets a sentence.
 */
export interface PostText {
  data: { description?: string | undefined };
  body?: string | undefined;
}

const SUMMARY_LENGTH = 160;

export function postSummary(post: PostText): string {
  const description = post.data.description?.trim() ?? "";
  if (description !== "") return description;
  return excerpt(post.body ?? "");
}

/** A block that is not running prose: a heading, list, quote, table, fence, image or HTML. */
const NOT_PROSE = /^(?:#|[-*+] |\d+\. |>|\||```|~~~|!\[|<)/;

/** The first prose paragraph of a Markdown body as plain text, cut at a word near `max`. */
export function excerpt(markdown: string, max = SUMMARY_LENGTH): string {
  const paragraph = markdown
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .find((block) => block !== "" && !NOT_PROSE.test(block));
  if (paragraph === undefined) return "";

  const text = paragraph
    .replaceAll(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replaceAll(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replaceAll(/<[^>]+>/g, "")
    .replaceAll(/[*_`]/g, "")
    .replaceAll(/\s+/g, " ")
    .trim();

  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > 0 ? cut.slice(0, space) : cut).replace(/[,;:.]$/, "")}…`;
}

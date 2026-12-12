/** Words a minute for prose read on a screen. */
const WORDS_PER_MINUTE = 230;

/**
 * Minutes to read a Markdown body, at least one. Fenced code is left out:
 * a reader skims it at no steady rate, and counting it would make a post that
 * is mostly a listing read as long.
 */
export function readingMinutes(markdown: string): number {
  const prose = markdown.replaceAll(/^(```|~~~)[^\n]*\n[\s\S]*?^\1\s*$/gm, "");
  const words = prose.split(/\s+/).filter((word) => /\w/.test(word)).length;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

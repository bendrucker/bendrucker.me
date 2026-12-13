import { describe, expect, it } from "vitest";
import { readingMinutes } from "./readingTime";

const words = (count: number): string =>
  Array.from({ length: count }, () => "word").join(" ");

describe("readingMinutes", () => {
  it("reads a short note as one minute", () => {
    expect(readingMinutes("A few words.")).toBe(1);
  });

  it("rounds to the nearest minute", () => {
    expect(readingMinutes(words(1000))).toBe(4);
  });

  it("leaves fenced code out", () => {
    const code = `\`\`\`ts\n${words(2000)}\n\`\`\``;

    expect(readingMinutes(`${words(460)}\n\n${code}\n\nDone.`)).toBe(2);
  });
});

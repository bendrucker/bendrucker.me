import { describe, expect, it } from "vitest";
import { excerpt, postSummary } from "./summary";

describe("postSummary", () => {
  it("prefers the description", () => {
    expect(
      postSummary({ data: { description: "Set by hand." }, body: "Body." }),
    ).toBe("Set by hand.");
  });

  it("falls back to the opening paragraph", () => {
    expect(postSummary({ data: {}, body: "First.\n\nSecond." })).toBe("First.");
  });

  it("treats a blank description as none", () => {
    expect(postSummary({ data: { description: "  " }, body: "First." })).toBe(
      "First.",
    );
  });

  it("returns empty for a post with no prose", () => {
    expect(postSummary({ data: {} })).toBe("");
  });
});

describe("excerpt", () => {
  it("skips headings, images, lists and code before the first paragraph", () => {
    const body = [
      "## Heading",
      "![A photo](/photo.jpg)",
      "- a list",
      "```ts\nconst x = 1;\n```",
      "The paragraph.",
    ].join("\n\n");

    expect(excerpt(body)).toBe("The paragraph.");
  });

  it("keeps link text and drops inline markup", () => {
    expect(
      excerpt("I moved [the site](https://example.com) to **`workerd`**."),
    ).toBe("I moved the site to workerd.");
  });

  it("joins a paragraph's wrapped lines", () => {
    expect(excerpt("One line\nwrapped onto two.")).toBe(
      "One line wrapped onto two.",
    );
  });

  it("cuts a long paragraph at a word", () => {
    expect(excerpt("alpha beta gamma, delta", 18)).toBe("alpha beta gamma…");
  });
});

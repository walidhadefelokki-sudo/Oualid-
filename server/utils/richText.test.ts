import { describe, expect, it } from "vitest";
import {
  parseRichDescription,
  richDocToPlainText,
  RichTextError,
  type RichDoc,
} from "./richText";

/**
 * What a job description is allowed to be.
 *
 * These are the tests that matter for safety. The format exists so that a
 * recruiter's formatting never reaches a visitor as markup — so what is being
 * checked here is not that the editor works, but that nothing which is not in
 * the schema can be stored, whatever the request says.
 */

const doc = (blocks: RichDoc["blocks"]): RichDoc => ({
  type: "doc",
  version: 1,
  blocks,
});

describe("parseRichDescription", () => {
  it("accepts a description with headings, lists, marks and a link", () => {
    const input = doc([
      { type: "heading", level: 2, content: [{ text: "Missions principales" }] },
      {
        type: "paragraph",
        content: [
          { text: "Vous serez " },
          { text: "responsable", marks: ["bold"] },
          { text: " de l'équipe." },
        ],
      },
      {
        type: "bulletList",
        items: [[{ text: "Piloter les sprints" }], [{ text: "Recruter" }]],
      },
      {
        type: "paragraph",
        content: [{ text: "Notre site", href: "https://darlemploi.dz" }],
      },
    ]);

    const result = parseRichDescription(input);

    expect(result).not.toBeNull();
    expect(result!.doc.blocks).toHaveLength(4);
  });

  it("returns null when the field is absent, so an unrelated PATCH changes nothing", () => {
    expect(parseRichDescription(undefined)).toBeNull();
    expect(parseRichDescription(null)).toBeNull();
  });

  /* The whole point of the format. Each of these is a way somebody has
   * actually got script into a rich-text field somewhere, and none of them
   * can even be expressed here — which is the difference between a closed
   * schema and a sanitiser. */
  it.each([
    ["javascript:", "javascript:alert(1)"],
    ["uppercased javascript:", "JavaScript:alert(1)"],
    ["data: url", "data:text/html;base64,PHNjcmlwdD4="],
    ["vbscript:", "vbscript:msgbox(1)"],
    ["a bare scheme-relative url", "//evil.example/x"],
    ["a relative path", "/admin/delete"],
  ])("refuses a %s link", (_label, href) => {
    expect(() =>
      parseRichDescription(doc([{ type: "paragraph", content: [{ text: "clic", href }] }]))
    ).toThrow(RichTextError);
  });

  it("accepts http, https and mailto", () => {
    for (const href of [
      "https://darlemploi.dz/offres",
      "http://darlemploi.dz",
      "mailto:recrutement@example.dz",
    ]) {
      expect(() =>
        parseRichDescription(doc([{ type: "paragraph", content: [{ text: "x", href }] }]))
      ).not.toThrow();
    }
  });

  it("refuses a block type that is not in the schema", () => {
    // An <img>, a <script>, a table, an iframe: all of them are simply "a
    // block the union does not name", and there is no branch that stores one.
    expect(() =>
      parseRichDescription({
        type: "doc",
        version: 1,
        blocks: [{ type: "html", content: "<script>alert(1)</script>" }],
      })
    ).toThrow(RichTextError);
  });

  it("refuses a mark that is not bold or italic", () => {
    expect(() =>
      parseRichDescription(
        doc([{ type: "paragraph", content: [{ text: "x", marks: ["script" as never] }] }])
      )
    ).toThrow(RichTextError);
  });

  it("refuses a heading level that would produce a second h1", () => {
    expect(() =>
      parseRichDescription(
        doc([{ type: "heading", level: 1 as never, content: [{ text: "Titre" }] }])
      )
    ).toThrow(RichTextError);
  });

  it("refuses a document of another version, rather than guessing", () => {
    expect(() =>
      parseRichDescription({ type: "doc", version: 2, blocks: [] })
    ).toThrow(RichTextError);
  });

  it("refuses a description longer than the ceiling", () => {
    const long = doc([
      { type: "paragraph", content: [{ text: "a".repeat(4_999) }] },
    ]);
    // One block is under the limit; five of them are over it.
    const tooLong = doc(Array.from({ length: 5 }, () => long.blocks[0]));

    expect(() => parseRichDescription(long)).not.toThrow();
    expect(() => parseRichDescription(tooLong)).toThrow(/caractères/);
  });

  it("derives the plain text the rest of the platform reads", () => {
    const result = parseRichDescription(
      doc([
        { type: "heading", level: 2, content: [{ text: "Profil recherché" }] },
        {
          type: "paragraph",
          content: [{ text: "Nous cherchons un " }, { text: "senior", marks: ["bold"] }],
        },
        {
          type: "bulletList",
          items: [[{ text: "5 ans d'expérience" }], [{ text: "Anglais courant" }]],
        },
        { type: "orderedList", items: [[{ text: "Entretien RH" }]] },
      ])
    );

    // Marks are gone, the words are not; a bullet still reads as a bullet.
    expect(result!.plainText).toBe(
      [
        "Profil recherché",
        "",
        "Nous cherchons un senior",
        "- 5 ans d'expérience",
        "- Anglais courant",
        "",
        "1. Entretien RH",
      ].join("\n")
    );
  });
});

describe("richDocToPlainText", () => {
  it("collapses the blank lines a recruiter leaves between sections", () => {
    const text = richDocToPlainText(
      doc([
        { type: "paragraph", content: [{ text: "Un" }] },
        { type: "paragraph", content: [] },
        { type: "paragraph", content: [] },
        { type: "paragraph", content: [] },
        { type: "paragraph", content: [{ text: "Deux" }] },
      ])
    );

    expect(text).toBe("Un\n\nDeux");
  });

  it("is empty for a document with nothing in it", () => {
    expect(richDocToPlainText(doc([{ type: "paragraph", content: [] }]))).toBe("");
    expect(richDocToPlainText(doc([]))).toBe("");
  });
});

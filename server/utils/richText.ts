import { z } from "zod";

/**
 * The structured job description, and the only thing allowed into
 * `Job.descriptionRich`.
 *
 * Deliberately not HTML. A rich-text field that stores markup has to be
 * sanitised, and a sanitiser is a blocklist pretending to be an allowlist —
 * one missed attribute (`onerror`, a `javascript:` href, an `<svg>` payload)
 * and a recruiter can run script in every visitor's browser, on a page that
 * is public and edge-cached. So the recruiter's formatting is stored as a
 * fixed set of nodes instead, validated here against a closed schema and
 * rendered on the client as React elements. Nothing in this column is ever
 * handed to a browser as markup, which means there is no injection to
 * sanitise rather than a sanitiser to trust.
 *
 * The mirror of this schema lives in src/types/richText.ts, which the editor
 * and the renderer share. The two must stay in step; this one is the
 * authority, because it is the one a request cannot get past.
 */

/** Emphasis a run of text can carry. No colours, no fonts, no sizes. */
const markSchema = z.enum(["bold", "italic"]);

/**
 * Where a link may point.
 *
 * Three schemes, matched on the whole string. Anything else — `javascript:`,
 * `data:`, `vbscript:`, a scheme nobody has thought of yet — is refused
 * rather than stripped, because an offer with a link the recruiter cannot see
 * is a bug they will report, and one with a link that runs is not.
 *
 * Checked here as well as at render time. The renderer is what protects a
 * visitor; this is what stops the bad value being stored in the first place,
 * so an old row cannot become dangerous if the renderer is ever changed.
 */
const SAFE_HREF = /^(https?:\/\/|mailto:)[^\s<>"']+$/i;

/* Ceilings, so one offer cannot be a denial of service on every page that
 * lists it. Generous against a real job advert — the longest offers on the
 * platform are a few thousand characters — and far below what would hurt. */
const MAX_TEXT = 5_000;
const MAX_RUNS = 200;
const MAX_ITEMS = 100;
const MAX_BLOCKS = 200;
const MAX_TOTAL_TEXT = 20_000;

const inlineSchema = z.object({
  text: z.string().max(MAX_TEXT),
  marks: z.array(markSchema).max(2).optional(),
  href: z.string().max(2_000).regex(SAFE_HREF).optional(),
});

const runsSchema = z.array(inlineSchema).max(MAX_RUNS);

const blockSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("heading"),
    // Two levels only. The offer's title is the page's h1, so a description
    // that could emit one would put two first-level headings on the page.
    level: z.union([z.literal(2), z.literal(3)]),
    content: runsSchema,
  }),
  z.object({ type: z.literal("paragraph"), content: runsSchema }),
  z.object({
    type: z.literal("bulletList"),
    items: z.array(runsSchema).max(MAX_ITEMS),
  }),
  z.object({
    type: z.literal("orderedList"),
    items: z.array(runsSchema).max(MAX_ITEMS),
  }),
]);

export const richDocSchema = z.object({
  type: z.literal("doc"),
  version: z.literal(1),
  blocks: z.array(blockSchema).max(MAX_BLOCKS),
});

export type RichDoc = z.infer<typeof richDocSchema>;
export type RichBlock = z.infer<typeof blockSchema>;
export type RichInline = z.infer<typeof inlineSchema>;

/** Every run of text in the document, in reading order. */
const runsOf = (block: RichBlock): RichInline[][] =>
  block.type === "bulletList" || block.type === "orderedList"
    ? block.items
    : [block.content];

/**
 * The document as plain text.
 *
 * `Job.description` stays the plain-text rendition and remains the only
 * field the AI analysis, the search and the e-mails read. Deriving it here
 * rather than trusting whatever the browser sent alongside means the two can
 * never disagree — a recruiter cannot publish an advert that reads one way on
 * the page and another way to the matching engine.
 *
 * Bullets keep a "- " so a list still reads as a list once the structure is
 * gone, and headings get a blank line after them, which is what a CV parser
 * and a human both expect.
 */
export const richDocToPlainText = (doc: RichDoc): string => {
  const lines: string[] = [];

  for (const block of doc.blocks) {
    const text = (runs: RichInline[]) => runs.map((r) => r.text).join("");

    if (block.type === "heading") {
      lines.push(text(block.content), "");
    } else if (block.type === "paragraph") {
      lines.push(text(block.content));
    } else {
      const ordered = block.type === "orderedList";
      block.items.forEach((item, i) => {
        lines.push(`${ordered ? `${i + 1}. ` : "- "}${text(item)}`);
      });
      lines.push("");
    }
  }

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
};

export class RichTextError extends Error {}

/**
 * Validates one `descriptionRich` from a request.
 *
 * Returns the document and its plain-text rendition, or null when the field
 * was sent as null — which is how a recruiter goes back to a plain
 * description. Throws RichTextError when the value is present but malformed,
 * rather than silently dropping it: an offer that quietly loses its
 * formatting on save is worse than one that refuses to save.
 */
export const parseRichDescription = (
  value: unknown
): { doc: RichDoc; plainText: string } | null => {
  if (value === null || value === undefined) return null;

  const parsed = richDocSchema.safeParse(value);

  if (!parsed.success) {
    /* The first problem only. The whole zod report names internal paths
     * ("blocks.3.content.1.href") that mean nothing to a recruiter, and the
     * editor cannot produce most of them anyway — a failure here is either a
     * crafted request or a bug, and in both cases one sentence is the useful
     * amount. */
    const issue = parsed.error.issues[0];
    throw new RichTextError(
      `Mise en forme de la description invalide${issue?.path?.length ? ` (${issue.path.join(".")})` : ""}.`
    );
  }

  const doc = parsed.data;
  const plainText = richDocToPlainText(doc);

  if (plainText.length > MAX_TOTAL_TEXT) {
    throw new RichTextError(
      `La description ne peut pas dépasser ${MAX_TOTAL_TEXT} caractères.`
    );
  }

  return { doc, plainText };
};

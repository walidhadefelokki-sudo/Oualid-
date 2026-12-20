/**
 * The structured job description, as the editor and the renderer see it.
 *
 * The mirror of server/utils/richText.ts, which validates the same shape with
 * zod and is the authority — this copy exists because the server bundle and
 * the browser bundle do not share modules, not because the shapes may differ.
 * Change one and change the other.
 *
 * Not HTML, on purpose. See the note in the server copy: a format with a
 * closed set of nodes has no injection to sanitise, where stored markup has a
 * sanitiser to get right for ever. The renderer turns these nodes into React
 * elements and never touches dangerouslySetInnerHTML.
 */

export type RichMark = 'bold' | 'italic';

export interface RichInline {
  text: string;
  marks?: RichMark[];
  /** Absent for ordinary text. Only ever http(s) or mailto; see isSafeHref. */
  href?: string;
}

export type RichBlock =
  | { type: 'heading'; level: 2 | 3; content: RichInline[] }
  | { type: 'paragraph'; content: RichInline[] }
  | { type: 'bulletList'; items: RichInline[][] }
  | { type: 'orderedList'; items: RichInline[][] };

export interface RichDoc {
  type: 'doc';
  version: 1;
  blocks: RichBlock[];
}

/**
 * Where a link may point, checked again at render time.
 *
 * The server refuses anything else on the way in, so this should never fire.
 * It is here anyway because this is the function standing between a stored
 * string and an `href` a visitor can click: a row written before the server
 * check existed, or by some future path that forgets it, stops here rather
 * than at the browser.
 */
export const isSafeHref = (href: string): boolean =>
  /^(https?:\/\/|mailto:)[^\s<>"']+$/i.test(href);

const isRuns = (value: unknown): value is RichInline[] =>
  Array.isArray(value) &&
  value.every(
    (run) =>
      !!run &&
      typeof run === 'object' &&
      typeof (run as RichInline).text === 'string'
  );

/**
 * Whether an API value is a document this renderer understands.
 *
 * `descriptionRich` arrives as Json, which is to say as anything. A row from
 * a future version of the format, or a half-written one, renders from the
 * plain-text `description` instead of throwing in the middle of a public
 * page.
 */
export const isRichDoc = (value: unknown): value is RichDoc => {
  if (!value || typeof value !== 'object') return false;

  const doc = value as RichDoc;
  if (doc.type !== 'doc' || doc.version !== 1 || !Array.isArray(doc.blocks)) {
    return false;
  }

  return doc.blocks.every((block) => {
    if (!block || typeof block !== 'object') return false;
    switch (block.type) {
      case 'heading':
        return (block.level === 2 || block.level === 3) && isRuns(block.content);
      case 'paragraph':
        return isRuns(block.content);
      case 'bulletList':
      case 'orderedList':
        return Array.isArray(block.items) && block.items.every(isRuns);
      default:
        return false;
    }
  });
};

/** True when the document has no text in it at all. */
export const isRichDocEmpty = (doc: RichDoc): boolean =>
  richDocToPlainText(doc).trim().length === 0;

/**
 * The document as plain text.
 *
 * Used for the character count in the editor and the truncated preview on an
 * offer card. The server derives `Job.description` with the same rules, so
 * what the recruiter is counting is what gets stored.
 */
export const richDocToPlainText = (doc: RichDoc): string => {
  const lines: string[] = [];
  const text = (runs: RichInline[]) => runs.map((r) => r.text).join('');

  for (const block of doc.blocks) {
    if (block.type === 'heading') {
      lines.push(text(block.content), '');
    } else if (block.type === 'paragraph') {
      lines.push(text(block.content));
    } else {
      const ordered = block.type === 'orderedList';
      block.items.forEach((item, i) =>
        lines.push(`${ordered ? `${i + 1}. ` : '- '}${text(item)}`)
      );
      lines.push('');
    }
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
};

/**
 * A plain-text description as a document, so the editor can open one.
 *
 * Every offer published before this feature is plain text, and opening one
 * for editing must not mean retyping it. Blank-line-separated runs become
 * paragraphs; a line that already starts with a bullet or a dash is kept as
 * one, because that is how recruiters have been faking lists in the textarea
 * and throwing the marker away would read as the editor eating their
 * formatting.
 */
export const plainTextToRichDoc = (plain: string): RichDoc => {
  const blocks: RichBlock[] = [];
  let bullets: RichInline[][] = [];

  const flush = () => {
    if (bullets.length) {
      blocks.push({ type: 'bulletList', items: bullets });
      bullets = [];
    }
  };

  for (const rawLine of plain.replace(/\r\n/g, '\n').split('\n')) {
    const line = rawLine.trim();

    if (!line) {
      flush();
      continue;
    }

    const bullet = line.match(/^[-*•·]\s+(.*)$/);
    if (bullet) {
      bullets.push([{ text: bullet[1] }]);
      continue;
    }

    flush();
    blocks.push({ type: 'paragraph', content: [{ text: line }] });
  }

  flush();

  return { type: 'doc', version: 1, blocks };
};

/** An empty document, for a brand-new offer. */
export const emptyRichDoc = (): RichDoc => ({
  type: 'doc',
  version: 1,
  blocks: [{ type: 'paragraph', content: [] }],
});

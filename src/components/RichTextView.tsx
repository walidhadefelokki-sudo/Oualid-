import React from 'react';
import {
  isRichDoc,
  isSafeHref,
  type RichDoc,
  type RichInline,
} from '../types/richText';

/**
 * Renders a job description, formatted or plain.
 *
 * Every node becomes a React element. There is no dangerouslySetInnerHTML
 * here and there must never be one: the whole point of storing a structured
 * document instead of markup is that a recruiter's description reaches a
 * visitor as data that React escapes, not as HTML a sanitiser had to vet.
 *
 * Takes both fields rather than one, because an offer has either shape. Every
 * advert published before the editor existed has `rich` null and renders from
 * `plain` exactly as it did before — which is what "existing descriptions
 * remain intact" has to mean in practice.
 */

interface RichTextViewProps {
  /** Job.descriptionRich. Anything at all: it arrives as Json. */
  rich?: unknown;
  /** Job.description, the plain-text rendition. The fallback. */
  plain?: string | null;
  isRTL?: boolean;
  className?: string;
}

/**
 * One run of text.
 *
 * Marks nest rather than combine into a class, so bold-and-italic is
 * `<strong><em>`, which is what a screen reader and a copy-paste into Word
 * both expect.
 */
const Runs: React.FC<{ runs: RichInline[] }> = ({ runs }) => (
  <>
    {runs.map((run, i) => {
      let node: React.ReactNode = run.text;

      if (run.marks?.includes('italic')) node = <em>{node}</em>;
      if (run.marks?.includes('bold')) node = <strong>{node}</strong>;

      /* A link only when the target is one we would follow. An unsafe href
         is dropped to text rather than hidden: the words the recruiter wrote
         still read, they simply do not click. */
      if (run.href && isSafeHref(run.href)) {
        node = (
          <a
            href={run.href}
            target="_blank"
            // noreferrer as well as noopener: the offer page is public, and
            // the destination has no business reading where its traffic came
            // from, nor any handle on this window.
            rel="noopener noreferrer nofollow"
            className="underline decoration-[#F68D58] decoration-2 underline-offset-2 hover:text-[#F68D58] transition-colors"
          >
            {node}
          </a>
        );
      }

      return <React.Fragment key={i}>{node}</React.Fragment>;
    })}
  </>
);

const Doc: React.FC<{ doc: RichDoc; isRTL?: boolean }> = ({ doc, isRTL }) => (
  <>
    {doc.blocks.map((block, i) => {
      switch (block.type) {
        case 'heading': {
          /* h2 and h3 only. The offer's own title is the page's h1, so a
             description that could emit one would give the page two. */
          const Tag = block.level === 2 ? 'h2' : 'h3';
          return (
            <Tag
              key={i}
              className={
                block.level === 2
                  ? 'text-lg font-black tracking-tight text-[#173E7D] mt-6 first:mt-0 mb-2'
                  : 'text-sm font-black uppercase tracking-widest text-[#173E7D]/70 mt-5 first:mt-0 mb-1.5'
              }
            >
              <Runs runs={block.content} />
            </Tag>
          );
        }

        case 'paragraph':
          /* An empty paragraph is the recruiter's blank line. Rendered as a
             spacer rather than dropped, because the gaps they left between
             sections are part of what they wrote. */
          return block.content.length === 0 ? (
            <div key={i} className="h-3" aria-hidden="true" />
          ) : (
            <p key={i} className="mb-3 last:mb-0">
              <Runs runs={block.content} />
            </p>
          );

        case 'bulletList':
        case 'orderedList': {
          const Tag = block.type === 'orderedList' ? 'ol' : 'ul';
          return (
            <Tag
              key={i}
              className={`mb-4 last:mb-0 space-y-1.5 ${
                block.type === 'orderedList' ? 'list-decimal' : 'list-disc'
              } ${isRTL ? 'mr-5' : 'ml-5'}`}
            >
              {block.items.map((item, j) => (
                <li key={j} className="marker:text-[#F68D58]">
                  <Runs runs={item} />
                </li>
              ))}
            </Tag>
          );
        }

        default:
          return null;
      }
    })}
  </>
);

const RichTextView: React.FC<RichTextViewProps> = ({
  rich,
  plain,
  isRTL,
  className = '',
}) => {
  const base = `leading-relaxed ${isRTL ? 'text-right' : ''} ${className}`.trim();

  if (isRichDoc(rich)) {
    /* dir="auto" rather than following the interface language. A recruiter
       can write an Arabic advert while reading the French dashboard, and vice
       versa; taking the direction from the text itself gets both right, where
       taking it from the site language gets one of them backwards. */
    return (
      <div dir="auto" className={base}>
        <Doc doc={rich} isRTL={isRTL} />
      </div>
    );
  }

  if (!plain) return null;

  // whitespace-pre-line: the line breaks a recruiter typed into the old
  // textarea are all the structure a legacy description has, and collapsing
  // them turns a list into one long sentence.
  return (
    <div dir="auto" className={`${base} whitespace-pre-line`}>
      {plain}
    </div>
  );
};

export default RichTextView;

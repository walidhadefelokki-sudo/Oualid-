import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bold, Italic, Heading2, Heading3, List, ListOrdered,
  Link2, Link2Off, Pilcrow, LayoutTemplate,
} from 'lucide-react';
import {
  isSafeHref,
  richDocToPlainText,
  type RichBlock,
  type RichDoc,
  type RichInline,
  type RichMark,
} from '../../types/richText';

const NAVY = '#173E7D';

/**
 * The job description editor.
 *
 * Written here rather than pulled in, and that is a deliberate trade. The
 * alternatives (TipTap, Quill, Slate) are better editors; they also bring a
 * dependency tree into a production app for one field, and every one of them
 * speaks HTML, which would put a sanitiser back on the critical path. What
 * this field needs is six formats and a guarantee that nothing else can ever
 * be stored — so it serialises the editing surface into the closed document
 * shape in src/types/richText.ts and the markup never leaves the browser.
 *
 * execCommand is deprecated and no browser has any plan to remove it; it is
 * the only API that edits a contentEditable selection without reimplementing
 * selection handling. The serialiser is what matters, and it does not care
 * how the DOM got that way: anything execCommand produces that is not in the
 * schema is simply dropped on the way out.
 */

interface RichTextEditorProps {
  value: RichDoc;
  onChange: (doc: RichDoc) => void;
  isRTL?: boolean;
  disabled?: boolean;
  placeholder?: string;
  /** Localiser, in the dashboard's own (en, fr, ar) shape. */
  lt: (en: string, fr: string, ar: string) => string;
}

/* -------------------------------------------------------------------------- */
/*                            DOM  ->  document                               */
/* -------------------------------------------------------------------------- */

/**
 * The marks and link that apply to a text node, read from its ancestors.
 *
 * Walks up to the editor root rather than looking at the node's parent, since
 * execCommand nests freely — `<strong><em><a>text</a></em></strong>` is one
 * run with two marks and an href, however deep it sits.
 */
const contextOf = (node: Node, root: Node): { marks: RichMark[]; href?: string } => {
  const marks = new Set<RichMark>();
  let href: string | undefined;

  for (let el = node.parentElement; el && el !== root; el = el.parentElement) {
    const tag = el.tagName;
    if (tag === 'STRONG' || tag === 'B') marks.add('bold');
    if (tag === 'EM' || tag === 'I') marks.add('italic');
    if (tag === 'A' && !href) {
      const candidate = el.getAttribute('href') ?? '';
      // Checked here, not only on the server: a pasted link can be anything,
      // and one that would not render is better dropped at the moment it is
      // typed than silently lost on save.
      if (isSafeHref(candidate)) href = candidate;
    }
  }

  return { marks: [...marks], href };
};

/** Collapses the text nodes under one block element into runs. */
const runsFrom = (container: Node, root: Node): RichInline[] => {
  const runs: RichInline[] = [];
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    // A non-breaking space is what a browser leaves behind in an emptied
    // line; it is not something the recruiter typed.
    const text = (node.nodeValue ?? '').replace(/ /g, ' ');
    if (!text) continue;

    const { marks, href } = contextOf(node, root);
    const previous = runs[runs.length - 1];

    /* Merged with the run before it when the formatting matches. The browser
       splits text nodes for its own reasons — typing in the middle of a word
       is enough — and without this a paragraph becomes forty runs of one
       character, which is the same document stored forty times over. */
    const sameAs =
      previous &&
      previous.href === href &&
      (previous.marks ?? []).join() === marks.join();

    if (sameAs) previous.text += text;
    else runs.push({ text, ...(marks.length ? { marks } : {}), ...(href ? { href } : {}) });
  }

  return runs;
};

const listItems = (list: Element, root: Node): RichInline[][] =>
  [...list.children]
    .filter((child) => child.tagName === 'LI')
    .map((li) => runsFrom(li, root))
    // An empty bullet is a line the recruiter started and abandoned.
    .filter((runs) => runs.some((r) => r.text.trim()));

/** Tags that are a block in their own right wherever they are found. */
const BLOCK_TAGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'P', 'DIV', 'BLOCKQUOTE', 'PRE']);

/**
 * The editing surface as a document.
 *
 * Everything the schema does not name is discarded: a pasted table, a span
 * carrying inline styles, an image dragged in from another tab. The text
 * inside survives as a paragraph, which is the behaviour that loses the least
 * while still guaranteeing the stored shape.
 *
 * Descends rather than reading the top level only, because execCommand nests.
 * Pressing the bullet-list button at the end of a paragraph produces
 * `<p><ul><li>…</li></ul></p>` in Chrome — a list inside a paragraph, which is
 * not even valid HTML. Read flat, that `<p>` collapsed into one run of text
 * and the two bullets came out as a single line with the words run together.
 * Found by typing into the real editor and reading back what it serialised;
 * it typechecked perfectly.
 */
const serialize = (root: HTMLElement): RichDoc => {
  const blocks: RichBlock[] = [];

  const pushParagraph = (runs: RichInline[]) => {
    // Trailing whitespace-only runs are the browser's, not the author's.
    if (runs.length === 1 && !runs[0].text.trim()) {
      blocks.push({ type: 'paragraph', content: [] });
      return;
    }
    blocks.push({ type: 'paragraph', content: runs });
  };

  const collect = (container: Node, depth: number) => {
    for (const child of [...container.childNodes]) {
      if (child.nodeType === Node.TEXT_NODE) {
        // A bare text node: typed before the browser wrapped anything, or
        // left over from a paste.
        const runs = runsFrom(child, root);
        if (runs.some((r) => r.text.trim())) pushParagraph(runs);
        continue;
      }

      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as Element;

      switch (el.tagName) {
        case 'H1':
        case 'H2':
          blocks.push({ type: 'heading', level: 2, content: runsFrom(el, root) });
          break;
        case 'H3':
        case 'H4':
        case 'H5':
        case 'H6':
          blocks.push({ type: 'heading', level: 3, content: runsFrom(el, root) });
          break;
        case 'UL': {
          const items = listItems(el, root);
          if (items.length) blocks.push({ type: 'bulletList', items });
          break;
        }
        case 'OL': {
          const items = listItems(el, root);
          if (items.length) blocks.push({ type: 'orderedList', items });
          break;
        }
        case 'BR':
          blocks.push({ type: 'paragraph', content: [] });
          break;
        default: {
          /* A wrapper holding blocks is not itself a paragraph.
           *
           * Depth is capped so a deeply nested paste cannot turn one
           * keystroke into an unbounded walk; past it the text is taken flat,
           * which loses the structure and keeps the words. */
          const holdsBlocks =
            depth < 6 &&
            [...el.children].some((grandchild) => BLOCK_TAGS.has(grandchild.tagName));

          if (holdsBlocks) collect(el, depth + 1);
          else pushParagraph(runsFrom(el, root));
        }
      }
    }
  };

  collect(root, 0);

  // Never hand back a document with nothing in it at all; an empty paragraph
  // is what an empty editor is.
  if (!blocks.length) blocks.push({ type: 'paragraph', content: [] });

  return { type: 'doc', version: 1, blocks };
};

/* -------------------------------------------------------------------------- */
/*                            document  ->  DOM                               */
/* -------------------------------------------------------------------------- */

/**
 * Builds the editing surface from a document, element by element.
 *
 * createElement and textContent throughout, never an HTML string. Assembling
 * markup from the stored text — even our own validated text — would mean one
 * forgotten escape away from the injection this whole format exists to avoid,
 * and there is no reason to go near it.
 */
const toDom = (doc: RichDoc, root: HTMLElement) => {
  root.replaceChildren();

  const runsInto = (parent: HTMLElement, runs: RichInline[]) => {
    if (!runs.length) {
      // A <br> keeps an empty line selectable; without one the browser
      // collapses the element and the caret cannot be put in it.
      parent.appendChild(document.createElement('br'));
      return;
    }

    for (const run of runs) {
      let node: Node = document.createTextNode(run.text);

      if (run.marks?.includes('italic')) {
        const em = document.createElement('em');
        em.appendChild(node);
        node = em;
      }
      if (run.marks?.includes('bold')) {
        const strong = document.createElement('strong');
        strong.appendChild(node);
        node = strong;
      }
      if (run.href && isSafeHref(run.href)) {
        const a = document.createElement('a');
        a.setAttribute('href', run.href);
        a.appendChild(node);
        node = a;
      }

      parent.appendChild(node);
    }
  };

  for (const block of doc.blocks) {
    if (block.type === 'heading') {
      const h = document.createElement(block.level === 2 ? 'h2' : 'h3');
      runsInto(h, block.content);
      root.appendChild(h);
    } else if (block.type === 'paragraph') {
      const p = document.createElement('p');
      runsInto(p, block.content);
      root.appendChild(p);
    } else {
      const list = document.createElement(block.type === 'orderedList' ? 'ol' : 'ul');
      for (const item of block.items) {
        const li = document.createElement('li');
        runsInto(li, item);
        list.appendChild(li);
      }
      root.appendChild(list);
    }
  }

  if (!root.childNodes.length) root.appendChild(document.createElement('p'));
};

/* -------------------------------------------------------------------------- */
/*                                  Editor                                    */
/* -------------------------------------------------------------------------- */

const ToolbarButton: React.FC<{
  onClick: () => void;
  title: string;
  active?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}> = ({ onClick, title, active, disabled, children }) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    aria-pressed={active}
    disabled={disabled}
    /* onMouseDown, not onClick: a click moves focus out of the editable area
       first, and the selection the command is meant to act on is gone by the
       time the handler runs. */
    onMouseDown={(e) => {
      e.preventDefault();
      if (!disabled) onClick();
    }}
    className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all shrink-0 disabled:opacity-40 disabled:cursor-not-allowed ${
      active ? 'bg-[#173E7D] text-white shadow-sm' : 'text-gray-500 hover:bg-white hover:text-[#173E7D]'
    }`}
  >
    {children}
  </button>
);

const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value, onChange, isRTL, disabled, placeholder, lt,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  /* What we last sent up. The parent echoes `value` straight back, and
     rewriting the DOM from it would move the caret to the start on every
     keystroke — so the DOM is only rebuilt when the incoming document is one
     this editor did not produce. */
  const emitted = useRef<string>('');
  const [marks, setMarks] = useState({ bold: false, italic: false });
  const [showTemplate, setShowTemplate] = useState(false);

  const plainLength = useMemo(() => richDocToPlainText(value).length, [value]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const incoming = JSON.stringify(value);
    if (incoming === emitted.current) return;

    emitted.current = incoming;
    toDom(value, el);
  }, [value]);

  const emit = useCallback(() => {
    const el = ref.current;
    if (!el) return;

    const doc = serialize(el);
    emitted.current = JSON.stringify(doc);
    onChange(doc);
  }, [onChange]);

  /** Reads which marks the caret currently sits in, to light the toolbar. */
  const syncMarks = useCallback(() => {
    if (disabled) return;
    try {
      setMarks({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
      });
    } catch {
      // queryCommandState throws in some browsers when there is no selection
      // inside an editable host. Nothing to light up in that case.
    }
  }, [disabled]);

  const exec = useCallback(
    (command: string, argument?: string) => {
      const el = ref.current;
      if (!el || disabled) return;

      el.focus();
      document.execCommand(command, false, argument);
      emit();
      syncMarks();
    },
    [disabled, emit, syncMarks]
  );

  /**
   * Turns the selection into a link.
   *
   * The scheme is filled in when the recruiter omits it, because "www.x.dz"
   * is what people type and refusing it would read as the button being
   * broken. Anything that still is not a safe target is refused out loud
   * rather than inserted dead.
   */
  const addLink = useCallback(() => {
    const raw = window.prompt(
      lt('Link address', 'Adresse du lien', 'عنوان الرابط'),
      'https://'
    );
    if (raw === null) return;

    const trimmed = raw.trim();
    if (!trimmed || trimmed === 'https://') return;

    const href = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;

    if (!isSafeHref(href)) {
      window.alert(
        lt(
          'Only web addresses and e-mail links are allowed.',
          'Seuls les liens web et e-mail sont autorisés.',
          'يُسمح بروابط الويب والبريد الإلكتروني فقط.'
        )
      );
      return;
    }

    exec('createLink', href);
  }, [exec, lt]);

  /**
   * Drops the suggested section headings in, as a starting point.
   *
   * The six the brief names. Appended to whatever is already there rather
   * than replacing it, so a recruiter who has started writing does not lose
   * it — and each heading is followed by an empty paragraph, which is where
   * they will type.
   */
  const insertTemplate = useCallback(() => {
    const sections = [
      lt("About the company", "Présentation de l'entreprise", 'عن الشركة'),
      lt('Main responsibilities', 'Missions principales', 'المهام الرئيسية'),
      lt('Who we are looking for', 'Profil recherché', 'المؤهلات المطلوبة'),
      lt('Required skills', 'Compétences requises', 'الكفاءات المطلوبة'),
      lt('Working conditions', 'Conditions de travail', 'ظروف العمل'),
      lt('Benefits', 'Avantages', 'المزايا'),
    ];

    const existing = value.blocks.filter(
      (b) => !(b.type === 'paragraph' && b.content.length === 0)
    );

    const blocks: RichBlock[] = [...existing];
    for (const title of sections) {
      blocks.push({ type: 'heading', level: 2, content: [{ text: title }] });
      blocks.push({ type: 'paragraph', content: [] });
    }

    // Straight through onChange rather than into the DOM: the effect above
    // rebuilds the surface, because this document did not come from the DOM.
    emitted.current = '';
    onChange({ type: 'doc', version: 1, blocks });
    setShowTemplate(false);
  }, [lt, onChange, value.blocks]);

  const toolbar = [
    { key: 'h2', title: lt('Heading', 'Titre de section', 'عنوان'), icon: <Heading2 size={16} />, run: () => exec('formatBlock', '<h2>') },
    { key: 'h3', title: lt('Subheading', 'Sous-titre', 'عنوان فرعي'), icon: <Heading3 size={16} />, run: () => exec('formatBlock', '<h3>') },
    { key: 'p', title: lt('Paragraph', 'Paragraphe', 'فقرة'), icon: <Pilcrow size={16} />, run: () => exec('formatBlock', '<p>') },
    { key: 'bold', title: lt('Bold', 'Gras', 'عريض'), icon: <Bold size={16} />, run: () => exec('bold'), active: marks.bold },
    { key: 'italic', title: lt('Italic', 'Italique', 'مائل'), icon: <Italic size={16} />, run: () => exec('italic'), active: marks.italic },
    { key: 'ul', title: lt('Bulleted list', 'Liste à puces', 'قائمة نقطية'), icon: <List size={16} />, run: () => exec('insertUnorderedList') },
    { key: 'ol', title: lt('Numbered list', 'Liste numérotée', 'قائمة مرقمة'), icon: <ListOrdered size={16} />, run: () => exec('insertOrderedList') },
    { key: 'link', title: lt('Add a link', 'Ajouter un lien', 'إضافة رابط'), icon: <Link2 size={16} />, run: addLink },
    { key: 'unlink', title: lt('Remove link', 'Retirer le lien', 'إزالة الرابط'), icon: <Link2Off size={16} />, run: () => exec('unlink') },
  ];

  return (
    <div className={`rounded-2xl border border-gray-100 bg-gray-50/50 overflow-hidden focus-within:border-[#173E7D] transition-colors ${disabled ? 'opacity-60' : ''}`}>
      <div className={`flex flex-wrap items-center gap-1 px-2 py-2 border-b border-gray-100 bg-gray-100/60 ${isRTL ? 'flex-row-reverse' : ''}`}>
        {toolbar.map((item) => (
          <ToolbarButton key={item.key} title={item.title} onClick={item.run} active={item.active} disabled={disabled}>
            {item.icon}
          </ToolbarButton>
        ))}

        <span className="w-px h-6 bg-gray-200 mx-1 shrink-0" aria-hidden="true" />

        <ToolbarButton
          title={lt('Insert the suggested sections', 'Insérer les sections suggérées', 'إدراج الأقسام المقترحة')}
          onClick={() => setShowTemplate((v) => !v)}
          active={showTemplate}
          disabled={disabled}
        >
          <LayoutTemplate size={16} />
        </ToolbarButton>

        <span className={`text-[10px] font-black uppercase tracking-widest text-gray-400 ${isRTL ? 'mr-auto' : 'ml-auto'} px-2`}>
          {plainLength}
        </span>
      </div>

      {showTemplate && (
        <div className={`px-4 py-3 bg-[#F5F8FF] border-b border-gray-100 flex flex-wrap items-center gap-3 ${isRTL ? 'text-right' : ''}`}>
          <p className="text-xs text-gray-600 flex-1 min-w-[12rem]">
            {lt(
              'Adds the six suggested section headings below what you have written.',
              'Ajoute les six sections suggérées à la suite de ce que vous avez écrit.',
              'يضيف الأقسام الستة المقترحة بعد ما كتبته.'
            )}
          </p>
          <button
            type="button"
            onMouseDown={(e) => { e.preventDefault(); insertTemplate(); }}
            className="px-4 py-2 rounded-xl text-white text-[10px] font-black uppercase tracking-widest shrink-0"
            style={{ background: NAVY }}
          >
            {lt('Insert', 'Insérer', 'إدراج')}
          </button>
        </div>
      )}

      <div
        ref={ref}
        contentEditable={!disabled}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={lt('Job description', 'Description du poste', 'وصف المنصب')}
        // dir="auto" per the text, not the interface: a recruiter reading the
        // French dashboard can be writing an Arabic advert, and the direction
        // belongs to what they type.
        dir="auto"
        data-placeholder={placeholder ?? ''}
        /* The surface cannot say whether it is empty — the browser keeps a
           <p><br></p> in it either way — so the document answers that, and the
           stylesheet only has to draw the hint. */
        data-empty={plainLength === 0 ? 'true' : 'false'}
        onInput={emit}
        onBlur={emit}
        onKeyUp={syncMarks}
        onMouseUp={syncMarks}
        /* Pasted markup is stripped to its text and reinserted. Letting the
           browser paste its HTML would work — the serialiser drops whatever
           the schema does not name — but it leaves styled debris in the
           surface that the recruiter can see and cannot remove. */
        onPaste={(e) => {
          e.preventDefault();
          const text = e.clipboardData.getData('text/plain');
          document.execCommand('insertText', false, text);
          emit();
        }}
        className="rich-editor min-h-[14rem] max-h-[32rem] overflow-y-auto px-6 py-4 text-sm text-gray-700 leading-relaxed outline-none"
      />
    </div>
  );
};

export default RichTextEditor;

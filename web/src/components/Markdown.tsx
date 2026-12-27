import type { ReactNode } from 'react';

/**
 * Lightweight, XSS-safe Markdown renderer (no innerHTML; everything becomes
 * React text nodes). Supports headings, bold/italic/underline/strikethrough,
 * links (http/https only), lists, blockquotes, hr, paragraphs and line breaks.
 * Enough for announcement bodies written with Discord-style Markdown.
 */

let keySeq = 0;
function nextKey(): number {
  keySeq += 1;
  return keySeq;
}

/** Render inline Markdown: **bold**, __underline__, *italic*, _italic_, ~~strike~~, [text](url), `code`. */
function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  // Order matters: bold/underline before italic so ** isn't eaten as two *.
  const pattern =
    /(\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|`[^`]+`|\[[^\]]+\]\([^)\s]+\)|\*[^*\n]+\*|_[^_\n]+_)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];
    if (token.startsWith('**')) {
      nodes.push(<strong key={nextKey()}>{renderInline(token.slice(2, -2))}</strong>);
    } else if (token.startsWith('__')) {
      nodes.push(<u key={nextKey()}>{renderInline(token.slice(2, -2))}</u>);
    } else if (token.startsWith('~~')) {
      nodes.push(<s key={nextKey()}>{renderInline(token.slice(2, -2))}</s>);
    } else if (token.startsWith('`')) {
      nodes.push(
        <code key={nextKey()} className="rounded bg-bg px-1 py-0.5 font-mono text-[0.9em]">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token);
      const href = linkMatch?.[2] ?? '';
      if (linkMatch && /^https?:\/\//i.test(href)) {
        nodes.push(
          <a
            key={nextKey()}
            href={href}
            target="_blank"
            rel="noreferrer noopener"
            className="text-neon underline underline-offset-2 hover:opacity-80"
          >
            {renderInline(linkMatch[1])}
          </a>,
        );
      } else {
        nodes.push(token);
      }
    } else {
      nodes.push(<em key={nextKey()}>{renderInline(token.slice(1, -1))}</em>);
    }
    last = match.index + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

const HEADING_CLASSES: Record<number, string> = {
  1: 'font-heading text-3xl font-black leading-snug',
  2: 'font-heading text-2xl font-black leading-snug',
  3: 'font-heading text-xl font-bold leading-snug',
  4: 'font-heading text-lg font-bold leading-snug',
  5: 'font-heading text-base font-bold leading-snug',
  6: 'font-heading text-sm font-bold leading-snug',
};

export function Markdown({ text, className }: { text: string; className?: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let listItems: string[] | null = null;
  let listOrdered = false;

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    const content: ReactNode[] = [];
    paragraph.forEach((line, i) => {
      if (i > 0) content.push(<br key={nextKey()} />);
      content.push(...renderInline(line));
    });
    blocks.push(
      <p key={nextKey()} className="leading-relaxed">
        {content}
      </p>,
    );
    paragraph = [];
  };

  const flushList = () => {
    if (!listItems || listItems.length === 0) {
      listItems = null;
      return;
    }
    const items = listItems.map((item) => (
      <li key={nextKey()} className="leading-relaxed">
        {renderInline(item)}
      </li>
    ));
    blocks.push(
      listOrdered ? (
        <ol key={nextKey()} className="list-decimal space-y-1 pl-6">
          {items}
        </ol>
      ) : (
        <ul key={nextKey()} className="list-disc space-y-1 pl-6">
          {items}
        </ul>
      ),
    );
    listItems = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const heading = /^(#{1,6})\s+(.*)$/.exec(line.trim());
    const unordered = /^[-*+]\s+(.*)$/.exec(line.trim());
    const ordered = /^\d+[.)]\s+(.*)$/.exec(line.trim());
    const quote = /^>\s?(.*)$/.exec(line.trim());

    if (line.trim() === '') {
      flushParagraph();
      flushList();
    } else if (heading) {
      flushParagraph();
      flushList();
      const level = heading[1].length;
      const Tag = `h${level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      blocks.push(
        <Tag key={nextKey()} className={HEADING_CLASSES[level]}>
          {renderInline(heading[2].trim())}
        </Tag>,
      );
    } else if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      flushParagraph();
      flushList();
      blocks.push(<hr key={nextKey()} className="border-line" />);
    } else if (unordered || ordered) {
      flushParagraph();
      const isOrdered = Boolean(ordered);
      if (listItems && listOrdered !== isOrdered) flushList();
      listOrdered = isOrdered;
      listItems = listItems ?? [];
      listItems.push((unordered ?? ordered)![1]);
    } else if (quote) {
      flushParagraph();
      flushList();
      blocks.push(
        <blockquote key={nextKey()} className="border-l-2 border-neon/50 pl-4 text-muted">
          {renderInline(quote[1])}
        </blockquote>,
      );
    } else {
      flushList();
      paragraph.push(line.trim());
    }
  }
  flushParagraph();
  flushList();

  return <div className={`flex flex-col gap-3 ${className ?? ''}`}>{blocks}</div>;
}

/** Plain-text version for card previews: Markdown symbols removed. */
export function stripMarkdown(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) =>
      line
        .trim()
        .replace(/^#{1,6}\s+/, '')
        .replace(/^>\s?/, '')
        .replace(/^[-*+]\s+/, '')
        .replace(/^\d+[.)]\s+/, ''),
    )
    .join('\n')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/_([^_\n]+)_/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

import { Fragment, type ReactNode } from 'react';
import { normalizeAiArrowNotation } from './lib/ai-markdown.mjs';

type MarkdownBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'unordered-list' | 'ordered-list'; items: string[] }
  | { type: 'quote'; text: string }
  | { type: 'code'; text: string; language: string }
  | { type: 'table'; header: string[]; rows: string[][] }
  | { type: 'rule' };

function cellsFromTableRow(line: string): string[] {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell.trim());
}

function isTableDivider(line: string): boolean {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}

function isBlockStart(line: string): boolean {
  return /^(#{1,4}\s|\x60\x60\x60|>\s?|[-*+]\s+|\d+\.\s+|---+\s*$)/.test(line);
}

function parseBlocks(markdown: string): MarkdownBlock[] {
  const lines = String(markdown || '').replace(/\r\n?/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) { index += 1; continue; }

    const fence = line.match(/^\x60\x60\x60\s*([\w-]*)\s*$/);
    if (fence) {
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !/^\x60\x60\x60\s*$/.test(lines[index])) {
        code.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push({ type: 'code', text: code.join('\n'), language: fence[1] });
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2].trim() });
      index += 1;
      continue;
    }

    if (/^\s*(---+|___+|\*\*\*+)\s*$/.test(line)) {
      blocks.push({ type: 'rule' });
      index += 1;
      continue;
    }

    if (index + 1 < lines.length && line.includes('|') && isTableDivider(lines[index + 1])) {
      const header = cellsFromTableRow(line);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && lines[index].trim() && lines[index].includes('|')) {
        rows.push(cellsFromTableRow(lines[index]));
        index += 1;
      }
      blocks.push({ type: 'table', header, rows });
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^>\s?/.test(lines[index])) {
        quote.push(lines[index].replace(/^>\s?/, ''));
        index += 1;
      }
      blocks.push({ type: 'quote', text: quote.join(' ') });
      continue;
    }

    const listMatch = line.match(/^\s*(?:([-*+])|(\d+)\.)\s+(.+)$/);
    if (listMatch) {
      const ordered = Boolean(listMatch[2]);
      const items: string[] = [];
      while (index < lines.length) {
        const item = lines[index].match(/^\s*(?:([-*+])|(\d+)\.)\s+(.+)$/);
        if (!item || Boolean(item[2]) !== ordered) break;
        items.push(item[3].trim());
        index += 1;
      }
      blocks.push({ type: ordered ? 'ordered-list' : 'unordered-list', items });
      continue;
    }

    const paragraph: string[] = [line.trim()];
    index += 1;
    while (index < lines.length && lines[index].trim() && !isBlockStart(lines[index]) &&
      !(index + 1 < lines.length && lines[index].includes('|') && isTableDivider(lines[index + 1]))) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    blocks.push({ type: 'paragraph', text: paragraph.join(' ') });
  }

  return blocks;
}

function safeExternalHref(value: string): string | null {
  try {
    const url = new URL(value);
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !url.hostname || url.username || url.password) {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

function renderInline(text: string, prefix: string): ReactNode[] {
  const tokenPattern = /(\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|\x60[^\x60]+\x60|\*[^*\n]+\*|_[^_\n]+_|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
  const parts = text.split(tokenPattern);
  return parts.filter(part => part !== '').map((part, index) => {
    const key = prefix + '-' + index;
    if ((part.startsWith('**') && part.endsWith('**')) || (part.startsWith('__') && part.endsWith('__'))) {
      return <strong key={key}>{normalizeAiArrowNotation(part.slice(2, -2))}</strong>;
    }
    if (part.startsWith('~~') && part.endsWith('~~')) {
      return <del key={key}>{part.slice(2, -2)}</del>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={key}>{part.slice(1, -1)}</code>;
    }
    if ((part.startsWith('*') && part.endsWith('*')) || (part.startsWith('_') && part.endsWith('_'))) {
      return <em key={key}>{normalizeAiArrowNotation(part.slice(1, -1))}</em>;
    }
    const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
    if (link) {
      const href = safeExternalHref(link[2]);
      if (href) return <a key={key} href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{link[1]}</a>;
    }
    return <Fragment key={key}>{normalizeAiArrowNotation(part)}</Fragment>;
  });
}

/**
 * Renders the limited Markdown commonly returned by the AI guide.
 * Raw HTML is deliberately treated as text; no HTML injection is performed.
 */
export default function AiMarkdown({ content }: { content: string }) {
  const blocks = parseBlocks(content);
  return <>{blocks.map((block, index) => {
    const key = 'block-' + index;
    if (block.type === 'heading') {
      const children = renderInline(block.text, key);
      if (block.level === 1) return <h2 key={key}>{children}</h2>;
      if (block.level === 2) return <h3 key={key}>{children}</h3>;
      return <h4 key={key}>{children}</h4>;
    }
    if (block.type === 'paragraph') return <p key={key}>{renderInline(block.text, key)}</p>;
    if (block.type === 'unordered-list') return <ul key={key}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item, key + '-item-' + itemIndex)}</li>)}</ul>;
    if (block.type === 'ordered-list') return <ol key={key}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item, key + '-item-' + itemIndex)}</li>)}</ol>;
    if (block.type === 'quote') return <blockquote key={key}>{renderInline(block.text, key)}</blockquote>;
    if (block.type === 'code') return <pre key={key}><code>{block.text}</code></pre>;
    if (block.type === 'table') return <div className="ai-markdown-table" key={key}><table><thead><tr>{block.header.map((cell, cellIndex) => <th key={cellIndex}>{renderInline(cell, key + '-head-' + cellIndex)}</th>)}</tr></thead><tbody>{block.rows.map((row, rowIndex) => <tr key={rowIndex}>{block.header.map((_, cellIndex) => <td key={cellIndex}>{renderInline(row[cellIndex] || '', key + '-row-' + rowIndex + '-' + cellIndex)}</td>)}</tr>)}</tbody></table></div>;
    return <hr key={key} />;
  })}</>;
}

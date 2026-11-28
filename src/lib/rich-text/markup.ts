/**
 * Restricted Inline Markup Engine for Quillfolio Rich Text Fields
 *
 * Format (Export Version 5):
 * - Blocks (newline-separated):
 *   - Alignment prefix (optional, omitted for 'left'): `{center} `, `{right} `, `{justify} `
 *   - List prefix (optional): `- ` (bulleted list), `1. ` (numbered list; any `\d+\. ` on parse)
 * - Inline marks (inside block text, non-nesting or cleanly combinable):
 *   - Bold: `**text**`
 *   - Italic: `*text*`
 *   - Underline: `__text__`
 *   - Link: `[label](url)` where `url` must use `https:`, `http:`, `mailto:`, or `tel:`
 * - Escaping:
 *   - Backslash `\` escapes `\`, `*`, `_`, `[`, `]`, `(`, `)`, `{`, `}`
 */

export type RichTextAlign = 'left' | 'center' | 'right' | 'justify';
export type RichTextBlockType = 'paragraph' | 'bullet' | 'numbered';

export const RICH_FONT_FAMILIES = ['Noto Sans', 'Noto Serif', 'Lora', 'Source Sans 3'] as const;
export type RichFontFamily = (typeof RICH_FONT_FAMILIES)[number];

export const RICH_FONT_SIZES = [8, 9, 10, 11, 12, 13, 14] as const;
export const MIN_RICH_FONT_SIZE = 8;
export const MAX_RICH_FONT_SIZE = 14;

export const RICH_COLOR_SWATCHES = {
  ink: { id: 'ink', label: 'Ink', hex: '#24221F' },
  muted: { id: 'muted', label: 'Muted', hex: '#706A63' },
  accent: { id: 'accent', label: 'Accent', hex: '#9E4857' },
  slate: { id: 'slate', label: 'Slate', hex: '#243A66' },
  forest: { id: 'forest', label: 'Forest', hex: '#235347' },
  burgundy: { id: 'burgundy', label: 'Burgundy', hex: '#800021' },
} as const;

export type RichColorSwatchId = keyof typeof RICH_COLOR_SWATCHES;

export function isRichFontFamily(val: string): val is RichFontFamily {
  return (RICH_FONT_FAMILIES as readonly string[]).includes(val);
}

export function isRichColorSwatchId(val: string): val is RichColorSwatchId {
  return Object.prototype.hasOwnProperty.call(RICH_COLOR_SWATCHES, val);
}

export function isValidRichFontSize(val: number): boolean {
  return Number.isFinite(val) && val >= MIN_RICH_FONT_SIZE && val <= MAX_RICH_FONT_SIZE;
}

export interface RichTextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  link?: string;
  fontFamily?: RichFontFamily;
  fontSize?: number;
  color?: RichColorSwatchId;
}

export interface RichTextBlock {
  type: RichTextBlockType;
  align: RichTextAlign;
  runs: RichTextRun[];
}

const ALLOWED_SCHEMES = /^(https?:\/\/|mailto:|tel:)/i;
const ESCAPABLE_CHARS = new Set(['\\', '*', '_', '[', ']', '(', ')', '{', '}']);

export function isAllowedRichUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || /[\s<>]/.test(trimmed)) return false;
  return ALLOWED_SCHEMES.test(trimmed);
}

/**
 * Strips HTML/XML tags while preserving plain mathematical comparisons like `x < 5`.
 * Normalizes line breaks to `\n`.
 */
export function sanitizeHtmlToPlainText(input: string): string {
  if (!input) return '';
  return input
    .replace(/\r\n?/g, '\n')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<\/?(?:p|div|br|li|h[1-6]|blockquote|tr)\b[^>]*>/gi, '\n')
    .replace(/<\/?[a-zA-Z!][a-zA-Z0-9:-]*(?:\s+[^>]*)?\/?>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n');
}

export function escapeRichTextLiteral(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ESCAPABLE_CHARS.has(ch)) {
      out += '\\' + ch;
    } else {
      out += ch;
    }
  }
  return out;
}

function escapeLinkUrl(url: string): string {
  let out = '';
  for (let i = 0; i < url.length; i++) {
    const ch = url[i];
    if (ch === '\\' || ch === ')') out += '\\' + ch;
    else out += ch;
  }
  return out;
}

/**
 * Finds the matching unescaped closing delimiter starting from `startIdx`.
 */
function findClosingDelimiter(str: string, startIdx: number, delim: string): number {
  for (let i = startIdx; i <= str.length - delim.length; i++) {
    if (str[i] === '\\') {
      i++; // skip escaped char
      continue;
    }
    if (str.startsWith(delim, i)) {
      return i;
    }
  }
  return -1;
}

function unescapeText(str: string): string {
  let out = '';
  for (let i = 0; i < str.length; i++) {
    if (str[i] === '\\' && i + 1 < str.length && ESCAPABLE_CHARS.has(str[i + 1])) {
      out += str[i + 1];
      i++;
    } else {
      out += str[i];
    }
  }
  return out;
}

interface MarkState {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  link?: string;
  fontFamily?: RichFontFamily;
  fontSize?: number;
  color?: RichColorSwatchId;
}

function parseInlineRuns(input: string, inherited: MarkState = {}): RichTextRun[] {
  const runs: RichTextRun[] = [];
  let plainBuf = '';

  const flushPlain = () => {
    if (plainBuf.length > 0) {
      runs.push({ text: plainBuf, ...inherited });
      plainBuf = '';
    }
  };

  let i = 0;
  while (i < input.length) {
    // 1. Escaped character
    if (input[i] === '\\' && i + 1 < input.length && ESCAPABLE_CHARS.has(input[i + 1])) {
      plainBuf += input[i + 1];
      i += 2;
      continue;
    }

    // 1b. Span tags: {font:...}...{/font}, {size:...}...{/size}, {color:...}...{/color}
    if (input[i] === '{') {
      const fontOpen = input.slice(i).match(/^\{(font|size|color):([^}]+)\}/);
      if (fontOpen) {
        const tagKind = fontOpen[1] as 'font' | 'size' | 'color';
        const tagVal = fontOpen[2];
        const closeTag = `{/${tagKind}}`;
        const closeIdx = findClosingDelimiter(input, i + fontOpen[0].length, closeTag);
        if (closeIdx > i + fontOpen[0].length) {
          let nextState: MarkState | null = null;
          if (tagKind === 'font' && isRichFontFamily(tagVal)) {
            nextState = { ...inherited, fontFamily: tagVal };
          } else if (tagKind === 'size') {
            const num = Number(tagVal);
            if (isValidRichFontSize(num)) {
              nextState = { ...inherited, fontSize: num };
            }
          } else if (tagKind === 'color' && isRichColorSwatchId(tagVal)) {
            nextState = { ...inherited, color: tagVal };
          }
          if (nextState) {
            flushPlain();
            const inner = input.slice(i + fontOpen[0].length, closeIdx);
            runs.push(...parseInlineRuns(inner, nextState));
            i = closeIdx + closeTag.length;
            continue;
          }
        }
      }
    }

    // 2. Bold + Italic: ***...***
    if (!inherited.bold && !inherited.italic && input.startsWith('***', i)) {
      const closeIdx = findClosingDelimiter(input, i + 3, '***');
      if (closeIdx > i + 3) {
        flushPlain();
        const inner = input.slice(i + 3, closeIdx);
        runs.push(...parseInlineRuns(inner, { ...inherited, bold: true, italic: true }));
        i = closeIdx + 3;
        continue;
      }
    }

    // 3. Bold: **...**
    if (!inherited.bold && input.startsWith('**', i)) {
      let closeIdx = findClosingDelimiter(input, i + 2, '**');
      while (closeIdx > i + 2 && input[closeIdx + 2] === '*') {
        closeIdx++;
      }
      if (closeIdx > i + 2) {
        flushPlain();
        const inner = input.slice(i + 2, closeIdx);
        runs.push(...parseInlineRuns(inner, { ...inherited, bold: true }));
        i = closeIdx + 2;
        continue;
      }
    }

    // 3. Underline: __...__
    if (!inherited.underline && input.startsWith('__', i)) {
      const closeIdx = findClosingDelimiter(input, i + 2, '__');
      if (closeIdx > i + 2) {
        flushPlain();
        const inner = input.slice(i + 2, closeIdx);
        runs.push(...parseInlineRuns(inner, { ...inherited, underline: true }));
        i = closeIdx + 2;
        continue;
      }
    }

    // 4. Italic: *...* (must not start with **)
    if (!inherited.italic && input[i] === '*' && !input.startsWith('**', i)) {
      const closeIdx = findClosingDelimiter(input, i + 1, '*');
      if (closeIdx > i + 1 && !input.startsWith('**', closeIdx)) {
        flushPlain();
        const inner = input.slice(i + 1, closeIdx);
        runs.push(...parseInlineRuns(inner, { ...inherited, italic: true }));
        i = closeIdx + 1;
        continue;
      }
    }

    // 5. Link: [label](url)
    if (!inherited.link && input[i] === '[') {
      const closeBracket = findClosingDelimiter(input, i + 1, ']');
      if (closeBracket > i + 1 && input[closeBracket + 1] === '(') {
        const closeParen = findClosingDelimiter(input, closeBracket + 2, ')');
        if (closeParen > closeBracket + 2) {
          const rawUrl = unescapeText(input.slice(closeBracket + 2, closeParen)).trim();
          if (isAllowedRichUrl(rawUrl)) {
            flushPlain();
            const label = input.slice(i + 1, closeBracket);
            runs.push(...parseInlineRuns(label, { ...inherited, link: rawUrl }));
            i = closeParen + 1;
            continue;
          }
        }
      }
    }

    plainBuf += input[i];
    i++;
  }

  flushPlain();
  return mergeAdjacentRuns(runs);
}

function mergeAdjacentRuns(runs: RichTextRun[]): RichTextRun[] {
  const merged: RichTextRun[] = [];
  for (const run of runs) {
    if (!run.text) continue;
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Boolean(prev.bold) === Boolean(run.bold) &&
      Boolean(prev.italic) === Boolean(run.italic) &&
      Boolean(prev.underline) === Boolean(run.underline) &&
      (prev.link || undefined) === (run.link || undefined) &&
      (prev.fontFamily || undefined) === (run.fontFamily || undefined) &&
      (prev.fontSize || undefined) === (run.fontSize || undefined) &&
      (prev.color || undefined) === (run.color || undefined)
    ) {
      prev.text += run.text;
    } else {
      merged.push({
        text: run.text,
        ...(run.bold ? { bold: true } : {}),
        ...(run.italic ? { italic: true } : {}),
        ...(run.underline ? { underline: true } : {}),
        ...(run.link ? { link: run.link } : {}),
        ...(run.fontFamily ? { fontFamily: run.fontFamily } : {}),
        ...(run.fontSize !== undefined ? { fontSize: run.fontSize } : {}),
        ...(run.color ? { color: run.color } : {}),
      });
    }
  }
  return merged;
}

/**
 * Parses restricted inline markup into block/run AST.
 * Existing plain-text documents load cleanly without HTML.
 */
export function parseRichText(raw: string): RichTextBlock[] {
  if (!raw) {
    return [{ type: 'paragraph', align: 'left', runs: [] }];
  }

  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  return lines.map((line) => {
    let rest = line;
    let align: RichTextAlign = 'left';

    const alignMatch = rest.match(/^\{(left|center|right|justify)\}\s/);
    if (alignMatch) {
      align = alignMatch[1] as RichTextAlign;
      rest = rest.slice(alignMatch[0].length);
    }

    let type: RichTextBlockType = 'paragraph';
    if (!alignMatch || align === 'left') {
      // Only treat leading `- ` / `1. ` as a list when NOT explicitly escaped by `{left} `
      if (!alignMatch && rest.startsWith('- ')) {
        type = 'bullet';
        rest = rest.slice(2);
      } else if (!alignMatch) {
        const numMatch = rest.match(/^(\d+)\.\s/);
        if (numMatch) {
          type = 'numbered';
          rest = rest.slice(numMatch[0].length);
        }
      }
    } else {
      if (rest.startsWith('- ')) {
        type = 'bullet';
        rest = rest.slice(2);
      } else {
        const numMatch = rest.match(/^(\d+)\.\s/);
        if (numMatch) {
          type = 'numbered';
          rest = rest.slice(numMatch[0].length);
        }
      }
    }

    const runs = parseInlineRuns(rest);
    return { type, align, runs };
  });
}

function serializeRuns(runs: RichTextRun[]): string {
  // Group contiguous bold runs so `**a*b*c**` is emitted instead of `**a*****b*****c**`
  let out = '';
  let i = 0;
  while (i < runs.length) {
    const run = runs[i];
    if (!run.text) {
      i++;
      continue;
    }

    if (run.link) {
      const linkUrl = run.link;
      const group: RichTextRun[] = [];
      while (i < runs.length && runs[i].link === linkUrl) {
        group.push({ ...runs[i], link: undefined });
        i++;
      }
      out += `[${serializeRuns(group)}](${escapeLinkUrl(linkUrl)})`;
      continue;
    }

    if (run.bold) {
      const group: RichTextRun[] = [];
      while (i < runs.length && !runs[i].link && runs[i].bold) {
        group.push({ ...runs[i], bold: undefined });
        i++;
      }
      out += `**${serializeRuns(group)}**`;
      continue;
    }

    if (run.color) {
      const c = run.color;
      const group: RichTextRun[] = [];
      while (i < runs.length && !runs[i].link && !runs[i].bold && runs[i].color === c) {
        group.push({ ...runs[i], color: undefined });
        i++;
      }
      out += `{color:${c}}${serializeRuns(group)}{/color}`;
      continue;
    }

    if (run.fontFamily) {
      const ff = run.fontFamily;
      const group: RichTextRun[] = [];
      while (i < runs.length && !runs[i].link && !runs[i].bold && !runs[i].color && runs[i].fontFamily === ff) {
        group.push({ ...runs[i], fontFamily: undefined });
        i++;
      }
      out += `{font:${ff}}${serializeRuns(group)}{/font}`;
      continue;
    }

    if (run.fontSize !== undefined) {
      const fs = run.fontSize;
      const group: RichTextRun[] = [];
      while (
        i < runs.length &&
        !runs[i].link &&
        !runs[i].bold &&
        !runs[i].color &&
        !runs[i].fontFamily &&
        runs[i].fontSize === fs
      ) {
        group.push({ ...runs[i], fontSize: undefined });
        i++;
      }
      out += `{size:${fs}}${serializeRuns(group)}{/size}`;
      continue;
    }

    let chunk = escapeRichTextLiteral(run.text);
    if (run.underline) chunk = `__${chunk}__`;
    if (run.italic) chunk = `*${chunk}*`;
    out += chunk;
    i++;
  }
  return out;
}

/**
 * Serializes RichTextBlock[] back into restricted inline markup string.
 */
export function serializeRichText(blocks: RichTextBlock[]): string {
  if (!blocks || blocks.length === 0) return '';
  let numberedCounter = 0;

  return blocks
    .map((block) => {
      const body = serializeRuns(mergeAdjacentRuns(block.runs));
      let alignPrefix = block.align && block.align !== 'left' ? `{${block.align}} ` : '';
      let listPrefix = '';
      if (block.type === 'bullet') {
        numberedCounter = 0;
        listPrefix = '- ';
      } else if (block.type === 'numbered') {
        numberedCounter += 1;
        listPrefix = `${numberedCounter}. `;
      } else {
        numberedCounter = 0;
        if (alignPrefix === '' && (body.startsWith('- ') || /^\d+\.\s/.test(body))) {
          alignPrefix = '{left} ';
        }
      }
      return `${alignPrefix}${listPrefix}${body}`;
    })
    .join('\n');
}

/**
 * Extracts visible plain text from either raw markup or parsed AST blocks.
 */
export function extractPlainText(rawOrBlocks: string | RichTextBlock[]): string {
  const blocks = typeof rawOrBlocks === 'string' ? parseRichText(rawOrBlocks) : rawOrBlocks;
  return blocks.map((b) => b.runs.map((r) => r.text).join('')).join('\n');
}

/**
 * Converts plain text into an escaped single-or-multi-paragraph rich text markup string.
 */
export function fromPlainText(plain: string): string {
  const normalized = (plain || '').replace(/\r\n?/g, '\n');
  const blocks: RichTextBlock[] = normalized.split('\n').map((line) => ({
    type: 'paragraph',
    align: 'left',
    runs: line ? [{ text: line }] : [],
  }));
  return serializeRichText(blocks);
}

/**
 * Scans raw markup for any `[label](url)` links with disallowed schemes (e.g. `javascript:`).
 * Used by Zod schemas to reject invalid links with HTTP 400.
 */
export function findInvalidRichLinks(raw: string): string[] {
  if (!raw) return [];
  const invalid: string[] = [];
  let i = 0;
  while (i < raw.length) {
    if (raw[i] === '\\') {
      i += 2;
      continue;
    }
    if (raw[i] === '[') {
      const closeBracket = findClosingDelimiter(raw, i + 1, ']');
      if (closeBracket > i + 1 && raw[closeBracket + 1] === '(') {
        const closeParen = findClosingDelimiter(raw, closeBracket + 2, ')');
        if (closeParen > closeBracket + 2) {
          const url = unescapeText(raw.slice(closeBracket + 2, closeParen)).trim();
          if (!isAllowedRichUrl(url)) {
            invalid.push(url);
          }
          i = closeParen + 1;
          continue;
        }
      }
    }
    i++;
  }
  return invalid;
}

/**
 * Returns true if the raw string contains zero formatting marks, non-left alignment, or list blocks.
 */
export function isPlainUnformatted(raw: string): boolean {
  if (!raw) return true;
  if (raw.includes('\\')) return false;
  const blocks = parseRichText(raw);
  return blocks.every(
    (b) =>
      b.type === 'paragraph' &&
      b.align === 'left' &&
      b.runs.every(
        (r) =>
          !r.bold &&
          !r.italic &&
          !r.underline &&
          !r.link &&
          !r.fontFamily &&
          r.fontSize === undefined &&
          !r.color
      )
  );
}

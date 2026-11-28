import { DocumentSection } from '@/lib/documents/types';
import { extractPlainText } from '@/lib/rich-text/markup';

export interface PreviewLineTarget {
  text: string;
  pageIndex: number;
  yRatio: number;
  globalRatio: number;
  occurrenceIndex?: number;
}

export interface DocumentFieldEntry {
  sectionId: string;
  sectionKind: string;
  fieldKey: string;
  text: string;
  normText: string;
  orderIndex: number;
  occurrenceInSection: number;
}

export type PageSelectionResolution =
  | { kind: 'caret'; entry: DocumentFieldEntry; offset: number }
  | { kind: 'range'; entry: DocumentFieldEntry; start: number; end: number }
  | { kind: 'cross_field' }
  | { kind: 'not_found' };

export function normalizeLineForMatch(input: string): string {
  return input
    .normalize('NFC')
    .replace(/[\u00A0\s]+/g, ' ')
    .replace(/^(?:[•·\-–—]|\d+\.)\s*/, '')
    .trim()
    .toLowerCase();
}

function stripLeadingListMarker(input: string): string {
  return input.replace(/^(?:[•·\-–—]|\d+\.)\s*/, '');
}

function pushTextSegments(
  out: DocumentFieldEntry[],
  sectionId: string,
  sectionKind: string,
  fieldKey: string,
  raw: unknown,
  sectionOccurrences: Map<string, number>
) {
  if (typeof raw !== 'string' || !raw.trim()) return;
  const plain = extractPlainText(raw).normalize('NFC');
  const lines = plain
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const candidates = lines.length > 1 ? [plain.trim(), ...lines] : lines;
  for (const cand of candidates) {
    const norm = normalizeLineForMatch(cand);
    if (!norm) continue;
    const prevCount = sectionOccurrences.get(norm) ?? 0;
    sectionOccurrences.set(norm, prevCount + 1);
    out.push({
      sectionId,
      sectionKind,
      fieldKey,
      text: cand,
      normText: norm,
      orderIndex: out.length,
      occurrenceInSection: prevCount,
    });
  }
}

export function buildDocumentFieldIndex(sections: DocumentSection[]): DocumentFieldEntry[] {
  const entries: DocumentFieldEntry[] = [];

  for (const sec of sections) {
    const isVisible = sec.isVisible !== undefined ? sec.isVisible : (sec as any).is_visible !== false;
    if (!isVisible) continue;

    const kind = sec.sectionType || (sec as any).section_type || 'custom';
    const content = (sec.content || {}) as Record<string, any>;
    const sectionOccurrences = new Map<string, number>();

    if (sec.title) {
      pushTextSegments(entries, sec.id, kind, `${sec.id}:title`, sec.title, sectionOccurrences);
    }

    if (kind === 'header') {
      for (const k of ['fullName', 'headline', 'email', 'phone', 'location', 'linkedin', 'website', 'github']) {
        pushTextSegments(entries, sec.id, kind, `${sec.id}:${k}`, content[k], sectionOccurrences);
      }
      continue;
    }

    if (kind === 'summary' || kind === 'custom') {
      pushTextSegments(entries, sec.id, kind, `${sec.id}:text`, content.text, sectionOccurrences);
    }

    const list = Array.isArray(content.entries) ? content.entries : [];
    for (let eIdx = 0; eIdx < list.length; eIdx++) {
      const item = list[eIdx];
      if (!item || item.isVisible === false) continue;
      const itemId = item.id || String(eIdx);
      for (const k of [
        'role',
        'company',
        'institution',
        'degree',
        'field',
        'name',
        'title',
        'issuer',
        'venue',
        'authors',
        'location',
        'startDate',
        'endDate',
        'date',
        'gpa',
        'url',
        'category',
        'description',
        'text',
      ]) {
        pushTextSegments(entries, sec.id, kind, `${sec.id}:${itemId}:${k}`, item[k], sectionOccurrences);
      }
      if (Array.isArray(item.bullets)) {
        for (let bIdx = 0; bIdx < item.bullets.length; bIdx++) {
          pushTextSegments(
            entries,
            sec.id,
            kind,
            `${sec.id}:${itemId}:bullet:${bIdx}`,
            item.bullets[bIdx],
            sectionOccurrences
          );
        }
      }
      if (Array.isArray(item.items)) {
        pushTextSegments(
          entries,
          sec.id,
          kind,
          `${sec.id}:${itemId}:items`,
          item.items.join(', '),
          sectionOccurrences
        );
        for (let sIdx = 0; sIdx < item.items.length; sIdx++) {
          pushTextSegments(
            entries,
            sec.id,
            kind,
            `${sec.id}:${itemId}:item:${sIdx}`,
            item.items[sIdx],
            sectionOccurrences
          );
        }
      }
    }
  }

  return entries;
}

export function locatePreviewLine(
  lineText: string,
  globalRatio: number,
  entries: DocumentFieldEntry[],
  occurrenceIndex?: number
): DocumentFieldEntry | null {
  const normQuery = normalizeLineForMatch(lineText);
  if (normQuery.length < 2 || entries.length === 0) return null;

  const total = Math.max(1, entries.length - 1);
  const scored: Array<{ entry: DocumentFieldEntry; matchQuality: number; score: number }> = [];

  for (const entry of entries) {
    let matchQuality = 0;
    if (entry.normText === normQuery) {
      matchQuality = 100;
    } else if (entry.normText.includes(normQuery) && normQuery.length >= 3) {
      matchQuality = 70 + (normQuery.length / Math.max(1, entry.normText.length)) * 20;
    } else if (normQuery.includes(entry.normText) && entry.normText.length >= 4) {
      matchQuality = 55 + (entry.normText.length / Math.max(1, normQuery.length)) * 20;
    } else {
      continue;
    }

    const entryRatio = entry.orderIndex / total;
    const distancePenalty = Math.abs(entryRatio - globalRatio) * 35;
    scored.push({ entry, matchQuality, score: matchQuality - distancePenalty });
  }

  if (scored.length === 0) return null;

  if (typeof occurrenceIndex === 'number' && occurrenceIndex >= 0) {
    const maxQuality = Math.max(...scored.map((s) => s.matchQuality));
    const topMatches = scored.filter((s) => s.matchQuality >= maxQuality - 5);
    if (topMatches.length > 1) {
      return topMatches[Math.min(occurrenceIndex, topMatches.length - 1)].entry;
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored[0].entry;
}

/**
 * Maps a selected substring from the PDF text layer (handling NFC diacritics,
 * collapsed whitespace, and optional leading bullet/number markers) to exact
 * [start, end) character offsets inside a field's visible plain text.
 */
export function mapSelectionTextToOffsets(
  fieldPlainText: string,
  selectedText: string,
  hintOffset?: number
): { start: number; end: number } | null {
  const plain = fieldPlainText.normalize('NFC');
  const cleanedRaw = stripLeadingListMarker(selectedText.normalize('NFC').replace(/\u00A0/g, ' ')).trim();
  if (!cleanedRaw || !plain) return null;

  // 1. Direct exact search (or case-insensitive)
  const searchFrom = typeof hintOffset === 'number' && hintOffset > 0 ? Math.max(0, hintOffset - 8) : 0;
  let idx = plain.indexOf(cleanedRaw, searchFrom);
  if (idx === -1) idx = plain.indexOf(cleanedRaw);
  if (idx !== -1) {
    return { start: idx, end: idx + cleanedRaw.length };
  }

  // 2. Whitespace-collapsed mapping (handles justified spacing / line wraps)
  const normChars: string[] = [];
  const origIndices: number[] = [];
  let prevSpace = false;
  for (let i = 0; i < plain.length; i++) {
    const ch = plain[i];
    if (/\s/.test(ch)) {
      if (!prevSpace && normChars.length > 0) {
        normChars.push(' ');
        origIndices.push(i);
        prevSpace = true;
      }
    } else {
      normChars.push(ch);
      origIndices.push(i);
      prevSpace = false;
    }
  }
  const normPlain = normChars.join('');
  const normSel = cleanedRaw.replace(/\s+/g, ' ').trim();
  if (!normSel) return null;

  let normIdx = normPlain.indexOf(normSel);
  if (normIdx === -1) {
    normIdx = normPlain.toLowerCase().indexOf(normSel.toLowerCase());
  }
  if (normIdx === -1) return null;

  const start = origIndices[normIdx] ?? 0;
  const endNormIdx = normIdx + normSel.length - 1;
  const end = (origIndices[endNormIdx] ?? start) + 1;
  return { start, end };
}

export function resolvePageSelection(params: {
  selectedText: string;
  startLineText: string;
  endLineText: string;
  startOccurrenceIndex?: number;
  endOccurrenceIndex?: number;
  startGlobalRatio: number;
  endGlobalRatio: number;
  caretOffsetInLine?: number;
  entries: DocumentFieldEntry[];
}): PageSelectionResolution {
  const {
    selectedText,
    startLineText,
    endLineText,
    startOccurrenceIndex,
    endOccurrenceIndex,
    startGlobalRatio,
    endGlobalRatio,
    caretOffsetInLine,
    entries,
  } = params;

  const startEntry = locatePreviewLine(
    startLineText,
    startGlobalRatio,
    entries,
    startOccurrenceIndex
  );
  if (!startEntry) return { kind: 'not_found' };

  const cleanedSel = selectedText.replace(/[\u00A0\s]+/g, ' ').trim();
  if (!cleanedSel) {
    const lineWithoutMarker = stripLeadingListMarker(startLineText.normalize('NFC'));
    const plain = startEntry.text.normalize('NFC');
    const lineStartInField = plain.toLowerCase().indexOf(lineWithoutMarker.trim().toLowerCase().slice(0, 16));
    const base = lineStartInField >= 0 ? lineStartInField : 0;
    const offset = Math.max(0, Math.min(plain.length, base + (caretOffsetInLine ?? 0)));
    return { kind: 'caret', entry: startEntry, offset };
  }

  if (endLineText && endLineText !== startLineText) {
    const endEntry = locatePreviewLine(
      endLineText,
      endGlobalRatio,
      entries,
      endOccurrenceIndex
    );
    if (endEntry && endEntry.fieldKey !== startEntry.fieldKey) {
      return { kind: 'cross_field' };
    }
  }

  const range = mapSelectionTextToOffsets(startEntry.text, selectedText);
  if (!range) {
    // If selected text crosses multiple lines in different fields that couldn't map into startEntry
    if (selectedText.includes('\n')) {
      return { kind: 'cross_field' };
    }
    return { kind: 'not_found' };
  }

  return { kind: 'range', entry: startEntry, start: range.start, end: range.end };
}

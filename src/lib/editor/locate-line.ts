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
  text: string;
  normText: string;
  orderIndex: number;
  occurrenceInSection: number;
}

export function normalizeLineForMatch(input: string): string {
  return input
    .replace(/[\u00A0\s]+/g, ' ')
    .replace(/^[•·\-–—]\s*/, '')
    .trim()
    .toLowerCase();
}

function pushTextSegments(
  out: DocumentFieldEntry[],
  sectionId: string,
  sectionKind: string,
  raw: unknown,
  sectionOccurrences: Map<string, number>
) {
  if (typeof raw !== 'string' || !raw.trim()) return;
  const plain = extractPlainText(raw);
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
      pushTextSegments(entries, sec.id, kind, sec.title, sectionOccurrences);
    }

    if (kind === 'header') {
      for (const k of ['fullName', 'headline', 'email', 'phone', 'location', 'linkedin', 'website', 'github']) {
        pushTextSegments(entries, sec.id, kind, content[k], sectionOccurrences);
      }
      continue;
    }

    if (kind === 'summary' || kind === 'custom') {
      pushTextSegments(entries, sec.id, kind, content.text, sectionOccurrences);
    }

    const list = Array.isArray(content.entries) ? content.entries : [];
    for (const item of list) {
      if (!item || item.isVisible === false) continue;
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
        pushTextSegments(entries, sec.id, kind, item[k], sectionOccurrences);
      }
      if (Array.isArray(item.bullets)) {
        for (const b of item.bullets) {
          pushTextSegments(entries, sec.id, kind, b, sectionOccurrences);
        }
      }
      if (Array.isArray(item.items)) {
        pushTextSegments(entries, sec.id, kind, item.items.join(', '), sectionOccurrences);
        for (const sk of item.items) {
          pushTextSegments(entries, sec.id, kind, sk, sectionOccurrences);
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

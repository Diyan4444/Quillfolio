import { describe, it, expect } from 'vitest';
import {
  buildDocumentFieldIndex,
  mapSelectionTextToOffsets,
  resolvePageSelection,
} from '@/lib/editor/locate-line';
import { EXTREME_EDGE_CASE_FIXTURE } from '@/lib/fixtures/document-fixtures';
import { fromPlainText } from '@/lib/rich-text/markup';
import type { DocumentSection } from '@/lib/documents/types';

describe('Phase 8K-1: Page Selection Range Mapper & Performance', () => {
  it('maps repeated text, bullets, numbered lists, justified spacing, links, escapes, and Vietnamese diacritics', () => {
    const sections: DocumentSection[] = [
      {
        id: 'sec-summary',
        documentId: 'doc-1',
        sectionType: 'summary',
        title: 'Summary',
        orderIndex: 0,
        isVisible: true,
        content: {
          schema_version: '1.0.0',
          text: [
            '{justify} Built [Quillfolio](https://example.com) for Nguyễn Văn A with phát triển hệ thống.',
            fromPlainText('Supports __init__ and *args cleanly.'),
          ].join('\n'),
        },
      },
      {
        id: 'sec-exp',
        documentId: 'doc-1',
        sectionType: 'experience',
        title: 'Experience',
        orderIndex: 1,
        isVisible: true,
        content: {
          schema_version: '1.0.0',
          entries: [
            {
              id: 'e1',
              company: 'Alpha',
              role: 'Engineer',
              bullets: [
                'Architected distributed pipeline for core billing',
                'Architected distributed pipeline for edge telemetry',
              ],
            },
          ],
        },
      },
    ];

    const entries = buildDocumentFieldIndex(sections);

    // 1. Link visible text + Vietnamese diacritics + justified spacing
    const summaryEntry = entries.find((e) => e.sectionId === 'sec-summary' && e.text.includes('Quillfolio'))!;
    const viRange = mapSelectionTextToOffsets(summaryEntry.text, 'Quillfolio  for  Nguyễn Văn A');
    expect(viRange).not.toBeNull();
    expect(summaryEntry.text.slice(viRange!.start, viRange!.end)).toBe('Quillfolio for Nguyễn Văn A');

    // 2. Escaped characters (__init__, *args)
    const escEntry = entries.find((e) => e.sectionId === 'sec-summary' && e.text.includes('__init__'))!;
    const escRange = mapSelectionTextToOffsets(escEntry.text, '__init__');
    expect(escRange).not.toBeNull();
    expect(escEntry.text.slice(escRange!.start, escRange!.end)).toBe('__init__');

    // 3. Bullet marker stripping + repeated prefix disambiguation by occurrenceIndex
    const res1 = resolvePageSelection({
      selectedText: 'distributed',
      startLineText: '• Architected distributed pipeline for core billing',
      endLineText: '• Architected distributed pipeline for core billing',
      startOccurrenceIndex: 0,
      endOccurrenceIndex: 0,
      startGlobalRatio: 0.6,
      endGlobalRatio: 0.6,
      entries,
    });
    expect(res1.kind).toBe('range');
    if (res1.kind === 'range') {
      expect(res1.entry.fieldKey).toContain(':bullet:0');
      expect(res1.entry.text.slice(res1.start, res1.end)).toBe('distributed');
    }

    const res2 = resolvePageSelection({
      selectedText: 'distributed',
      startLineText: '• Architected distributed pipeline for edge telemetry',
      endLineText: '• Architected distributed pipeline for edge telemetry',
      startOccurrenceIndex: 1,
      endOccurrenceIndex: 1,
      startGlobalRatio: 0.7,
      endGlobalRatio: 0.7,
      entries,
    });
    expect(res2.kind).toBe('range');
    if (res2.kind === 'range') {
      expect(res2.entry.fieldKey).toContain(':bullet:1');
    }

    // 4. Cross-field selection returns cross_field
    const cross = resolvePageSelection({
      selectedText: 'core billing\nArchitected distributed pipeline for edge telemetry',
      startLineText: '• Architected distributed pipeline for core billing',
      endLineText: '• Architected distributed pipeline for edge telemetry',
      startOccurrenceIndex: 0,
      endOccurrenceIndex: 0,
      startGlobalRatio: 0.6,
      endGlobalRatio: 0.7,
      entries,
    });
    expect(cross.kind).toBe('cross_field');

    // 5. Numbered list marker stripping
    const numRange = mapSelectionTextToOffsets('First numbered item', '1. First numbered');
    expect(numRange).toEqual({ start: 0, end: 14 });
  });

  it('maps ranges on EXTREME_EDGE_CASE_FIXTURE in under 16ms', () => {
    const t0 = performance.now();
    const entries = buildDocumentFieldIndex(EXTREME_EDGE_CASE_FIXTURE.sections);
    const sample = entries[Math.floor(entries.length / 2)];
    const res = resolvePageSelection({
      selectedText: sample.text.slice(0, 12),
      startLineText: sample.text,
      endLineText: sample.text,
      startOccurrenceIndex: 0,
      endOccurrenceIndex: 0,
      startGlobalRatio: 0.5,
      endGlobalRatio: 0.5,
      entries,
    });
    const elapsed = performance.now() - t0;
    expect(res.kind).toBe('range');
    expect(elapsed).toBeLessThan(16);
  });
});

import { describe, it, expect } from 'vitest';
import React from 'react';
import { pdf } from '@react-pdf/renderer';
import { PDFParse } from 'pdf-parse';
import {
  parseRichText,
  serializeRichText,
  extractPlainText,
  isPlainUnformatted,
  RICH_COLOR_SWATCHES,
  RICH_FONT_FAMILIES,
  RICH_FONT_SIZES,
  type RichColorSwatchId,
} from '@/lib/rich-text/markup';
import { DocumentPdfRenderer } from '@/components/pdf/DocumentPdfRenderer';
import { ONE_PAGE_RESUME_FIXTURE } from '@/lib/fixtures/document-fixtures';
import {
  checkRichFontFamilyCount,
  checkSmallFontSize,
  checkJustifyOveruse,
  runAtsReadinessChecks,
} from '@/lib/ats/checker';
import { buildDocumentFieldIndex, locatePreviewLine } from '@/lib/editor/locate-line';
import type { DocumentMeta, DocumentSection, TemplateId } from '@/lib/documents/types';

function hexToRelativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastOnWhite(hex: string): number {
  const l = hexToRelativeLuminance(hex);
  return (1.0 + 0.05) / (l + 0.05);
}

describe('Phase 8J-2: Fonts, Sizes, Colours, Parity, Click-to-Locate & ATS Info Rules', () => {
  it('verifies all 6 colour swatches meet >= 4.5:1 contrast on white', () => {
    const ids = Object.keys(RICH_COLOR_SWATCHES) as RichColorSwatchId[];
    expect(ids).toEqual(['ink', 'muted', 'accent', 'slate', 'forest', 'burgundy']);
    for (const id of ids) {
      const ratio = contrastOnWhite(RICH_COLOR_SWATCHES[id].hex);
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('round-trips font family, font size, and colour swatch markup', () => {
    const raw =
      '**{color:burgundy}{font:Lora}{size:12}Senior{/size}{/font}{/color}** {color:forest}{font:Source Sans 3}{size:8}Systems{/size}{/font}{/color}';
    const blocks = parseRichText(raw);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].runs[0]).toMatchObject({
      text: 'Senior',
      bold: true,
      fontFamily: 'Lora',
      fontSize: 12,
      color: 'burgundy',
    });
    expect(blocks[0].runs[2]).toMatchObject({
      text: 'Systems',
      fontFamily: 'Source Sans 3',
      fontSize: 8,
      color: 'forest',
    });
    expect(isPlainUnformatted(raw)).toBe(false);
    expect(serializeRichText(blocks)).toBe(raw);
  });

  it('rejects arbitrary hexes, unsupported fonts, and out-of-range sizes', () => {
    const raw = '{color:#ff0000}Hex{/color} {font:Comic Sans}Font{/font} {size:24}Big{/size}';
    const blocks = parseRichText(raw);
    const allRuns = blocks[0].runs;
    for (const r of allRuns) {
      expect(r.color).toBeUndefined();
      expect(r.fontFamily).toBeUndefined();
      expect(r.fontSize).toBeUndefined();
    }
    expect(RICH_FONT_FAMILIES).toEqual(['Noto Sans', 'Noto Serif', 'Lora', 'Source Sans 3']);
    expect(RICH_FONT_SIZES).toEqual([8, 9, 10, 11, 12, 13, 14]);
  });

  it('renders PDFs across all 3 templates with mixed fonts, sizes, and colours without errors', async () => {
    const mixedSummary = [
      '{justify} {font:Lora}{size:13}{color:burgundy}**Principal Architect**{/color}{/size}{/font} leading distributed systems.',
      '- {font:Source Sans 3}{size:8}{color:slate}Cut tail latency by 42%{/color}{/size}{/font} across global regions.',
      '1. {font:Noto Serif}{size:11}{color:forest}Mentored 12 engineers{/color}{/size}{/font} in TypeScript and Rust.',
    ].join('\n');

    const templates: TemplateId[] = ['ats_single_column', 'modern_professional', 'academic_cv'];
    for (const templateId of templates) {
      const meta: DocumentMeta = {
        ...ONE_PAGE_RESUME_FIXTURE.meta,
        templateId,
        layoutSettings: {
          ...ONE_PAGE_RESUME_FIXTURE.meta.layoutSettings,
          fontFamily: 'Lora',
          fontSize: 10,
          lineHeight: 1.4,
        },
      };
      const sections: DocumentSection[] = ONE_PAGE_RESUME_FIXTURE.sections.map((s) =>
        (s.sectionType || (s as any).section_type) === 'summary'
          ? { ...s, content: { schema_version: '1.0.0', text: mixedSummary } }
          : s
      );

      const element = React.createElement(DocumentPdfRenderer, { meta, sections });
      const stream = await pdf(element as any).toBuffer();
      const chunks: Buffer[] = [];
      for await (const c of stream as any) {
        chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
      }
      const uint8 = new Uint8Array(Buffer.concat(chunks));
      expect(uint8.byteLength).toBeGreaterThan(2000);

      const parser = new PDFParse({ data: uint8 });
      const parsed = await parser.getText();
      await parser.destroy();
      const extracted = parsed.text.replace(/\s+/g, ' ');
      expect(extracted).toContain('Principal Architect');
      expect(extracted).toContain('Cut tail latency by 42%');
      expect(extracted).toContain('Mentored 12 engineers');
    }
  }, 30000);

  it('triggers ATS info checks (never blocking) for >2 font families, <9pt text, and >50% justify', () => {
    const meta: DocumentMeta = {
      ...ONE_PAGE_RESUME_FIXTURE.meta,
      layoutSettings: {
        ...ONE_PAGE_RESUME_FIXTURE.meta.layoutSettings,
        fontFamily: 'Noto Sans',
        fontSize: 10,
      },
    };
    const sections: DocumentSection[] = [
      ...ONE_PAGE_RESUME_FIXTURE.sections.filter((s) => s.sectionType === 'header'),
      {
        id: 'sec-summary-info',
        documentId: meta.id,
        sectionType: 'summary',
        title: 'Summary',
        orderIndex: 1,
        isVisible: true,
        content: {
          text: [
            '{justify} {font:Lora}{size:8}First justified tiny line.{/size}{/font}',
            '{justify} {font:Source Sans 3}Second justified line.{/font}',
            'Third normal line.',
          ].join('\n'),
        },
      },
    ];

    const famCheck = checkRichFontFamilyCount(meta, sections);
    expect(famCheck).not.toBeNull();
    expect(famCheck?.status).toBe('info');

    const sizeCheck = checkSmallFontSize(meta, sections);
    expect(sizeCheck).not.toBeNull();
    expect(sizeCheck?.status).toBe('info');

    const justifyCheck = checkJustifyOveruse(sections);
    expect(justifyCheck).not.toBeNull();
    expect(justifyCheck?.status).toBe('info');

    const report = runAtsReadinessChecks(meta, sections, 'Summary First justified tiny line', 1);
    const infoIds = report.checks.filter((c) => c.status === 'info').map((c) => c.id);
    expect(infoIds).toContain('formatting_font_families');
    expect(infoIds).toContain('formatting_small_font_size');
    expect(infoIds).toContain('formatting_justify_overuse');
    expect(report.summary.infoCount).toBeGreaterThanOrEqual(3);
  });

  it('disambiguates repeated text in click-to-locate by section order and vertical position', () => {
    const sections: DocumentSection[] = [
      {
        id: 'sec-exp-1',
        documentId: 'doc-1',
        sectionType: 'experience',
        title: 'Experience',
        orderIndex: 0,
        isVisible: true,
        content: {
          entries: [
            {
              id: 'e1',
              company: 'Alpha Corp',
              role: 'Engineer',
              bullets: ['Led architecture migration for core API'],
            },
          ],
        },
      },
      {
        id: 'sec-proj-1',
        documentId: 'doc-1',
        sectionType: 'projects',
        title: 'Projects',
        orderIndex: 1,
        isVisible: true,
        content: {
          entries: [
            {
              id: 'p1',
              name: 'Beta Tool',
              bullets: ['Led architecture migration for core API'],
            },
          ],
        },
      },
    ];

    const entries = buildDocumentFieldIndex(sections);
    const topMatch = locatePreviewLine('Led architecture migration for core API', 0.15, entries);
    expect(topMatch?.sectionId).toBe('sec-exp-1');

    const bottomMatch = locatePreviewLine('Led architecture migration for core API', 0.85, entries);
    expect(bottomMatch?.sectionId).toBe('sec-proj-1');

    const missing = locatePreviewLine('Nonexistent line nowhere in document', 0.5, entries);
    expect(missing).toBeNull();
  });

  it('extractPlainText strips font/size/color tags cleanly', () => {
    const raw = '{font:Lora}{size:14}{color:slate}Hello World{/color}{/size}{/font}';
    expect(extractPlainText(raw)).toBe('Hello World');
  });
});

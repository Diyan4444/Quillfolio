import { describe, it, expect } from 'vitest';
import React from 'react';
import { pdf } from '@react-pdf/renderer';
import { PDFParse } from 'pdf-parse';
import { DocumentPdfRenderer } from '@/components/pdf/DocumentPdfRenderer';
import { ONE_PAGE_RESUME_FIXTURE } from '@/lib/fixtures/document-fixtures';
import { escapeLegacyRichTextSections, isRichTextEnabled } from '@/lib/rich-text/compat';
import { extractPlainText, parseRichText } from '@/lib/rich-text/markup';
import { LayoutSettingsSchema } from '@/lib/documents/schemas';
import type { DocumentMeta, DocumentSection, PdfFontFamily, TemplateId } from '@/lib/documents/types';

async function renderToBytes(meta: DocumentMeta, sections: DocumentSection[]): Promise<Uint8Array> {
  const stream = await pdf(
    React.createElement(DocumentPdfRenderer, { meta, sections }) as any
  ).toBuffer();
  const chunks: Buffer[] = [];
  for await (const c of stream as any) {
    chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
  }
  return new Uint8Array(Buffer.concat(chunks));
}

describe('Phase 8K-1: Rich Text Backward Compatibility & Template Font Parity', () => {
  it('preserves legacy plain-text documents verbatim before and after first save', async () => {
    const legacyText = [
      '__init__ method takes *args and **kwargs in Python.',
      'arr[0](x) calls {center} literal braces and \\backslash\\path.',
      '- literal leading dash line',
    ].join('\n');

    const legacyMeta: DocumentMeta = {
      ...ONE_PAGE_RESUME_FIXTURE.meta,
      layoutSettings: {
        fontFamily: 'Noto Sans',
        fontSize: 9.5,
      },
    };
    const legacySections: DocumentSection[] = ONE_PAGE_RESUME_FIXTURE.sections.map((s) =>
      (s.sectionType || (s as any).section_type) === 'summary'
        ? { ...s, content: { schema_version: '1.0.0', text: legacyText } }
        : s
    );

    expect(isRichTextEnabled(legacyMeta)).toBe(false);

    // 1. Render BEFORE first save (flag absent)
    const beforeBytes = await renderToBytes(legacyMeta, legacySections);
    const beforeParsed = await new PDFParse({ data: beforeBytes }).getText();
    const beforeClean = beforeParsed.text.replace(/\s+/g, ' ');
    expect(beforeClean).toContain('__init__');
    expect(beforeClean).toContain('*args');
    expect(beforeClean).toContain('arr[0](x)');
    expect(beforeClean).toContain('{center}');

    // 2. Simulate first save: escape sections + set layoutSettings.richText = true
    const { sections: escapedSections, migrated } = escapeLegacyRichTextSections(legacySections, legacyMeta);
    expect(migrated).toBe(true);

    const savedLayout = LayoutSettingsSchema.parse({
      ...legacyMeta.layoutSettings,
      richText: true,
    });
    expect(savedLayout.richText).toBe(true);
    const savedMeta: DocumentMeta = { ...legacyMeta, layoutSettings: savedLayout };
    expect(isRichTextEnabled(savedMeta)).toBe(true);

    const savedSummary = (
      escapedSections.find((s) => (s.sectionType || (s as any).section_type) === 'summary')
        ?.content as any
    ).text;
    expect(extractPlainText(parseRichText(savedSummary))).toBe(legacyText);

    // 3. Render AFTER first save (flag present, escaped content)
    const afterBytes = await renderToBytes(savedMeta, escapedSections);
    const afterParsed = await new PDFParse({ data: afterBytes }).getText();
    expect(afterParsed.text.replace(/\s+/g, '')).toBe(beforeParsed.text.replace(/\s+/g, ''));
    expect(afterParsed.total).toBe(beforeParsed.total);
  }, 20000);

  it('embeds real Regular, Bold, Italic, and BoldItalic PDF font resources across all 3 templates and 4 families', async () => {
    const templates: TemplateId[] = ['ats_single_column', 'modern_professional', 'academic_cv'];
    const families: PdfFontFamily[] = ['Noto Sans', 'Noto Serif', 'Lora', 'Source Sans 3'];
    const fontPrefixMap: Record<PdfFontFamily, string> = {
      'Noto Sans': 'NotoSans',
      'Noto Serif': 'NotoSerif',
      Lora: 'Lora',
      'Source Sans 3': 'SourceSans3',
    };

    const richSummary = 'Regular **BoldText** *ItalicText* ***BoldItalicText***.';

    for (const templateId of templates) {
      for (const fontFamily of families) {
        const meta: DocumentMeta = {
          ...ONE_PAGE_RESUME_FIXTURE.meta,
          templateId,
          layoutSettings: {
            fontFamily,
            fontSize: 9.5,
            lineHeight: 1.35,
            richText: true,
          },
        };
        const sections: DocumentSection[] = ONE_PAGE_RESUME_FIXTURE.sections.map((s) =>
          (s.sectionType || (s as any).section_type) === 'summary'
            ? { ...s, content: { schema_version: '1.0.0', text: richSummary } }
            : s
        );

        const bytes = await renderToBytes(meta, sections);
        const rawPdf = Buffer.from(bytes).toString('latin1');
        const baseFonts = rawPdf.match(/\/BaseFont\s*\/[^\s/>]+/g) || [];
        const joined = baseFonts.join(' ');
        const prefix = fontPrefixMap[fontFamily];

        // Verify distinct font resources (Regular + Bold + Italic + BoldItalic) are embedded in the PDF
        expect(joined, `${templateId} + ${fontFamily} missing ${prefix} BaseFont`).toContain(prefix);
        expect(joined, `${templateId} + ${fontFamily} missing Bold`).toMatch(new RegExp(`${prefix}.*Bold`));
        expect(joined, `${templateId} + ${fontFamily} missing Italic`).toMatch(new RegExp(`${prefix}.*Italic`));
        expect(joined, `${templateId} + ${fontFamily} missing BoldItalic`).toMatch(new RegExp(`${prefix}.*BoldItalic`));
      }
    }
  }, 45000);
});

import { describe, it, expect } from 'vitest';
import React from 'react';
import { pdf } from '@react-pdf/renderer';
import { DocumentPdfRenderer } from '@/components/pdf/DocumentPdfRenderer';
import { ONE_PAGE_RESUME_FIXTURE } from '@/lib/fixtures/document-fixtures';
import { parseRichText, RichTextAlign } from '@/lib/rich-text/markup';
import { DocumentSection, TemplateId } from '@/lib/documents/types';

async function getWordXPositions(pdfBytes: Uint8Array, needle: string): Promise<number[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const copy = new Uint8Array(pdfBytes);
  const loadingTask = pdfjs.getDocument({ data: copy, useSystemFonts: true, disableWorker: true } as any);
  const doc = await loadingTask.promise;
  const xs: number[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    for (const item of tc.items as any[]) {
      if (item && typeof item.str === 'string' && item.str.includes(needle) && Array.isArray(item.transform)) {
        xs.push(Number(item.transform[4]));
      }
    }
  }
  if (typeof (doc as any).destroy === 'function') {
    await (doc as any).destroy();
  }
  return xs;
}

async function renderPdfBytes(templateId: TemplateId, sections: DocumentSection[], richText = true): Promise<Uint8Array> {
  const el = React.createElement(DocumentPdfRenderer, {
    meta: {
      ...ONE_PAGE_RESUME_FIXTURE.meta,
      templateId,
      layoutSettings: {
        ...(ONE_PAGE_RESUME_FIXTURE.meta.layoutSettings || {}),
        ...(richText ? { richText: true } : { richText: undefined }),
      },
    },
    sections,
  }) as any;
  const blob = await pdf(el).toBlob();
  return new Uint8Array(await blob.arrayBuffer());
}

function buildSectionWithAlignedField(
  field: 'summary' | 'education' | 'experience' | 'projects' | 'achievements' | 'custom',
  align: RichTextAlign,
  token: string
): DocumentSection[] {
  const marked = align === 'left' ? `{left} ${token}` : `{${align}} ${token}`;
  const baseSections: DocumentSection[] = ONE_PAGE_RESUME_FIXTURE.sections.map((s) => ({ ...s }));
  const filtered = baseSections.filter((s) => {
    const k = s.sectionType || (s as any).section_type;
    return k === 'header';
  });

  if (field === 'summary') {
    filtered.push({
      id: 'sec-summary',
      documentId: 'doc-1',
      sectionType: 'summary',
      title: 'Professional Summary',
      orderIndex: 1,
      isVisible: true,
      content: { schema_version: '1.0.0', text: marked },
    });
  } else if (field === 'education') {
    filtered.push({
      id: 'sec-edu',
      documentId: 'doc-1',
      sectionType: 'education',
      title: 'Education',
      orderIndex: 1,
      isVisible: true,
      content: {
        schema_version: '1.0.0',
        entries: [{ id: 'e1', institution: 'MIT', degree: 'BS', bullets: [marked] }],
      } as any,
    });
  } else if (field === 'experience') {
    filtered.push({
      id: 'sec-exp',
      documentId: 'doc-1',
      sectionType: 'experience',
      title: 'Experience',
      orderIndex: 1,
      isVisible: true,
      content: {
        schema_version: '1.0.0',
        entries: [{ id: 'x1', organization: 'Acme', role: 'Engineer', bullets: [marked] }],
      } as any,
    });
  } else if (field === 'projects') {
    filtered.push({
      id: 'sec-proj',
      documentId: 'doc-1',
      sectionType: 'projects',
      title: 'Projects',
      orderIndex: 1,
      isVisible: true,
      content: {
        schema_version: '1.0.0',
        entries: [{ id: 'p1', name: 'Quillfolio', bullets: [marked] }],
      } as any,
    });
  } else if (field === 'achievements') {
    filtered.push({
      id: 'sec-ach',
      documentId: 'doc-1',
      sectionType: 'achievements',
      title: 'Achievements',
      orderIndex: 1,
      isVisible: true,
      content: {
        schema_version: '1.0.0',
        entries: [{ id: 'a1', title: 'Award', description: marked }],
      } as any,
    });
  } else if (field === 'custom') {
    filtered.push({
      id: 'sec-custom',
      documentId: 'doc-1',
      sectionType: 'custom',
      title: 'Volunteer',
      orderIndex: 1,
      isVisible: true,
      content: {
        schema_version: '1.0.0',
        entries: [{ id: 'c1', title: 'Mentor', description: marked }],
      } as any,
    });
  }

  return filtered;
}

describe('Phase 8K-4: Summary & Rich-Text Alignment Matrix', () => {
  it('parses {center}, {right}, {justify}, {left} markers', () => {
    expect(parseRichText('{center} modih')[0].align).toBe('center');
    expect(parseRichText('{right} modih')[0].align).toBe('right');
    expect(parseRichText('{justify} modih')[0].align).toBe('justify');
    expect(parseRichText('{left} modih')[0].align).toBe('left');
  });

  it('keeps legacy documents (without layoutSettings.richText) escaped and left-aligned', async () => {
    const sections = buildSectionWithAlignedField('summary', 'center', 'modih');
    const bytes = await renderPdfBytes('ats_single_column', sections, false);
    const literalXs = await getWordXPositions(bytes, '{center}');
    expect(literalXs.length).toBeGreaterThan(0);
    expect(literalXs[0]).toBeLessThan(100);
  });

  it('centers only the targeted paragraph in multi-paragraph Summary', async () => {
    const sections = ONE_PAGE_RESUME_FIXTURE.sections.map((s) => {
      const kind = s.sectionType || (s as any).section_type;
      if (kind === 'summary') {
        return { ...s, content: { schema_version: '1.0.0', text: '{center} CenteredParaToken\nLeftParaToken' } as any };
      }
      return s;
    });
    const bytes = await renderPdfBytes('ats_single_column', sections, true);
    const centerXs = await getWordXPositions(bytes, 'CenteredParaToken');
    const leftXs = await getWordXPositions(bytes, 'LeftParaToken');
    expect(centerXs.length).toBeGreaterThan(0);
    expect(leftXs.length).toBeGreaterThan(0);
    expect(centerXs[0]).toBeGreaterThan(200);
    expect(leftXs[0]).toBeLessThan(100);
  });

  it('matrix: every template x every rich-text field x left/center/right/justify', async () => {
    const templates: TemplateId[] = ['ats_single_column', 'modern_professional', 'academic_cv'];
    const fields: Array<'summary' | 'education' | 'experience' | 'projects' | 'achievements' | 'custom'> = [
      'summary',
      'education',
      'experience',
      'projects',
      'achievements',
      'custom',
    ];
    const alignments: RichTextAlign[] = ['left', 'center', 'right', 'justify'];

    for (const tpl of templates) {
      for (const field of fields) {
        for (const align of alignments) {
          const token = 'modih';
          const sections = buildSectionWithAlignedField(field, align, token);
          const bytes = await renderPdfBytes(tpl, sections, true);
          const xs = await getWordXPositions(bytes, token);
          expect(xs.length, `Missing token for ${tpl} ${field} ${align}`).toBeGreaterThan(0);

          if (align === 'center') {
            expect(xs[0], `Expected centered x > 220 for ${tpl} ${field}`).toBeGreaterThan(220);
            expect(xs[0], `Expected centered x < 340 for ${tpl} ${field}`).toBeLessThan(340);
          } else if (align === 'right') {
            expect(xs[0], `Expected right-aligned x > 450 for ${tpl} ${field}`).toBeGreaterThan(450);
          } else {
            expect(xs[0], `Expected ${align} x < 120 for ${tpl} ${field}`).toBeLessThan(120);
          }
        }
      }
    }
  }, 30000);
});

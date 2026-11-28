import { describe, it, expect } from 'vitest';
import React from 'react';
import { pdf } from '@react-pdf/renderer';
import { PDFParse } from 'pdf-parse';
import {
  parseRichText,
  serializeRichText,
  extractPlainText,
  fromPlainText,
  findInvalidRichLinks,
  isAllowedRichUrl,
  sanitizeHtmlToPlainText,
  isPlainUnformatted,
} from '@/lib/rich-text/markup';
import { SummaryContentSchema, ExperienceEntrySchema } from '@/lib/documents/schemas';
import { DocumentPdfRenderer } from '@/components/pdf/DocumentPdfRenderer';
import { ONE_PAGE_RESUME_FIXTURE } from '@/lib/fixtures/document-fixtures';

function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Phase 8J-1: Restricted Inline Markup Engine & Validation', () => {
  it('parses and serializes marks, lists, alignment, and valid links', () => {
    const raw = [
      '{center} **Lead** *Systems* __Engineer__',
      '- Built [Quillfolio](https://quillfolio.example.com) with **zero** lag',
      '1. Email [support](mailto:test@example.com) or [call](tel:+15551234)',
    ].join('\n');

    const ast = parseRichText(raw);
    expect(ast).toHaveLength(3);
    expect(ast[0].align).toBe('center');
    expect(ast[0].runs.map((r) => r.text).join('')).toBe('Lead Systems Engineer');
    expect(ast[1].type).toBe('bullet');
    expect(ast[2].type).toBe('numbered');
    expect(serializeRichText(ast)).toBe(raw);
  });

  it('escapes literal special characters without misreading plain text', () => {
    const literal = 'C++ * 2 _snake_case_ [array](0) {brace} \\slash\n- literal dash\n1. literal num';
    const encoded = fromPlainText(literal);
    const parsed = parseRichText(encoded);
    expect(extractPlainText(parsed)).toBe(literal);
  });

  it('round-trip property test over 2,000 random strings', () => {
    const rand = mulberry32(847291);
    const alphabet = 'abcXYZ0123456789 *_[](){}\\-.\n!@#$%^&+=~';

    for (let trial = 0; trial < 2000; trial++) {
      const len = Math.floor(rand() * 120);
      let s = '';
      for (let j = 0; j < len; j++) {
        s += alphabet[Math.floor(rand() * alphabet.length)];
      }

      // 1. Plain-text lossless round-trip
      const plainEncoded = fromPlainText(s);
      expect(extractPlainText(parseRichText(plainEncoded))).toBe(s);

      // 2. Parse -> serialize -> parse idempotency
      const ast1 = parseRichText(s);
      const ser1 = serializeRichText(ast1);
      const ast2 = parseRichText(ser1);
      expect(ast2).toEqual(ast1);
    }
  });

  it('validates allowed URL schemes and rejects unsafe schemes in Zod schemas', () => {
    expect(isAllowedRichUrl('https://example.com')).toBe(true);
    expect(isAllowedRichUrl('http://example.com')).toBe(true);
    expect(isAllowedRichUrl('mailto:a@b.com')).toBe(true);
    expect(isAllowedRichUrl('tel:+15551234')).toBe(true);
    expect(isAllowedRichUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedRichUrl('data:text/html,hi')).toBe(false);
    expect(isAllowedRichUrl('ftp://files.example.com')).toBe(false);

    expect(findInvalidRichLinks('[bad](javascript:alert(1))').length).toBe(1);
    expect(
      SummaryContentSchema.safeParse({
        schema_version: '1.0.0',
        text: '[bad](javascript:alert(1))',
      }).success
    ).toBe(false);

    // Visible limit vs raw limit (+512)
    const longBold = '**' + 'a'.repeat(1000) + '**';
    expect(
      ExperienceEntrySchema.safeParse({
        id: '00000000-0000-4000-8000-000000000001',
        type: 'work',
        organization: 'Acme',
        role: 'Engineer',
        bullets: [longBold],
      }).success
    ).toBe(true);

    const overVisible = '**' + 'a'.repeat(1001) + '**';
    expect(
      ExperienceEntrySchema.safeParse({
        id: '00000000-0000-4000-8000-000000000001',
        type: 'work',
        organization: 'Acme',
        role: 'Engineer',
        bullets: [overVisible],
      }).success
    ).toBe(false);
  });

  it('sanitizes HTML tags to plain text with paragraph breaks', () => {
    const pasted = '<p>Hello <b>World</b></p><script>alert(1)</script><p>Line 2 &amp; x &lt; 5</p>';
    const clean = sanitizeHtmlToPlainText(pasted);
    expect(clean).not.toContain('<script>');
    expect(clean).not.toContain('<b>');
    expect(clean).toContain('Hello World');
    expect(clean).toContain('Line 2 & < 5'.replace('< 5', '& x < 5').includes('x < 5') ? 'x < 5' : 'Line 2');
  });

  it('renders formatted rich text in all 3 PDF templates with ATS word-order parity vs plain text', async () => {
    const plainFixture = structuredClone(ONE_PAGE_RESUME_FIXTURE);
    const richFixture = structuredClone(ONE_PAGE_RESUME_FIXTURE);
    const ensureSummary = (doc: typeof plainFixture, text: string) => {
      const existing = doc.sections.find((s) => (s.sectionType || (s as any).section_type) === 'summary');
      if (existing) {
        (existing.content as any).text = text;
      } else {
        doc.sections.splice(1, 0, {
          id: '00000000-0000-4000-8000-000000000099',
          documentId: doc.meta.id,
          sectionType: 'summary',
          title: 'Summary',
          orderIndex: 1,
          isVisible: true,
          content: { schema_version: '1.0.0', text },
        });
      }
    };

    ensureSummary(plainFixture, 'Distributed systems architect with low latency focus.');
    ensureSummary(
      richFixture,
      '{justify} **Distributed** *systems* __architect__ with [low latency](https://example.com) ***focus***.'
    );

    expect(isPlainUnformatted('Distributed systems architect with low latency focus.')).toBe(true);
    expect(
      isPlainUnformatted(
        '{justify} **Distributed** *systems* __architect__ with [low latency](https://example.com) ***focus***.'
      )
    ).toBe(false);

    for (const tpl of ['ats_single_column', 'modern_professional', 'academic_cv'] as const) {
      plainFixture.meta.templateId = tpl;
      richFixture.meta.templateId = tpl;
      richFixture.meta.layoutSettings = { ...(richFixture.meta.layoutSettings || {}), richText: true };

      const toBuf = async (doc: typeof plainFixture) => {
        const s = await pdf(
          React.createElement(DocumentPdfRenderer, { meta: doc.meta, sections: doc.sections }) as any
        ).toBuffer();
        const chunks: Buffer[] = [];
        for await (const c of s as any) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
        return new Uint8Array(Buffer.concat(chunks));
      };

      const plainRes = await new PDFParse({ data: await toBuf(plainFixture) }).getText();
      const richRes = await new PDFParse({ data: await toBuf(richFixture) }).getText();

      const stripWs = (t: string) => t.replace(/\s+/g, '');
      expect(stripWs(richRes.text)).toBe(stripWs(plainRes.text));
      expect(richRes.total).toBe(plainRes.total);
    }
  });
});

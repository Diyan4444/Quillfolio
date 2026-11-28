import React from 'react';
import { Text, View, Link } from '@react-pdf/renderer';
import {
  isPlainUnformatted,
  parseRichText,
  RICH_COLOR_SWATCHES,
  RichTextBlock,
  RichTextRun,
} from '@/lib/rich-text/markup';
import { stripNonLatinScript } from '@/lib/validation/pdf-text';
import { registerNotoFonts, NotoFontFamily } from '@/lib/pdf/fonts';

interface PdfRichTextProps {
  text: string;
  prefix?: string;
  style?: any;
  fontFamily?: NotoFontFamily;
  accentColor?: string;
  underlineLinks?: boolean;
  inlineOnly?: boolean;
}

function renderRuns(
  runs: RichTextRun[],
  accentColor: string,
  underlineLinks: boolean
): React.ReactNode[] {
  // Merge whitespace-only plain runs into the preceding run so react-pdf never drops inter-tag spaces
  const normalized: RichTextRun[] = [];
  for (const run of runs) {
    const cleanText = stripNonLatinScript(run.text);
    if (!cleanText) continue;
    const isPlainWs =
      !run.bold &&
      !run.italic &&
      !run.underline &&
      !run.link &&
      !run.fontFamily &&
      !run.fontSize &&
      !run.color &&
      /^\s+$/.test(cleanText);
    if (isPlainWs && normalized.length > 0 && !normalized[normalized.length - 1].link) {
      normalized[normalized.length - 1] = {
        ...normalized[normalized.length - 1],
        text: normalized[normalized.length - 1].text + cleanText,
      };
    } else {
      normalized.push({ ...run, text: cleanText });
    }
  }

  return normalized.map((run, idx) => {
    // Preserve inter-span spaces in react-pdf so PDF text extraction keeps word boundaries
    let cleanText = run.text;
    if (normalized.length > 1) {
      if (idx < normalized.length - 1 && cleanText.endsWith(' ')) {
        cleanText = cleanText.slice(0, -1) + '\u00A0';
      }
      if (idx > 0 && cleanText.startsWith(' ')) {
        cleanText = '\u00A0' + cleanText.slice(1);
      }
    }

    const runStyle: Record<string, any> = {};
    if (run.bold) runStyle.fontWeight = 'bold';
    if (run.italic) runStyle.fontStyle = 'italic';
    if (run.underline) runStyle.textDecoration = 'underline';
    if (run.fontFamily) runStyle.fontFamily = run.fontFamily;
    if (run.fontSize) runStyle.fontSize = run.fontSize;
    if (run.color && RICH_COLOR_SWATCHES[run.color]) {
      runStyle.color = RICH_COLOR_SWATCHES[run.color].hex;
    }

    if (run.link) {
      if (!runStyle.color) runStyle.color = accentColor;
      runStyle.textDecoration = underlineLinks || run.underline ? 'underline' : 'none';
      return (
        <Link key={idx} src={run.link} style={runStyle}>
          {cleanText}
        </Link>
      );
    }

    if (Object.keys(runStyle).length === 0) {
      return <Text key={idx}>{cleanText}</Text>;
    }

    return (
      <Text key={idx} style={runStyle}>
        {cleanText}
      </Text>
    );
  });
}

function hasBoldItalic(blocks: RichTextBlock[]): boolean {
  return blocks.some((b) => b.runs.some((r) => r.bold && r.italic));
}

/**
 * Renders restricted inline markup into react-pdf primitives.
 * Fast path: plain unformatted strings render as a single <Text> node
 * for 100% identical bounding boxes and extracted text parity.
 */
export function PdfRichText({
  text,
  prefix = '',
  style,
  fontFamily = 'Noto Sans',
  accentColor = '#800021',
  underlineLinks = false,
  inlineOnly = false,
}: PdfRichTextProps) {
  if (!text) return null;

  if (isPlainUnformatted(text)) {
    return (
      <Text style={style}>
        {prefix}
        {stripNonLatinScript(text)}
      </Text>
    );
  }

  const blocks = parseRichText(text);
  const needsBoldItalic = hasBoldItalic(blocks);
  const usedFamilies = new Set<NotoFontFamily>();
  for (const b of blocks) {
    for (const r of b.runs) {
      if (r.fontFamily) usedFamilies.add(r.fontFamily);
    }
  }
  if (needsBoldItalic) {
    registerNotoFonts(fontFamily, ['regular', 'bold', 'italic', 'boldItalic']);
  }
  for (const fam of usedFamilies) {
    if (fam !== fontFamily) {
      registerNotoFonts(
        fam,
        needsBoldItalic ? ['regular', 'bold', 'italic', 'boldItalic'] : ['regular', 'bold', 'italic']
      );
    }
  }

  if (inlineOnly && blocks.length === 1 && blocks[0].type === 'paragraph') {
    const alignStyle =
      blocks[0].align !== 'left' ? { textAlign: blocks[0].align } : undefined;
    return (
      <Text style={alignStyle ? [style, alignStyle] : style}>
        {prefix}
        {renderRuns(blocks[0].runs, accentColor, underlineLinks)}
      </Text>
    );
  }

  const blockNumbers = blocks.reduce<number[]>((acc, block, idx) => {
    if (block.type === 'numbered') {
      const prev = idx > 0 && blocks[idx - 1].type === 'numbered' ? acc[idx - 1] : 0;
      acc.push(prev + 1);
    } else {
      acc.push(0);
    }
    return acc;
  }, []);

  return (
    <View>
      {blocks.map((block, bIdx) => {
        const alignStyle =
          block.align !== 'left' ? { textAlign: block.align } : undefined;
        const textStyle = alignStyle ? [style, alignStyle] : style;

        if (block.type === 'bullet') {
          return (
            <View
              key={bIdx}
              style={{ flexDirection: 'row', marginBottom: 1.5 }}
            >
              <Text style={[style, { width: 11 }]}>•</Text>
              <Text style={[textStyle, { flex: 1 }]}>
                {renderRuns(block.runs, accentColor, underlineLinks)}
              </Text>
            </View>
          );
        }

        if (block.type === 'numbered') {
          return (
            <View
              key={bIdx}
              style={{ flexDirection: 'row', marginBottom: 1.5 }}
            >
              <Text style={[style, { width: 14 }]}>{blockNumbers[bIdx]}.</Text>
              <Text style={[textStyle, { flex: 1 }]}>
                {renderRuns(block.runs, accentColor, underlineLinks)}
              </Text>
            </View>
          );
        }

        return (
          <Text
            key={bIdx}
            style={[textStyle, bIdx < blocks.length - 1 ? { marginBottom: 2 } : undefined]}
          >
            {renderRuns(block.runs, accentColor, underlineLinks)}
          </Text>
        );
      })}
    </View>
  );
}

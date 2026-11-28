import { DocumentMeta, DocumentSection, LayoutSettings } from '@/lib/documents/types';
import { fromPlainText } from './markup';

export function isRichTextEnabled(
  metaOrLayout?: DocumentMeta | LayoutSettings | null
): boolean {
  if (!metaOrLayout) return false;
  if ('id' in metaOrLayout || 'title' in metaOrLayout) {
    const meta = metaOrLayout as DocumentMeta;
    const ls = meta.layoutSettings || meta.layout_settings;
    return ls?.richText === true;
  }
  return (metaOrLayout as LayoutSettings).richText === true;
}

/**
 * Escapes legacy plain-text documents (which lack layoutSettings.richText === true)
 * so literal characters like __init__, *args, [0](x), leading "- ", {center}, and \
 * are preserved verbatim instead of being interpreted as rich-text markup.
 */
export function escapeLegacyRichTextSections(
  sections: DocumentSection[],
  metaOrLayout?: DocumentMeta | LayoutSettings | null
): { sections: DocumentSection[]; migrated: boolean } {
  if (isRichTextEnabled(metaOrLayout)) {
    return { sections, migrated: false };
  }

  const escaped = sections.map((sec) => {
    const kind = sec.sectionType || (sec as any).section_type;
    const content = (sec.content || {}) as Record<string, any>;
    let changed = false;
    const nextContent: Record<string, any> = { ...content };

    if ((kind === 'summary' || kind === 'custom') && typeof content.text === 'string') {
      const esc = fromPlainText(content.text);
      if (esc !== content.text) {
        nextContent.text = esc;
        changed = true;
      }
    }

    if (Array.isArray(content.entries)) {
      const nextEntries = content.entries.map((entry: any) => {
        if (!entry || typeof entry !== 'object') return entry;
        let entryChanged = false;
        const nextEntry = { ...entry };
        if (typeof entry.description === 'string') {
          const esc = fromPlainText(entry.description);
          if (esc !== entry.description) {
            nextEntry.description = esc;
            entryChanged = true;
          }
        }
        if (typeof entry.text === 'string') {
          const esc = fromPlainText(entry.text);
          if (esc !== entry.text) {
            nextEntry.text = esc;
            entryChanged = true;
          }
        }
        if (Array.isArray(entry.bullets)) {
          const nextBullets = entry.bullets.map((b: any) => {
            if (typeof b !== 'string') return b;
            const esc = fromPlainText(b);
            if (esc !== b) entryChanged = true;
            return esc;
          });
          if (entryChanged) nextEntry.bullets = nextBullets;
        }
        if (entryChanged) changed = true;
        return entryChanged ? nextEntry : entry;
      });
      if (changed) nextContent.entries = nextEntries;
    }

    return changed ? { ...sec, content: nextContent as any } : sec;
  });

  return { sections: escaped, migrated: true };
}

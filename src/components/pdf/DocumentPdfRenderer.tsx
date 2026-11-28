import React from 'react';
import { DocumentMeta, DocumentSection } from '@/lib/documents/types';
import { escapeLegacyRichTextSections } from '@/lib/rich-text/compat';
import { AtsSingleColumnTemplate } from './templates/AtsSingleColumn';
import { ModernProfessionalTemplate } from './templates/ModernProfessional';
import { AcademicCvTemplate } from './templates/AcademicCv';

interface DocumentPdfRendererProps {
  meta: DocumentMeta;
  sections: DocumentSection[];
}

export function DocumentPdfRenderer({ meta, sections }: DocumentPdfRendererProps) {
  const templateId = meta.templateId || (meta as any).template_id;
  const { sections: normalizedSections } = escapeLegacyRichTextSections(sections, meta);
  switch (templateId) {
    case 'modern_professional':
      return <ModernProfessionalTemplate meta={meta} sections={normalizedSections} />;
    case 'academic_cv':
      return <AcademicCvTemplate meta={meta} sections={normalizedSections} />;
    case 'ats_single_column':
    default:
      return <AtsSingleColumnTemplate meta={meta} sections={normalizedSections} />;
  }
}

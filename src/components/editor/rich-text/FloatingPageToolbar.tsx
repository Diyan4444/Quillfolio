'use client';

import React, { useState } from 'react';
import { Bold, Italic, Underline, Link2, Palette } from 'lucide-react';
import { useRichTextContext } from './RichTextContext';
import {
  isRichFontFamily,
  RICH_COLOR_SWATCHES,
  RICH_FONT_FAMILIES,
  RICH_FONT_SIZES,
  type RichColorSwatchId,
} from '@/lib/rich-text/markup';

export interface FloatingToolbarAnchor {
  top: number;
  left: number;
}

export function FloatingPageToolbar({
  anchor,
  onDismiss,
}: {
  anchor: FloatingToolbarAnchor | null;
  onDismiss: () => void;
}) {
  const ctx = useRichTextContext();
  const [colorOpen, setColorOpen] = useState(false);

  if (!anchor || !ctx || !ctx.activeState.active) return null;

  const state = ctx.activeState;
  const handle = ctx.activeHandleRef.current;

  return (
    <div
      data-testid="page-floating-toolbar"
      role="toolbar"
      aria-label="Selection formatting"
      style={{
        top: `${Math.max(8, anchor.top)}px`,
        left: `${Math.max(8, anchor.left)}px`,
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onDismiss();
        }
      }}
      className="fixed z-40 -translate-x-1/2 -translate-y-full px-2 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#9E4857] shadow-lg flex items-center gap-1"
    >
      <button
        id="float-rt-bold"
        type="button"
        aria-label="Bold"
        aria-pressed={state.bold}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => handle?.toggleMark('bold')}
        className={`w-8 h-8 flex items-center justify-center rounded border text-xs ${
          state.bold
            ? 'bg-[#9E4857]/15 border-[#9E4857] text-[#800021]'
            : 'bg-[#FFFDF9] border-[#D8D0C5] text-[#24221F] hover:bg-[#EFE8DE]'
        }`}
      >
        <Bold className="w-3.5 h-3.5" aria-hidden="true" />
      </button>

      <button
        id="float-rt-italic"
        type="button"
        aria-label="Italic"
        aria-pressed={state.italic}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => handle?.toggleMark('italic')}
        className={`w-8 h-8 flex items-center justify-center rounded border text-xs ${
          state.italic
            ? 'bg-[#9E4857]/15 border-[#9E4857] text-[#800021]'
            : 'bg-[#FFFDF9] border-[#D8D0C5] text-[#24221F] hover:bg-[#EFE8DE]'
        }`}
      >
        <Italic className="w-3.5 h-3.5" aria-hidden="true" />
      </button>

      <button
        id="float-rt-underline"
        type="button"
        aria-label="Underline"
        aria-pressed={state.underline}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => handle?.toggleMark('underline')}
        className={`w-8 h-8 flex items-center justify-center rounded border text-xs ${
          state.underline
            ? 'bg-[#9E4857]/15 border-[#9E4857] text-[#800021]'
            : 'bg-[#FFFDF9] border-[#D8D0C5] text-[#24221F] hover:bg-[#EFE8DE]'
        }`}
      >
        <Underline className="w-3.5 h-3.5" aria-hidden="true" />
      </button>

      <button
        id="float-rt-link"
        type="button"
        aria-label="Insert or edit link"
        aria-pressed={Boolean(state.link)}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          ctx.setLinkPopoverOpen(true);
        }}
        className={`w-8 h-8 flex items-center justify-center rounded border text-xs ${
          state.link
            ? 'bg-[#9E4857]/15 border-[#9E4857] text-[#800021]'
            : 'bg-[#FFFDF9] border-[#D8D0C5] text-[#24221F] hover:bg-[#EFE8DE]'
        }`}
      >
        <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
      </button>

      <div className="relative">
        <button
          id="float-rt-color"
          type="button"
          aria-label="Text colour"
          aria-pressed={Boolean(state.color) || colorOpen}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setColorOpen((prev) => !prev)}
          className="w-8 h-8 flex items-center justify-center rounded border border-[#D8D0C5] bg-[#FFFDF9] text-[#24221F] hover:bg-[#EFE8DE]"
        >
          <Palette className="w-3.5 h-3.5" aria-hidden="true" />
        </button>

        {colorOpen && (
          <div
            role="dialog"
            aria-label="Selection colour"
            className="absolute left-0 top-full mt-1 p-1.5 rounded-lg bg-[#FFFDF9] border border-[#D8D0C5] shadow-md flex items-center gap-1 z-50"
          >
            {(Object.keys(RICH_COLOR_SWATCHES) as RichColorSwatchId[]).map((id) => (
              <button
                key={id}
                id={`float-rt-color-${id}`}
                type="button"
                aria-label={`Colour ${RICH_COLOR_SWATCHES[id].label}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  handle?.setColor(id, ctx.savedRangeRef.current);
                  setColorOpen(false);
                }}
                className="w-6 h-6 rounded-full border border-[#D8D0C5] hover:scale-110 transition-transform"
                style={{ backgroundColor: RICH_COLOR_SWATCHES[id].hex }}
              />
            ))}
          </div>
        )}
      </div>

      <select
        id="float-rt-size"
        aria-label="Selection font size"
        value={state.fontSize !== null && state.fontSize !== undefined ? String(state.fontSize) : ''}
        onChange={(e) => {
          const val = e.target.value;
          handle?.setFontSize(val ? Number(val) : null, ctx.savedRangeRef.current);
        }}
        className="h-8 px-1.5 rounded border border-[#D8D0C5] bg-[#FFFDF9] text-[#24221F] text-xs"
      >
        <option value="">Size</option>
        {RICH_FONT_SIZES.map((sz) => (
          <option key={sz} value={String(sz)}>
            {sz} pt
          </option>
        ))}
      </select>

      <select
        id="float-rt-font"
        aria-label="Selection font family"
        value={state.fontFamily ?? ''}
        onChange={(e) => {
          const val = e.target.value;
          handle?.setFontFamily(val && isRichFontFamily(val) ? val : null, ctx.savedRangeRef.current);
        }}
        className="h-8 px-1.5 rounded border border-[#D8D0C5] bg-[#FFFDF9] text-[#24221F] text-xs max-w-[105px]"
      >
        <option value="">Font</option>
        {RICH_FONT_FAMILIES.map((f) => (
          <option key={f} value={f}>
            {f}
          </option>
        ))}
      </select>
    </div>
  );
}

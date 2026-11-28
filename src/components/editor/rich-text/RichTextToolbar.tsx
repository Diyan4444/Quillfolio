'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Bold,
  Italic,
  Underline,
  Link2,
  List,
  ListOrdered,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  RemoveFormatting,
  Undo2,
  Redo2,
} from 'lucide-react';
import { useRichTextContext } from './RichTextContext';
import { isAllowedRichUrl } from '@/lib/rich-text/markup';

interface ToolbarButtonDef {
  id: string;
  label: string;
  pressed?: boolean;
  disabled: boolean;
  onClick: () => void;
  icon: React.ReactNode;
}

export function RichTextToolbar() {
  const ctx = useRichTextContext();
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const urlInputRef = useRef<HTMLInputElement | null>(null);

  const state = ctx?.activeState;
  const isFieldFocused = Boolean(state?.active);

  useEffect(() => {
    if (ctx?.linkPopoverOpen) {
      const existingUrl = state?.link || 'https://';
      queueMicrotask(() => {
        setUrlInput(existingUrl);
        setUrlError(null);
        urlInputRef.current?.focus();
      });
    }
  }, [ctx?.linkPopoverOpen, state?.link]);

  if (!ctx) return null;

  const handle = ctx.activeHandleRef.current;

  const openLinkPopover = () => {
    if (!handle) return;
    ctx.setSavedRange(handle.saveSelection());
    ctx.setLinkPopoverOpen(!ctx.linkPopoverOpen);
  };

  const handleApplyLink = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!isAllowedRichUrl(trimmed)) {
      setUrlError('URL must start with https://, http://, mailto:, or tel:');
      return;
    }
    ctx.activeHandleRef.current?.applyLink(trimmed, ctx.savedRangeRef.current);
    ctx.setLinkPopoverOpen(false);
    ctx.activeHandleRef.current?.focus();
  };

  const handleRemoveLink = () => {
    ctx.activeHandleRef.current?.removeLink(ctx.savedRangeRef.current);
    ctx.setLinkPopoverOpen(false);
    ctx.activeHandleRef.current?.focus();
  };

  const buttons: ToolbarButtonDef[] = [
    {
      id: 'rt-bold',
      label: 'Bold (Ctrl+B)',
      pressed: Boolean(state?.bold),
      disabled: !isFieldFocused,
      onClick: () => handle?.toggleMark('bold'),
      icon: <Bold className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'rt-italic',
      label: 'Italic (Ctrl+I)',
      pressed: Boolean(state?.italic),
      disabled: !isFieldFocused,
      onClick: () => handle?.toggleMark('italic'),
      icon: <Italic className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'rt-underline',
      label: 'Underline (Ctrl+U)',
      pressed: Boolean(state?.underline),
      disabled: !isFieldFocused,
      onClick: () => handle?.toggleMark('underline'),
      icon: <Underline className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'rt-link',
      label: 'Insert or edit link (Ctrl+K)',
      pressed: Boolean(state?.link),
      disabled: !isFieldFocused,
      onClick: openLinkPopover,
      icon: <Link2 className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'rt-bullet-list',
      label: 'Bulleted list (Ctrl+Shift+8)',
      pressed: state?.blockType === 'bullet',
      disabled: !isFieldFocused || !state?.supportsLists,
      onClick: () => handle?.toggleList('bullet'),
      icon: <List className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'rt-numbered-list',
      label: 'Numbered list (Ctrl+Shift+7)',
      pressed: state?.blockType === 'numbered',
      disabled: !isFieldFocused || !state?.supportsLists,
      onClick: () => handle?.toggleList('numbered'),
      icon: <ListOrdered className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'rt-align-left',
      label: 'Align left (Ctrl+Shift+L)',
      pressed: isFieldFocused && state?.align === 'left',
      disabled: !isFieldFocused,
      onClick: () => handle?.setAlign('left'),
      icon: <AlignLeft className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'rt-align-center',
      label: 'Align center (Ctrl+Shift+E)',
      pressed: isFieldFocused && state?.align === 'center',
      disabled: !isFieldFocused,
      onClick: () => handle?.setAlign('center'),
      icon: <AlignCenter className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'rt-align-right',
      label: 'Align right (Ctrl+Shift+R)',
      pressed: isFieldFocused && state?.align === 'right',
      disabled: !isFieldFocused,
      onClick: () => handle?.setAlign('right'),
      icon: <AlignRight className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'rt-align-justify',
      label: 'Justify (Ctrl+Shift+J)',
      pressed: isFieldFocused && state?.align === 'justify',
      disabled: !isFieldFocused,
      onClick: () => handle?.setAlign('justify'),
      icon: <AlignJustify className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'rt-clear',
      label: 'Clear formatting',
      disabled: !isFieldFocused,
      onClick: () => handle?.clearFormatting(),
      icon: <RemoveFormatting className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'rt-undo',
      label: 'Undo (Ctrl+Z)',
      disabled: !ctx.canUndo,
      onClick: () => ctx.onUndo(),
      icon: <Undo2 className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'rt-redo',
      label: 'Redo (Ctrl+Y)',
      disabled: !ctx.canRedo,
      onClick: () => ctx.onRedo(),
      icon: <Redo2 className="w-4 h-4" aria-hidden="true" />,
    },
  ];

  // Roving tabindex across all toolbar buttons
  const handleToolbarKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const len = buttons.length;
    let nextIdx = focusedIndex;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      nextIdx = (focusedIndex + 1) % len;
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      nextIdx = (focusedIndex - 1 + len) % len;
    } else if (e.key === 'Home') {
      e.preventDefault();
      nextIdx = 0;
    } else if (e.key === 'End') {
      e.preventDefault();
      nextIdx = len - 1;
    } else {
      return;
    }
    setFocusedIndex(nextIdx);
    const btn = toolbarRef.current?.querySelectorAll<HTMLButtonElement>('button[data-rt-btn]')[nextIdx];
    btn?.focus();
  };

  return (
    <div className="sticky top-0 z-20 px-2.5 py-2 mb-3 bg-[#FFFDF9] border border-[#D8D0C5] rounded-lg shadow-xs">
      <div
        ref={toolbarRef}
        role="toolbar"
        aria-label="Rich text formatting"
        aria-describedby={!isFieldFocused ? 'rt-toolbar-hint' : undefined}
        onKeyDown={handleToolbarKeyDown}
        className="flex flex-wrap items-center gap-1"
      >
        {buttons.map((btn, idx) => (
          <button
            key={btn.id}
            id={btn.id}
            data-rt-btn
            type="button"
            tabIndex={idx === focusedIndex ? 0 : -1}
            aria-label={btn.label}
            title={btn.label}
            aria-pressed={btn.pressed}
            disabled={btn.disabled}
            onMouseDown={(e) => {
              // Preserve selection inside contenteditable
              e.preventDefault();
            }}
            onFocus={() => setFocusedIndex(idx)}
            onClick={btn.onClick}
            className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-md border text-xs transition-colors focus:outline-none focus:ring-2 focus:ring-[#800021] ${
              btn.pressed
                ? 'bg-[#9E4857]/15 border-[#9E4857] text-[#800021]'
                : 'bg-[#FFFDF9] border-[#D8D0C5] text-[#24221F] hover:bg-[#EFE8DE]'
            } disabled:opacity-40 disabled:cursor-not-allowed`}
          >
            {btn.icon}
          </button>
        ))}
      </div>

      {!isFieldFocused && (
        <p id="rt-toolbar-hint" className="text-[11px] text-[#706A63] mt-1">
          Focus a summary, bullet, or description field to enable text formatting.
        </p>
      )}

      {ctx.linkPopoverOpen && (
        <form
          onSubmit={handleApplyLink}
          role="dialog"
          aria-label="Insert link"
          className="mt-2 p-2.5 rounded-lg bg-[#EFE8DE] border border-[#D8D0C5] flex flex-wrap items-center gap-2"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              ctx.setLinkPopoverOpen(false);
              ctx.activeHandleRef.current?.focus();
            }
          }}
        >
          <label htmlFor="rt-link-url" className="sr-only">
            Link URL
          </label>
          <input
            ref={urlInputRef}
            id="rt-link-url"
            type="text"
            value={urlInput}
            onChange={(e) => {
              setUrlInput(e.target.value);
              setUrlError(null);
            }}
            placeholder="https://example.com"
            className="flex-1 min-w-[180px] min-h-[36px] px-2.5 py-1 rounded border border-[#6B6B6B] bg-[#FFFFFF] text-[#0B0B0B] text-xs"
          />
          <button
            type="submit"
            className="min-h-[36px] px-3 py-1 rounded bg-[#800021] hover:bg-[#881144] text-[#FFFFFF] text-xs font-semibold"
          >
            Apply link
          </button>
          {state?.link && (
            <button
              type="button"
              onClick={handleRemoveLink}
              className="min-h-[36px] px-2.5 py-1 rounded border border-[#6B6B6B] bg-[#FFFDF9] text-[#24221F] text-xs font-medium"
            >
              Remove
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              ctx.setLinkPopoverOpen(false);
              ctx.activeHandleRef.current?.focus();
            }}
            className="min-h-[36px] px-2.5 py-1 rounded border border-[#D8D0C5] bg-[#FFFDF9] text-[#24221F] text-xs"
          >
            Cancel
          </button>
          {urlError && (
            <p role="alert" className="w-full text-[11px] text-[#800021] font-semibold">
              {urlError}
            </p>
          )}
        </form>
      )}
    </div>
  );
}

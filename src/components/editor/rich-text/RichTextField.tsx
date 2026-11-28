'use client';

import React, { useCallback, useEffect, useRef } from 'react';
import {
  RICH_COLOR_SWATCHES,
  RichColorSwatchId,
  RichFontFamily,
  RichTextAlign,
  RichTextBlock,
  RichTextBlockType,
  RichTextRun,
  extractPlainText,
  isAllowedRichUrl,
  isRichColorSwatchId,
  isRichFontFamily,
  isValidRichFontSize,
  parseRichText,
  sanitizeHtmlToPlainText,
  serializeRichText,
} from '@/lib/rich-text/markup';
import { ActiveRichTextState, RichTextFieldHandle, useRichTextContext } from './RichTextContext';

interface RichTextFieldProps {
  value: string;
  onChange: (nextValue: string, coalesceKey?: string) => void;
  coalesceKey?: string;
  maxLength?: number;
  ariaLabel: string;
  ariaInvalid?: boolean;
  ariaDescribedBy?: string;
  placeholder?: string;
  minRows?: number;
  supportsLists?: boolean;
  className?: string;
  id?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function runsToHtml(runs: RichTextRun[]): string {
  if (!runs || runs.length === 0) return '<br>';
  return runs
    .map((r) => {
      let html = escapeHtml(r.text);
      if (r.underline) html = `<u>${html}</u>`;
      if (r.italic) html = `<em>${html}</em>`;
      if (r.bold) html = `<strong>${html}</strong>`;
      if (r.fontFamily || r.fontSize !== undefined || r.color) {
        const attrs: string[] = [];
        const styles: string[] = [];
        if (r.fontFamily) {
          attrs.push(`data-rt-font="${escapeHtml(r.fontFamily)}"`);
          styles.push(`font-family:'${escapeHtml(r.fontFamily)}',sans-serif`);
        }
        if (r.fontSize !== undefined) {
          attrs.push(`data-rt-size="${r.fontSize}"`);
          styles.push(`font-size:${Math.round((r.fontSize / 9.5) * 12)}px`);
        }
        if (r.color && isRichColorSwatchId(r.color)) {
          attrs.push(`data-rt-color="${r.color}"`);
          styles.push(`color:${RICH_COLOR_SWATCHES[r.color].hex}`);
        }
        html = `<span ${attrs.join(' ')} style="${styles.join(';')}">${html}</span>`;
      }
      if (r.link && isAllowedRichUrl(r.link)) {
        html = `<a href="${escapeHtml(r.link)}" class="underline text-[#800021]">${html}</a>`;
      }
      return html;
    })
    .join('');
}

export function richBlocksToHtml(blocks: RichTextBlock[]): string {
  if (!blocks || blocks.length === 0) return '<p><br></p>';
  const parts: string[] = [];
  let i = 0;
  while (i < blocks.length) {
    const b = blocks[i];
    const alignAttr = b.align !== 'left' ? ` style="text-align:${b.align}"` : '';
    if (b.type === 'bullet' || b.type === 'numbered') {
      const tag = b.type === 'bullet' ? 'ul' : 'ol';
      const listClass =
        b.type === 'bullet' ? 'list-disc pl-5 my-0.5' : 'list-decimal pl-5 my-0.5';
      let items = '';
      while (i < blocks.length && blocks[i].type === b.type) {
        const itemAlign = blocks[i].align !== 'left' ? ` style="text-align:${blocks[i].align}"` : '';
        items += `<li${itemAlign}>${runsToHtml(blocks[i].runs)}</li>`;
        i++;
      }
      parts.push(`<${tag} class="${listClass}">${items}</${tag}>`);
    } else {
      parts.push(`<p${alignAttr}>${runsToHtml(b.runs)}</p>`);
      i++;
    }
  }
  return parts.join('');
}

function extractInlineRunsFromNode(node: Node, inherited: Omit<RichTextRun, 'text'> = {}): RichTextRun[] {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = (node.textContent || '').replace(/\u00a0/g, ' ');
    return text ? [{ text, ...inherited }] : [];
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return [];
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === 'br') return [];

  const nextState: Omit<RichTextRun, 'text'> = { ...inherited };
  if (tag === 'b' || tag === 'strong' || el.style.fontWeight === 'bold' || Number(el.style.fontWeight) >= 600) {
    nextState.bold = true;
  }
  if (tag === 'i' || tag === 'em' || el.style.fontStyle === 'italic') {
    nextState.italic = true;
  }
  if (tag === 'u' || el.style.textDecoration.includes('underline')) {
    nextState.underline = true;
  }
  if (tag === 'a') {
    const href = el.getAttribute('href') || '';
    if (isAllowedRichUrl(href)) {
      nextState.link = href;
    }
  }
  const rtFont = el.getAttribute('data-rt-font');
  if (rtFont && isRichFontFamily(rtFont)) {
    nextState.fontFamily = rtFont;
  }
  const rtSize = el.getAttribute('data-rt-size');
  if (rtSize && isValidRichFontSize(Number(rtSize))) {
    nextState.fontSize = Number(rtSize);
  }
  const rtColor = el.getAttribute('data-rt-color');
  if (rtColor && isRichColorSwatchId(rtColor)) {
    nextState.color = rtColor;
  }

  const out: RichTextRun[] = [];
  el.childNodes.forEach((child) => {
    out.push(...extractInlineRunsFromNode(child, nextState));
  });
  return out;
}

function readAlignFromElement(el: HTMLElement): RichTextAlign {
  const align = el.style.textAlign;
  if (align === 'center' || align === 'right' || align === 'justify') return align;
  return 'left';
}

export function domToRichBlocks(root: HTMLElement): RichTextBlock[] {
  const blocks: RichTextBlock[] = [];
  let inlineBuffer: RichTextRun[] = [];

  const flushInlineBuffer = () => {
    if (inlineBuffer.length > 0) {
      blocks.push({ type: 'paragraph', align: 'left', runs: inlineBuffer });
      inlineBuffer = [];
    }
  };

  root.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      const txt = (child.textContent || '').replace(/\u00a0/g, ' ');
      if (txt) inlineBuffer.push({ text: txt });
      return;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) return;
    const el = child as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'ul' || tag === 'ol') {
      flushInlineBuffer();
      const listType: RichTextBlockType = tag === 'ul' ? 'bullet' : 'numbered';
      el.childNodes.forEach((li) => {
        if (li.nodeType === Node.ELEMENT_NODE && (li as HTMLElement).tagName.toLowerCase() === 'li') {
          const liEl = li as HTMLElement;
          blocks.push({
            type: listType,
            align: readAlignFromElement(liEl),
            runs: extractInlineRunsFromNode(liEl),
          });
        }
      });
    } else if (tag === 'p' || tag === 'div' || tag === 'li') {
      flushInlineBuffer();
      blocks.push({
        type: 'paragraph',
        align: readAlignFromElement(el),
        runs: extractInlineRunsFromNode(el),
      });
    } else {
      inlineBuffer.push(...extractInlineRunsFromNode(el));
    }
  });

  flushInlineBuffer();
  if (blocks.length === 0) {
    return [{ type: 'paragraph', align: 'left', runs: [] }];
  }
  return blocks;
}

export function RichTextField({
  value,
  onChange,
  coalesceKey,
  maxLength,
  ariaLabel,
  ariaInvalid,
  ariaDescribedBy,
  placeholder,
  minRows = 3,
  supportsLists = true,
  className = '',
  id,
}: RichTextFieldProps) {
  const ctx = useRichTextContext();
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastEmittedRef = useRef<string>(value);
  const handleRef = useRef<RichTextFieldHandle | null>(null);

  // Sync external value (Undo/Redo, Reset, Import) into DOM without disrupting active typing caret
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (value !== lastEmittedRef.current || el.innerHTML === '') {
      el.innerHTML = richBlocksToHtml(parseRichText(value));
      lastEmittedRef.current = value;
    }
  }, [value]);

  const emitFromDom = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const blocks = domToRichBlocks(el);
    const serialized = serializeRichText(blocks);
    if (maxLength !== undefined && extractPlainText(serialized).length > maxLength) {
      // Revert to last valid value if over visible limit
      el.innerHTML = richBlocksToHtml(parseRichText(lastEmittedRef.current));
      return;
    }
    if (serialized !== lastEmittedRef.current) {
      lastEmittedRef.current = serialized;
      onChange(serialized, coalesceKey);
    }
  }, [coalesceKey, maxLength, onChange]);

  const getCurrentBlockElement = useCallback((): HTMLElement | null => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0) return null;
    let node: Node | null = sel.anchorNode;
    while (node && node !== el) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const tag = (node as HTMLElement).tagName.toLowerCase();
        if (tag === 'li' || tag === 'p' || tag === 'div') {
          return node as HTMLElement;
        }
      }
      node = node.parentNode;
    }
    return null;
  }, []);

  const getState = useCallback((): ActiveRichTextState => {
    const el = editorRef.current;
    const sel = typeof window !== 'undefined' ? window.getSelection() : null;
    const active = Boolean(el && document.activeElement === el);
    let bold = false;
    let italic = false;
    let underline = false;
    let link: string | null = null;
    let fontFamily: RichFontFamily | null = null;
    let fontSize: number | null = null;
    let color: RichColorSwatchId | null = null;
    let blockType: RichTextBlockType = 'paragraph';
    let align: RichTextAlign = 'left';

    if (active && sel && sel.rangeCount > 0) {
      try {
        bold = document.queryCommandState('bold');
        italic = document.queryCommandState('italic');
        underline = document.queryCommandState('underline');
      } catch {}

      let node: Node | null = sel.anchorNode;
      while (node && node !== el) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          const h = node as HTMLElement;
          const tag = h.tagName.toLowerCase();
          if (tag === 'a' && !link) link = h.getAttribute('href');
          const rf = h.getAttribute('data-rt-font');
          if (rf && !fontFamily && isRichFontFamily(rf)) fontFamily = rf;
          const rs = h.getAttribute('data-rt-size');
          if (rs && fontSize === null && isValidRichFontSize(Number(rs))) fontSize = Number(rs);
          const rc = h.getAttribute('data-rt-color');
          if (rc && !color && isRichColorSwatchId(rc)) color = rc;
          if (tag === 'ul') blockType = 'bullet';
          if (tag === 'ol') blockType = 'numbered';
          if ((tag === 'p' || tag === 'li' || tag === 'div') && align === 'left') {
            align = readAlignFromElement(h);
          }
        }
        node = node.parentNode;
      }
    }

    return {
      active,
      bold,
      italic,
      underline,
      link,
      fontFamily,
      fontSize,
      color,
      blockType,
      align,
      supportsLists,
    };
  }, [supportsLists]);

  const restoreSelectionForCommand = useCallback(
    (explicitRange?: Range | null) => {
      const el = editorRef.current;
      if (!el) return;
      const sel = window.getSelection();
      const wasInside = Boolean(
        sel && sel.rangeCount > 0 && el.contains(sel.getRangeAt(0).commonAncestorContainer)
      );
      el.focus({ preventScroll: true });
      if (!sel) return;
      const candidate = explicitRange || (!wasInside ? ctx?.savedRangeRef.current : null);
      if (candidate && el.contains(candidate.commonAncestorContainer)) {
        sel.removeAllRanges();
        sel.addRange(candidate);
      }
    },
    [ctx]
  );

  const toggleMark = useCallback(
    (mark: 'bold' | 'italic' | 'underline') => {
      const el = editorRef.current;
      if (!el) return;
      restoreSelectionForCommand();
      document.execCommand(mark, false);
      emitFromDom();
      ctx?.refreshToolbarState();
    },
    [ctx, emitFromDom, restoreSelectionForCommand]
  );

  const toggleList = useCallback(
    (listType: 'bullet' | 'numbered') => {
      if (!supportsLists) return;
      const el = editorRef.current;
      if (!el) return;
      restoreSelectionForCommand();
      document.execCommand(listType === 'bullet' ? 'insertUnorderedList' : 'insertOrderedList', false);
      // Ensure list styling class on created ul/ol
      el.querySelectorAll('ul').forEach((u) => {
        u.className = 'list-disc pl-5 my-0.5';
      });
      el.querySelectorAll('ol').forEach((o) => {
        o.className = 'list-decimal pl-5 my-0.5';
      });
      emitFromDom();
      ctx?.refreshToolbarState();
    },
    [ctx, emitFromDom, restoreSelectionForCommand, supportsLists]
  );

  const setAlign = useCallback(
    (align: RichTextAlign) => {
      const el = editorRef.current;
      if (!el) return;
      el.focus();
      const blockEl = getCurrentBlockElement();
      if (blockEl) {
        blockEl.style.textAlign = align === 'left' ? '' : align;
      } else {
        const cmd =
          align === 'center'
            ? 'justifyCenter'
            : align === 'right'
            ? 'justifyRight'
            : align === 'justify'
            ? 'justifyFull'
            : 'justifyLeft';
        document.execCommand(cmd, false);
      }
      emitFromDom();
      ctx?.refreshToolbarState();
    },
    [ctx, emitFromDom, getCurrentBlockElement]
  );

  const applyLink = useCallback(
    (url: string, savedRange?: Range | null) => {
      const el = editorRef.current;
      if (!el || !isAllowedRichUrl(url)) return;
      el.focus();
      const sel = window.getSelection();
      if (savedRange && sel) {
        sel.removeAllRanges();
        sel.addRange(savedRange);
      }
      if (sel && sel.isCollapsed) {
        const a = document.createElement('a');
        a.href = url;
        a.className = 'underline text-[#800021]';
        a.textContent = url;
        const range = sel.getRangeAt(0);
        range.insertNode(a);
        range.setStartAfter(a);
        range.collapse(true);
      } else {
        document.execCommand('createLink', false, url);
        el.querySelectorAll('a').forEach((a) => {
          a.className = 'underline text-[#800021]';
        });
      }
      emitFromDom();
      ctx?.refreshToolbarState();
    },
    [ctx, emitFromDom, restoreSelectionForCommand]
  );

  const removeLink = useCallback(
    (savedRange?: Range | null) => {
      const el = editorRef.current;
      if (!el) return;
      el.focus();
      const sel = window.getSelection();
      if (savedRange && sel) {
        sel.removeAllRanges();
        sel.addRange(savedRange);
      }
      document.execCommand('unlink', false);
      emitFromDom();
      ctx?.refreshToolbarState();
    },
    [ctx, emitFromDom, restoreSelectionForCommand]
  );

  const applySpanMark = useCallback(
    (attr: 'data-rt-font' | 'data-rt-size' | 'data-rt-color', val: string | null, savedRange?: Range | null) => {
      const el = editorRef.current;
      if (!el) return;
      restoreSelectionForCommand(savedRange);
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;

      if (sel.isCollapsed) {
        const range = document.createRange();
        range.selectNodeContents(el);
        sel.removeAllRanges();
        sel.addRange(range);
      }

      const range = sel.getRangeAt(0);
      if (val === null) {
        el.querySelectorAll<HTMLElement>(`span[${attr}]`).forEach((sp) => {
          sp.removeAttribute(attr);
          if (attr === 'data-rt-font') sp.style.fontFamily = '';
          if (attr === 'data-rt-size') sp.style.fontSize = '';
          if (attr === 'data-rt-color') sp.style.color = '';
        });
      } else {
        const span = document.createElement('span');
        span.setAttribute(attr, val);
        if (attr === 'data-rt-font') span.style.fontFamily = `'${val}', sans-serif`;
        if (attr === 'data-rt-size') span.style.fontSize = `${Math.round((Number(val) / 9.5) * 12)}px`;
        if (attr === 'data-rt-color' && isRichColorSwatchId(val)) {
          span.style.color = RICH_COLOR_SWATCHES[val].hex;
        }
        const frag = range.extractContents();
        frag.querySelectorAll<HTMLElement>(`span[${attr}]`).forEach((sp) => {
          sp.removeAttribute(attr);
        });
        span.appendChild(frag);
        range.insertNode(span);
        sel.removeAllRanges();
        const nextRange = document.createRange();
        nextRange.selectNodeContents(span);
        sel.addRange(nextRange);
      }
      emitFromDom();
      ctx?.refreshToolbarState();
    },
    [ctx, emitFromDom, restoreSelectionForCommand]
  );

  const setFontFamily = useCallback(
    (family: RichFontFamily | null, savedRange?: Range | null) => applySpanMark('data-rt-font', family, savedRange),
    [applySpanMark]
  );
  const setFontSize = useCallback(
    (size: number | null, savedRange?: Range | null) =>
      applySpanMark('data-rt-size', size !== null ? String(size) : null, savedRange),
    [applySpanMark]
  );
  const setColor = useCallback(
    (color: RichColorSwatchId | null, savedRange?: Range | null) => applySpanMark('data-rt-color', color, savedRange),
    [applySpanMark]
  );

  const clearFormatting = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    restoreSelectionForCommand();
    const sel = window.getSelection();
    if (sel && sel.isCollapsed) {
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    document.execCommand('removeFormat', false);
    document.execCommand('unlink', false);
    el.querySelectorAll<HTMLElement>('span[data-rt-font], span[data-rt-size], span[data-rt-color]').forEach((sp) => {
      sp.removeAttribute('data-rt-font');
      sp.removeAttribute('data-rt-size');
      sp.removeAttribute('data-rt-color');
      sp.style.fontFamily = '';
      sp.style.fontSize = '';
      sp.style.color = '';
    });
    el.querySelectorAll<HTMLElement>('p, div, li').forEach((b) => {
      b.style.textAlign = '';
    });
    emitFromDom();
    ctx?.refreshToolbarState();
  }, [ctx, emitFromDom]);

  const saveSelection = useCallback((): Range | null => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    return sel.getRangeAt(0).cloneRange();
  }, []);

  const setVisibleRange = useCallback(
    (start: number, end: number, focusField = false): Range | null => {
      const el = editorRef.current;
      if (!el) return null;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node: Node | null = walker.nextNode();
      let pos = 0;
      let startNode: Node | null = null;
      let startOff = 0;
      let endNode: Node | null = null;
      let endOff = 0;

      while (node) {
        const len = (node.textContent || '').length;
        if (!startNode && pos + len >= start) {
          startNode = node;
          startOff = Math.max(0, start - pos);
        }
        if (startNode && pos + len >= end) {
          endNode = node;
          endOff = Math.max(0, end - pos);
          break;
        }
        pos += len;
        node = walker.nextNode();
      }

      const range = document.createRange();
      if (startNode && endNode) {
        range.setStart(startNode, startOff);
        range.setEnd(endNode, endOff);
      } else {
        range.selectNodeContents(el);
        range.collapse(start === end);
      }

      ctx?.setSavedRange(range);
      if (focusField) {
        el.focus({ preventScroll: true });
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(range);
        }
      }
      return range;
    },
    [ctx]
  );

  useEffect(() => {
    handleRef.current = {
      getState,
      toggleMark,
      toggleList,
      setAlign,
      setFontFamily,
      setFontSize,
      setColor,
      applyLink,
      removeLink,
      clearFormatting,
      saveSelection,
      setVisibleRange,
      focus: (preventScroll = false) => editorRef.current?.focus({ preventScroll }),
    };
  }, [applyLink, clearFormatting, getState, removeLink, saveSelection, setAlign, setColor, setFontFamily, setFontSize, setVisibleRange, toggleList, toggleMark]);

  useEffect(() => {
    const el = editorRef.current;
    if (!el || !ctx) return;
    const proxy: RichTextFieldHandle = {
      getState: () => handleRef.current!.getState(),
      toggleMark: (m) => handleRef.current!.toggleMark(m),
      toggleList: (l) => handleRef.current!.toggleList(l),
      setAlign: (a) => handleRef.current!.setAlign(a),
      setFontFamily: (f, r) => handleRef.current!.setFontFamily(f, r),
      setFontSize: (s, r) => handleRef.current!.setFontSize(s, r),
      setColor: (c, r) => handleRef.current!.setColor(c, r),
      applyLink: (u, r) => handleRef.current!.applyLink(u, r),
      removeLink: (r) => handleRef.current!.removeLink(r),
      clearFormatting: () => handleRef.current!.clearFormatting(),
      saveSelection: () => handleRef.current!.saveSelection(),
      setVisibleRange: (s, e, f) => handleRef.current!.setVisibleRange(s, e, f),
      focus: (p) => handleRef.current!.focus(p),
    };
    ctx.registerFieldElement(el, proxy);
    return () => ctx.unregisterFieldElement(el);
  }, [ctx]);

  // Listen to selectionchange while this field is focused
  useEffect(() => {
    const onSelectionChange = () => {
      if (editorRef.current && document.activeElement === editorRef.current) {
        ctx?.refreshToolbarState();
      }
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, [ctx]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const isCmd = e.metaKey || e.ctrlKey;
    if (!isCmd) return;

    const key = e.key.toLowerCase();
    if (e.shiftKey) {
      if (key === 'l') {
        e.preventDefault();
        setAlign('left');
      } else if (key === 'e') {
        e.preventDefault();
        setAlign('center');
      } else if (key === 'r') {
        e.preventDefault();
        setAlign('right');
      } else if (key === 'j') {
        e.preventDefault();
        setAlign('justify');
      } else if (e.key === '7' || e.key === '&') {
        e.preventDefault();
        toggleList('numbered');
      } else if (e.key === '8' || e.key === '*') {
        e.preventDefault();
        toggleList('bullet');
      }
      return;
    }

    if (key === 'b') {
      e.preventDefault();
      toggleMark('bold');
    } else if (key === 'i') {
      e.preventDefault();
      toggleMark('italic');
    } else if (key === 'u') {
      e.preventDefault();
      toggleMark('underline');
    } else if (key === 'k') {
      e.preventDefault();
      if (ctx && handleRef.current) {
        ctx.setSavedRange(handleRef.current.saveSelection());
        ctx.setLinkPopoverOpen(true);
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const rawText =
      e.clipboardData.getData('text/plain') || e.clipboardData.getData('text/html') || '';
    const clean = sanitizeHtmlToPlainText(rawText);
    if (!clean) return;
    document.execCommand('insertText', false, clean);
    emitFromDom();
  };

  const minHeightPx = Math.max(44, minRows * 20 + 16);

  return (
    <div
      ref={editorRef}
      id={id}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label={ariaLabel}
      aria-invalid={ariaInvalid}
      aria-describedby={ariaDescribedBy}
      data-placeholder={placeholder}
      style={{ minHeight: `${minHeightPx}px` }}
      onFocus={() => {
        if (handleRef.current) ctx?.registerActiveField(handleRef.current);
      }}
      onBlur={() => {
        emitFromDom();
        // Keep active field registered while interacting with the link popover
        setTimeout(() => {
          if (
            editorRef.current &&
            document.activeElement !== editorRef.current &&
            !ctx?.linkPopoverOpen &&
            handleRef.current
          ) {
            ctx?.unregisterActiveField(handleRef.current);
          }
        }, 0);
      }}
      onInput={emitFromDom}
      onKeyUp={() => ctx?.refreshToolbarState()}
      onMouseUp={() => ctx?.refreshToolbarState()}
      onTouchEnd={() => ctx?.refreshToolbarState()}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
      className={`w-full px-3 py-2 rounded border bg-[#FFFFFF] text-[#0B0B0B] text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#800021] whitespace-pre-wrap break-words ${className}`}
    />
  );
}

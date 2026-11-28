'use client';

import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import type {
  RichColorSwatchId,
  RichFontFamily,
  RichTextAlign,
  RichTextBlockType,
} from '@/lib/rich-text/markup';

export interface ActiveRichTextState {
  active: boolean;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  link: string | null;
  fontFamily: RichFontFamily | null;
  fontSize: number | null;
  color: RichColorSwatchId | null;
  blockType: RichTextBlockType;
  align: RichTextAlign;
  supportsLists: boolean;
}

export interface RichTextFieldHandle {
  getState: () => ActiveRichTextState;
  toggleMark: (mark: 'bold' | 'italic' | 'underline') => void;
  toggleList: (listType: 'bullet' | 'numbered') => void;
  setAlign: (align: RichTextAlign) => void;
  setFontFamily: (family: RichFontFamily | null, savedRange?: Range | null) => void;
  setFontSize: (size: number | null, savedRange?: Range | null) => void;
  setColor: (color: RichColorSwatchId | null, savedRange?: Range | null) => void;
  applyLink: (url: string, range?: Range | null) => void;
  removeLink: (range?: Range | null) => void;
  clearFormatting: () => void;
  saveSelection: () => Range | null;
  focus: () => void;
}

interface RichTextContextValue {
  activeHandleRef: React.MutableRefObject<RichTextFieldHandle | null>;
  activeState: ActiveRichTextState;
  linkPopoverOpen: boolean;
  setLinkPopoverOpen: (open: boolean) => void;
  savedRangeRef: React.MutableRefObject<Range | null>;
  setSavedRange: (range: Range | null) => void;
  registerActiveField: (handle: RichTextFieldHandle) => void;
  unregisterActiveField: (handle: RichTextFieldHandle) => void;
  refreshToolbarState: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

const DEFAULT_STATE: ActiveRichTextState = {
  active: false,
  bold: false,
  italic: false,
  underline: false,
  link: null,
  fontFamily: null,
  fontSize: null,
  color: null,
  blockType: 'paragraph',
  align: 'left',
  supportsLists: true,
};

const RichTextContext = createContext<RichTextContextValue | null>(null);

export function RichTextProvider({
  children,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
}: {
  children: React.ReactNode;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}) {
  const activeHandleRef = useRef<RichTextFieldHandle | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const [activeState, setActiveState] = useState<ActiveRichTextState>(DEFAULT_STATE);
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);

  const refreshToolbarState = useCallback(() => {
    const handle = activeHandleRef.current;
    if (!handle) {
      setActiveState(DEFAULT_STATE);
      return;
    }
    setActiveState(handle.getState());
  }, []);

  const registerActiveField = useCallback((handle: RichTextFieldHandle) => {
    activeHandleRef.current = handle;
    setActiveState(handle.getState());
  }, []);

  const unregisterActiveField = useCallback((handle: RichTextFieldHandle) => {
    if (activeHandleRef.current === handle) {
      activeHandleRef.current = null;
      setActiveState(DEFAULT_STATE);
    }
  }, []);

  const setSavedRange = useCallback((range: Range | null) => {
    savedRangeRef.current = range;
  }, []);

  return (
    <RichTextContext.Provider
      value={{
        activeHandleRef,
        activeState,
        linkPopoverOpen,
        setLinkPopoverOpen,
        savedRangeRef,
        setSavedRange,
        registerActiveField,
        unregisterActiveField,
        refreshToolbarState,
        onUndo,
        onRedo,
        canUndo,
        canRedo,
      }}
    >
      {children}
    </RichTextContext.Provider>
  );
}

export function useRichTextContext() {
  return useContext(RichTextContext);
}

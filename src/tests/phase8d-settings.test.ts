import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { AccountExportDataSchema, EXPORT_DATA_CATEGORIES } from '@/lib/account/export-schema';
import {
  INTERFACE_STORAGE_KEYS,
  readStoredGlassPref,
  resolveEffectiveGlass,
} from '@/lib/preferences/interface';

describe('Phase 8D Settings Export Tile Schema Parity', () => {
  it('EXPORT_DATA_CATEGORIES is derived from AccountExportDataSchema keys with friendly labels and no Website settings', () => {
    const schemaKeys = Object.keys(AccountExportDataSchema.shape);
    const tileKeys = EXPORT_DATA_CATEGORIES.map((c) => c.key);
    const tileLabels = EXPORT_DATA_CATEGORIES.map((c) => c.label);

    expect(tileKeys.length).toBe(10);
    for (const k of tileKeys) {
      expect(schemaKeys).toContain(k);
    }

    expect(tileLabels).toEqual([
      'Profile',
      'Education',
      'Experience',
      'Projects',
      'Skills',
      'Publications',
      'Achievements',
      'Certifications',
      'Custom sections',
      'Documents',
    ]);
    expect(tileLabels).not.toContain('Website settings');
  });
});

describe('Phase 8K-4 Glass Settings Parsing & Fallback', () => {
  const originalWindow = (globalThis as any).window;
  let store: Record<string, string> = {};

  beforeEach(() => {
    store = {};
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => (k in store ? store[k] : null),
        setItem: (k: string, v: string) => {
          store[k] = String(v);
        },
      },
    };
  });

  afterEach(() => {
    (globalThis as any).window = originalWindow;
  });

  it('loads all 4 glass presets plus auto, preserves old stored values, and falls back safely on unknown values', () => {
    for (const preset of ['auto', 'light', 'frosted', 'dense', 'solid'] as const) {
      store[INTERFACE_STORAGE_KEYS.glass] = preset;
      expect(readStoredGlassPref()).toBe(preset);
    }

    expect(resolveEffectiveGlass('light')).toBe('light');
    expect(resolveEffectiveGlass('frosted')).toBe('frosted');
    expect(resolveEffectiveGlass('dense')).toBe('dense');
    expect(resolveEffectiveGlass('solid')).toBe('solid');

    // Old/invalid value falls back to default ('auto')
    store[INTERFACE_STORAGE_KEYS.glass] = 'ultra-opaque-unknown';
    expect(readStoredGlassPref()).toBe('auto');

    delete store[INTERFACE_STORAGE_KEYS.glass];
    expect(readStoredGlassPref()).toBe('auto');
  });
});

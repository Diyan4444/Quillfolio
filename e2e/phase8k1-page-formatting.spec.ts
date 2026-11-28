import { test, expect, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { assertTestProjectRefAllowed } from '../src/lib/test-utils/production-guard';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const ARTIFACT_DIR = 'C:/Users/Diyan/.gemini/antigravity/brain/0476a383-8a86-41cb-a552-ce7ab883faf8';

function shotPath(name: string): string {
  if (fs.existsSync(ARTIFACT_DIR)) return path.join(ARTIFACT_DIR, name);
  return path.resolve(process.cwd(), 'reports', name);
}

async function dragWordOnSpan(page: Page, spanLocator: ReturnType<Page['locator']>, word: string) {
  const rect = await spanLocator.evaluate((el, targetWord) => {
    const textNode = el.firstChild;
    if (!textNode || textNode.nodeType !== Node.TEXT_NODE) return null;
    const text = textNode.textContent || '';
    const idx = text.indexOf(targetWord);
    if (idx < 0) return null;
    const range = document.createRange();
    range.setStart(textNode, idx);
    range.setEnd(textNode, idx + targetWord.length);
    const r = range.getBoundingClientRect();
    return { x: r.left, y: r.top + r.height / 2, w: r.width };
  }, word);

  if (!rect) throw new Error(`Word "${word}" not found in text-layer span`);
  await page.mouse.move(rect.x + 1, rect.y);
  await page.mouse.down();
  await page.mouse.move(rect.x + Math.max(8, rect.w - 1), rect.y, { steps: 6 });
  await page.mouse.up();
}

test.describe.serial('Phase 8K-1: Formatting Directly on the Resume Page (Desktop)', () => {
  let adminClient: ReturnType<typeof createClient>;
  let testUserId = '';
  const testEmail = `phase8k1-${Date.now()}@quillfolio.local`;
  const testPassword = 'TestSecurePass123!';
  const capturedCookies: Record<string, string> = {};
  let docId = '';

  test.beforeEach(({ browserName }) => {
    test.skip(
      browserName === 'firefox',
      'Blocked by Windows Application Control policy (HResult 4551 / spawn UNKNOWN on firefox.exe)'
    );
  });

  test.beforeAll(async () => {
    if (!supabaseUrl || !serviceKey || supabaseUrl.includes('placeholder')) return;
    assertTestProjectRefAllowed(supabaseUrl);

    adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: userRecord, error: userErr } = await adminClient.auth.admin.createUser({
      email: testEmail,
      password: testPassword,
      email_confirm: true,
      user_metadata: { full_name: 'Page Format Tester' },
    });
    if (userErr) throw userErr;
    testUserId = userRecord.user.id;

    await (adminClient as any).from('master_profiles').insert({
      user_id: testUserId,
      background_group: 'engineering_technology',
      specialization: 'Computer Science Engineering',
      headline: 'Staff Engineer',
      summary: 'Plain master summary.',
    });

    const { data: docRec, error: docErr } = await (adminClient as any)
      .from('documents')
      .insert({
        user_id: testUserId,
        title: 'Page Formatting Resume',
        type: 'resume',
        template_id: 'ats_single_column',
        accent_color: '#800021',
        layout_settings: { richText: true },
        version: 1,
      })
      .select('id')
      .single();
    if (docErr) throw docErr;
    docId = docRec.id;

    const { error: secErr } = await (adminClient as any).from('document_sections').insert([
      {
        document_id: docId,
        section_type: 'header',
        title: 'Header',
        order_index: 0,
        is_visible: true,
        content: {
          schema_version: '1.0.0',
          fullName: 'Ada Lovelace',
          email: 'ada@example.com',
          phone: '+1 555 0100',
          location: 'London, UK',
          otherLinks: [],
        },
      },
      {
        document_id: docId,
        section_type: 'summary',
        title: 'Summary',
        order_index: 1,
        is_visible: true,
        content: {
          schema_version: '1.0.0',
          text: 'Distributed systems architect building resilient developer tools.',
        },
      },
      {
        document_id: docId,
        section_type: 'experience',
        title: 'Experience',
        order_index: 2,
        is_visible: true,
        content: {
          schema_version: '1.0.0',
          entries: [
            {
              id: '00000000-0000-4000-8000-000000000001',
              type: 'work',
              organization: 'Analytical Labs',
              company: 'Analytical Labs',
              role: 'Lead Engineer',
              startDate: '2020-01',
              endDate: 'Present',
              bullets: [
                'Optimized latency across core APIs',
                'Optimized latency across telemetry pipelines',
              ],
            },
          ],
        },
      },
    ]);
    if (secErr) throw secErr;

    const ssrClient = createServerClient(supabaseUrl, anonKey!, {
      cookies: {
        getAll: () => Object.entries(capturedCookies).map(([name, value]) => ({ name, value })),
        setAll: (list) => list.forEach(({ name, value }) => (capturedCookies[name] = value)),
      },
    });
    const { error: signInErr } = await ssrClient.auth.signInWithPassword({
      email: testEmail,
      password: testPassword,
    });
    if (signInErr) throw signInErr;
  });

  test.afterAll(async () => {
    if (adminClient && testUserId) {
      await adminClient.auth.admin.deleteUser(testUserId);
    }
  });

  async function authenticate(context: any) {
    const cookieList = Object.entries(capturedCookies).map(([name, value]) => ({
      name,
      value,
      domain: 'localhost',
      path: '/',
    }));
    if (cookieList.length > 0) await context.addCookies(cookieList);
  }

  test('one sticky toolbar above A4 preview, drag-select formats exact word, redraws highlight, undo/redo', async ({ page }) => {
    test.skip(!docId, 'Requires Supabase environment');
    await authenticate(page.context());

    for (const width of [1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/editor/${docId}`, { waitUntil: 'load' });
      await page.waitForSelector('[data-pdf-text-layer="true"] [data-pdf-line*="Distributed"]', {
        timeout: 25000,
      });

      // Strictly 1 RichTextToolbar on desktop (>= 1024px)
      await expect(page.locator('#rt-bold')).toHaveCount(1);
      await expect(page.locator('#rt-toolbar-hint')).toContainText(
        'Select text on the page or click a text field'
      );

      // Overflow & touch target check on sticky toolbar buttons
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflow).toBe(false);
      const boldBox = await page.locator('#rt-bold').boundingBox();
      expect(boldBox!.height).toBeGreaterThanOrEqual(44);
      expect(boldBox!.width).toBeGreaterThanOrEqual(44);

      if (width === 1280) {
        await page.screenshot({ path: shotPath('phase8k1_toolbar_above_page_1280.png') });
      } else {
        await page.screenshot({ path: shotPath('phase8k1_toolbar_above_page_1440.png') });
      }

      // Real mouse drag over "architect" in the Summary line
      const summarySpan = page
        .locator('[data-pdf-text-layer="true"] [data-pdf-line*="Distributed"]')
        .first();
      await dragWordOnSpan(page, summarySpan, 'architect');

      const floatingToolbar = page.locator('[data-testid="page-floating-toolbar"]');
      await expect(floatingToolbar).toBeVisible({ timeout: 5000 });
      await expect(page.locator('#rt-bold')).toBeEnabled();

      if (width === 1280) {
        await page.screenshot({ path: shotPath('phase8k1_selection_floating_1280.png') });
      } else {
        await page.screenshot({ path: shotPath('phase8k1_selection_floating_1440.png') });
      }

      // Press Bold on the floating toolbar
      await page.click('#float-rt-bold');
      const summaryField = page.locator('[data-section-type="summary"] [contenteditable="true"]').first();
      await expect(summaryField.locator('strong, b')).toContainText('architect');

      // Highlight redraws after regeneration
      await expect(page.locator('[data-page-selection-highlight="true"]')).toBeVisible({
        timeout: 10000,
      });
      if (width === 1280) {
        await page.screenshot({ path: shotPath('phase8k1_highlight_regen_1280.png') });
      } else {
        await page.screenshot({ path: shotPath('phase8k1_highlight_regen_1440.png') });
      }

      // Undo reverts bold
      await page.click('#rt-undo');
      await expect(summaryField.locator('strong, b')).toHaveCount(0);

      // Escape clears highlight
      await page.keyboard.press('Escape');
      await expect(page.locator('[data-page-selection-highlight="true"]')).toHaveCount(0);
    }
  });

  test('1024px layout, repeated word formats only selected bullet, cross-bullet shows toast, click draws outline', async ({ page }) => {
    test.skip(!docId, 'Requires Supabase environment');
    await page.setViewportSize({ width: 1024, height: 900 });
    await authenticate(page.context());

    await page.goto(`/editor/${docId}`, { waitUntil: 'load' });
    await page.waitForSelector('[data-pdf-text-layer="true"] [data-pdf-line*="Optimized latency"]', {
      timeout: 25000,
    });

    await expect(page.locator('#rt-bold')).toHaveCount(1);
    const overflow1024 = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow1024).toBe(false);

    // Select "latency" in the SECOND bullet only
    const bullet2Span = page
      .locator('[data-pdf-text-layer="true"] [data-pdf-line*="telemetry pipelines"]')
      .first();
    await dragWordOnSpan(page, bullet2Span, 'latency');
    await expect(page.locator('[data-testid="page-floating-toolbar"]')).toBeVisible();
    await page.click('#float-rt-italic');

    const expParagraphs = page.locator('[data-section-type="experience"] [contenteditable="true"] p');
    await expect(expParagraphs.nth(0).locator('em, i')).toHaveCount(0);
    await expect(expParagraphs.nth(1).locator('em, i')).toContainText('latency');
    await expect(page.locator('[data-page-selection-highlight="true"]')).toBeVisible({ timeout: 10000 });

    await page.keyboard.press('Escape');
    await expect(page.locator('[data-testid="page-floating-toolbar"]')).toHaveCount(0);

    // Cross-bullet drag shows toast and changes nothing
    const bullet1Span = page
      .locator('[data-pdf-text-layer="true"] [data-pdf-line*="core APIs"]')
      .first();
    const bullet2RegenSpan = page
      .locator('[data-pdf-text-layer="true"] [data-pdf-line*="telemetry pipelines"]')
      .first();
    const r1 = await bullet1Span.evaluate((el) => {
      const r = document.createRange();
      r.selectNodeContents(el.firstChild!);
      const b = r.getBoundingClientRect();
      return { x: b.left + 20, y: b.top + b.height / 2 };
    });
    const r2 = await bullet2RegenSpan.evaluate((el) => {
      const r = document.createRange();
      r.selectNodeContents(el.firstChild!);
      const b = r.getBoundingClientRect();
      return { x: b.left + 80, y: b.top + b.height / 2 };
    });
    await page.mouse.move(r1.x, r1.y);
    await page.mouse.down();
    await page.mouse.move(r2.x, r2.y, { steps: 6 });
    await page.mouse.up();
    await expect(page.getByText('Select text inside one paragraph')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('[data-testid="page-floating-toolbar"]')).toHaveCount(0);

    // Click on Summary places caret and draws 2px accent outline
    const summarySpan = page
      .locator('[data-pdf-text-layer="true"] [data-pdf-line*="Distributed"]')
      .first();
    await summarySpan.click();
    await expect(page.locator('[data-page-match-outline="true"]')).toBeVisible({ timeout: 5000 });
  });
});

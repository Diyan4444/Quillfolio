import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import dotenv from 'dotenv';
import path from 'path';
import { assertTestProjectRefAllowed } from '../src/lib/test-utils/production-guard';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

test.describe.serial('Phase 8K-4: Professional Summary Alignment in Live Preview', () => {
  let adminClient: ReturnType<typeof createClient>;
  let testUserId = '';
  const testEmail = `phase8k4-${Date.now()}@quillfolio.local`;
  const testPassword = 'TestSecurePass123!';
  const capturedCookies: Record<string, string> = {};
  let docId = '';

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
      user_metadata: { full_name: 'Phase 8K4 Tester' },
    });
    if (userErr) throw userErr;
    testUserId = userRecord.user.id;

    await (adminClient as any).from('master_profiles').insert({
      user_id: testUserId,
      background_group: 'engineering_technology',
      specialization: 'Computer Science Engineering',
      headline: 'Staff Engineer',
      summary: 'Initial plain summary.',
    });

    // Deliberately omit layout_settings.richText to reproduce opening an existing/unmigrated document
    const { data: docRec, error: docErr } = await (adminClient as any)
      .from('documents')
      .insert({
        user_id: testUserId,
        title: '8K-4 Summary Alignment Resume',
        type: 'resume',
        template_id: 'ats_single_column',
        accent_color: '#800021',
        version: 1,
      })
      .select('id')
      .single();
    if (docErr) throw docErr;
    docId = docRec.id;

    await (adminClient as any).from('document_sections').insert([
      {
        document_id: docId,
        section_type: 'header',
        title: 'Header & Contact Information',
        order_index: 0,
        is_visible: true,
        content: { schema_version: '1.0.0', fullName: 'Phase 8K4 Tester', email: testEmail },
      },
      {
        document_id: docId,
        section_type: 'summary',
        title: 'Professional Summary',
        order_index: 1,
        is_visible: true,
        content: { schema_version: '1.0.0', text: 'Initial plain summary.' },
      },
    ]);

    const ssrClient = createServerClient(supabaseUrl, anonKey!, {
      cookies: {
        getAll() {
          return Object.entries(capturedCookies).map(([name, value]) => ({ name, value }));
        },
        setAll(toSet) {
          toSet.forEach((c) => {
            capturedCookies[c.name] = c.value;
          });
        },
      },
    });
    const { error: loginErr } = await ssrClient.auth.signInWithPassword({
      email: testEmail,
      password: testPassword,
    });
    if (loginErr) throw loginErr;
  });

  test.afterAll(async () => {
    if (adminClient && testUserId) {
      await adminClient.auth.admin.deleteUser(testUserId);
    }
  });

  test('typing in Summary and clicking Center horizontally centers the rendered preview text', async ({ page }) => {
    if (!docId) test.skip();

    await page.context().addCookies(
      Object.entries(capturedCookies).map(([name, value]) => ({
        name,
        value,
        domain: 'localhost',
        path: '/',
      }))
    );

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/editor/${docId}`);
    await page.waitForLoadState('load');
    await page.waitForSelector('#rt-bold', { timeout: 15000 });
    await page.waitForSelector('[data-pdf-text-layer="true"] span', { timeout: 20000 });

    const summaryEditor = page.getByRole('textbox', { name: 'Summary Text' });
    await summaryEditor.click();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('modih');
    await page.keyboard.press('ControlOrMeta+A');

    const centerBtn = page.getByRole('button', { name: /align center/i }).first();
    await centerBtn.click();

    await page.waitForFunction(
      () => {
        const stateEl = document.querySelector('[data-preview-state]');
        if (stateEl?.getAttribute('data-preview-state') !== 'idle') return false;
        const spans = Array.from(document.querySelectorAll('[data-pdf-text-layer="true"] span'));
        return spans.some((s) => (s.textContent || '').trim() === 'modih');
      },
      { timeout: 15000 }
    );

    const coords = await page.evaluate(() => {
      const pageCard = document.querySelector('[data-page-number="1"]') as HTMLElement | null;
      const span = Array.from(document.querySelectorAll('[data-pdf-text-layer="true"] span')).find(
        (s) => (s.textContent || '').trim() === 'modih'
      ) as HTMLElement | undefined;
      if (!pageCard || !span) return null;
      const pageRect = pageCard.getBoundingClientRect();
      const spanRect = span.getBoundingClientRect();
      return {
        pageMidX: pageRect.left + pageRect.width / 2,
        spanMidX: spanRect.left + spanRect.width / 2,
      };
    });

    expect(coords).not.toBeNull();
    expect(
      Math.abs(coords!.spanMidX - coords!.pageMidX),
      `Expected "modih" centered (spanMidX=${coords!.spanMidX}, pageMidX=${coords!.pageMidX})`
    ).toBeLessThanOrEqual(25);
  });
});

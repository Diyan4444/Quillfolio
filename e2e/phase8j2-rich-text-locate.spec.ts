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

test.describe.serial('Phase 8J-2: Fonts, Colours, Click-to-Locate & ATS Info Rules', () => {
  let adminClient: ReturnType<typeof createClient>;
  let testUserId = '';
  const testEmail = `phase8j2-${Date.now()}@quillfolio.local`;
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
      user_metadata: { full_name: 'Phase 8J2 Tester' },
    });
    if (userErr) throw userErr;
    testUserId = userRecord.user.id;

    await (adminClient as any).from('master_profiles').insert({
      user_id: testUserId,
      background_group: 'engineering_technology',
      specialization: 'Computer Science Engineering',
      headline: 'Staff Engineer',
      summary: 'Plain master profile summary.',
    });

    const { data: docRec, error: docErr } = await (adminClient as any)
      .from('documents')
      .insert({
        user_id: testUserId,
        title: '8J-2 Typography & Locate Resume',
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
          text: '{justify} {font:Lora}{size:8}Analytical engine pioneer.{/size}{/font}\n{justify} {font:Source Sans 3}Built early algorithms.{/font}',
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
              role: 'Lead Mathematician',
              startDate: '2020-01',
              endDate: 'Present',
              bullets: ['{justify} Designed distributed computation pipeline'],
            },
          ],
        },
      },
      {
        document_id: docId,
        section_type: 'projects',
        title: 'Projects',
        order_index: 3,
        is_visible: true,
        content: {
          schema_version: '1.0.0',
          entries: [
            {
              id: '00000000-0000-4000-8000-000000000002',
              name: 'Difference Engine',
              bullets: ['{justify} Designed distributed computation pipeline'],
            },
          ],
        },
      },
    ]);
    if (secErr) throw secErr;

    const ssrClient = createServerClient(supabaseUrl, anonKey!, {
      cookies: {
        getAll() {
          return Object.entries(capturedCookies).map(([name, value]) => ({ name, value }));
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            capturedCookies[name] = value;
          }
        },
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
    if (cookieList.length > 0) {
      await context.addCookies(cookieList);
    }
  }

  test('font family, font size, colour swatches, clear formatting, and Page tab fonts work', async ({ page }) => {
    test.skip(!docId, 'Requires Supabase environment');
    await page.setViewportSize({ width: 1440, height: 900 });
    await authenticate(page.context());

    await page.goto(`/editor/${docId}`);
    await page.waitForSelector('#rt-bold', { timeout: 20000 });

    // Focus the summary rich-text field
    const summaryField = page.locator('[contenteditable="true"]').first();
    await summaryField.click();

    // Select Lora in Font family menu
    await page.selectOption('#rt-font-family', 'Lora');
    await expect(summaryField.locator('span[data-rt-font="Lora"]').first()).toBeVisible();

    // Select 12 pt in Font size menu
    await page.selectOption('#rt-font-size', '12');
    await expect(summaryField.locator('span[data-rt-size="12"]').first()).toBeVisible();

    // Open colour popover and verify 6 swatches + apply burgundy
    await page.click('#rt-color-btn');
    for (const id of ['ink', 'muted', 'accent', 'slate', 'forest', 'burgundy']) {
      await expect(page.locator(`#rt-color-${id}`)).toBeVisible();
    }
    await page.click('#rt-color-burgundy');
    await expect(summaryField.locator('span[data-rt-color="burgundy"]').first()).toBeVisible();

    // Clear formatting resets font, size, and colour
    await page.click('#rt-clear');
    await expect(summaryField.locator('span[data-rt-font]')).toHaveCount(0);
    await expect(summaryField.locator('span[data-rt-size]')).toHaveCount(0);
    await expect(summaryField.locator('span[data-rt-color]')).toHaveCount(0);

    // Page tab lists Lora and Source Sans 3
    await page.click('button[aria-label="Page"]');
    await expect(page.locator('#page-font-lora')).toBeVisible();
    await expect(page.locator('#page-font-source-sans-3')).toBeVisible();
  });

  test('click-to-locate expands collapsed section and disambiguates repeated lines', async ({ page }) => {
    test.skip(!docId, 'Requires Supabase environment');
    await page.setViewportSize({ width: 1440, height: 900 });
    await authenticate(page.context());

    await page.goto(`/editor/${docId}`);
    await page.waitForSelector('#pdf-preview-canvas-container [data-pdf-line]', { timeout: 30000 });

    // Collapse the Experience section first
    const expSection = page.locator('[data-section-type="experience"]').first();
    const expSectionId = await expSection.getAttribute('id');
    expect(expSectionId).toBeTruthy();

    const collapseBtn = expSection.locator('button[aria-expanded]').first();
    if ((await collapseBtn.getAttribute('aria-expanded')) === 'true') {
      await collapseBtn.click();
      await expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
    }

    // Click the first occurrence of the repeated bullet in the PDF text layer -> should expand Experience
    const repeatedLines = page.locator('[data-pdf-text-layer="true"] [data-pdf-line*="Designed distributed computation pipeline"]');
    await expect(repeatedLines).toHaveCount(2, { timeout: 15000 });

    await repeatedLines.nth(0).click({ force: true });
    await expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');

    // Click the second occurrence -> should focus inside Projects section
    await repeatedLines.nth(1).click({ force: true });
    const projSection = page.locator('[data-section-type="projects"]').first();
    await expect.poll(async () => {
      return await projSection.evaluate((el) => el.contains(document.activeElement));
    }).toBe(true);
  });

  test('ATS readiness shows For your information group for >2 fonts, <9pt text, and >50% justify', async ({ page }) => {
    test.skip(!docId, 'Requires Supabase environment');
    await page.setViewportSize({ width: 1440, height: 900 });
    await authenticate(page.context());

    await page.goto(`/editor/${docId}`);
    await page.waitForSelector('#pdf-preview-canvas-container [data-page-number="1"]', { timeout: 30000 });

    await page.click('button:has-text("ATS Readiness")');
    const infoGroup = page.locator('[data-testid="ats-group-info"]');
    await expect(infoGroup).toBeVisible({ timeout: 10000 });
    await expect(infoGroup).toContainText('More than two font families used');
    await expect(infoGroup).toContainText('Text smaller than 9 pt');
    await expect(infoGroup).toContainText('Justified alignment on most paragraphs');
  });
});

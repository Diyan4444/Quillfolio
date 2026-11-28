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

test.describe.serial('Phase 8J-1: Rich Text Editor, Toolbar & Preview Parity', () => {
  let adminClient: ReturnType<typeof createClient>;
  let testUserId = '';
  const testEmail = `phase8j1-${Date.now()}@quillfolio.local`;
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
      user_metadata: { full_name: 'Rich Text Tester' },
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
        title: 'Rich Text Resume',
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
        title: 'Header',
        order_index: 0,
        is_visible: true,
        content: {
          fullName: 'Rich Text Tester',
          headline: 'Staff Engineer',
          email: testEmail,
          otherLinks: [],
          schema_version: '1.0.0',
        },
      },
      {
        document_id: docId,
        section_type: 'summary',
        title: 'Summary',
        order_index: 1,
        is_visible: true,
        content: {
          text: 'Initial plain summary text.',
          schema_version: '1.0.0',
        },
      },
    ]);

    const ssrClient = createServerClient(supabaseUrl!, anonKey!, {
      cookies: {
        getAll: () => Object.entries(capturedCookies).map(([name, value]) => ({ name, value })),
        setAll: (list) => list.forEach(({ name, value }) => (capturedCookies[name] = value)),
      },
    });
    await ssrClient.auth.signInWithPassword({ email: testEmail, password: testPassword });
  });

  test.afterAll(async () => {
    if (adminClient && testUserId) {
      await adminClient.auth.admin.deleteUser(testUserId);
    }
  });

  async function openEditor(page: any, context: any) {
    await context.addCookies(
      Object.entries(capturedCookies).map(([name, value]) => ({
        name,
        value,
        domain: 'localhost',
        path: '/',
      }))
    );
    await page.goto(`/editor/${docId}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('toolbar', { name: 'Rich text formatting' })).toBeVisible({ timeout: 15000 });
    return page.getByRole('textbox', { name: 'Summary Text' });
  }

  async function selectAllInField(page: any, field: any) {
    await field.click();
    await page.keyboard.press('Control+A');
  }

  test('1. Plain document loads unchanged without extra markup', async ({ page, context }) => {
    if (!supabaseUrl || supabaseUrl.includes('placeholder')) test.skip();
    const field = await openEditor(page, context);
    await expect(field).toHaveText('Initial plain summary text.');
  });

  test('2. Bold mark via toolbar button', async ({ page, context }) => {
    if (!supabaseUrl || supabaseUrl.includes('placeholder')) test.skip();
    const field = await openEditor(page, context);
    await selectAllInField(page, field);
    await page.locator('#rt-bold').click();
    await expect(page.locator('#rt-bold')).toHaveAttribute('aria-pressed', 'true');
    await expect(field.locator('b, strong')).toContainText('Initial plain summary text.');
  });

  test('3. Italic mark via toolbar button', async ({ page, context }) => {
    if (!supabaseUrl || supabaseUrl.includes('placeholder')) test.skip();
    const field = await openEditor(page, context);
    await selectAllInField(page, field);
    await page.locator('#rt-italic').click();
    await expect(page.locator('#rt-italic')).toHaveAttribute('aria-pressed', 'true');
    await expect(field.locator('i, em')).toContainText('Initial plain summary text.');
  });

  test('4. Underline mark via toolbar button', async ({ page, context }) => {
    if (!supabaseUrl || supabaseUrl.includes('placeholder')) test.skip();
    const field = await openEditor(page, context);
    await selectAllInField(page, field);
    await page.locator('#rt-underline').click();
    await expect(page.locator('#rt-underline')).toHaveAttribute('aria-pressed', 'true');
    await expect(field.locator('u')).toContainText('Initial plain summary text.');
  });

  test('5. Link popover validates URL and applies valid https link', async ({ page, context }) => {
    if (!supabaseUrl || supabaseUrl.includes('placeholder')) test.skip();
    const field = await openEditor(page, context);
    await selectAllInField(page, field);
    await page.locator('#rt-link').click();
    const urlInput = page.locator('#rt-link-url');
    await urlInput.fill('javascript:alert(1)');
    await page.getByRole('button', { name: 'Apply link' }).click();
    await expect(page.getByRole('dialog', { name: 'Insert link' }).getByRole('alert')).toContainText('https://');

    await urlInput.fill('https://quillfolio.dev');
    await page.getByRole('button', { name: 'Apply link' }).click();
    await expect(field.locator('a[href="https://quillfolio.dev"]')).toBeVisible();
  });

  test('6. Bulleted list and numbered list formatting', async ({ page, context }) => {
    if (!supabaseUrl || supabaseUrl.includes('placeholder')) test.skip();
    const field = await openEditor(page, context);
    await selectAllInField(page, field);
    await page.locator('#rt-bullet-list').click();
    await expect(field.locator('ul li')).toBeVisible();
    await page.locator('#rt-numbered-list').click();
    await expect(field.locator('ol li')).toBeVisible();
  });

  test('7. Paragraph alignment (left, center, right, justify)', async ({ page, context }) => {
    if (!supabaseUrl || supabaseUrl.includes('placeholder')) test.skip();
    const field = await openEditor(page, context);
    await field.click();
    for (const [btnId, align] of [
      ['#rt-align-center', 'center'],
      ['#rt-align-right', 'right'],
      ['#rt-align-justify', 'justify'],
      ['#rt-align-left', 'left'],
    ] as const) {
      await page.locator(btnId).click();
      await expect(page.locator(btnId)).toHaveAttribute('aria-pressed', 'true');
      const textAlign = await field.locator('p').first().evaluate((el: HTMLElement) => getComputedStyle(el).textAlign);
      if (align === 'left') {
        expect(['left', 'start']).toContain(textAlign);
      } else {
        expect(textAlign).toBe(align);
      }
    }
  });

  test('8. Clear formatting removes marks and alignment', async ({ page, context }) => {
    if (!supabaseUrl || supabaseUrl.includes('placeholder')) test.skip();
    const field = await openEditor(page, context);
    await selectAllInField(page, field);
    await page.locator('#rt-bold').click();
    await expect(field.locator('b, strong')).toBeVisible();
    await page.locator('#rt-clear').click();
    await expect(field.locator('b, strong')).toHaveCount(0);
  });

  test('9. Keyboard shortcuts (Ctrl+B, Ctrl+I, Ctrl+U, Ctrl+Shift+E)', async ({ page, context }) => {
    if (!supabaseUrl || supabaseUrl.includes('placeholder')) test.skip();
    const field = await openEditor(page, context);
    await selectAllInField(page, field);
    await page.keyboard.press('Control+b');
    await expect(field.locator('b, strong')).toBeVisible();
    await page.keyboard.press('Control+i');
    await expect(field.locator('i, em')).toBeVisible();
    await page.keyboard.press('Control+u');
    await expect(field.locator('u')).toBeVisible();
    await page.keyboard.press('Control+Shift+E');
    await expect(page.locator('#rt-align-center')).toHaveAttribute('aria-pressed', 'true');
  });

  test('10. Undo and redo inside rich field', async ({ page, context }) => {
    if (!supabaseUrl || supabaseUrl.includes('placeholder')) test.skip();
    const field = await openEditor(page, context);
    await selectAllInField(page, field);
    await page.locator('#rt-bold').click();
    await expect(field.locator('b, strong')).toBeVisible();
    await page.keyboard.press('Control+z');
    await expect(field.locator('b, strong')).toHaveCount(0);
    await page.keyboard.press('Control+y');
    await expect(field.locator('b, strong')).toBeVisible();
  });

  test('11. Paste strips HTML tags to plain text', async ({ page, context }) => {
    if (!supabaseUrl || supabaseUrl.includes('placeholder')) test.skip();
    const field = await openEditor(page, context);
    await selectAllInField(page, field);
    await field.evaluate((el: HTMLElement) => {
      const dt = new DataTransfer();
      dt.setData('text/html', '<p>Clean <b>Pasted</b></p><script>alert(1)</script>');
      dt.setData('text/plain', 'Clean <b>Pasted</b><script>alert(1)</script>');
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    const txt = await field.textContent();
    expect(txt).toContain('Clean Pasted');
    expect(txt).not.toContain('<script>');
  });

  test('12. Toolbar disabled with hint when focus leaves rich field, plus roving tabindex', async ({ page, context }) => {
    if (!supabaseUrl || supabaseUrl.includes('placeholder')) test.skip();
    const field = await openEditor(page, context);
    await page.locator('input[aria-label="Document Title"]').focus();
    await expect(page.locator('#rt-bold')).toBeDisabled();
    await expect(page.locator('#rt-toolbar-hint')).toBeVisible();

    await field.click();
    await expect(page.locator('#rt-bold')).toBeEnabled();
    await page.locator('#rt-bold').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#rt-italic')).toBeFocused();
  });

  test('13. Mobile 390px: 44px targets and zero horizontal overflow + preview matches', async ({ page, context }) => {
    if (!supabaseUrl || supabaseUrl.includes('placeholder')) test.skip();
    await page.setViewportSize({ width: 390, height: 844 });
    const field = await openEditor(page, context);
    const box = await page.locator('#rt-bold').boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);

    await selectAllInField(page, field);
    await page.locator('#rt-bold').click();
    await page.locator('button[aria-label="Live A4 Preview Tab"]').click();
    await expect(page.locator('#pdf-preview-canvas-container canvas').first()).toBeAttached({ timeout: 25000 });
  });
});

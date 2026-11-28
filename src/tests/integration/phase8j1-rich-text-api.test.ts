import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import dotenv from 'dotenv';
import path from 'path';
import { assertTestProjectRefAllowed } from '@/lib/test-utils/production-guard';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const BASE_URL = 'http://127.0.0.1:3101';
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

describe('Phase 8J-1: Rich Text API Validation (400s & Export v5)', () => {
  const adminClient = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const email = `phase8j1-api-${Date.now()}@quillfolio.local`;
  const password = 'TestPassword123!';
  let userId = '';
  let docId = '';
  let cookieHeader = '';

  beforeAll(async () => {
    assertTestProjectRefAllowed(supabaseUrl);
    const { data: userRec, error: uErr } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (uErr) throw uErr;
    userId = userRec.user.id;

    const jar: Record<string, string> = {};
    const ssr = createServerClient(supabaseUrl, anonKey, {
      cookies: {
        getAll: () => Object.entries(jar).map(([name, value]) => ({ name, value })),
        setAll: (list) => list.forEach(({ name, value }) => (jar[name] = value)),
      },
    });
    await ssr.auth.signInWithPassword({ email, password });
    cookieHeader = Object.entries(jar)
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');

    const { data: docRec } = await adminClient
      .from('documents')
      .insert({
        user_id: userId,
        title: 'API Validation Doc',
        type: 'resume',
        template_id: 'ats_single_column',
        accent_color: '#800021',
        version: 1,
      })
      .select('id')
      .single();
    docId = docRec!.id;
  });

  afterAll(async () => {
    if (docId) {
      await adminClient.from('document_sections').delete().eq('document_id', docId);
      await adminClient.from('documents').delete().eq('id', docId);
    }
    if (userId) {
      await adminClient.auth.admin.deleteUser(userId);
    }
  });

  it('rejects disallowed link schemes with HTTP 400', async () => {
    const res = await fetch(`${BASE_URL}/api/documents/${docId}/save`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({
        clientVersion: 1,
        meta: { title: 'API Validation Doc' },
        sections: [
          {
            id: '00000000-0000-4000-8000-000000000001',
            sectionType: 'summary',
            title: 'Summary',
            orderIndex: 0,
            isVisible: true,
            content: { schema_version: '1.0.0', text: '[xss](javascript:alert(1))' },
          },
        ],
      }),
    });
    expect(res.status).toBe(400);
  });

  it('rejects oversized raw rich text (> limit + 512) with HTTP 400', async () => {
    const res = await fetch(`${BASE_URL}/api/documents/${docId}/save`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({
        clientVersion: 1,
        meta: { title: 'API Validation Doc' },
        sections: [
          {
            id: '00000000-0000-4000-8000-000000000001',
            sectionType: 'summary',
            title: 'Summary',
            orderIndex: 0,
            isVisible: true,
            content: { schema_version: '1.0.0', text: 'a'.repeat(4513) },
          },
        ],
      }),
    });
    expect(res.status).toBe(400);
  });

  it('accepts valid rich text and exports exportVersion 5 with sanitized HTML', async () => {
    const saveRes = await fetch(`${BASE_URL}/api/documents/${docId}/save`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({
        clientVersion: 1,
        meta: { title: 'API Validation Doc' },
        sections: [
          {
            id: '00000000-0000-4000-8000-000000000001',
            sectionType: 'summary',
            title: 'Summary',
            orderIndex: 0,
            isVisible: true,
            content: {
              schema_version: '1.0.0',
              text: '**Bold** *italic* [site](https://example.com) <script>bad</script>',
            },
          },
        ],
      }),
    });
    expect(saveRes.status).toBe(200);

    const exportRes = await fetch(`${BASE_URL}/api/account/export`, {
      headers: { Cookie: cookieHeader },
    });
    expect(exportRes.status).toBe(200);
    const payload = await exportRes.json();
    expect(payload.exportVersion).toBe('5');
    expect(JSON.stringify(payload)).not.toContain('<script>');
  });
});

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { z } from 'zod';
import { SectionContentSchemaMap } from '../lib/documents/schemas';
import { createClient } from '@supabase/supabase-js';
import { assertTestProjectRefAllowed } from '../lib/test-utils/production-guard';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';

// These tests write to a real development database, so they are skipped when none is configured.
const hasCredentials = Boolean(supabaseUrl && serviceKey && !supabaseUrl.includes('placeholder'));
if (hasCredentials) assertTestProjectRefAllowed(supabaseUrl);

const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  serviceKey || 'placeholder'
);

describe.skipIf(!hasCredentials)('Item 2: Save Error Root Cause & Field Invariant Tests', () => {
  let testUserId: string;
  let testProfileId: string;

  beforeAll(async () => {
    const testEmail = `test-cert-${Date.now()}@example.com`;
    const { data: authUser, error: authErr } = await supabase.auth.admin.createUser({
      email: testEmail,
      password: 'Password123!',
      email_confirm: true,
    });
    if (authErr || !authUser?.user) throw new Error(`Failed to create test user: ${authErr?.message}`);
    testUserId = authUser.user.id;

    // Ensure profiles row exists
    await supabase.from('profiles').upsert({
      id: testUserId,
      email: testEmail,
      full_name: 'Test Cert User',
    });

    const { data: newMp, error: mpErr } = await supabase.from('master_profiles').insert({
      user_id: testUserId,
      headline: 'Test Profile',
      schema_version: '1.0.0',
    }).select('id').single();
    if (mpErr || !newMp) throw new Error(`Failed to create master profile: ${mpErr?.message}`);
    testProfileId = newMp.id;
  });

  afterAll(async () => {
    if (testProfileId) {
      await supabase.from('certifications').delete().eq('profile_id', testProfileId);
      await supabase.from('master_profiles').delete().eq('id', testProfileId);
    }
    if (testUserId) {
      await supabase.from('profiles').delete().eq('id', testUserId);
      await supabase.auth.admin.deleteUser(testUserId);
    }
  });

  it('reproduces exact original error: empty issuingOrg failed with "Issuing Organization is required"', () => {
    // Original Zod schema from commit 7c50059
    const originalCertEntrySchema = z.object({
      id: z.string().uuid(),
      name: z.string().min(1, 'Name is required').max(255),
      issuingOrg: z.string().min(1, 'Issuing Organization is required').max(200),
    });

    const payload = {
      id: 'dfcb4828-39c2-4cc0-bd96-0a1ca1446c0a',
      name: 'owejjn',
      issuingOrg: '', // User did not fill issuer
    };

    const result = originalCertEntrySchema.safeParse(payload);
    expect(result.success).toBe(false);
    if (!result.success) {
      const formatted = result.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join(', ');
      expect(formatted).toBe('issuingOrg: Issuing Organization is required');
    }
  });

  it('reproduces exact original error: name > 255 chars failed with "Too big"', () => {
    // Original Zod schema from commit 7c50059
    const originalCertEntrySchema = z.object({
      id: z.string().uuid(),
      name: z.string().min(1, 'Name is required').max(255),
      issuingOrg: z.string().min(1, 'Issuing Organization is required').max(200),
    });

    const payload = {
      id: 'dfcb4828-39c2-4cc0-bd96-0a1ca1446c0a',
      name: 'a'.repeat(256), // > 255 chars
      issuingOrg: '', // empty
    };

    const result = originalCertEntrySchema.safeParse(payload);
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.issues.map(i => `${i.path.join('.')}: ${i.message}`);
      expect(messages.some(m => m.includes('entries.0.name: Too big') || m.includes('name:'))).toBe(true);
      expect(messages.some(m => m.includes('issuingOrg: Issuing Organization is required'))).toBe(true);
    }
  });

  it('verifies updated schema accepts empty issuingOrg and empty fields without validation error', () => {
    const payload = {
      schema_version: '1.0.0',
      entries: [
        {
          id: 'dfcb4828-39c2-4cc0-bd96-0a1ca1446c0a',
          name: 'owejjn',
          issuingOrg: '', // optional
        }
      ]
    };

    const result = SectionContentSchemaMap.certifications.safeParse(payload);
    expect(result.success).toBe(true);
  });

  it('verifies DB constraint invariant: 255 chars in certifications.name succeeds in DB', async () => {
    const name255 = 'x'.repeat(255);
    const { data, error } = await supabase.from('certifications').insert({
      profile_id: testProfileId,
      name: name255,
      issuer: 'Test Issuer',
    }).select();

    expect(error).toBeNull();
    expect(data?.[0]?.name).toBe(name255);

    // Clean up
    if (data?.[0]?.id) {
      await supabase.from('certifications').delete().eq('id', data[0].id);
    }
  });

  it('verifies DB constraint invariant: 256 chars (max+1) in certifications.name is rejected by DB with value too long', async () => {
    const name256 = 'x'.repeat(256);
    const { error } = await supabase.from('certifications').insert({
      profile_id: testProfileId,
      name: name256,
      issuer: 'Test Issuer',
    });

    expect(error).not.toBeNull();
    expect(error?.message).toContain('value too long for type character varying(255)');
  });
});

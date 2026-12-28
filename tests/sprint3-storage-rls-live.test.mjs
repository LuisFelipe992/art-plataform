import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const HAS_LIVE_ENV = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && SUPABASE_SERVICE_ROLE_KEY);

function makeAnon() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function makeAdmin() {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function createOwner(admin, email, name) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: 'Password123!',
    email_confirm: true,
    user_metadata: { display_name: name },
  });
  assert.ifError(error);
  const client = makeAnon();
  const { error: loginErr } = await client.auth.signInWithPassword({ email, password: 'Password123!' });
  assert.ifError(loginErr);
  return { user: data.user, client };
}

test(
  'Sprint 3 — Storage Buckets, Isolamento por Prefixo e Bloqueio de SVG/Previews',
  { skip: HAS_LIVE_ENV ? false : 'Requer Supabase local ativo.' },
  async (t) => {
    const admin = makeAdmin();
    const anon = makeAnon();
    const ts = Date.now();

    const ownerA = await createOwner(admin, `s3_a_${ts}@test.local`, 'Owner A');
    const ownerB = await createOwner(admin, `s3_b_${ts}@test.local`, 'Owner B');

    const { data: storeA, error: errA } = await ownerA.client.rpc('create_store_with_owner', {
      p_name: `Storage A ${ts}`,
      p_slug: `storage-a-${ts}`,
    });
    assert.ifError(errA);

    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const originalPath = `${storeA.id}/prod1/original-${ts}.png`;

    await t.test('1. owner_a grava em product-originals/{store_a}; anon não baixa diretamente', async () => {
      const { error: upErr } = await ownerA.client.storage
        .from('product-originals')
        .upload(originalPath, pngBytes, { contentType: 'image/png' });
      assert.ifError(upErr);

      const { data: anonDl, error: anonErr } = await anon.storage
        .from('product-originals')
        .download(originalPath);
      assert.ok(anonErr || !anonDl, 'anon nunca baixa de bucket privado');
    });

    await t.test('2. owner_b não lê nem grava no prefixo de store_a', async () => {
      const { data: crossDl, error: crossDlErr } = await ownerB.client.storage
        .from('product-originals')
        .download(originalPath);
      assert.ok(crossDlErr || !crossDl);

      const { error: crossUpErr } = await ownerB.client.storage
        .from('product-originals')
        .upload(`${storeA.id}/hack.png`, pngBytes, { contentType: 'image/png' });
      assert.ok(crossUpErr);
    });

    await t.test('3. store-assets bloqueia .svg e product-previews bloqueia escrita de owner', async () => {
      const { error: svgErr } = await ownerA.client.storage
        .from('store-assets')
        .upload(`${storeA.id}/logo-${ts}.svg`, new TextEncoder().encode('<svg></svg>'), {
          contentType: 'image/svg+xml',
        });
      assert.ok(svgErr, 'SVG deve ser bloqueado em store-assets');

      const { error: previewErr } = await ownerA.client.storage
        .from('product-previews')
        .upload(`${storeA.id}/preview-${ts}.png`, pngBytes, { contentType: 'image/png' });
      assert.ok(previewErr, 'Escrita em product-previews deve ser restrita a service_role');
    });
  }
);

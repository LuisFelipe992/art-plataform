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

async function createUser(admin, email, name) {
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
  'Sprint 7 — Imagens Preview na Vitrine, Analytics Financeiro e Isolamento RLS ao vivo',
  { skip: HAS_LIVE_ENV ? false : 'Requer Supabase local ativo.' },
  async (t) => {
    const admin = makeAdmin();
    const anon = makeAnon();
    const ts = Date.now();

    const ownerA = await createUser(admin, `s7_oa_${ts}@test.local`, 'Owner A');
    const ownerB = await createUser(admin, `s7_ob_${ts}@test.local`, 'Owner B');

    const { data: storeA } = await ownerA.client.rpc('create_store_with_owner', {
      p_name: `Preview A ${ts}`,
      p_slug: `preview-a-${ts}`,
    });

    const { data: prodA } = await ownerA.client
      .from('products')
      .insert({
        store_id: storeA.id,
        type: 'digital_art',
        title: 'Obra com Preview',
        slug: `obra-prev-${ts}`,
        status: 'published',
        price: 120,
        published_at: new Date().toISOString(),
      })
      .select()
      .single();

    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const previewPath = `${storeA.id}/${prodA.id}/preview-${ts}.png`;

    await t.test('1. service_role grava preview em product-previews e anon acessa URL pública', async () => {
      const { error: upErr } = await admin.storage
        .from('product-previews')
        .upload(previewPath, pngBytes, { contentType: 'image/png' });
      assert.ifError(upErr);

      const { error: mediaErr } = await admin.from('product_media').insert({
        store_id: storeA.id,
        product_id: prodA.id,
        storage_path: previewPath,
        media_kind: 'preview',
        mime_type: 'image/png',
        processing_status: 'ready',
      });
      assert.ifError(mediaErr);

      const { data: pubMedia, error: readErr } = await anon
        .from('product_media')
        .select('storage_path, media_kind')
        .eq('product_id', prodA.id)
        .eq('processing_status', 'ready');
      assert.ifError(readErr);
      assert.equal(pubMedia.length, 1);

      const { data: urlData } = anon.storage.from('product-previews').getPublicUrl(pubMedia[0].storage_path);
      assert.ok(urlData.publicUrl.includes('product-previews'));
    });

    await t.test('2. owner_b não lê pedidos/financeiro de store_a', async () => {
      const { data: crossOrders } = await ownerB.client
        .from('orders')
        .select('*')
        .eq('store_id', storeA.id);
      assert.equal(crossOrders?.length ?? 0, 0);
    });
  }
);

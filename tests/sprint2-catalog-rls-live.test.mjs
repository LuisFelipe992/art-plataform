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
  'Sprint 2 — Catálogo, Kits e Isolamento RLS ao vivo',
  { skip: HAS_LIVE_ENV ? false : 'Requer Supabase local ativo.' },
  async (t) => {
    const admin = makeAdmin();
    const anon = makeAnon();
    const ts = Date.now();

    const ownerA = await createOwner(admin, `s2_a_${ts}@test.local`, 'Owner A');
    const ownerB = await createOwner(admin, `s2_b_${ts}@test.local`, 'Owner B');

    const { data: storeA, error: errA } = await ownerA.client.rpc('create_store_with_owner', {
      p_name: `Vitrine A ${ts}`,
      p_slug: `vitrine-a-${ts}`,
    });
    assert.ifError(errA);

    const { data: storeB, error: errB } = await ownerB.client.rpc('create_store_with_owner', {
      p_name: `Vitrine B ${ts}`,
      p_slug: `vitrine-b-${ts}`,
    });
    assert.ifError(errB);

    // Owner A cria produto publicado, produto rascunho, arquivo privado e 2 bundles
    const { data: prodPub, error: pubErr } = await ownerA.client
      .from('products')
      .insert({
        store_id: storeA.id,
        type: 'digital_art',
        title: 'Botânica Dourada',
        slug: `botanica-${ts}`,
        status: 'published',
        price: 49.9,
        published_at: new Date().toISOString(),
      })
      .select()
      .single();
    assert.ifError(pubErr);

    const { data: prodDraft, error: draftErr } = await ownerA.client
      .from('products')
      .insert({
        store_id: storeA.id,
        type: 'digital_art',
        title: 'Rascunho Secreto',
        slug: `rascunho-${ts}`,
        status: 'draft',
        price: 99.0,
      })
      .select()
      .single();
    assert.ifError(draftErr);

    const { error: fileErr } = await ownerA.client.from('product_files').insert({
      store_id: storeA.id,
      product_id: prodPub.id,
      storage_path: `${storeA.id}/${prodPub.id}/original.png`,
      file_name: 'original.png',
      mime_type: 'image/png',
      size_bytes: 1024,
      checksum: 'abc123',
      status: 'ready',
    });
    assert.ifError(fileErr);

    await t.test('1. anon vê apenas produto published e nunca draft ou product_files', async () => {
      const { data: pubs, error } = await anon
        .from('products')
        .select('id, status')
        .eq('store_id', storeA.id);
      assert.ifError(error);
      assert.equal(pubs.length, 1);
      assert.equal(pubs[0].id, prodPub.id);

      const { data: files } = await anon.from('product_files').select('*').eq('store_id', storeA.id);
      assert.equal(files?.length ?? 0, 0, 'anon nunca lê product_files');
    });

    await t.test('2. owner_b não lê rascunho nem product_files de store_a e não escreve em store_a', async () => {
      const { data: crossDraft } = await ownerB.client
        .from('products')
        .select('id')
        .eq('id', prodDraft.id);
      assert.equal(crossDraft?.length ?? 0, 0);

      const { data: crossFiles } = await ownerB.client
        .from('product_files')
        .select('id')
        .eq('store_id', storeA.id);
      assert.equal(crossFiles?.length ?? 0, 0);

      const { error: crossInsertErr } = await ownerB.client.from('products').insert({
        store_id: storeA.id,
        type: 'digital_art',
        title: 'Invasão',
        slug: `invasao-${ts}`,
        status: 'published',
        price: 10,
      });
      assert.ok(crossInsertErr);
    });

    await t.test('3. bundle_items impede bundle dentro de bundle (anti-ciclo)', async () => {
      const { data: b1, error: b1Err } = await ownerA.client
        .from('products')
        .insert({
          store_id: storeA.id,
          type: 'bundle',
          title: 'Kit 1',
          slug: `kit1-${ts}`,
          status: 'published',
          price: 80,
          published_at: new Date().toISOString(),
        })
        .select()
        .single();
      assert.ifError(b1Err);

      const { data: b2, error: b2Err } = await ownerA.client
        .from('products')
        .insert({
          store_id: storeA.id,
          type: 'bundle',
          title: 'Kit 2',
          slug: `kit2-${ts}`,
          status: 'draft',
          price: 120,
        })
        .select()
        .single();
      assert.ifError(b2Err);

      const { error: okItemErr } = await ownerA.client.from('bundle_items').insert({
        store_id: storeA.id,
        bundle_product_id: b1.id,
        included_product_id: prodPub.id,
      });
      assert.ifError(okItemErr);

      const { error: nestedErr } = await ownerA.client.from('bundle_items').insert({
        store_id: storeA.id,
        bundle_product_id: b1.id,
        included_product_id: b2.id,
      });
      assert.ok(nestedErr, 'Bundle dentro de bundle deve ser rejeitado pelo trigger');
    });
  }
);

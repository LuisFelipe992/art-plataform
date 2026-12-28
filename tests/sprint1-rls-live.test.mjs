import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

/**
 * Sprint 1 — Suíte Real de Testes Multi-Tenant, RLS e Integridade
 * Cobre os 9 cenários obrigatórios da Fase 6 com 2 lojas e 2 proprietários independentes.
 */

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const HAS_LIVE_ENV = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && SUPABASE_SERVICE_ROLE_KEY);

function makeAnonClient() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function makeAdminClient() {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function createAuthUserAndClient(admin, email, password, displayName) {
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: displayName },
  });
  assert.ifError(createErr);

  const client = makeAnonClient();
  const { error: signInErr } = await client.auth.signInWithPassword({ email, password });
  assert.ifError(signInErr);

  return { user: created.user, client };
}

test(
  'Sprint 1 — 9 Cenários Obrigatórios de Isolamento, RLS e Integridade (2 Lojas, 2 Owners)',
  { skip: HAS_LIVE_ENV ? false : 'Requer SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY locais.' },
  async (t) => {
    const admin = makeAdminClient();
    const anon = makeAnonClient();
    const suffix = Date.now();

    const ownerA = await createAuthUserAndClient(admin, `owner_a_${suffix}@test.local`, 'Pass1234!', 'Owner A');
    const ownerB = await createAuthUserAndClient(admin, `owner_b_${suffix}@test.local`, 'Pass1234!', 'Owner B');

    // Cada owner cria sua própria loja via RPC segura
    const { data: storeA, error: errA } = await ownerA.client.rpc('create_store_with_owner', {
      p_name: `Loja A ${suffix}`,
      p_slug: `loja-a-${suffix}`,
      p_description: 'Tenant A',
    });
    assert.ifError(errA);

    const { data: storeB, error: errB } = await ownerB.client.rpc('create_store_with_owner', {
      p_name: `Loja B ${suffix}`,
      p_slug: `loja-b-${suffix}`,
      p_description: 'Tenant B',
    });
    assert.ifError(errB);

    await t.test('1. Usuário não autenticado (anon) tentando acessar dados privados', async () => {
      const { data: settingsData, error: settingsErr } = await anon.from('store_settings').select('*');
      assert.ok(settingsErr || (settingsData && settingsData.length === 0), 'anon não deve ler store_settings');

      const { data: themesData, error: themesErr } = await anon.from('store_themes').select('*');
      assert.ok(themesErr || (themesData && themesData.length === 0), 'anon não deve ler store_themes');

      const { data: membersData } = await anon.from('store_members').select('*');
      assert.equal(membersData?.length ?? 0, 0, 'anon não deve listar store_members');

      const { data: logsData } = await anon.from('audit_logs').select('*');
      assert.equal(logsData?.length ?? 0, 0, 'anon não deve ler audit_logs');
    });

    await t.test('2. Proprietário acessando sua própria loja', async () => {
      const { data: mySettings, error } = await ownerA.client
        .from('store_settings')
        .select('store_id, default_download_limit')
        .eq('store_id', storeA.id)
        .single();
      assert.ifError(error);
      assert.equal(mySettings.store_id, storeA.id);
    });

    await t.test('3. Proprietário tentando acessar ou alterar outra loja', async () => {
      const { data: otherSettings } = await ownerA.client
        .from('store_settings')
        .select('*')
        .eq('store_id', storeB.id);
      assert.equal(otherSettings?.length ?? 0, 0, 'Owner A não pode ler store_settings da Loja B');

      const { data: updData } = await ownerA.client
        .from('stores')
        .update({ name: 'Hackeada' })
        .eq('id', storeB.id)
        .select();
      assert.equal(updData?.length ?? 0, 0, 'Owner A não pode atualizar Loja B');
    });

    await t.test('4. Tentativa de alterar store_id', async () => {
      const { error } = await ownerA.client
        .from('store_settings')
        .update({ store_id: storeB.id })
        .eq('store_id', storeA.id);
      assert.ok(error, 'Alteração de store_id deve falhar por trigger/RLS');
    });

    await t.test('5. Tentativa de elevar privilégios (platform_admins / store_members)', async () => {
      const { error: adminErr } = await ownerA.client
        .from('platform_admins')
        .insert({ user_id: ownerA.user.id, status: 'active' });
      assert.ok(adminErr, 'Owner A não pode se promover a platform_admin');

      const { error: crossMemberErr } = await ownerA.client
        .from('store_members')
        .insert({ store_id: storeB.id, user_id: ownerA.user.id, role: 'owner', status: 'active' });
      assert.ok(crossMemberErr, 'Owner A não pode se inserir como owner da Loja B');
    });

    await t.test('6. Tentativa de remover ou rebaixar o último proprietário', async () => {
      const { error: delErr } = await ownerA.client
        .from('store_members')
        .delete()
        .eq('store_id', storeA.id)
        .eq('user_id', ownerA.user.id);
      assert.ok(delErr, 'Remoção do último owner ativo deve ser bloqueada');

      const { error: demoteErr } = await ownerA.client
        .from('store_members')
        .update({ role: 'collaborator' })
        .eq('store_id', storeA.id)
        .eq('user_id', ownerA.user.id);
      assert.ok(demoteErr, 'Rebaixamento do último owner ativo deve ser bloqueado');
    });

    await t.test('7. Tentativa de executar funções privilegiadas sem autorização', async () => {
      const { error: anonCreateErr } = await anon.rpc('create_store_with_owner', {
        p_name: 'Loja Anon',
        p_slug: `loja-anon-${suffix}`,
      });
      assert.ok(anonCreateErr, 'anon não pode executar create_store_with_owner');
    });

    await t.test('8. Verificação de acesso por anon e authenticated (views públicas vs base)', async () => {
      const { data: pubStores, error: pubErr } = await anon
        .from('stores')
        .select('id, slug, status')
        .in('id', [storeA.id, storeB.id]);
      assert.ifError(pubErr);
      assert.equal(pubStores.length, 2, 'anon vê lojas ativas');

      const { data: pubSettings, error: viewErr } = await anon
        .from('public_storefront_settings')
        .select('store_id')
        .eq('store_id', storeA.id);
      assert.ifError(viewErr);
      assert.equal(pubSettings.length, 1, 'anon lê view pública public_storefront_settings');
    });

    await t.test('9. Verificação de constraints e integridade referencial', async () => {
      const { error: dupSlugErr } = await ownerB.client.rpc('create_store_with_owner', {
        p_name: 'Slug Duplicado',
        p_slug: storeA.slug,
      });
      assert.ok(dupSlugErr, 'Slug duplicado deve ser rejeitado por UNIQUE constraint');

      const { error: badSlugErr } = await ownerB.client.rpc('create_store_with_owner', {
        p_name: 'Slug Inválido',
        p_slug: 'Slug Com Espaco!',
      });
      assert.ok(badSlugErr, 'Slug fora do padrão regex deve ser rejeitado por CHECK constraint');
    });
  }
);

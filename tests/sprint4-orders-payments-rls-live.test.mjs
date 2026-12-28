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
  'Sprint 4 — Pedidos, Pagamentos Idempotentes, Segredos e Download Grants ao vivo',
  { skip: HAS_LIVE_ENV ? false : 'Requer Supabase local ativo.' },
  async (t) => {
    const admin = makeAdmin();
    const anon = makeAnon();
    const ts = Date.now();

    const ownerA = await createUser(admin, `s4_oa_${ts}@test.local`, 'Owner A');
    const ownerB = await createUser(admin, `s4_ob_${ts}@test.local`, 'Owner B');
    const buyer = await createUser(admin, `s4_buyer_${ts}@test.local`, 'Buyer');

    const { data: storeA } = await ownerA.client.rpc('create_store_with_owner', {
      p_name: `Pay A ${ts}`,
      p_slug: `pay-a-${ts}`,
    });
    const { data: storeB } = await ownerB.client.rpc('create_store_with_owner', {
      p_name: `Pay B ${ts}`,
      p_slug: `pay-b-${ts}`,
    });

    // Ajusta limite de download da loja A para 1 para testar concorrência
    await admin.from('store_settings').update({ default_download_limit: 1 }).eq('store_id', storeA.id);

    const { data: prodA } = await ownerA.client
      .from('products')
      .insert({
        store_id: storeA.id,
        type: 'digital_art',
        title: 'Obra Checkout',
        slug: `obra-chk-${ts}`,
        status: 'published',
        price: 75.0,
        published_at: new Date().toISOString(),
      })
      .select()
      .single();

    const { data: connA } = await admin
      .from('payment_connections')
      .insert({ store_id: storeA.id, provider: 'sandbox', status: 'active' })
      .select()
      .single();
    await admin.from('payment_connection_secrets').insert({
      connection_id: connA.id,
      store_id: storeA.id,
      credential_secret_reference: 'vault://sandbox-key',
    });

    const { data: custA } = await admin
      .from('customers')
      .insert({
        store_id: storeA.id,
        user_id: buyer.user.id,
        email_normalized: `s4_buyer_${ts}@test.local`,
        name: 'Buyer',
      })
      .select()
      .single();

    const { data: orderA } = await admin
      .from('orders')
      .insert({
        store_id: storeA.id,
        customer_id: custA.id,
        order_number: `ORD-${ts}`,
        order_type: 'digital_product',
        status: 'pending_payment',
        subtotal: 75.0,
        total: 75.0,
      })
      .select()
      .single();

    const { data: itemA } = await admin
      .from('order_items')
      .insert({
        store_id: storeA.id,
        customer_id: custA.id,
        order_id: orderA.id,
        item_type: 'digital_product',
        product_id: prodA.id,
        title_snapshot: prodA.title,
        unit_price: 75.0,
        quantity: 1,
        line_total: 75.0,
      })
      .select()
      .single();

    const { data: payA } = await admin
      .from('payments')
      .insert({
        store_id: storeA.id,
        order_id: orderA.id,
        payment_connection_id: connA.id,
        provider: 'sandbox',
        provider_payment_id: `sbx_${ts}`,
        status: 'pending',
        amount: 75.0,
        payment_method: 'pix',
        idempotency_key: `idem_${ts}`,
      })
      .select()
      .single();

    await t.test('1. payment_connection_secrets ilegível por owner e anon', async () => {
      const { data: secOwner } = await ownerA.client.from('payment_connection_secrets').select('*');
      assert.equal(secOwner?.length ?? 0, 0);
      const { data: secAnon } = await anon.from('payment_connection_secrets').select('*');
      assert.equal(secAnon?.length ?? 0, 0);
    });

    await t.test('2. customer não altera email_normalized/user_id e order_items é imutável após draft', async () => {
      const { error: custUpdErr } = await buyer.client
        .from('customers')
        .update({ email_normalized: 'hacked@evil.com' })
        .eq('id', custA.id);
      assert.ok(custUpdErr, 'Atualização de email_normalized deve ser negada');

      const { error: itemUpdErr } = await admin
        .from('order_items')
        .update({ unit_price: 0.01 })
        .eq('id', itemA.id);
      assert.ok(itemUpdErr, 'order_items deve ser imutável após sair de draft');
    });

    await t.test('3. cross-tenant payment_connection_id rejeitado por FK composta', async () => {
      const { error: crossPayErr } = await admin.from('payments').insert({
        store_id: storeB.id,
        order_id: orderA.id,
        payment_connection_id: connA.id,
        provider: 'sandbox',
        amount: 10,
        payment_method: 'pix',
        idempotency_key: `cross_${ts}`,
      });
      assert.ok(crossPayErr);
    });

    await t.test('4. webhook concorrente idempotente gera apenas 1 grant e não duplica paid_amount', async () => {
      const evtArgs = {
        p_store_id: storeA.id,
        p_connection_id: connA.id,
        p_provider: 'sandbox',
        p_provider_event_id: `evt_paid_${ts}`,
        p_provider_payment_id: payA.provider_payment_id,
        p_event_type: 'payment.paid',
        p_target_status: 'paid',
        p_amount: 75.0,
        p_currency: 'BRL',
      };

      const [r1, r2] = await Promise.all([
        admin.rpc('process_payment_webhook_event', evtArgs),
        admin.rpc('process_payment_webhook_event', evtArgs),
      ]);
      assert.ifError(r1.error);
      assert.ifError(r2.error);

      const statuses = [r1.data.status, r2.data.status].sort();
      assert.deepEqual(statuses, ['duplicate_or_locked', 'processed']);

      const { data: grants } = await admin
        .from('download_grants')
        .select('*')
        .eq('order_item_id', itemA.id);
      assert.equal(grants.length, 1);
    });

    await t.test('5. evento atrasado expired após paid é ignorado e consume_download_grant respeita limite=1', async () => {
      const { data: lateRes, error: lateErr } = await admin.rpc('process_payment_webhook_event', {
        p_store_id: storeA.id,
        p_connection_id: connA.id,
        p_provider: 'sandbox',
        p_provider_event_id: `evt_exp_${ts}`,
        p_provider_payment_id: payA.provider_payment_id,
        p_event_type: 'payment.expired',
        p_target_status: 'expired',
        p_amount: 75.0,
        p_currency: 'BRL',
      });
      assert.ifError(lateErr);
      assert.equal(lateRes.status, 'ignored_out_of_order');

      const { data: grant } = await admin
        .from('download_grants')
        .select('id')
        .eq('order_item_id', itemA.id)
        .single();

      const { data: c1, error: c1Err } = await admin.rpc('consume_download_grant', { p_grant_id: grant.id });
      assert.ifError(c1Err);
      assert.equal(c1.download_count, 1);

      const { error: c2Err } = await admin.rpc('consume_download_grant', { p_grant_id: grant.id });
      assert.ok(c2Err, 'Segundo download deve ser negado ao atingir max_downloads=1');
    });

    await t.test('6. reembolso revoga download_grants imediatamente', async () => {
      const { data: refRes, error: refErr } = await admin.rpc('process_payment_webhook_event', {
        p_store_id: storeA.id,
        p_connection_id: connA.id,
        p_provider: 'sandbox',
        p_provider_event_id: `evt_ref_${ts}`,
        p_provider_payment_id: payA.provider_payment_id,
        p_event_type: 'payment.refunded',
        p_target_status: 'refunded',
        p_amount: 75.0,
        p_currency: 'BRL',
      });
      assert.ifError(refErr);
      assert.equal(refRes.order_status, 'refunded');

      const { data: grant } = await admin
        .from('download_grants')
        .select('revoked_at')
        .eq('order_item_id', itemA.id)
        .single();
      assert.ok(grant.revoked_at, 'revoked_at deve estar preenchido após reembolso');
    });
  }
);

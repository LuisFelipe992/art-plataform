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
  'Sprint 5 — Encomendas, Orçamentos Versionados, Sinal/Saldo e Produção ao vivo',
  { skip: HAS_LIVE_ENV ? false : 'Requer Supabase local ativo.' },
  async (t) => {
    const admin = makeAdmin();
    const ts = Date.now();

    const ownerA = await createUser(admin, `s5_oa_${ts}@test.local`, 'Owner A');
    const ownerB = await createUser(admin, `s5_ob_${ts}@test.local`, 'Owner B');
    const clientA = await createUser(admin, `s5_ca_${ts}@test.local`, 'Client A');

    const { data: storeA } = await ownerA.client.rpc('create_store_with_owner', {
      p_name: `Comm A ${ts}`,
      p_slug: `comm-a-${ts}`,
    });

    const { data: connA } = await admin
      .from('payment_connections')
      .insert({ store_id: storeA.id, provider: 'sandbox', status: 'active' })
      .select()
      .single();

    const { data: srvA } = await ownerA.client
      .from('commission_services')
      .insert({
        store_id: storeA.id,
        title: 'Ilustração Completa',
        pricing_mode: 'quote',
        included_revisions: 2,
        estimated_days: 10,
      })
      .select()
      .single();

    const { data: custA } = await admin
      .from('customers')
      .insert({
        store_id: storeA.id,
        user_id: clientA.user.id,
        email_normalized: `s5_ca_${ts}@test.local`,
        name: 'Client A',
      })
      .select()
      .single();

    const { data: reqA } = await admin
      .from('commission_requests')
      .insert({
        store_id: storeA.id,
        customer_id: custA.id,
        service_id: srvA.id,
        briefing_data: { goal: 'Capa de livro', dimensions: '3000x4000' },
      })
      .select()
      .single();

    // Orçamento v1 expirado
    const { data: expiredQuote } = await admin
      .from('commission_quotes')
      .insert({
        store_id: storeA.id,
        commission_request_id: reqA.id,
        version: 1,
        status: 'sent',
        price: 200,
        deposit_amount: 100,
        delivery_days: 10,
        valid_until: new Date(Date.now() - 60_000).toISOString(),
      })
      .select()
      .single();

    // Orçamento v2 válido (sinal 100 de 200)
    const { data: validQuote } = await admin
      .from('commission_quotes')
      .insert({
        store_id: storeA.id,
        commission_request_id: reqA.id,
        version: 2,
        status: 'sent',
        price: 200,
        deposit_amount: 100,
        delivery_days: 10,
        valid_until: new Date(Date.now() + 86_400_000).toISOString(),
      })
      .select()
      .single();

    await t.test('1. orçamento expirado não pode ser aceito', async () => {
      const { error } = await admin.rpc('accept_commission_quote', { p_quote_id: expiredQuote.id });
      assert.ok(error, 'Orçamento expirado deve falhar');
    });

    let createdOrderId;
    await t.test('2. duplo clique concorrente no aceite cria apenas 1 pedido commission', async () => {
      const [r1, r2] = await Promise.all([
        admin.rpc('accept_commission_quote', { p_quote_id: validQuote.id }),
        admin.rpc('accept_commission_quote', { p_quote_id: validQuote.id }),
      ]);
      assert.ifError(r1.error);
      assert.ifError(r2.error);
      assert.equal(r1.data.order_id, r2.data.order_id);
      createdOrderId = r1.data.order_id;

      const { data: items } = await admin
        .from('order_items')
        .select('id')
        .eq('commission_request_id', reqA.id);
      assert.equal(items.length, 1);
    });

    await t.test('3. produção é bloqueada antes do pagamento do sinal; sinal de 100 libera e mantém saldo de 100', async () => {
      const { error: prodFailErr } = await admin.rpc('transition_commission_production', {
        p_request_id: reqA.id,
        p_to_status: 'in_production',
      });
      assert.ok(prodFailErr, 'Não pode iniciar produção sem pagamento do sinal');

      // Registra pagamento do sinal (100 de 200)
      const { data: paySignal } = await admin
        .from('payments')
        .insert({
          store_id: storeA.id,
          order_id: createdOrderId,
          payment_connection_id: connA.id,
          provider: 'sandbox',
          provider_payment_id: `sig_${ts}`,
          status: 'pending',
          amount: 100,
          payment_method: 'pix',
          idempotency_key: `sig_${ts}`,
        })
        .select()
        .single();

      const { data: whRes, error: whErr } = await admin.rpc('process_payment_webhook_event', {
        p_store_id: storeA.id,
        p_connection_id: connA.id,
        p_provider: 'sandbox',
        p_provider_event_id: `evt_sig_${ts}`,
        p_provider_payment_id: paySignal.provider_payment_id,
        p_event_type: 'payment.paid',
        p_target_status: 'paid',
        p_amount: 100,
        p_currency: 'BRL',
      });
      assert.ifError(whErr);
      assert.equal(whRes.order_status, 'partially_paid');

      const { data: updatedReq, error: prodOkErr } = await admin.rpc('transition_commission_production', {
        p_request_id: reqA.id,
        p_to_status: 'in_production',
        p_reason: 'Sinal confirmado',
      });
      assert.ifError(prodOkErr);
      assert.equal(updatedReq.status, 'in_production');
    });

    await t.test('4. isolamento RLS: owner_b não lê solicitação de store_a', async () => {
      const { data: crossReqs } = await ownerB.client
        .from('commission_requests')
        .select('id')
        .eq('id', reqA.id);
      assert.equal(crossReqs?.length ?? 0, 0);
    });
  }
);

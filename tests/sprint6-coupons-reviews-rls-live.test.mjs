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
  'Sprint 6 — Cupons Concorrentes, Avaliações Verificadas e Analytics RLS ao vivo',
  { skip: HAS_LIVE_ENV ? false : 'Requer Supabase local ativo.' },
  async (t) => {
    const admin = makeAdmin();
    const anon = makeAnon();
    const ts = Date.now();

    const ownerA = await createUser(admin, `s6_oa_${ts}@test.local`, 'Owner A');
    const ownerB = await createUser(admin, `s6_ob_${ts}@test.local`, 'Owner B');
    const buyer1 = await createUser(admin, `s6_b1_${ts}@test.local`, 'Buyer 1');
    const buyer2 = await createUser(admin, `s6_b2_${ts}@test.local`, 'Buyer 2');

    const { data: storeA } = await ownerA.client.rpc('create_store_with_owner', {
      p_name: `Mkt A ${ts}`,
      p_slug: `mkt-a-${ts}`,
    });

    const { data: prodA } = await ownerA.client
      .from('products')
      .insert({
        store_id: storeA.id,
        type: 'digital_art',
        title: 'Arte Cupom',
        slug: `arte-cupom-${ts}`,
        status: 'published',
        price: 100,
        published_at: new Date().toISOString(),
      })
      .select()
      .single();

    const { data: cust1 } = await admin
      .from('customers')
      .insert({ store_id: storeA.id, user_id: buyer1.user.id, email_normalized: `s6_b1_${ts}@test.local`, name: 'B1' })
      .select()
      .single();
    const { data: cust2 } = await admin
      .from('customers')
      .insert({ store_id: storeA.id, user_id: buyer2.user.id, email_normalized: `s6_b2_${ts}@test.local`, name: 'B2' })
      .select()
      .single();

    const { data: ord1 } = await admin
      .from('orders')
      .insert({
        store_id: storeA.id,
        customer_id: cust1.id,
        order_number: `ORD1-${ts}`,
        order_type: 'digital_product',
        status: 'paid',
        subtotal: 100,
        total: 100,
        paid_amount: 100,
      })
      .select()
      .single();
    const { data: item1 } = await admin
      .from('order_items')
      .insert({
        store_id: storeA.id,
        customer_id: cust1.id,
        order_id: ord1.id,
        item_type: 'digital_product',
        product_id: prodA.id,
        title_snapshot: prodA.title,
        unit_price: 100,
        quantity: 1,
        line_total: 100,
      })
      .select()
      .single();

    const { data: ord2 } = await admin
      .from('orders')
      .insert({
        store_id: storeA.id,
        customer_id: cust2.id,
        order_number: `ORD2-${ts}`,
        order_type: 'digital_product',
        status: 'pending_payment',
        subtotal: 100,
        total: 100,
      })
      .select()
      .single();
    const { data: item2 } = await admin
      .from('order_items')
      .insert({
        store_id: storeA.id,
        customer_id: cust2.id,
        order_id: ord2.id,
        item_type: 'digital_product',
        product_id: prodA.id,
        title_snapshot: prodA.title,
        unit_price: 100,
        quantity: 1,
        line_total: 100,
      })
      .select()
      .single();

    await ownerA.client.from('coupons').insert({
      store_id: storeA.id,
      code_normalized: `VIP1_${ts}`,
      discount_type: 'percent',
      discount_value: 20,
      max_redemptions: 1,
      max_per_customer: 1,
    });

    await t.test('1. reserva concorrente de cupom max_redemptions=1 permite exatamente 1 sucesso', async () => {
      const [r1, r2] = await Promise.all([
        admin.rpc('reserve_coupon_for_order', {
          p_store_id: storeA.id,
          p_code: `vip1_${ts}`,
          p_customer_id: cust1.id,
          p_order_id: ord1.id,
          p_subtotal: 100,
        }),
        admin.rpc('reserve_coupon_for_order', {
          p_store_id: storeA.id,
          p_code: `vip1_${ts}`,
          p_customer_id: cust2.id,
          p_order_id: ord2.id,
          p_subtotal: 100,
        }),
      ]);

      const successes = [r1, r2].filter((r) => !r.error);
      const failures = [r1, r2].filter((r) => Boolean(r.error));
      assert.equal(successes.length, 1);
      assert.equal(failures.length, 1);
      assert.equal(successes[0].data.discount_amount, 20);
    });

    await t.test('2. review exige pedido pago e impede duplicidade ou moderação cross-tenant', async () => {
      // Buyer 2 (pedido pending_payment) não pode avaliar
      const { error: unpaidErr } = await buyer2.client.from('reviews').insert({
        store_id: storeA.id,
        customer_id: cust2.id,
        order_item_id: item2.id,
        rating: 5,
        body: 'Tentativa sem pagar',
      });
      assert.ok(unpaidErr);

      // Buyer 1 (pedido paid) pode avaliar 1 vez
      const { data: rev, error: okRevErr } = await buyer1.client
        .from('reviews')
        .insert({
          store_id: storeA.id,
          customer_id: cust1.id,
          order_item_id: item1.id,
          rating: 5,
          body: 'Excelente arte!',
        })
        .select()
        .single();
      assert.ifError(okRevErr);

      // Segunda avaliação no mesmo item falha
      const { error: dupRevErr } = await buyer1.client.from('reviews').insert({
        store_id: storeA.id,
        customer_id: cust1.id,
        order_item_id: item1.id,
        rating: 4,
        body: 'Duplicada',
      });
      assert.ok(dupRevErr);

      // Owner B não pode moderar review da Loja A
      const { data: crossMod } = await ownerB.client
        .from('reviews')
        .update({ owner_reply: 'Invasão' })
        .eq('id', rev.id)
        .select();
      assert.equal(crossMod?.length ?? 0, 0);
    });

    await t.test('3. analytics_events isolado por loja', async () => {
      await admin.from('analytics_events').insert({
        store_id: storeA.id,
        event_name: 'product_view',
        anonymous_session_id: 'sess-1',
      });

      const { data: anonEv } = await anon.from('analytics_events').select('*').eq('store_id', storeA.id);
      assert.equal(anonEv?.length ?? 0, 0);

      const { data: crossEv } = await ownerB.client.from('analytics_events').select('*').eq('store_id', storeA.id);
      assert.equal(crossEv?.length ?? 0, 0);

      const { data: ownEv } = await ownerA.client.from('analytics_events').select('*').eq('store_id', storeA.id);
      assert.equal(ownEv.length, 1);
    });
  }
);

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

async function sha256Hex(value: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceKey);

    const { orderId, guestAccessToken } = (await req.json()) as {
      orderId: string;
      guestAccessToken?: string;
    };

    if (!orderId) {
      return new Response(JSON.stringify({ error: 'orderId obrigatório' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: order, error: ordErr } = await admin
      .from('orders')
      .select('id, store_id, customer_id, order_number, status, total, paid_amount, currency, guest_access_token_hash, guest_access_expires_at')
      .eq('id', orderId)
      .maybeSingle();

    let authorized = false;
    if (!ordErr && order && guestAccessToken) {
      const tokenHash = await sha256Hex(guestAccessToken);
      if (
        order.guest_access_token_hash === tokenHash &&
        order.guest_access_expires_at &&
        new Date(order.guest_access_expires_at) > new Date()
      ) {
        authorized = true;
      }
    }

    if (!authorized && !ordErr && order) {
      const authHeader = req.headers.get('Authorization') ?? '';
      if (authHeader.startsWith('Bearer ')) {
        const userClient = createClient(supabaseUrl, anonKey, {
          global: { headers: { Authorization: authHeader } },
        });
        const { data: userData } = await userClient.auth.getUser();
        const authEmail = userData.user?.email?.trim().toLowerCase();
        if (userData.user && authEmail) {
          const { data: cust } = await admin
            .from('customers')
            .select('id, user_id, email_normalized')
            .eq('id', order.customer_id)
            .maybeSingle();
          if (cust && (cust.user_id === userData.user.id || cust.email_normalized === authEmail)) {
            authorized = true;
          }
        }
      }
    }

    if (ordErr || !order || !authorized) {
      return new Response(JSON.stringify({ error: 'Pedido não encontrado ou token inválido' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: items } = await admin
      .from('order_items')
      .select('id, title_snapshot, unit_price, quantity, line_total')
      .eq('order_id', order.id);

    const itemIds = (items ?? []).map((i) => i.id);
    const { data: grants } =
      itemIds.length > 0
        ? await admin
            .from('download_grants')
            .select('id, order_item_id, max_downloads, download_count, expires_at, revoked_at')
            .in('order_item_id', itemIds)
        : { data: [] };

    const { data: payments } = await admin
      .from('payments')
      .select('id, payment_connection_id, provider, provider_payment_id, status, amount, currency, pix_qr_code, pix_qr_code_base64, checkout_url')
      .eq('order_id', order.id);

    // Conciliação server-to-server automática para Mercado Pago se ainda estiver pending
    if (order.status === 'pending_payment' && payments && payments.length > 0) {
      const mpPending = payments.find(
        (p) => p.provider === 'mercado_pago' && p.status === 'pending' && p.provider_payment_id
      );
      if (mpPending) {
        const { data: secretRow } = await admin
          .from('payment_connection_secrets')
          .select('credential_secret_reference')
          .eq('connection_id', mpPending.payment_connection_id)
          .maybeSingle();

        if (secretRow?.credential_secret_reference) {
          const mpRes = await fetch(
            `https://api.mercadopago.com/v1/payments/${encodeURIComponent(mpPending.provider_payment_id)}`,
            { headers: { Authorization: `Bearer ${secretRow.credential_secret_reference}` } }
          );
          if (mpRes.ok) {
            const mpPay = await mpRes.json();
            if (mpPay?.status === 'approved') {
              await admin.rpc('process_payment_webhook_event', {
                p_store_id: order.store_id,
                p_connection_id: mpPending.payment_connection_id,
                p_provider: 'mercado_pago',
                p_provider_event_id: `mp_${mpPay.id}_approved`,
                p_provider_payment_id: String(mpPay.id),
                p_event_type: 'payment.approved',
                p_target_status: 'paid',
                p_amount: Number(mpPay.transaction_amount),
                p_currency: String(mpPay.currency_id ?? 'BRL'),
                p_payload_redacted: { id: mpPay.id, status: mpPay.status, source: 'poll_reconcile' },
                p_worker_id: 'poll-reconcile',
              });
              order.status = 'paid';
              order.paid_amount = order.total;
            }
          }
        }
      }
    }

    const connIds = (payments ?? []).map((p) => p.payment_connection_id).filter(Boolean);
    const { data: connections } =
      connIds.length > 0
        ? await admin
            .from('payment_connections')
            .select('id, provider, external_account_reference, details')
            .in('id', connIds)
        : { data: [] };

    return new Response(
      JSON.stringify({
        order: {
          id: order.id,
          store_id: order.store_id,
          order_number: order.order_number,
          status: order.status,
          total: order.total,
          paid_amount: order.paid_amount,
          currency: order.currency,
        },
        items: items ?? [],
        grants: grants ?? [],
        payments: payments ?? [],
        connections: connections ?? [],
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Erro interno' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});

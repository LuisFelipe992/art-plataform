import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-signature',
};

function mapMpStatus(mpStatus: string): string {
  switch (mpStatus) {
    case 'approved':
      return 'paid';
    case 'pending':
    case 'in_process':
      return 'pending';
    case 'authorized':
      return 'authorized';
    case 'cancelled':
      return 'cancelled';
    case 'rejected':
      return 'failed';
    case 'refunded':
      return 'refunded';
    case 'charged_back':
      return 'chargeback';
    default:
      return 'unknown';
  }
}

async function verifyLemonSqueezySignature(rawBody: string, secret: string, signatureHex: string): Promise<boolean> {
  if (!secret || !signatureHex) return false;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody));
  const expectedHex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  if (expectedHex.length !== signatureHex.length) return false;
  let diff = 0;
  for (let i = 0; i < expectedHex.length; i++) {
    diff |= expectedHex.charCodeAt(i) ^ signatureHex.charCodeAt(i);
  }
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceKey);

    const url = new URL(req.url);
    const connectionIdParam = url.searchParams.get('connectionId');
    const mpDataIdQuery = url.searchParams.get('data.id');
    const rawBody = await req.text();
    const body = rawBody ? JSON.parse(rawBody) : {};

    // 1. Webhook Lemon Squeezy (assinado via X-Signature HMAC-SHA256)
    const lsSignature = req.headers.get('x-signature') ?? '';
    if (connectionIdParam && lsSignature && body?.meta?.event_name) {
      const { data: conn } = await admin
        .from('payment_connections')
        .select('id, store_id, provider, status')
        .eq('id', connectionIdParam)
        .eq('provider', 'lemon_squeezy')
        .maybeSingle();

      if (!conn || conn.status !== 'active') {
        return new Response(JSON.stringify({ ignored: 'connection_inactive' }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: secretRow } = await admin
        .from('payment_connection_secrets')
        .select('webhook_secret_reference')
        .eq('connection_id', conn.id)
        .maybeSingle();

      const validSig = await verifyLemonSqueezySignature(
        rawBody,
        secretRow?.webhook_secret_reference ?? '',
        lsSignature
      );
      if (!validSig) {
        return new Response(JSON.stringify({ error: 'Invalid Lemon Squeezy signature' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const eventName = String(body.meta.event_name);
      const customData = (body.meta.custom_data ?? {}) as {
        internal_payment_id?: string;
        internal_order_id?: string;
      };
      const lsOrderId = String(body.data?.id ?? '');
      const attrs = (body.data?.attributes ?? {}) as {
        status?: string;
        subtotal_usd?: number;
        total_usd?: number;
        tax_usd?: number;
        refunded?: boolean;
      };

      const targetStatus =
        eventName === 'order_refunded' || attrs.refunded || attrs.status === 'refunded'
          ? 'refunded'
          : attrs.status === 'paid'
          ? 'paid'
          : 'pending';

      let payQuery = admin
        .from('payments')
        .select('id, amount, currency, provider_payment_id')
        .eq('payment_connection_id', conn.id)
        .eq('store_id', conn.store_id);

      if (customData.internal_payment_id) {
        payQuery = payQuery.eq('id', customData.internal_payment_id);
      } else if (lsOrderId) {
        payQuery = payQuery.eq('provider_payment_id', lsOrderId);
      }

      const { data: paymentRow } = await payQuery.limit(1).maybeSingle();
      if (!paymentRow) {
        return new Response(JSON.stringify({ ignored: 'payment_not_matched' }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (lsOrderId && !paymentRow.provider_payment_id) {
        await admin
          .from('payments')
          .update({ provider_payment_id: lsOrderId })
          .eq('id', paymentRow.id);
      }

      const providerEventId = `ls_${lsOrderId}_${eventName}_${attrs.status ?? 'ok'}`;
      const { data, error } = await admin.rpc('process_payment_webhook_event', {
        p_store_id: conn.store_id,
        p_connection_id: conn.id,
        p_provider: 'lemon_squeezy',
        p_provider_event_id: providerEventId,
        p_provider_payment_id: lsOrderId || paymentRow.provider_payment_id,
        p_event_type: eventName,
        p_target_status: targetStatus,
        p_amount: Number(paymentRow.amount),
        p_currency: String(paymentRow.currency),
        p_payload_redacted: {
          ls_order_id: lsOrderId,
          status: attrs.status,
          subtotal_usd_cents: attrs.subtotal_usd,
          total_usd_cents: attrs.total_usd,
          tax_usd_cents: attrs.tax_usd,
        },
        p_worker_id: `ls-${crypto.randomUUID().slice(0, 8)}`,
      });

      if (error) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify(data), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 2. Fluxo oficial Mercado Pago Webhook (consulta server-to-server para autenticidade)
    if (connectionIdParam && (body?.data?.id || mpDataIdQuery)) {
      const mpPaymentId = String(body?.data?.id ?? mpDataIdQuery);
      const { data: conn } = await admin
        .from('payment_connections')
        .select('id, store_id, provider, status')
        .eq('id', connectionIdParam)
        .eq('provider', 'mercado_pago')
        .maybeSingle();

      if (!conn || conn.status !== 'active') {
        return new Response(JSON.stringify({ ignored: 'connection_inactive' }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: secretRow } = await admin
        .from('payment_connection_secrets')
        .select('credential_secret_reference')
        .eq('connection_id', conn.id)
        .maybeSingle();

      if (!secretRow?.credential_secret_reference) {
        return new Response(JSON.stringify({ error: 'Missing secret' }), { status: 400 });
      }

      const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(mpPaymentId)}`, {
        headers: { Authorization: `Bearer ${secretRow.credential_secret_reference}` },
      });
      const mpPayment = await mpRes.json();
      if (!mpRes.ok || !mpPayment.id) {
        return new Response(JSON.stringify({ error: 'Failed to verify MP payment' }), { status: 400 });
      }

      const targetStatus = mapMpStatus(String(mpPayment.status));
      const eventId = `mp_${mpPayment.id}_${mpPayment.status}`;

      const { data, error } = await admin.rpc('process_payment_webhook_event', {
        p_store_id: conn.store_id,
        p_connection_id: conn.id,
        p_provider: 'mercado_pago',
        p_provider_event_id: eventId,
        p_provider_payment_id: String(mpPayment.id),
        p_event_type: `payment.${mpPayment.status}`,
        p_target_status: targetStatus,
        p_amount: Number(mpPayment.transaction_amount),
        p_currency: String(mpPayment.currency_id ?? 'BRL'),
        p_payload_redacted: { id: mpPayment.id, status: mpPayment.status },
        p_worker_id: `mp-${crypto.randomUUID().slice(0, 8)}`,
      });

      if (error) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify(data), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ status: 'ignored_unrecognized_payload' }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Erro interno' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});

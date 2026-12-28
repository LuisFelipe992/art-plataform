import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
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
    const body = await req.json().catch(() => ({}));

    // Fluxo oficial Mercado Pago Webhook (consulta server-to-server para autenticidade)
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

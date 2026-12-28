import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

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

    const payload = await req.json();
    const {
      storeId,
      connectionId,
      provider,
      providerEventId,
      providerPaymentId,
      eventType,
      targetStatus,
      amount,
      currency,
    } = payload;

    const { data, error } = await admin.rpc('process_payment_webhook_event', {
      p_store_id: storeId,
      p_connection_id: connectionId,
      p_provider: provider,
      p_provider_event_id: providerEventId,
      p_provider_payment_id: providerPaymentId,
      p_event_type: eventType,
      p_target_status: targetStatus,
      p_amount: amount,
      p_currency: currency ?? 'BRL',
      p_payload_redacted: { eventType, targetStatus, amount },
      p_worker_id: `edge-${crypto.randomUUID().slice(0, 8)}`,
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
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Erro interno' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});

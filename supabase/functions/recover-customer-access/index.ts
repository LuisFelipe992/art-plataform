import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function jsonResp(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResp({ error: 'Method not allowed' }, 405);

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      return jsonResp({ error: 'Autenticação necessária.' }, 401);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user?.email) {
      return jsonResp({ error: 'Sessão inválida ou e-mail não confirmado.' }, 401);
    }

    const { storeId } = (await req.json()) as { storeId: string };
    if (!storeId) {
      return jsonResp({ error: 'storeId obrigatório' }, 400);
    }

    const admin = createClient(supabaseUrl, serviceKey);
    const emailNormalized = userData.user.email.trim().toLowerCase();

    const { data: customerRows, error: custErr } = await admin
      .from('customers')
      .select('id, user_id, email_normalized')
      .eq('store_id', storeId)
      .or(`user_id.eq.${userData.user.id},email_normalized.eq.${emailNormalized}`);

    if (custErr) throw new Error(custErr.message);

    const customers = customerRows ?? [];
    if (customers.length === 0) {
      return jsonResp({ email: emailNormalized, orders: [], commissions: [] });
    }

    // Vincula user_id automaticamente caso o cliente tenha comprado como convidado antes
    for (const c of customers) {
      if (!c.user_id && c.email_normalized === emailNormalized) {
        await admin
          .from('customers')
          .update({ user_id: userData.user.id })
          .eq('id', c.id)
          .is('user_id', null);
      }
    }

    const customerIds = customers.map((c) => c.id);

    const [{ data: orders }, { data: commissions }] = await Promise.all([
      admin
        .from('orders')
        .select('id, order_number, order_type, status, total, currency, created_at')
        .eq('store_id', storeId)
        .in('customer_id', customerIds)
        .order('created_at', { ascending: false })
        .limit(30),
      admin
        .from('commission_requests')
        .select('id, status, briefing_data, created_at')
        .eq('store_id', storeId)
        .in('customer_id', customerIds)
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

    return jsonResp({
      email: emailNormalized,
      orders: orders ?? [],
      commissions: (commissions ?? []).map((c) => ({
        id: c.id,
        status: c.status,
        serviceTitle:
          (c.briefing_data as { service_title?: string } | null)?.service_title ?? 'Encomenda Personalizada',
        created_at: c.created_at,
      })),
    });
  } catch (err) {
    return jsonResp({ error: err instanceof Error ? err.message : 'Erro interno' }, 500);
  }
});

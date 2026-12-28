import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

async function signState(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  const sigHex = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return btoa(`${payload}.${sigHex}`);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const mpClientId = Deno.env.get('MP_CLIENT_ID');
    const stateSecret = Deno.env.get('MP_CLIENT_SECRET') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    if (!mpClientId) {
      return new Response(
        JSON.stringify({
          error: 'MP_CLIENT_ID da plataforma ainda não configurado nos Secrets do Supabase.',
        }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const authHeader = req.headers.get('Authorization') ?? '';
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ error: 'Sessão inválida.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { storeId, returnUrl } = (await req.json()) as { storeId: string; returnUrl?: string };
    if (!storeId) {
      return new Response(JSON.stringify({ error: 'storeId obrigatório.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Verifica que o usuário autenticado é owner ativo da loja
    const admin = createClient(supabaseUrl, serviceKey);
    const { data: member } = await admin
      .from('store_members')
      .select('id')
      .eq('store_id', storeId)
      .eq('user_id', userData.user.id)
      .eq('role', 'owner')
      .eq('status', 'active')
      .maybeSingle();

    if (!member) {
      return new Response(JSON.stringify({ error: 'Apenas o proprietário da loja pode conectar pagamentos.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const payload = JSON.stringify({
      storeId,
      userId: userData.user.id,
      returnUrl: returnUrl ?? 'https://art-plataform.vercel.app/dashboard',
      exp: Date.now() + 15 * 60 * 1000,
    });
    const state = await signState(payload, stateSecret);
    const redirectUri = `${supabaseUrl}/functions/v1/mp-oauth-callback`;

    const authUrl =
      `https://auth.mercadopago.com/authorization?client_id=${encodeURIComponent(mpClientId)}` +
      `&response_type=code&platform_id=mp&state=${encodeURIComponent(state)}` +
      `&redirect_uri=${encodeURIComponent(redirectUri)}`;

    return new Response(JSON.stringify({ authUrl }), {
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

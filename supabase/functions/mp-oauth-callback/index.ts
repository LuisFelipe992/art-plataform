import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

async function verifyState(
  stateB64: string,
  secret: string
): Promise<{ storeId: string; userId: string; returnUrl: string; exp: number } | null> {
  try {
    const decoded = atob(stateB64);
    const lastDot = decoded.lastIndexOf('.');
    if (lastDot === -1) return null;
    const payload = decoded.slice(0, lastDot);
    const sigHex = decoded.slice(lastDot + 1);

    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const expectedSig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
    const expectedHex = Array.from(new Uint8Array(expectedSig))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    if (sigHex !== expectedHex) return null;
    const parsed = JSON.parse(payload);
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const stateParam = url.searchParams.get('state');
  const fallbackReturn = 'https://art-plataform.vercel.app/dashboard';

  try {
    const mpClientId = Deno.env.get('MP_CLIENT_ID');
    const mpClientSecret = Deno.env.get('MP_CLIENT_SECRET');
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const stateSecret = mpClientSecret ?? serviceKey;

    if (!code || !stateParam || !mpClientId || !mpClientSecret) {
      return Response.redirect(`${fallbackReturn}?mp=error`, 302);
    }

    const state = await verifyState(stateParam, stateSecret);
    if (!state) {
      return Response.redirect(`${fallbackReturn}?mp=invalid_state`, 302);
    }

    const redirectUri = `${supabaseUrl}/functions/v1/mp-oauth-callback`;
    const tokenRes = await fetch('https://api.mercadopago.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        client_secret: mpClientSecret,
        client_id: mpClientId,
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
      }),
    });

    const tokenJson = await tokenRes.json();
    if (!tokenRes.ok || !tokenJson.access_token) {
      return Response.redirect(`${state.returnUrl}?mp=token_error`, 302);
    }

    const admin = createClient(supabaseUrl, serviceKey);
    const { data: conn, error: connErr } = await admin
      .from('payment_connections')
      .upsert(
        {
          store_id: state.storeId,
          provider: 'mercado_pago',
          status: 'active',
          external_account_reference: String(tokenJson.user_id ?? ''),
          capabilities: { pix: true, oauth: true },
          details: { mode: 'oauth_connected', mp_user_id: String(tokenJson.user_id ?? '') },
        },
        { onConflict: 'store_id,provider' }
      )
      .select('id')
      .single();

    if (connErr || !conn) {
      return Response.redirect(`${state.returnUrl}?mp=db_error`, 302);
    }

    await admin.from('payment_connection_secrets').upsert(
      {
        connection_id: conn.id,
        store_id: state.storeId,
        credential_secret_reference: tokenJson.access_token,
        webhook_secret_reference: tokenJson.refresh_token ?? null,
        rotated_at: new Date().toISOString(),
      },
      { onConflict: 'connection_id' }
    );

    return Response.redirect(`${state.returnUrl}?mp=connected`, 302);
  } catch {
    return Response.redirect(`${fallbackReturn}?mp=error`, 302);
  }
});

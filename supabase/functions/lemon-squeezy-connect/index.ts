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
      return jsonResp({ error: 'Sessão de usuário inválida. Faça login novamente.' }, 401);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) {
      return jsonResp({ error: 'Usuário não autenticado.' }, 401);
    }

    const body = await req.json();
    const { action, storeId, apiKey } = body as {
      action: 'inspect' | 'connect';
      storeId: string;
      apiKey: string;
    };

    if (!storeId || !apiKey?.trim()) {
      return jsonResp({ error: 'Informe a API Key da Lemon Squeezy.' }, 400);
    }

    const admin = createClient(supabaseUrl, serviceKey);
    const { data: member } = await admin
      .from('store_members')
      .select('role, status')
      .eq('store_id', storeId)
      .eq('user_id', userData.user.id)
      .maybeSingle();

    if (!member || member.role !== 'owner' || member.status !== 'active') {
      return jsonResp({ error: 'Apenas o proprietário da loja pode configurar pagamentos.' }, 403);
    }

    const lsHeaders = {
      Accept: 'application/vnd.api+json',
      'Content-Type': 'application/vnd.api+json',
      Authorization: `Bearer ${apiKey.trim()}`,
    };

    if (action === 'inspect') {
      const [storesRes, variantsRes, productsRes] = await Promise.all([
        fetch('https://api.lemonsqueezy.com/v1/stores', { headers: lsHeaders }),
        fetch('https://api.lemonsqueezy.com/v1/variants', { headers: lsHeaders }),
        fetch('https://api.lemonsqueezy.com/v1/products', { headers: lsHeaders }),
      ]);

      if (!storesRes.ok) {
        return jsonResp(
          { error: 'API Key inválida ou sem permissão na Lemon Squeezy. Verifique a chave copiada.' },
          400
        );
      }

      const storesJson = await storesRes.json();
      const variantsJson = variantsRes.ok ? await variantsRes.json() : { data: [] };
      const productsJson = productsRes.ok ? await productsRes.json() : { data: [] };

      const productMap = new Map<string, { name: string; store_id: string }>();
      for (const p of productsJson.data ?? []) {
        productMap.set(String(p.id), {
          name: String(p.attributes?.name ?? 'Produto'),
          store_id: String(p.attributes?.store_id ?? ''),
        });
      }

      const stores = (storesJson.data ?? []).map((s: { id: string; attributes?: { name?: string; currency?: string } }) => ({
        id: String(s.id),
        name: String(s.attributes?.name ?? `Loja #${s.id}`),
        currency: String(s.attributes?.currency ?? 'USD'),
      }));

      const variants = (variantsJson.data ?? []).map(
        (v: { id: string; attributes?: { product_id?: number; name?: string; status?: string } }) => {
          const pid = String(v.attributes?.product_id ?? '');
          const prod = productMap.get(pid);
          return {
            id: String(v.id),
            productId: pid,
            storeId: prod?.store_id ?? '',
            productName: prod?.name ?? 'Produto Base',
            name: String(v.attributes?.name ?? 'Default'),
            status: String(v.attributes?.status ?? 'published'),
          };
        }
      );

      return jsonResp({ stores, variants });
    }

    if (action === 'connect') {
      const { lsStoreId, lsStoreName, lsVariantId, lsVariantName, usdRate } = body as {
        lsStoreId: string;
        lsStoreName?: string;
        lsVariantId: string;
        lsVariantName?: string;
        usdRate?: number;
      };

      if (!lsStoreId || !lsVariantId) {
        return jsonResp(
          { error: 'Selecione a loja e o produto/variante base da Lemon Squeezy.' },
          400
        );
      }

      const parsedRate = Number(usdRate);
      const safeUsdRate = Number.isFinite(parsedRate) && parsedRate >= 1 && parsedRate <= 25 ? parsedRate : 5.7;

      const { data: conn, error: connErr } = await admin
        .from('payment_connections')
        .upsert(
          {
            store_id: storeId,
            provider: 'lemon_squeezy',
            status: 'active',
            external_account_reference: lsStoreName ? `${lsStoreName} (#${lsStoreId})` : `Loja #${lsStoreId}`,
            details: {
              ls_store_id: String(lsStoreId),
              ls_store_name: lsStoreName ?? `Loja #${lsStoreId}`,
              ls_variant_id: String(lsVariantId),
              ls_variant_name: lsVariantName ?? 'Padrão',
              usd_rate: String(safeUsdRate),
            },
          },
          { onConflict: 'store_id,provider' }
        )
        .select('id')
        .single();

      if (connErr || !conn) throw new Error(connErr?.message ?? 'Erro ao salvar conexão.');

      const webhookUrl = `${supabaseUrl}/functions/v1/payment-webhook?connectionId=${conn.id}`;
      const webhookSecret = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '').slice(0, 8);

      // Remove webhook antigo desta conexão se existir para manter segredo sincronizado
      const existingWhRes = await fetch(
        `https://api.lemonsqueezy.com/v1/webhooks?filter[store_id]=${encodeURIComponent(lsStoreId)}`,
        { headers: lsHeaders }
      );
      if (existingWhRes.ok) {
        const existingWh = await existingWhRes.json();
        for (const wh of existingWh.data ?? []) {
          if (String(wh.attributes?.url ?? '') === webhookUrl) {
            await fetch(`https://api.lemonsqueezy.com/v1/webhooks/${wh.id}`, {
              method: 'DELETE',
              headers: lsHeaders,
            });
          }
        }
      }

      const whRes = await fetch('https://api.lemonsqueezy.com/v1/webhooks', {
        method: 'POST',
        headers: lsHeaders,
        body: JSON.stringify({
          data: {
            type: 'webhooks',
            attributes: {
              url: webhookUrl,
              events: ['order_created', 'order_refunded'],
              secret: webhookSecret,
            },
            relationships: {
              store: {
                data: {
                  type: 'stores',
                  id: String(lsStoreId),
                },
              },
            },
          },
        }),
      });

      if (!whRes.ok) {
        const errBody = await whRes.json().catch(() => ({}));
        const detailMsg = errBody?.errors?.[0]?.detail ?? 'Não foi possível registrar o webhook automático na Lemon Squeezy.';
        return jsonResp({ error: detailMsg }, 400);
      }

      const { error: secErr } = await admin.from('payment_connection_secrets').upsert(
        {
          connection_id: conn.id,
          store_id: storeId,
          credential_secret_reference: apiKey.trim(),
          webhook_secret_reference: webhookSecret,
          rotated_at: new Date().toISOString(),
        },
        { onConflict: 'connection_id' }
      );

      if (secErr) throw new Error(secErr.message);

      return jsonResp({
        connectionId: conn.id,
        webhookRegistered: true,
        usdRate: safeUsdRate,
      });
    }

    return jsonResp({ error: 'Ação inválida.' }, 400);
  } catch (err) {
    return jsonResp({ error: err instanceof Error ? err.message : 'Erro interno' }, 500);
  }
});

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
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceKey);

    const body = await req.json();
    const { storeId, items, customerEmail, customerName, paymentConnectionId, redirectBaseUrl } = body as {
      storeId: string;
      items: Array<{ productId: string; quantity: number }>;
      customerEmail: string;
      customerName: string;
      paymentConnectionId?: string;
      redirectBaseUrl?: string;
    };

    if (!storeId || !Array.isArray(items) || items.length === 0 || !customerEmail || !customerName) {
      return new Response(JSON.stringify({ error: 'Dados obrigatórios ausentes.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const emailNormalized = customerEmail.trim().toLowerCase();
    const productIds = items.map((i) => i.productId);

    // Seleciona a conexão de pagamento ANTES para definir a moeda (BRL ou USD)
    let connQuery = admin
      .from('payment_connections')
      .select('id, provider, details')
      .eq('store_id', storeId)
      .eq('status', 'active')
      .neq('provider', 'sandbox');

    if (paymentConnectionId) {
      connQuery = connQuery.eq('id', paymentConnectionId);
    }
    const { data: activeConn } = await connQuery.limit(1).maybeSingle();

    const isUsdOrder =
      activeConn?.provider === 'lemon_squeezy' || activeConn?.provider === 'wise_manual';
    const orderCurrency = isUsdOrder ? 'USD' : 'BRL';
    const usdRate = Number((activeConn?.details as Record<string, string> | null)?.usd_rate ?? 5.7) || 5.7;

    // Recalcula preços exclusivamente no servidor a partir de produtos publicados da loja
    const { data: products, error: prodErr } = await admin
      .from('products')
      .select('id, store_id, type, title, description, price, price_usd, currency, license_terms_version, status')
      .eq('store_id', storeId)
      .eq('status', 'published')
      .in('id', productIds);

    if (prodErr || !products || products.length !== new Set(productIds).size) {
      return new Response(
        JSON.stringify({
          error: prodErr ? `Erro ao consultar produtos: ${prodErr.message}` : 'Um ou mais produtos estão indisponíveis.',
        }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const productMap = new Map(products.map((p) => [p.id, p]));
    let subtotal = 0;

    const orderItemsPayload = [];
    for (const item of items) {
      const prod = productMap.get(item.productId)!;
      const qty = Math.max(1, Math.floor(item.quantity));
      const unitPrice = isUsdOrder
        ? prod.price_usd !== null && Number(prod.price_usd) > 0
          ? Number(prod.price_usd)
          : Math.max(1, Number((Number(prod.price) / usdRate).toFixed(2)))
        : Number(prod.price);
      const lineTotal = Number((unitPrice * qty).toFixed(2));
      subtotal = Number((subtotal + lineTotal).toFixed(2));

      let metadataSnapshot: Record<string, unknown> = {};
      if (prod.type === 'bundle') {
        const { data: bundleRows } = await admin
          .from('bundle_items')
          .select('included_product_id')
          .eq('bundle_product_id', prod.id)
          .eq('store_id', storeId);
        const incIds = (bundleRows ?? []).map((r) => r.included_product_id);
        const { data: files } = await admin
          .from('product_files')
          .select('id, product_id, version, checksum')
          .eq('store_id', storeId)
          .eq('status', 'ready')
          .in('product_id', incIds);
        metadataSnapshot = { bundle_items_snapshot: files ?? [] };
      }

      orderItemsPayload.push({
        store_id: storeId,
        item_type: 'digital_product',
        product_id: prod.id,
        title_snapshot: prod.title,
        description_snapshot: prod.description,
        unit_price: unitPrice,
        quantity: qty,
        discount_total: 0,
        line_total: lineTotal,
        license_snapshot: { version: prod.license_terms_version },
        metadata_snapshot: metadataSnapshot,
      });
    }

    // Upsert customer por loja/email
    const { data: customer, error: custErr } = await admin
      .from('customers')
      .upsert(
        { store_id: storeId, email_normalized: emailNormalized, name: customerName.trim() },
        { onConflict: 'store_id,email_normalized' }
      )
      .select('id')
      .single();

    if (custErr || !customer) throw new Error(custErr?.message ?? 'Erro ao registrar cliente');

    const rawGuestToken = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, '');
    const tokenHash = await sha256Hex(rawGuestToken);
    const orderNumber = `ORD-${Date.now().toString(36).toUpperCase()}`;

    const { data: order, error: orderErr } = await admin
      .from('orders')
      .insert({
        store_id: storeId,
        customer_id: customer.id,
        order_number: orderNumber,
        order_type: 'digital_product',
        status: 'pending_payment',
        currency: orderCurrency,
        subtotal,
        total: subtotal,
        guest_access_token_hash: tokenHash,
        guest_access_expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      })
      .select()
      .single();

    if (orderErr || !order) throw new Error(orderErr?.message ?? 'Erro ao criar pedido');

    const { error: itemsErr } = await admin.from('order_items').insert(
      orderItemsPayload.map((oi) => ({
        ...oi,
        customer_id: customer.id,
        order_id: order.id,
      }))
    );
    if (itemsErr) throw new Error(itemsErr.message);

    let checkoutUrl: string | null = null;

    if (activeConn) {
      if (activeConn.provider === 'mercado_pago') {
        const { data: secretRow } = await admin
          .from('payment_connection_secrets')
          .select('credential_secret_reference')
          .eq('connection_id', activeConn.id)
          .maybeSingle();

        const accessToken = secretRow?.credential_secret_reference;
        if (!accessToken) {
          throw new Error('Credencial do Mercado Pago não encontrada para esta loja.');
        }

        const notificationUrl = `${supabaseUrl}/functions/v1/payment-webhook?connectionId=${activeConn.id}`;
        const mpRes = await fetch('https://api.mercadopago.com/v1/payments', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            'X-Idempotency-Key': `chk_${order.id}`,
          },
          body: JSON.stringify({
            transaction_amount: Number(order.total),
            description: `Pedido ${order.order_number}`,
            payment_method_id: 'pix',
            external_reference: order.id,
            notification_url: notificationUrl,
            payer: {
              email: emailNormalized,
              first_name: customerName.trim().split(' ')[0] || 'Cliente',
            },
          }),
        });

        const mpData = await mpRes.json();
        if (!mpRes.ok || !mpData.id) {
          throw new Error(mpData?.message ?? 'Erro ao gerar cobrança Pix no Mercado Pago.');
        }

        const txData = mpData.point_of_interaction?.transaction_data ?? {};
        await admin.from('payments').insert({
          store_id: storeId,
          order_id: order.id,
          payment_connection_id: activeConn.id,
          provider: 'mercado_pago',
          provider_payment_id: String(mpData.id),
          status: mpData.status === 'approved' ? 'paid' : 'pending',
          amount: order.total,
          currency: order.currency,
          payment_method: 'pix',
          idempotency_key: `chk_${order.id}`,
          pix_qr_code: txData.qr_code ?? null,
          pix_qr_code_base64: txData.qr_code_base64 ?? null,
        });
      } else if (activeConn.provider === 'lemon_squeezy') {
        const { data: secretRow } = await admin
          .from('payment_connection_secrets')
          .select('credential_secret_reference')
          .eq('connection_id', activeConn.id)
          .maybeSingle();

        const apiKey = secretRow?.credential_secret_reference;
        const details = (activeConn.details ?? {}) as Record<string, string>;
        if (!apiKey || !details.ls_store_id || !details.ls_variant_id) {
          throw new Error('Configuração da Lemon Squeezy incompleta nesta loja.');
        }

        const { data: payRow, error: payInsErr } = await admin
          .from('payments')
          .insert({
            store_id: storeId,
            order_id: order.id,
            payment_connection_id: activeConn.id,
            provider: 'lemon_squeezy',
            status: 'created',
            amount: order.total,
            currency: 'USD',
            payment_method: 'card',
            idempotency_key: `chk_${order.id}`,
          })
          .select('id')
          .single();

        if (payInsErr || !payRow) throw new Error(payInsErr?.message ?? 'Erro ao preparar pagamento.');

        const summaryTitle = orderItemsPayload.map((o) => `${o.quantity}x ${o.title_snapshot}`).join(', ').slice(0, 140);
        const returnUrl = redirectBaseUrl
          ? `${redirectBaseUrl}/${order.id}?token=${encodeURIComponent(rawGuestToken)}`
          : undefined;

        const lsRes = await fetch('https://api.lemonsqueezy.com/v1/checkouts', {
          method: 'POST',
          headers: {
            Accept: 'application/vnd.api+json',
            'Content-Type': 'application/vnd.api+json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            data: {
              type: 'checkouts',
              attributes: {
                custom_price: Math.max(100, Math.round(Number(order.total) * 100)),
                product_options: {
                  name: summaryTitle || `Order ${order.order_number}`,
                  description: `Digital download order ${order.order_number}`,
                  ...(returnUrl ? { redirect_url: returnUrl } : {}),
                },
                checkout_data: {
                  email: emailNormalized,
                  name: customerName.trim(),
                  custom: {
                    internal_order_id: order.id,
                    internal_payment_id: payRow.id,
                    store_id: storeId,
                  },
                },
              },
              relationships: {
                store: { data: { type: 'stores', id: String(details.ls_store_id) } },
                variant: { data: { type: 'variants', id: String(details.ls_variant_id) } },
              },
            },
          }),
        });

        const lsData = await lsRes.json();
        checkoutUrl = lsData?.data?.attributes?.url ?? null;
        if (!lsRes.ok || !checkoutUrl) {
          throw new Error(lsData?.errors?.[0]?.detail ?? 'Erro ao criar link de pagamento na Lemon Squeezy.');
        }

        await admin
          .from('payments')
          .update({ status: 'pending', checkout_url: checkoutUrl })
          .eq('id', payRow.id);
      } else {
        const method = activeConn.provider === 'pix_manual' ? 'pix' : 'other';
        await admin.from('payments').insert({
          store_id: storeId,
          order_id: order.id,
          payment_connection_id: activeConn.id,
          provider: activeConn.provider,
          provider_payment_id: `manual_${order.id.replace(/-/g, '').slice(0, 16)}`,
          status: 'pending',
          amount: order.total,
          currency: order.currency,
          payment_method: method,
          idempotency_key: `chk_${order.id}`,
        });
      }
    }

    return new Response(
      JSON.stringify({
        orderId: order.id,
        orderNumber: order.order_number,
        total: order.total,
        currency: order.currency,
        guestAccessToken: rawGuestToken,
        checkoutUrl,
      }),
      { status: 201, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Erro interno' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});

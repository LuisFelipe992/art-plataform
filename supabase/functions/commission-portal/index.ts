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

function detectMagicMime(bytes: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf' | 'unknown' {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    return 'application/pdf';
  }
  return 'unknown';
}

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
    const admin = createClient(supabaseUrl, serviceKey);

    const payload = await req.json();
    const action = payload?.action as string;

    if (action === 'create_request') {
      const { storeId, serviceId, customerName, customerEmail, briefingData, requestedDueDate, referenceFile } = payload as {
        storeId: string;
        serviceId: string;
        customerName: string;
        customerEmail: string;
        briefingData: { goal: string; dimensions: string; notes?: string };
        requestedDueDate?: string | null;
        referenceFile?: { fileName: string; base64: string } | null;
      };

      if (!storeId || !serviceId || !customerName?.trim() || !customerEmail?.trim() || !briefingData?.goal?.trim()) {
        return jsonResp({ error: 'Preencha nome, e-mail, serviço e objetivo da encomenda.' }, 400);
      }

      const emailNormalized = customerEmail.trim().toLowerCase();
      const { data: store } = await admin.from('stores').select('id, status').eq('id', storeId).eq('status', 'active').maybeSingle();
      if (!store) return jsonResp({ error: 'Loja não encontrada ou inativa.' }, 404);

      const { data: service } = await admin
        .from('commission_services')
        .select('id, title, pricing_mode, fixed_price')
        .eq('id', serviceId)
        .eq('store_id', storeId)
        .eq('status', 'active')
        .maybeSingle();
      if (!service) return jsonResp({ error: 'Serviço de encomenda indisponível.' }, 404);

      const { data: customer, error: custErr } = await admin
        .from('customers')
        .upsert(
          { store_id: storeId, email_normalized: emailNormalized, name: customerName.trim() },
          { onConflict: 'store_id,email_normalized' }
        )
        .select('id, name')
        .single();
      if (custErr || !customer) throw new Error(custErr?.message ?? 'Erro ao registrar cliente.');

      const rawGuestToken = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, '');
      const tokenHash = await sha256Hex(rawGuestToken);
      const expiresAt = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();

      const { data: createdReq, error: reqErr } = await admin
        .from('commission_requests')
        .insert({
          store_id: storeId,
          customer_id: customer.id,
          service_id: service.id,
          status: 'requested',
          briefing_data: {
            goal: briefingData.goal.trim(),
            dimensions: (briefingData.dimensions ?? '').trim() || 'A combinar',
            notes: (briefingData.notes ?? '').trim(),
            service_title: service.title,
          },
          requested_due_date: requestedDueDate || null,
          guest_access_token_hash: tokenHash,
          guest_access_expires_at: expiresAt,
        })
        .select()
        .single();
      if (reqErr || !createdReq) throw new Error(reqErr?.message ?? 'Erro ao criar solicitação.');

      // Anexo de referência opcional
      if (referenceFile?.base64) {
        const binary = Uint8Array.from(atob(referenceFile.base64), (c) => c.charCodeAt(0));
        if (binary.byteLength > 8 * 1024 * 1024) {
          return jsonResp({ error: 'Arquivo de referência deve ter no máximo 8 MB.' }, 400);
        }
        const realMime = detectMagicMime(binary);
        if (realMime === 'unknown') {
          return jsonResp({ error: 'Referência deve ser PNG, JPG, WEBP ou PDF válido.' }, 400);
        }
        const ext = realMime === 'image/jpeg' ? 'jpg' : realMime === 'image/webp' ? 'webp' : realMime === 'application/pdf' ? 'pdf' : 'png';
        const refPath = `${storeId}/${createdReq.id}/${crypto.randomUUID()}.${ext}`;
        const { error: upErr } = await admin.storage
          .from('commission-references')
          .upload(refPath, binary, { contentType: realMime, upsert: false });
        if (!upErr) {
          await admin.from('commission_attachments').insert({
            store_id: storeId,
            commission_request_id: createdReq.id,
            storage_path: refPath,
            mime_type: realMime,
            size_bytes: binary.byteLength,
            scan_status: 'clean',
          });
        }
      }

      await admin.from('commission_status_history').insert({
        store_id: storeId,
        commission_request_id: createdReq.id,
        from_status: null,
        to_status: 'requested',
        reason: 'Solicitação criada pelo cliente',
      });

      await admin.from('commission_messages').insert({
        store_id: storeId,
        commission_request_id: createdReq.id,
        sender_type: 'customer',
        sender_name: customer.name,
        body: `Nova solicitação para "${service.title}". Objetivo: ${briefingData.goal.trim()} | Dimensões: ${(briefingData.dimensions ?? '').trim() || 'A combinar'}`,
      });

      return jsonResp({ requestId: createdReq.id, guestAccessToken: rawGuestToken }, 201);
    }

    // Ações autenticadas via guestAccessToken OU sessão verificada por e-mail do cliente
    const { requestId, guestAccessToken } = payload as { requestId: string; guestAccessToken?: string };
    if (!requestId) {
      return jsonResp({ error: 'requestId obrigatório' }, 400);
    }

    const { data: commReq, error: loadErr } = await admin
      .from('commission_requests')
      .select('id, store_id, customer_id, service_id, status, briefing_data, requested_due_date, accepted_quote_id, guest_access_token_hash, guest_access_expires_at, created_at')
      .eq('id', requestId)
      .maybeSingle();

    let authorized = false;
    if (!loadErr && commReq && guestAccessToken) {
      const tokenHash = await sha256Hex(guestAccessToken);
      if (
        commReq.guest_access_token_hash === tokenHash &&
        commReq.guest_access_expires_at &&
        new Date(commReq.guest_access_expires_at) > new Date()
      ) {
        authorized = true;
      }
    }

    const { data: customer } = commReq
      ? await admin
          .from('customers')
          .select('id, user_id, name, email_normalized')
          .eq('id', commReq.customer_id)
          .maybeSingle()
      : { data: null };

    if (!authorized && commReq && customer) {
      const authHeader = req.headers.get('Authorization') ?? '';
      if (authHeader.startsWith('Bearer ')) {
        const userClient = createClient(supabaseUrl, anonKey, {
          global: { headers: { Authorization: authHeader } },
        });
        const { data: userData } = await userClient.auth.getUser();
        const authEmail = userData.user?.email?.trim().toLowerCase();
        if (
          userData.user &&
          (customer.user_id === userData.user.id || (authEmail && customer.email_normalized === authEmail))
        ) {
          authorized = true;
        }
      }
    }

    if (loadErr || !commReq || !authorized) {
      return jsonResp({ error: 'Encomenda não encontrada ou acesso não autorizado' }, 404);
    }

    if (action === 'send_message') {
      const body = String(payload.body ?? '').trim();
      if (!body) return jsonResp({ error: 'Digite uma mensagem antes de enviar.' }, 400);
      const { data: msg, error: msgErr } = await admin
        .from('commission_messages')
        .insert({
          store_id: commReq.store_id,
          commission_request_id: commReq.id,
          sender_type: 'customer',
          sender_name: customer?.name ?? 'Cliente',
          body: body.slice(0, 2000),
        })
        .select()
        .single();
      if (msgErr) throw new Error(msgErr.message);
      return jsonResp({ message: msg });
    }

    if (action === 'accept_quote') {
      const quoteId = payload.quoteId as string;
      const paymentConnectionId = payload.paymentConnectionId as string | undefined;
      if (!quoteId) return jsonResp({ error: 'quoteId obrigatório' }, 400);

      const { data: quoteRow } = await admin
        .from('commission_quotes')
        .select('id, commission_request_id, store_id, price, version')
        .eq('id', quoteId)
        .eq('commission_request_id', commReq.id)
        .maybeSingle();
      if (!quoteRow) return jsonResp({ error: 'Orçamento não encontrado para esta encomenda.' }, 404);

      const { data: acceptResult, error: accErr } = await admin.rpc('accept_commission_quote', { p_quote_id: quoteId });
      if (accErr) return jsonResp({ error: accErr.message }, 400);

      const orderId = (acceptResult as { order_id?: string })?.order_id;
      if (!orderId) return jsonResp({ error: 'Falha ao gerar pedido do orçamento.' }, 500);

      // Vincula token convidado no pedido e garante que existe cobrança Pix/manual se ainda não criada
      await admin
        .from('orders')
        .update({
          guest_access_token_hash: commReq.guest_access_token_hash,
          guest_access_expires_at: commReq.guest_access_expires_at,
        })
        .eq('id', orderId);

      const { data: existingPay } = await admin
        .from('payments')
        .select('id')
        .eq('order_id', orderId)
        .limit(1)
        .maybeSingle();

      if (!existingPay) {
        const { data: orderObj } = await admin
          .from('orders')
          .select('id, order_number, total, currency')
          .eq('id', orderId)
          .single();

        let connQuery = admin
          .from('payment_connections')
          .select('id, provider, details')
          .eq('store_id', commReq.store_id)
          .eq('status', 'active')
          .neq('provider', 'sandbox');

        if (paymentConnectionId) connQuery = connQuery.eq('id', paymentConnectionId);
        const { data: activeConn } = await connQuery.limit(1).maybeSingle();

        if (activeConn && orderObj) {
          if (activeConn.provider === 'mercado_pago') {
            const { data: secretRow } = await admin
              .from('payment_connection_secrets')
              .select('credential_secret_reference')
              .eq('connection_id', activeConn.id)
              .maybeSingle();
            const accessToken = secretRow?.credential_secret_reference;
            if (!accessToken) return jsonResp({ error: 'Credencial Mercado Pago ausente na loja.' }, 400);

            const notificationUrl = `${supabaseUrl}/functions/v1/payment-webhook?connectionId=${activeConn.id}`;
            const mpRes = await fetch('https://api.mercadopago.com/v1/payments', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
                'X-Idempotency-Key': `com_${orderId}`,
              },
              body: JSON.stringify({
                transaction_amount: Number(orderObj.total),
                description: `Encomenda ${orderObj.order_number}`,
                payment_method_id: 'pix',
                external_reference: orderObj.id,
                notification_url: notificationUrl,
                payer: {
                  email: customer?.email_normalized ?? 'cliente@example.com',
                  first_name: (customer?.name ?? 'Cliente').split(' ')[0],
                },
              }),
            });
            const mpData = await mpRes.json();
            if (!mpRes.ok || !mpData.id) {
              return jsonResp({ error: mpData?.message ?? 'Erro ao gerar Pix no Mercado Pago.' }, 400);
            }
            const txData = mpData.point_of_interaction?.transaction_data ?? {};
            await admin.from('payments').insert({
              store_id: commReq.store_id,
              order_id: orderObj.id,
              payment_connection_id: activeConn.id,
              provider: 'mercado_pago',
              provider_payment_id: String(mpData.id),
              status: mpData.status === 'approved' ? 'paid' : 'pending',
              amount: orderObj.total,
              currency: orderObj.currency,
              payment_method: 'pix',
              idempotency_key: `com_${orderId}`,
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
              return jsonResp({ error: 'Configuração da Lemon Squeezy incompleta na loja.' }, 400);
            }

            const usdRate = Number(details.usd_rate ?? 5.7) || 5.7;
            const usdTotal = Math.max(1, Number((Number(orderObj.total) / usdRate).toFixed(2)));
            await admin
              .from('orders')
              .update({ currency: 'USD', subtotal: usdTotal, total: usdTotal })
              .eq('id', orderObj.id);

            const { data: payRow, error: payInsErr } = await admin
              .from('payments')
              .insert({
                store_id: commReq.store_id,
                order_id: orderObj.id,
                payment_connection_id: activeConn.id,
                provider: 'lemon_squeezy',
                status: 'created',
                amount: usdTotal,
                currency: 'USD',
                payment_method: 'card',
                idempotency_key: `com_${orderId}`,
              })
              .select('id')
              .single();

            if (payInsErr || !payRow) throw new Error(payInsErr?.message ?? 'Erro ao criar pagamento USD.');

            const returnUrl = typeof payload.redirectUrl === 'string' ? payload.redirectUrl : undefined;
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
                    custom_price: Math.max(100, Math.round(usdTotal * 100)),
                    product_options: {
                      name: `Commission ${orderObj.order_number}`,
                      description: `Custom digital art commission ${orderObj.order_number}`,
                      ...(returnUrl ? { redirect_url: returnUrl } : {}),
                    },
                    checkout_data: {
                      email: customer?.email_normalized ?? 'cliente@example.com',
                      name: customer?.name ?? 'Cliente',
                      custom: {
                        internal_order_id: orderObj.id,
                        internal_payment_id: payRow.id,
                        store_id: commReq.store_id,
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
            const checkoutUrl = lsData?.data?.attributes?.url ?? null;
            if (!lsRes.ok || !checkoutUrl) {
              return jsonResp({ error: lsData?.errors?.[0]?.detail ?? 'Erro ao gerar checkout na Lemon Squeezy.' }, 400);
            }
            await admin.from('payments').update({ status: 'pending', checkout_url: checkoutUrl }).eq('id', payRow.id);
          } else if (activeConn.provider === 'wise_manual') {
            const details = (activeConn.details ?? {}) as Record<string, string>;
            const usdRate = Number(details.usd_rate ?? 5.7) || 5.7;
            const usdTotal = Math.max(1, Number((Number(orderObj.total) / usdRate).toFixed(2)));
            await admin
              .from('orders')
              .update({ currency: 'USD', subtotal: usdTotal, total: usdTotal })
              .eq('id', orderObj.id);
            await admin.from('payments').insert({
              store_id: commReq.store_id,
              order_id: orderObj.id,
              payment_connection_id: activeConn.id,
              provider: 'wise_manual',
              provider_payment_id: `manual_${orderObj.id.replace(/-/g, '').slice(0, 16)}`,
              status: 'pending',
              amount: usdTotal,
              currency: 'USD',
              payment_method: 'other',
              idempotency_key: `com_${orderId}`,
            });
          } else {
            await admin.from('payments').insert({
              store_id: commReq.store_id,
              order_id: orderObj.id,
              payment_connection_id: activeConn.id,
              provider: activeConn.provider,
              provider_payment_id: `manual_${orderObj.id.replace(/-/g, '').slice(0, 16)}`,
              status: 'pending',
              amount: orderObj.total,
              currency: orderObj.currency,
              payment_method: activeConn.provider === 'pix_manual' ? 'pix' : 'other',
              idempotency_key: `com_${orderId}`,
            });
          }
        }
      }

      if ((acceptResult as { status?: string })?.status === 'accepted') {
        await admin.from('commission_messages').insert({
          store_id: commReq.store_id,
          commission_request_id: commReq.id,
          sender_type: 'system',
          sender_name: 'Sistema',
          body: `Orçamento v${quoteRow.version} aceito pelo cliente! Aguardando confirmação do pagamento.`,
        });
      }

      return jsonResp({ status: 'accepted', orderId });
    }

    if (action === 'request_revision') {
      const description = String(payload.description ?? '').trim();
      if (description.length < 5) {
        return jsonResp({ error: 'Descreva os ajustes desejados (mínimo 5 caracteres).' }, 400);
      }
      if (!['delivered', 'review'].includes(commReq.status)) {
        return jsonResp({ error: 'Revisões só podem ser solicitadas após uma entrega.' }, 400);
      }

      const { data: existingRevs } = await admin
        .from('commission_revisions')
        .select('revision_number')
        .eq('commission_request_id', commReq.id);
      const nextRev = (existingRevs ?? []).reduce((m, r) => Math.max(m, Number(r.revision_number)), 0) + 1;

      const { error: revErr } = await admin.from('commission_revisions').insert({
        store_id: commReq.store_id,
        commission_request_id: commReq.id,
        revision_number: nextRev,
        request_description: description,
        status: 'requested',
      });
      if (revErr) throw new Error(revErr.message);

      await admin.from('commission_requests').update({ status: 'revision_requested' }).eq('id', commReq.id);
      await admin.from('commission_status_history').insert({
        store_id: commReq.store_id,
        commission_request_id: commReq.id,
        from_status: commReq.status,
        to_status: 'revision_requested',
        reason: `Revisão #${nextRev} solicitada pelo cliente`,
      });
      await admin.from('commission_messages').insert({
        store_id: commReq.store_id,
        commission_request_id: commReq.id,
        sender_type: 'customer',
        sender_name: customer?.name ?? 'Cliente',
        body: `Solicitação de revisão #${nextRev}: ${description}`,
      });

      return jsonResp({ status: 'revision_requested', revisionNumber: nextRev });
    }

    if (action === 'approve_delivery') {
      if (commReq.status !== 'delivered') {
        return jsonResp({ error: 'Apenas entregas no status "delivered" podem ser aprovadas.' }, 400);
      }
      await admin
        .from('commission_deliverables')
        .update({ status: 'approved' })
        .eq('commission_request_id', commReq.id)
        .eq('status', 'delivered');

      await admin.from('commission_requests').update({ status: 'completed' }).eq('id', commReq.id);
      await admin.from('commission_status_history').insert({
        store_id: commReq.store_id,
        commission_request_id: commReq.id,
        from_status: commReq.status,
        to_status: 'completed',
        reason: 'Entrega aprovada pelo cliente',
      });
      await admin.from('commission_messages').insert({
        store_id: commReq.store_id,
        commission_request_id: commReq.id,
        sender_type: 'system',
        sender_name: 'Sistema',
        body: 'Cliente aprovou a entrega final! Encomenda concluída com sucesso.',
      });
      return jsonResp({ status: 'completed' });
    }

    // Padrão: get_request (com conciliação automática Mercado Pago se pendente)
    const [
      { data: service },
      { data: quotes },
      { data: messages },
      { data: attachments },
      { data: deliverables },
      { data: revisions },
      { data: orderItem },
      { data: activeConns },
    ] = await Promise.all([
      admin.from('commission_services').select('id, title, pricing_mode, fixed_price, included_revisions, estimated_days').eq('id', commReq.service_id).maybeSingle(),
      admin.from('commission_quotes').select('*').eq('commission_request_id', commReq.id).order('version', { ascending: false }),
      admin.from('commission_messages').select('id, sender_type, sender_name, body, created_at').eq('commission_request_id', commReq.id).order('created_at', { ascending: true }),
      admin.from('commission_attachments').select('id, storage_path, mime_type, size_bytes, created_at').eq('commission_request_id', commReq.id),
      admin.from('commission_deliverables').select('id, file_name, mime_type, size_bytes, version, status, delivered_at').eq('commission_request_id', commReq.id).order('version', { ascending: false }),
      admin.from('commission_revisions').select('id, revision_number, request_description, status, created_at, resolved_at').eq('commission_request_id', commReq.id).order('revision_number', { ascending: true }),
      admin.from('order_items').select('order_id').eq('commission_request_id', commReq.id).limit(1).maybeSingle(),
      admin.from('payment_connections').select('id, provider, external_account_reference, details').eq('store_id', commReq.store_id).eq('status', 'active').neq('provider', 'sandbox'),
    ]);

    let order: Record<string, unknown> | null = null;
    let payments: Array<Record<string, unknown>> = [];

    if (orderItem?.order_id) {
      const [{ data: ordData }, { data: payData }] = await Promise.all([
        admin.from('orders').select('id, order_number, status, total, paid_amount, currency').eq('id', orderItem.order_id).maybeSingle(),
        admin.from('payments').select('id, payment_connection_id, provider, provider_payment_id, status, amount, currency, pix_qr_code, pix_qr_code_base64, checkout_url').eq('order_id', orderItem.order_id),
      ]);
      order = ordData as Record<string, unknown> | null;
      payments = (payData ?? []) as Array<Record<string, unknown>>;

      if (order?.status === 'pending_payment') {
        const mpPending = payments.find((p) => p.provider === 'mercado_pago' && p.status === 'pending' && p.provider_payment_id);
        if (mpPending) {
          const { data: secretRow } = await admin
            .from('payment_connection_secrets')
            .select('credential_secret_reference')
            .eq('connection_id', mpPending.payment_connection_id)
            .maybeSingle();
          if (secretRow?.credential_secret_reference) {
            const mpRes = await fetch(
              `https://api.mercadopago.com/v1/payments/${encodeURIComponent(String(mpPending.provider_payment_id))}`,
              { headers: { Authorization: `Bearer ${secretRow.credential_secret_reference}` } }
            );
            if (mpRes.ok) {
              const mpPay = await mpRes.json();
              if (mpPay?.status === 'approved') {
                await admin.rpc('process_payment_webhook_event', {
                  p_store_id: commReq.store_id,
                  p_connection_id: mpPending.payment_connection_id,
                  p_provider: 'mercado_pago',
                  p_provider_event_id: `mp_${mpPay.id}_approved`,
                  p_provider_payment_id: String(mpPay.id),
                  p_event_type: 'payment.updated',
                  p_target_status: 'paid',
                  p_amount: Number(mpPay.transaction_amount ?? order.total),
                  p_currency: 'BRL',
                  p_payload_redacted: { id: mpPay.id, status: mpPay.status, source: 'commission_poll' },
                  p_worker_id: 'commission-poll',
                });
                // Recarrega request & order atualizados pelo trigger
                const [{ data: ordUpdated }, { data: reqUpdated }] = await Promise.all([
                  admin.from('orders').select('id, order_number, status, total, paid_amount, currency').eq('id', orderItem.order_id).maybeSingle(),
                  admin.from('commission_requests').select('status').eq('id', commReq.id).single(),
                ]);
                order = ordUpdated as Record<string, unknown> | null;
                if (reqUpdated?.status) commReq.status = reqUpdated.status;
              }
            }
          }
        }
      }
    }

    const delivIds = (deliverables ?? []).map((d) => d.id);
    const { data: grants } =
      delivIds.length > 0
        ? await admin
            .from('download_grants')
            .select('id, commission_deliverable_id, max_downloads, download_count, expires_at, revoked_at')
            .in('commission_deliverable_id', delivIds)
        : { data: [] };

    const attachmentsWithUrls = [];
    for (const att of attachments ?? []) {
      const { data: signed } = await admin.storage.from('commission-references').createSignedUrl(att.storage_path, 300);
      attachmentsWithUrls.push({ ...att, signedUrl: signed?.signedUrl ?? null });
    }

    return jsonResp({
      request: {
        id: commReq.id,
        store_id: commReq.store_id,
        status: commReq.status,
        briefing_data: commReq.briefing_data,
        requested_due_date: commReq.requested_due_date,
        accepted_quote_id: commReq.accepted_quote_id,
        created_at: commReq.created_at,
      },
      customer,
      service,
      quotes: quotes ?? [],
      messages: messages ?? [],
      attachments: attachmentsWithUrls,
      deliverables: deliverables ?? [],
      grants: grants ?? [],
      revisions: revisions ?? [],
      order,
      payments,
      connections: (activeConns ?? []).map((c) => ({
        id: c.id,
        provider: c.provider,
        external_account_reference: c.external_account_reference,
        details: c.provider === 'mercado_pago' ? {} : c.details,
      })),
    });
  } catch (err) {
    return jsonResp({ error: err instanceof Error ? err.message : 'Erro interno' }, 500);
  }
});

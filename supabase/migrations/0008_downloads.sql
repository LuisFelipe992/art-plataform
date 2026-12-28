-- Migration 0008: Download Grants, Logs & Atomic Webhook/Download RPCs
-- Sprint 4 — Entrega Digital Segura

CREATE TABLE public.download_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL,
  order_item_id uuid NULL,
  commission_deliverable_id uuid NULL,
  customer_id uuid NOT NULL,
  token_hash text NULL,
  expires_at timestamptz NOT NULL,
  max_downloads integer NOT NULL CHECK (max_downloads > 0),
  download_count integer NOT NULL DEFAULT 0 CHECK (download_count >= 0 AND download_count <= max_downloads),
  revoked_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, id),
  FOREIGN KEY (store_id, customer_id) REFERENCES public.customers(store_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (store_id, customer_id, order_item_id) REFERENCES public.order_items(store_id, customer_id, id) ON DELETE RESTRICT,
  CHECK ((order_item_id IS NOT NULL) <> (commission_deliverable_id IS NOT NULL))
);
ALTER TABLE public.download_grants ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.download_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL,
  download_grant_id uuid NOT NULL,
  downloaded_at timestamptz NOT NULL DEFAULT now(),
  result text NOT NULL CHECK (
    result IN ('issued', 'denied_expired', 'denied_revoked', 'denied_limit', 'denied_unpaid')
  ),
  request_fingerprint_hash text NULL,
  FOREIGN KEY (store_id, download_grant_id) REFERENCES public.download_grants(store_id, id) ON DELETE RESTRICT
);
ALTER TABLE public.download_logs ENABLE ROW LEVEL SECURITY;

-- Políticas RLS (cliente apenas SELECT dos próprios grants; sem UPDATE/DELETE)
CREATE POLICY download_grants_select_own_or_owner ON public.download_grants
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id = customer_id AND c.store_id = download_grants.store_id AND c.user_id = auth.uid()
    )
    OR public.is_store_member(store_id, ARRAY['owner'])
  );

CREATE POLICY download_grants_revoke_owner ON public.download_grants
  FOR UPDATE TO authenticated
  USING (public.is_store_member(store_id, ARRAY['owner']))
  WITH CHECK (public.is_store_member(store_id, ARRAY['owner']));

CREATE POLICY download_logs_select_owner ON public.download_logs
  FOR SELECT TO authenticated
  USING (public.is_store_member(store_id, ARRAY['owner']));

-- RPC Atômica de consumo de download_grant (chamada por Edge Function / service_role)
CREATE OR REPLACE FUNCTION public.consume_download_grant(p_grant_id uuid)
RETURNS public.download_grants
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_grant public.download_grants;
  v_order_status text;
BEGIN
  SELECT * INTO v_grant
  FROM public.download_grants
  WHERE id = p_grant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Download grant not found';
  END IF;

  IF v_grant.order_item_id IS NOT NULL THEN
    SELECT o.status INTO v_order_status
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    WHERE oi.id = v_grant.order_item_id;

    IF v_order_status NOT IN ('paid', 'processing', 'completed', 'partially_refunded') THEN
      INSERT INTO public.download_logs (store_id, download_grant_id, result)
      VALUES (v_grant.store_id, v_grant.id, 'denied_unpaid');
      RAISE EXCEPTION 'Order is not paid (status: %)', v_order_status;
    END IF;
  END IF;

  IF v_grant.revoked_at IS NOT NULL THEN
    INSERT INTO public.download_logs (store_id, download_grant_id, result)
    VALUES (v_grant.store_id, v_grant.id, 'denied_revoked');
    RAISE EXCEPTION 'Download grant has been revoked';
  END IF;

  IF v_grant.expires_at <= now() THEN
    INSERT INTO public.download_logs (store_id, download_grant_id, result)
    VALUES (v_grant.store_id, v_grant.id, 'denied_expired');
    RAISE EXCEPTION 'Download grant expired';
  END IF;

  IF v_grant.download_count >= v_grant.max_downloads THEN
    INSERT INTO public.download_logs (store_id, download_grant_id, result)
    VALUES (v_grant.store_id, v_grant.id, 'denied_limit');
    RAISE EXCEPTION 'Download limit reached';
  END IF;

  UPDATE public.download_grants
  SET download_count = download_count + 1
  WHERE id = v_grant.id
  RETURNING * INTO v_grant;

  INSERT INTO public.download_logs (store_id, download_grant_id, result)
  VALUES (v_grant.store_id, v_grant.id, 'issued');

  RETURN v_grant;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_download_grant(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_download_grant(uuid) TO service_role;

-- RPC Transacional para processar evento de webhook com claim atômico + idempotência
CREATE OR REPLACE FUNCTION public.process_payment_webhook_event(
  p_store_id uuid,
  p_connection_id uuid,
  p_provider text,
  p_provider_event_id text,
  p_provider_payment_id text,
  p_event_type text,
  p_target_status text,
  p_amount numeric,
  p_currency char(3),
  p_payload_redacted jsonb DEFAULT '{}'::jsonb,
  p_worker_id text DEFAULT 'edge-webhook'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event public.payment_events;
  v_payment public.payments;
  v_order public.orders;
  v_total_paid numeric(12,2);
  v_total_refunded numeric(12,2);
  v_new_order_status text;
  v_limit integer;
  v_ttl_days integer;
BEGIN
  -- 1. Insere evento se não existir
  INSERT INTO public.payment_events (
    store_id, payment_connection_id, provider, provider_event_id,
    event_type, payload_redacted, signature_valid, processing_status
  )
  VALUES (
    p_store_id, p_connection_id, p_provider, p_provider_event_id,
    p_event_type, p_payload_redacted, true, 'received'
  )
  ON CONFLICT (payment_connection_id, provider_event_id) WHERE provider_event_id IS NOT NULL
  DO NOTHING;

  -- 2. Claim atômico (impede processamento simultâneo por 2 workers)
  UPDATE public.payment_events
  SET processing_status = 'processing',
      locked_until = now() + interval '2 minutes',
      locked_by = p_worker_id
  WHERE payment_connection_id = p_connection_id
    AND provider_event_id = p_provider_event_id
    AND processing_status IN ('received', 'failed')
    AND (locked_until IS NULL OR locked_until < now())
  RETURNING * INTO v_event;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'duplicate_or_locked');
  END IF;

  -- 3. Localiza pagamento vinculado à mesma loja e conexão
  SELECT * INTO v_payment
  FROM public.payments
  WHERE payment_connection_id = p_connection_id
    AND provider_payment_id = p_provider_payment_id
    AND store_id = p_store_id
  FOR UPDATE;

  IF NOT FOUND THEN
    UPDATE public.payment_events
    SET processing_status = 'failed', locked_until = NULL
    WHERE id = v_event.id;
    RAISE EXCEPTION 'Payment not found for connection % and provider_payment_id %', p_connection_id, p_provider_payment_id;
  END IF;

  -- 4. Validação cruzada de valor e moeda
  IF p_amount <> v_payment.amount OR p_currency <> v_payment.currency THEN
    UPDATE public.payment_events
    SET processing_status = 'failed', locked_until = NULL
    WHERE id = v_event.id;
    RAISE EXCEPTION 'Amount/currency mismatch';
  END IF;

  -- 5. Lock no pedido
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = v_payment.order_id AND store_id = p_store_id
  FOR UPDATE;

  -- 6. Ignora evento regressivo se pagamento já pago ou pedido completed
  IF (v_payment.status = 'paid' AND p_target_status IN ('pending', 'expired', 'cancelled'))
     OR (v_order.status = 'completed' AND p_target_status IN ('pending', 'expired', 'cancelled')) THEN
    UPDATE public.payment_events
    SET processing_status = 'ignored', payment_id = v_payment.id, processed_at = now(), locked_until = NULL
    WHERE id = v_event.id;
    RETURN jsonb_build_object('status', 'ignored_out_of_order', 'payment_id', v_payment.id);
  END IF;

  -- 7. Atualiza pagamento
  UPDATE public.payments
  SET status = p_target_status,
      paid_at = CASE WHEN p_target_status = 'paid' AND paid_at IS NULL THEN now() ELSE paid_at END,
      refunded_amount = CASE WHEN p_target_status IN ('refunded', 'chargeback') THEN amount ELSE refunded_amount END
  WHERE id = v_payment.id
  RETURNING * INTO v_payment;

  -- 8. Consolida valores no pedido
  SELECT
    COALESCE(SUM(amount) FILTER (WHERE status IN ('paid', 'partially_refunded', 'refunded', 'disputed', 'chargeback')), 0),
    COALESCE(SUM(refunded_amount), 0)
  INTO v_total_paid, v_total_refunded
  FROM public.payments
  WHERE order_id = v_order.id;

  v_new_order_status := v_order.status;
  IF v_total_refunded >= v_total_paid AND v_total_paid > 0 THEN
    v_new_order_status := 'refunded';
  ELSIF v_total_refunded > 0 THEN
    v_new_order_status := 'partially_refunded';
  ELSIF v_total_paid >= v_order.total AND v_order.status NOT IN ('processing', 'completed') THEN
    v_new_order_status := 'paid';
  ELSIF v_total_paid > 0 AND v_total_paid < v_order.total AND v_order.status <> 'completed' THEN
    v_new_order_status := 'partially_paid';
  ELSIF p_target_status = 'expired' AND v_order.status = 'pending_payment' THEN
    v_new_order_status := 'expired';
  END IF;

  UPDATE public.orders
  SET paid_amount = v_total_paid,
      refunded_amount = v_total_refunded,
      status = v_new_order_status
  WHERE id = v_order.id;

  -- 9. Emite download_grants se pedido pago (e ainda não emitidos para os itens)
  IF v_new_order_status = 'paid' THEN
    SELECT default_download_limit, default_download_ttl_days
    INTO v_limit, v_ttl_days
    FROM public.store_settings
    WHERE store_id = p_store_id;

    INSERT INTO public.download_grants (store_id, order_item_id, customer_id, expires_at, max_downloads)
    SELECT
      oi.store_id,
      oi.id,
      oi.customer_id,
      now() + (COALESCE(v_ttl_days, 30) || ' days')::interval,
      COALESCE(v_limit, 5)
    FROM public.order_items oi
    WHERE oi.order_id = v_order.id
      AND oi.item_type = 'digital_product'
      AND NOT EXISTS (
        SELECT 1 FROM public.download_grants dg WHERE dg.order_item_id = oi.id
      );
  END IF;

  -- 10. Revoga grants imediatamente em reembolso total, disputa ou chargeback
  IF p_target_status IN ('refunded', 'disputed', 'chargeback') THEN
    UPDATE public.download_grants
    SET revoked_at = now()
    WHERE order_item_id IN (SELECT id FROM public.order_items WHERE order_id = v_order.id)
      AND revoked_at IS NULL;
  END IF;

  UPDATE public.payment_events
  SET processing_status = 'processed',
      payment_id = v_payment.id,
      processed_at = now(),
      locked_until = NULL
  WHERE id = v_event.id;

  RETURN jsonb_build_object(
    'status', 'processed',
    'payment_id', v_payment.id,
    'order_id', v_order.id,
    'order_status', v_new_order_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.process_payment_webhook_event(uuid, uuid, text, text, text, text, text, numeric, char, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_payment_webhook_event(uuid, uuid, text, text, text, text, text, numeric, char, jsonb, text) TO service_role;

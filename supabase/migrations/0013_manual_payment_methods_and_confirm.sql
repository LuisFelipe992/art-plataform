-- Migration 0013: Store Payment Methods (Pix, Bank, PayPal), Delete & Owner Confirmation
-- Permite ao dono da loja cadastrar/remover Pix, Conta Bancária e PayPal,
-- e confirmar manualmente o recebimento de pedidos.

-- 1. Atualiza CHECK de provider em payment_connections e payments
ALTER TABLE public.payment_connections
  DROP CONSTRAINT IF EXISTS payment_connections_provider_check;
ALTER TABLE public.payment_connections
  ADD CONSTRAINT payment_connections_provider_check
  CHECK (provider IN ('pix_manual', 'bank_transfer', 'paypal', 'asaas', 'mercado_pago', 'efi', 'sandbox'));

ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_provider_check;
ALTER TABLE public.payments
  ADD CONSTRAINT payments_provider_check
  CHECK (provider IN ('pix_manual', 'bank_transfer', 'paypal', 'asaas', 'mercado_pago', 'efi', 'sandbox'));

-- 2. Coluna segura para dados públicos de recebimento (chave Pix, banco, PayPal)
ALTER TABLE public.payment_connections
  ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Permite que owner remova formas de pagamento da própria loja
GRANT DELETE ON public.payment_connections TO authenticated;

-- Permite leitura pública apenas dos métodos ativos (nunca payment_connection_secrets)
CREATE POLICY payment_connections_select_public_active ON public.payment_connections
  FOR SELECT TO anon, authenticated
  USING (
    status = 'active'
    AND provider IN ('pix_manual', 'bank_transfer', 'paypal')
    AND EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.status = 'active')
  );

-- 3. RPC segura para o proprietário da loja confirmar recebimento manual e liberar downloads
CREATE OR REPLACE FUNCTION public.owner_confirm_manual_payment(
  p_store_id uuid,
  p_order_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_order public.orders;
  v_limit integer;
  v_ttl_days integer;
BEGIN
  IF NOT public.is_store_member(p_store_id, ARRAY['owner']) THEN
    RAISE EXCEPTION 'Apenas o proprietário da loja pode confirmar o pagamento.';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id AND store_id = p_store_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado.';
  END IF;

  IF v_order.status = 'paid' OR v_order.status = 'completed' THEN
    RETURN jsonb_build_object('status', 'already_paid', 'order_id', v_order.id);
  END IF;

  UPDATE public.payments
  SET status = 'paid',
      paid_at = COALESCE(paid_at, now())
  WHERE order_id = v_order.id
    AND store_id = p_store_id
    AND status IN ('created', 'pending', 'authorized');

  UPDATE public.orders
  SET paid_amount = total,
      status = 'paid'
  WHERE id = v_order.id;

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

  INSERT INTO public.audit_logs (store_id, actor_user_id, action, entity_type, entity_id, metadata_redacted)
  VALUES (
    p_store_id,
    auth.uid(),
    'order.payment_confirmed_by_owner',
    'orders',
    v_order.id,
    jsonb_build_object('order_number', v_order.order_number, 'total', v_order.total)
  );

  RETURN jsonb_build_object('status', 'paid', 'order_id', v_order.id);
END;
$$;

REVOKE ALL ON FUNCTION public.owner_confirm_manual_payment(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_confirm_manual_payment(uuid, uuid) TO authenticated;

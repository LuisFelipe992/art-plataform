-- Migration 0018: Pagamentos Internacionais por Lojista (Lemon Squeezy + Wise Direto + Preço USD)

-- 1. Atualiza CHECK de provider em payment_connections e payments
ALTER TABLE public.payment_connections
  DROP CONSTRAINT IF EXISTS payment_connections_provider_check;
ALTER TABLE public.payment_connections
  ADD CONSTRAINT payment_connections_provider_check
  CHECK (provider IN ('pix_manual', 'bank_transfer', 'paypal', 'wise_manual', 'lemon_squeezy', 'asaas', 'mercado_pago', 'efi', 'sandbox'));

ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_provider_check;
ALTER TABLE public.payments
  ADD CONSTRAINT payments_provider_check
  CHECK (provider IN ('pix_manual', 'bank_transfer', 'paypal', 'wise_manual', 'lemon_squeezy', 'asaas', 'mercado_pago', 'efi', 'sandbox'));

-- 2. Política pública para vitrine listar também lemon_squeezy e wise_manual ativos (sem expor payment_connection_secrets)
DROP POLICY IF EXISTS payment_connections_select_public_active ON public.payment_connections;
CREATE POLICY payment_connections_select_public_active ON public.payment_connections
  FOR SELECT TO anon, authenticated
  USING (
    status = 'active'
    AND provider IN ('pix_manual', 'bank_transfer', 'paypal', 'wise_manual', 'lemon_squeezy', 'mercado_pago')
    AND EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.status = 'active')
  );

-- 3. URL de checkout hospedado (ex: Lemon Squeezy) em payments
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS checkout_url text NULL;

-- 4. Preço opcional em Dólar (USD) nos produtos e packs
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS price_usd numeric(12,2) NULL
  CHECK (price_usd IS NULL OR price_usd >= 0);

-- Migration 0015: Store Pix QR Code & Copia e Cola on payments + public read for active Mercado Pago connection
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS pix_qr_code text NULL,
  ADD COLUMN IF NOT EXISTS pix_qr_code_base64 text NULL;

DROP POLICY IF EXISTS payment_connections_select_public_active ON public.payment_connections;
CREATE POLICY payment_connections_select_public_active ON public.payment_connections
  FOR SELECT TO anon, authenticated
  USING (
    status = 'active'
    AND provider IN ('mercado_pago', 'pix_manual', 'bank_transfer', 'paypal')
    AND EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.status = 'active')
  );

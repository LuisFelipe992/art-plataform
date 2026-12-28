-- Migration 0007: Payment Connections, Secrets Isolation, Payments & Webhook Idempotency
-- Sprint 4 — Pagamentos e Webhooks

CREATE TABLE public.payment_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider IN ('asaas', 'mercado_pago', 'efi', 'sandbox')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'disabled', 'revoked')),
  external_account_reference text NULL,
  capabilities jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, id),
  UNIQUE (store_id, provider)
);
ALTER TABLE public.payment_connections ENABLE ROW LEVEL SECURITY;

-- Segredos isolados: RLS ativa com ZERO políticas para anon/authenticated
CREATE TABLE public.payment_connection_secrets (
  connection_id uuid PRIMARY KEY,
  store_id uuid NOT NULL,
  credential_secret_reference text NOT NULL,
  webhook_secret_reference text NULL,
  rotated_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (store_id, connection_id) REFERENCES public.payment_connections(store_id, id) ON DELETE CASCADE
);
ALTER TABLE public.payment_connection_secrets ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL,
  order_id uuid NOT NULL,
  payment_connection_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider IN ('asaas', 'mercado_pago', 'efi', 'sandbox')),
  provider_payment_id text NULL,
  status text NOT NULL DEFAULT 'created' CHECK (
    status IN (
      'created', 'pending', 'authorized', 'paid',
      'failed', 'expired', 'cancelled',
      'partially_refunded', 'refunded', 'disputed', 'chargeback', 'unknown'
    )
  ),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL DEFAULT 'BRL',
  fee_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (fee_amount >= 0),
  net_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (net_amount >= 0),
  payment_method text NOT NULL CHECK (payment_method IN ('pix', 'card', 'boleto', 'other')),
  idempotency_key text NOT NULL,
  paid_at timestamptz NULL,
  refunded_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (refunded_amount >= 0 AND refunded_amount <= amount),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, id),
  UNIQUE (store_id, idempotency_key),
  FOREIGN KEY (store_id, order_id) REFERENCES public.orders(store_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (store_id, payment_connection_id) REFERENCES public.payment_connections(store_id, id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX idx_payments_conn_provider_id
  ON public.payments(payment_connection_id, provider_payment_id) WHERE provider_payment_id IS NOT NULL;
CREATE INDEX idx_payments_order_status ON public.payments(order_id, status);
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.payment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL,
  payment_connection_id uuid NOT NULL,
  payment_id uuid NULL,
  provider text NOT NULL,
  provider_event_id text NULL,
  event_type text NOT NULL,
  payload_redacted jsonb NOT NULL DEFAULT '{}'::jsonb,
  signature_valid boolean NOT NULL,
  processing_status text NOT NULL DEFAULT 'received' CHECK (
    processing_status IN ('received', 'processing', 'processed', 'ignored', 'failed')
  ),
  locked_until timestamptz NULL,
  locked_by text NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz NULL,
  FOREIGN KEY (store_id, payment_connection_id) REFERENCES public.payment_connections(store_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (store_id, payment_id) REFERENCES public.payments(store_id, id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX idx_payment_events_conn_event_id
  ON public.payment_events(payment_connection_id, provider_event_id) WHERE provider_event_id IS NOT NULL;
ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;

-- Triggers
CREATE TRIGGER trg_payment_connections_updated_at BEFORE UPDATE ON public.payment_connections
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_payment_connection_secrets_updated_at BEFORE UPDATE ON public.payment_connection_secrets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_payments_updated_at BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_payment_connections_immutable_store_id BEFORE UPDATE ON public.payment_connections
  FOR EACH ROW EXECUTE FUNCTION public.prevent_store_id_update();
CREATE TRIGGER trg_payments_immutable_store_id BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_store_id_update();

-- Máquina de estados monotônica para payments.status
CREATE OR REPLACE FUNCTION public.guard_payment_status_transition()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_allowed boolean := false;
BEGIN
  IF NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;

  v_allowed := CASE OLD.status
    WHEN 'created' THEN NEW.status IN ('pending', 'cancelled', 'failed', 'unknown')
    WHEN 'pending' THEN NEW.status IN ('authorized', 'paid', 'failed', 'expired', 'cancelled', 'unknown')
    WHEN 'authorized' THEN NEW.status IN ('paid', 'cancelled', 'failed', 'unknown')
    WHEN 'unknown' THEN NEW.status IN ('pending', 'authorized', 'paid', 'failed', 'expired', 'cancelled')
    WHEN 'paid' THEN NEW.status IN ('partially_refunded', 'refunded', 'disputed')
    WHEN 'partially_refunded' THEN NEW.status IN ('refunded', 'disputed')
    WHEN 'disputed' THEN NEW.status IN ('chargeback', 'paid')
    ELSE false
  END;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Invalid payment status transition from % to %', OLD.status, NEW.status;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_payments_guard_status
  BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.guard_payment_status_transition();

-- Políticas RLS
CREATE POLICY payment_connections_select_owner ON public.payment_connections
  FOR SELECT TO authenticated
  USING (
    public.is_store_member(store_id, ARRAY['owner'])
    OR public.is_platform_admin()
  );

CREATE POLICY payment_connections_write_owner ON public.payment_connections
  FOR ALL TO authenticated
  USING (public.is_store_member(store_id, ARRAY['owner']) OR public.is_platform_admin())
  WITH CHECK (public.is_store_member(store_id, ARRAY['owner']) OR public.is_platform_admin());

CREATE POLICY payments_select_own_or_owner ON public.payments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      JOIN public.customers c ON c.id = o.customer_id AND c.store_id = o.store_id
      WHERE o.id = order_id AND o.store_id = payments.store_id AND c.user_id = auth.uid()
    )
    OR public.is_store_member(store_id, ARRAY['owner'])
  );

CREATE POLICY payment_events_select_owner ON public.payment_events
  FOR SELECT TO authenticated
  USING (public.is_store_member(store_id, ARRAY['owner']));

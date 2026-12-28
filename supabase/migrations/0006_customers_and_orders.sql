-- Migration 0006: Customers, Orders & Immutable Order Items
-- Sprint 4 — Pedidos e Checkout Digital

CREATE TABLE public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  email_normalized text NOT NULL CHECK (email_normalized = lower(trim(email_normalized))),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  phone text NULL,
  marketing_consent_at timestamptz NULL,
  marketing_consent_source text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, id),
  UNIQUE (store_id, email_normalized)
);
CREATE UNIQUE INDEX idx_customers_store_user_unique
  ON public.customers(store_id, user_id) WHERE user_id IS NOT NULL;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

-- Restringe UPDATE de campos sensíveis em customers
REVOKE UPDATE ON public.customers FROM authenticated;
GRANT UPDATE (name, phone) ON public.customers TO authenticated;

CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL,
  order_number text NOT NULL,
  order_type text NOT NULL CHECK (order_type IN ('digital_product', 'commission')),
  status text NOT NULL DEFAULT 'draft' CHECK (
    status IN (
      'draft', 'pending_payment', 'partially_paid', 'paid',
      'processing', 'completed', 'cancelled', 'expired',
      'partially_refunded', 'refunded'
    )
  ),
  currency char(3) NOT NULL DEFAULT 'BRL',
  subtotal numeric(12,2) NOT NULL CHECK (subtotal >= 0),
  discount_total numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount_total >= 0),
  tax_total numeric(12,2) NOT NULL DEFAULT 0 CHECK (tax_total >= 0),
  total numeric(12,2) NOT NULL CHECK (total >= 0),
  paid_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  refunded_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (refunded_amount >= 0 AND refunded_amount <= paid_amount),
  billing_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  guest_access_token_hash text NULL,
  guest_access_expires_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, id),
  UNIQUE (store_id, order_number),
  UNIQUE (id, order_type),
  UNIQUE (store_id, customer_id, id),
  FOREIGN KEY (store_id, customer_id) REFERENCES public.customers(store_id, id) ON DELETE RESTRICT
);
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_orders_store_created ON public.orders(store_id, created_at DESC);

-- order_items: commission_request_id fica sem FK até Sprint 5 (0009_commissions.sql)
CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  order_id uuid NOT NULL,
  item_type text NOT NULL CHECK (item_type IN ('digital_product', 'commission')),
  product_id uuid NULL,
  commission_request_id uuid NULL,
  title_snapshot text NOT NULL,
  description_snapshot text NOT NULL DEFAULT '',
  unit_price numeric(12,2) NOT NULL CHECK (unit_price >= 0),
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  discount_total numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount_total >= 0),
  line_total numeric(12,2) NOT NULL CHECK (line_total >= 0),
  license_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  metadata_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, id),
  UNIQUE (store_id, customer_id, id),
  FOREIGN KEY (store_id, product_id) REFERENCES public.products(store_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (store_id, customer_id, order_id) REFERENCES public.orders(store_id, customer_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (order_id, item_type) REFERENCES public.orders(id, order_type) ON DELETE RESTRICT,
  CHECK (
    (item_type = 'digital_product' AND product_id IS NOT NULL AND commission_request_id IS NULL)
    OR
    (item_type = 'commission' AND commission_request_id IS NOT NULL AND product_id IS NULL)
  )
);
CREATE UNIQUE INDEX idx_order_items_commission_unique
  ON public.order_items(commission_request_id) WHERE commission_request_id IS NOT NULL;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

-- Triggers
CREATE TRIGGER trg_customers_updated_at BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_orders_updated_at BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_customers_immutable_store_id BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.prevent_store_id_update();
CREATE TRIGGER trg_orders_immutable_store_id BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.prevent_store_id_update();
CREATE TRIGGER trg_order_items_immutable_store_id BEFORE UPDATE ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_store_id_update();

-- Imutabilidade de order_items após orders.status <> 'draft'
CREATE OR REPLACE FUNCTION public.prevent_order_items_mutation_after_draft()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_status text;
BEGIN
  SELECT status INTO v_status FROM public.orders WHERE id = OLD.order_id;
  IF v_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'order_items are immutable once order leaves draft status (current: %)', v_status;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_order_items_immutable_after_draft
  BEFORE UPDATE OR DELETE ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_order_items_mutation_after_draft();

-- Proteção contra regressão de orders.status = 'completed'
CREATE OR REPLACE FUNCTION public.guard_order_status_transition()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.status = 'completed' AND NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status NOT IN ('partially_refunded', 'refunded') THEN
      RAISE EXCEPTION 'Order in completed status cannot regress to %', NEW.status;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_orders_guard_completed
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.guard_order_status_transition();

-- Políticas RLS
CREATE POLICY customers_select_own_or_owner ON public.customers
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_store_member(store_id, ARRAY['owner'])
  );

CREATE POLICY customers_update_own ON public.customers
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY orders_select_own_or_owner ON public.orders
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id = customer_id AND c.store_id = orders.store_id AND c.user_id = auth.uid()
    )
    OR public.is_store_member(store_id, ARRAY['owner'])
  );

CREATE POLICY order_items_select_own_or_owner ON public.order_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id = customer_id AND c.store_id = order_items.store_id AND c.user_id = auth.uid()
    )
    OR public.is_store_member(store_id, ARRAY['owner'])
  );

-- Migration 0010: Coupons (Atomic Reservation), Verified Reviews & Analytics Events
-- Sprint 6 & 7 — Marketing, Avaliações e Analytics

CREATE TABLE public.coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  code_normalized text NOT NULL CHECK (code_normalized = upper(trim(code_normalized))),
  discount_type text NOT NULL CHECK (discount_type IN ('percent', 'fixed')),
  discount_value numeric(12,2) NOT NULL CHECK (discount_value > 0),
  starts_at timestamptz NULL,
  ends_at timestamptz NULL,
  max_redemptions integer NULL CHECK (max_redemptions IS NULL OR max_redemptions > 0),
  max_per_customer integer NULL CHECK (max_per_customer IS NULL OR max_per_customer > 0),
  minimum_order_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (minimum_order_amount >= 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'archived')),
  scope_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, id),
  UNIQUE (store_id, code_normalized)
);
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.coupon_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL,
  coupon_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  order_id uuid NOT NULL,
  discount_amount numeric(12,2) NOT NULL CHECK (discount_amount >= 0),
  status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'applied', 'released')),
  expires_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (store_id, coupon_id) REFERENCES public.coupons(store_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (store_id, customer_id) REFERENCES public.customers(store_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (store_id, order_id) REFERENCES public.orders(store_id, id) ON DELETE RESTRICT
);
ALTER TABLE public.coupon_redemptions ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  order_item_id uuid NOT NULL UNIQUE,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('pending', 'published', 'hidden')),
  owner_reply text NULL,
  published_at timestamptz NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (store_id, customer_id, order_item_id) REFERENCES public.order_items(store_id, customer_id, id) ON DELETE RESTRICT
);
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.analytics_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  event_name text NOT NULL,
  anonymous_session_id text NOT NULL,
  customer_id uuid NULL,
  entity_type text NULL,
  entity_id uuid NULL,
  properties jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (store_id, customer_id) REFERENCES public.customers(store_id, id) ON DELETE SET NULL
);
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_analytics_events_store_event_time
  ON public.analytics_events(store_id, event_name, occurred_at DESC);

-- Triggers
CREATE TRIGGER trg_coupons_updated_at BEFORE UPDATE ON public.coupons
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_reviews_updated_at BEFORE UPDATE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Políticas RLS
CREATE POLICY coupons_owner_all ON public.coupons
  FOR ALL TO authenticated
  USING (public.is_store_member(store_id, ARRAY['owner']))
  WITH CHECK (public.is_store_member(store_id, ARRAY['owner']));

CREATE POLICY coupon_redemptions_select_own_or_owner ON public.coupon_redemptions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id = customer_id AND c.store_id = coupon_redemptions.store_id AND c.user_id = auth.uid()
    )
    OR public.is_store_member(store_id, ARRAY['owner'])
  );

CREATE POLICY reviews_select_public_or_owner ON public.reviews
  FOR SELECT TO anon, authenticated
  USING (
    (status = 'published' AND EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.status = 'active'))
    OR public.is_store_member(store_id, ARRAY['owner'])
  );

-- Avaliação exige compra verificável (pedido pago/concluído pertencente ao usuário autenticado)
CREATE POLICY reviews_insert_verified_buyer ON public.reviews
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.order_items oi
      JOIN public.orders o ON o.id = oi.order_id AND o.store_id = oi.store_id
      JOIN public.customers c ON c.id = oi.customer_id AND c.store_id = oi.store_id
      WHERE oi.id = order_item_id
        AND oi.store_id = reviews.store_id
        AND oi.customer_id = reviews.customer_id
        AND c.user_id = auth.uid()
        AND o.status IN ('paid', 'processing', 'completed')
    )
  );

CREATE POLICY reviews_update_owner ON public.reviews
  FOR UPDATE TO authenticated
  USING (public.is_store_member(store_id, ARRAY['owner']))
  WITH CHECK (public.is_store_member(store_id, ARRAY['owner']));

CREATE POLICY analytics_events_select_owner ON public.analytics_events
  FOR SELECT TO authenticated
  USING (public.is_store_member(store_id, ARRAY['owner']));

-- RPC Atômica de Reserva de Cupom (resiste a concorrência com FOR UPDATE)
CREATE OR REPLACE FUNCTION public.reserve_coupon_for_order(
  p_store_id uuid,
  p_code text,
  p_customer_id uuid,
  p_order_id uuid,
  p_subtotal numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_coupon public.coupons;
  v_total_used integer;
  v_customer_used integer;
  v_discount numeric(12,2);
BEGIN
  SELECT * INTO v_coupon
  FROM public.coupons
  WHERE store_id = p_store_id
    AND code_normalized = upper(trim(p_code))
  FOR UPDATE;

  IF NOT FOUND OR v_coupon.status <> 'active' THEN
    RAISE EXCEPTION 'Coupon not found or inactive';
  END IF;

  IF v_coupon.starts_at IS NOT NULL AND now() < v_coupon.starts_at THEN
    RAISE EXCEPTION 'Coupon not started yet';
  END IF;

  IF v_coupon.ends_at IS NOT NULL AND now() > v_coupon.ends_at THEN
    RAISE EXCEPTION 'Coupon expired';
  END IF;

  IF p_subtotal < v_coupon.minimum_order_amount THEN
    RAISE EXCEPTION 'Order subtotal below coupon minimum';
  END IF;

  SELECT COUNT(*) INTO v_total_used
  FROM public.coupon_redemptions
  WHERE coupon_id = v_coupon.id
    AND (status = 'applied' OR (status = 'reserved' AND (expires_at IS NULL OR expires_at > now())));

  IF v_coupon.max_redemptions IS NOT NULL AND v_total_used >= v_coupon.max_redemptions THEN
    RAISE EXCEPTION 'Coupon max redemptions reached';
  END IF;

  SELECT COUNT(*) INTO v_customer_used
  FROM public.coupon_redemptions
  WHERE coupon_id = v_coupon.id
    AND customer_id = p_customer_id
    AND (status = 'applied' OR (status = 'reserved' AND (expires_at IS NULL OR expires_at > now())));

  IF v_coupon.max_per_customer IS NOT NULL AND v_customer_used >= v_coupon.max_per_customer THEN
    RAISE EXCEPTION 'Customer coupon limit reached';
  END IF;

  IF v_coupon.discount_type = 'percent' THEN
    v_discount := ROUND(p_subtotal * (v_coupon.discount_value / 100.0), 2);
  ELSE
    v_discount := LEAST(p_subtotal, v_coupon.discount_value);
  END IF;

  INSERT INTO public.coupon_redemptions (
    store_id, coupon_id, customer_id, order_id, discount_amount, status, expires_at
  )
  VALUES (
    p_store_id, v_coupon.id, p_customer_id, p_order_id, v_discount, 'reserved', now() + interval '30 minutes'
  );

  RETURN jsonb_build_object(
    'coupon_id', v_coupon.id,
    'discount_amount', v_discount,
    'status', 'reserved'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_coupon_for_order(uuid, text, uuid, uuid, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_coupon_for_order(uuid, text, uuid, uuid, numeric) TO service_role;

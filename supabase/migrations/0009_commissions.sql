-- Migration 0009: Commissions, Versioned Quotes, Production Lifecycle & Late FKs
-- Sprint 5 — Encomendas Personalizadas

CREATE TABLE public.commission_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 140),
  description text NOT NULL DEFAULT '',
  pricing_mode text NOT NULL CHECK (pricing_mode IN ('fixed', 'quote')),
  fixed_price numeric(12,2) NULL CHECK (fixed_price IS NULL OR fixed_price >= 0),
  deposit_policy jsonb NOT NULL DEFAULT '{"type":"percent","value":50}'::jsonb,
  included_revisions integer NOT NULL DEFAULT 1 CHECK (included_revisions >= 0),
  estimated_days integer NOT NULL DEFAULT 7 CHECK (estimated_days > 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, id)
);
ALTER TABLE public.commission_services ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.commission_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL,
  service_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'requested' CHECK (
    status IN (
      'requested', 'quoted', 'awaiting_acceptance', 'awaiting_payment',
      'in_production', 'review', 'revision_requested', 'approved',
      'delivered', 'completed', 'rejected', 'cancelled', 'expired'
    )
  ),
  briefing_data jsonb NOT NULL,
  requested_due_date date NULL,
  accepted_quote_id uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, id),
  UNIQUE (store_id, customer_id, id),
  FOREIGN KEY (store_id, customer_id) REFERENCES public.customers(store_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (store_id, service_id) REFERENCES public.commission_services(store_id, id) ON DELETE RESTRICT
);
ALTER TABLE public.commission_requests ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_commission_requests_store_status ON public.commission_requests(store_id, status, created_at DESC);

CREATE TABLE public.commission_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL,
  commission_request_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  status text NOT NULL DEFAULT 'sent' CHECK (status IN ('draft', 'sent', 'accepted', 'rejected', 'expired', 'superseded')),
  price numeric(12,2) NOT NULL CHECK (price > 0),
  deposit_amount numeric(12,2) NULL CHECK (deposit_amount IS NULL OR (deposit_amount > 0 AND deposit_amount <= price)),
  currency char(3) NOT NULL DEFAULT 'BRL',
  scope_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  delivery_days integer NOT NULL CHECK (delivery_days > 0),
  included_revisions integer NOT NULL DEFAULT 1 CHECK (included_revisions >= 0),
  valid_until timestamptz NOT NULL,
  accepted_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, id),
  UNIQUE (commission_request_id, version),
  UNIQUE (commission_request_id, id),
  FOREIGN KEY (store_id, commission_request_id) REFERENCES public.commission_requests(store_id, id) ON DELETE RESTRICT
);
ALTER TABLE public.commission_quotes ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.commission_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL,
  commission_request_id uuid NOT NULL,
  storage_path text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  scan_status text NOT NULL DEFAULT 'pending' CHECK (scan_status IN ('pending', 'clean', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (store_id, commission_request_id) REFERENCES public.commission_requests(store_id, id) ON DELETE CASCADE
);
ALTER TABLE public.commission_attachments ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.commission_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL,
  commission_request_id uuid NOT NULL,
  sender_type text NOT NULL CHECK (sender_type IN ('customer', 'owner', 'system')),
  sender_id uuid NULL,
  body text NOT NULL CHECK (char_length(trim(body)) >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (store_id, commission_request_id) REFERENCES public.commission_requests(store_id, id) ON DELETE CASCADE
);
ALTER TABLE public.commission_messages ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.commission_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL,
  commission_request_id uuid NOT NULL,
  revision_number integer NOT NULL CHECK (revision_number > 0),
  request_description text NOT NULL,
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'in_progress', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz NULL,
  UNIQUE (commission_request_id, revision_number),
  FOREIGN KEY (store_id, commission_request_id) REFERENCES public.commission_requests(store_id, id) ON DELETE RESTRICT
);
ALTER TABLE public.commission_revisions ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.commission_deliverables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  commission_request_id uuid NOT NULL,
  storage_path text NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  version integer NOT NULL CHECK (version > 0),
  status text NOT NULL DEFAULT 'delivered' CHECK (status IN ('delivered', 'approved', 'superseded')),
  delivered_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, id),
  UNIQUE (store_id, customer_id, id),
  UNIQUE (commission_request_id, version),
  FOREIGN KEY (store_id, customer_id, commission_request_id) REFERENCES public.commission_requests(store_id, customer_id, id) ON DELETE RESTRICT
);
ALTER TABLE public.commission_deliverables ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.commission_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL,
  commission_request_id uuid NOT NULL,
  from_status text NULL,
  to_status text NOT NULL,
  changed_by uuid NULL,
  reason text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (store_id, commission_request_id) REFERENCES public.commission_requests(store_id, id) ON DELETE CASCADE
);
ALTER TABLE public.commission_status_history ENABLE ROW LEVEL SECURITY;

-- FKs tardias (resolvem ordem topológica sem ciclos)
ALTER TABLE public.commission_requests
  ADD CONSTRAINT fk_accepted_quote
  FOREIGN KEY (id, accepted_quote_id)
  REFERENCES public.commission_quotes(commission_request_id, id)
  ON DELETE RESTRICT;

ALTER TABLE public.order_items
  ADD CONSTRAINT fk_order_item_commission
  FOREIGN KEY (store_id, customer_id, commission_request_id)
  REFERENCES public.commission_requests(store_id, customer_id, id)
  ON DELETE RESTRICT;

ALTER TABLE public.download_grants
  ADD CONSTRAINT fk_grant_deliverable
  FOREIGN KEY (store_id, customer_id, commission_deliverable_id)
  REFERENCES public.commission_deliverables(store_id, customer_id, id)
  ON DELETE RESTRICT;

-- Triggers
CREATE TRIGGER trg_commission_services_updated_at BEFORE UPDATE ON public.commission_services
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_commission_requests_updated_at BEFORE UPDATE ON public.commission_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Políticas RLS
CREATE POLICY commission_services_select_public_or_owner ON public.commission_services
  FOR SELECT TO anon, authenticated
  USING (
    (status = 'active' AND EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.status = 'active'))
    OR public.is_store_member(store_id, ARRAY['owner'])
  );

CREATE POLICY commission_services_write_owner ON public.commission_services
  FOR ALL TO authenticated
  USING (public.is_store_member(store_id, ARRAY['owner']))
  WITH CHECK (public.is_store_member(store_id, ARRAY['owner']));

CREATE POLICY commission_requests_select_own_or_owner ON public.commission_requests
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id = customer_id AND c.store_id = commission_requests.store_id AND c.user_id = auth.uid()
    )
    OR public.is_store_member(store_id, ARRAY['owner'])
  );

CREATE POLICY commission_requests_write_owner ON public.commission_requests
  FOR UPDATE TO authenticated
  USING (public.is_store_member(store_id, ARRAY['owner']))
  WITH CHECK (public.is_store_member(store_id, ARRAY['owner']));

CREATE POLICY commission_quotes_select_own_or_owner ON public.commission_quotes
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.commission_requests cr
      JOIN public.customers c ON c.id = cr.customer_id
      WHERE cr.id = commission_request_id AND c.user_id = auth.uid()
    )
    OR public.is_store_member(store_id, ARRAY['owner'])
  );

CREATE POLICY commission_quotes_write_owner ON public.commission_quotes
  FOR INSERT TO authenticated
  WITH CHECK (public.is_store_member(store_id, ARRAY['owner']));

CREATE POLICY commission_deliverables_select_own_or_owner ON public.commission_deliverables
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id = customer_id AND c.store_id = commission_deliverables.store_id AND c.user_id = auth.uid()
    )
    OR public.is_store_member(store_id, ARRAY['owner'])
  );

CREATE POLICY commission_status_history_select_own_or_owner ON public.commission_status_history
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.commission_requests cr
      JOIN public.customers c ON c.id = cr.customer_id
      WHERE cr.id = commission_request_id AND c.user_id = auth.uid()
    )
    OR public.is_store_member(store_id, ARRAY['owner'])
  );

-- RPC Atômica: Aceite de Orçamento -> Cria Pedido de Encomenda (idempotente contra duplo clique)
CREATE OR REPLACE FUNCTION public.accept_commission_quote(p_quote_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_quote public.commission_quotes;
  v_req public.commission_requests;
  v_existing_order_id uuid;
  v_order public.orders;
BEGIN
  SELECT * INTO v_quote FROM public.commission_quotes WHERE id = p_quote_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Quote not found';
  END IF;

  -- Lock na solicitação para serializar cliques concorrentes
  SELECT * INTO v_req
  FROM public.commission_requests
  WHERE id = v_quote.commission_request_id
  FOR UPDATE;

  -- Idempotência: se este mesmo orçamento já foi aceito, retorna pedido existente
  IF v_req.accepted_quote_id = v_quote.id THEN
    SELECT order_id INTO v_existing_order_id
    FROM public.order_items
    WHERE commission_request_id = v_req.id;
    RETURN jsonb_build_object('status', 'already_accepted', 'order_id', v_existing_order_id);
  END IF;

  IF v_req.accepted_quote_id IS NOT NULL THEN
    RAISE EXCEPTION 'Commission request already has an accepted quote';
  END IF;

  IF v_quote.status <> 'sent' THEN
    RAISE EXCEPTION 'Quote cannot be accepted in status %', v_quote.status;
  END IF;

  IF v_quote.valid_until <= now() THEN
    UPDATE public.commission_quotes SET status = 'expired' WHERE id = v_quote.id;
    RAISE EXCEPTION 'Quote has expired';
  END IF;

  UPDATE public.commission_quotes
  SET status = 'accepted', accepted_at = now()
  WHERE id = v_quote.id;

  UPDATE public.commission_requests
  SET accepted_quote_id = v_quote.id,
      status = 'awaiting_payment'
  WHERE id = v_req.id;

  INSERT INTO public.orders (
    store_id, customer_id, order_number, order_type, status,
    currency, subtotal, total
  )
  VALUES (
    v_req.store_id, v_req.customer_id,
    'COM-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
    'commission', 'pending_payment',
    v_quote.currency, v_quote.price, v_quote.price
  )
  RETURNING * INTO v_order;

  INSERT INTO public.order_items (
    store_id, customer_id, order_id, item_type,
    commission_request_id, title_snapshot, description_snapshot,
    unit_price, quantity, line_total, metadata_snapshot
  )
  VALUES (
    v_req.store_id, v_req.customer_id, v_order.id, 'commission',
    v_req.id, 'Encomenda #' || left(v_req.id::text, 8), 'Orçamento v' || v_quote.version,
    v_quote.price, 1, v_quote.price,
    jsonb_build_object(
      'quote_id', v_quote.id,
      'quote_version', v_quote.version,
      'deposit_amount', v_quote.deposit_amount,
      'included_revisions', v_quote.included_revisions
    )
  );

  INSERT INTO public.commission_status_history (
    store_id, commission_request_id, from_status, to_status, reason
  )
  VALUES (v_req.store_id, v_req.id, v_req.status, 'awaiting_payment', 'Quote accepted');

  RETURN jsonb_build_object('status', 'accepted', 'order_id', v_order.id);
END;
$$;

REVOKE ALL ON FUNCTION public.accept_commission_quote(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_commission_quote(uuid) TO service_role;

-- RPC: Transição de Produção (exige pagamento mínimo antes de in_production)
CREATE OR REPLACE FUNCTION public.transition_commission_production(
  p_request_id uuid,
  p_to_status text,
  p_reason text DEFAULT NULL
)
RETURNS public.commission_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_req public.commission_requests;
  v_order public.orders;
  v_quote public.commission_quotes;
  v_min_required numeric(12,2);
BEGIN
  SELECT * INTO v_req FROM public.commission_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Commission request not found';
  END IF;

  IF p_to_status = 'in_production' THEN
    IF v_req.accepted_quote_id IS NULL THEN
      RAISE EXCEPTION 'Cannot start production without an accepted quote';
    END IF;

    SELECT * INTO v_quote FROM public.commission_quotes WHERE id = v_req.accepted_quote_id;

    SELECT o.* INTO v_order
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    WHERE oi.commission_request_id = v_req.id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'No order linked to commission request';
    END IF;

    v_min_required := COALESCE(v_quote.deposit_amount, v_quote.price);
    IF v_order.paid_amount < v_min_required THEN
      RAISE EXCEPTION 'Minimum payment requirement not met (paid: %, required: %)', v_order.paid_amount, v_min_required;
    END IF;
  END IF;

  UPDATE public.commission_requests
  SET status = p_to_status
  WHERE id = v_req.id
  RETURNING * INTO v_req;

  INSERT INTO public.commission_status_history (
    store_id, commission_request_id, from_status, to_status, reason
  )
  VALUES (v_req.store_id, v_req.id, v_req.status, p_to_status, p_reason);

  RETURN v_req;
END;
$$;

REVOKE ALL ON FUNCTION public.transition_commission_production(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.transition_commission_production(uuid, text, text) TO service_role;

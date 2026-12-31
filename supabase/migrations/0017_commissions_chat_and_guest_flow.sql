-- Migration 0017: Encomendas completas (RLS de chat/anexos/revisões, guest token, RPCs do lojista e sync pagamento -> produção)

-- 1. Colunas de acesso seguro para cliente convidado em commission_requests + nome do remetente em mensagens
ALTER TABLE public.commission_requests
  ADD COLUMN IF NOT EXISTS guest_access_token_hash text NULL,
  ADD COLUMN IF NOT EXISTS guest_access_expires_at timestamptz NULL;

ALTER TABLE public.commission_messages
  ADD COLUMN IF NOT EXISTS sender_name text NULL;

CREATE INDEX IF NOT EXISTS idx_commission_messages_request_created
  ON public.commission_messages(commission_request_id, created_at ASC);

-- 2. Políticas RLS faltantes para comunicação, anexos e revisões
DROP POLICY IF EXISTS commission_messages_select_own_or_owner ON public.commission_messages;
CREATE POLICY commission_messages_select_own_or_owner ON public.commission_messages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.commission_requests cr
      JOIN public.customers c ON c.id = cr.customer_id
      WHERE cr.id = commission_request_id AND c.user_id = auth.uid()
    )
    OR public.is_store_member(store_id, ARRAY['owner'])
  );

DROP POLICY IF EXISTS commission_messages_insert_own_or_owner ON public.commission_messages;
CREATE POLICY commission_messages_insert_own_or_owner ON public.commission_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    (
      sender_type = 'owner'
      AND public.is_store_member(store_id, ARRAY['owner'])
    )
    OR (
      sender_type = 'customer'
      AND EXISTS (
        SELECT 1 FROM public.commission_requests cr
        JOIN public.customers c ON c.id = cr.customer_id
        WHERE cr.id = commission_request_id AND c.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS commission_attachments_select_own_or_owner ON public.commission_attachments;
CREATE POLICY commission_attachments_select_own_or_owner ON public.commission_attachments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.commission_requests cr
      JOIN public.customers c ON c.id = cr.customer_id
      WHERE cr.id = commission_request_id AND c.user_id = auth.uid()
    )
    OR public.is_store_member(store_id, ARRAY['owner'])
  );

DROP POLICY IF EXISTS commission_attachments_insert_owner ON public.commission_attachments;
CREATE POLICY commission_attachments_insert_owner ON public.commission_attachments
  FOR INSERT TO authenticated
  WITH CHECK (public.is_store_member(store_id, ARRAY['owner']));

DROP POLICY IF EXISTS commission_revisions_select_own_or_owner ON public.commission_revisions;
CREATE POLICY commission_revisions_select_own_or_owner ON public.commission_revisions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.commission_requests cr
      JOIN public.customers c ON c.id = cr.customer_id
      WHERE cr.id = commission_request_id AND c.user_id = auth.uid()
    )
    OR public.is_store_member(store_id, ARRAY['owner'])
  );

DROP POLICY IF EXISTS commission_revisions_write_owner ON public.commission_revisions;
CREATE POLICY commission_revisions_write_owner ON public.commission_revisions
  FOR UPDATE TO authenticated
  USING (public.is_store_member(store_id, ARRAY['owner']))
  WITH CHECK (public.is_store_member(store_id, ARRAY['owner']));

-- Permissões complementares para gerenciamento pelo lojista (governado por RLS / SECURITY DEFINER)
GRANT UPDATE ON public.commission_quotes TO authenticated;
GRANT INSERT ON public.commission_status_history TO authenticated;
GRANT UPDATE ON public.commission_deliverables TO authenticated;
GRANT DELETE ON public.commission_services TO authenticated;

-- 3. RPC atômica para o lojista enviar/atualizar orçamento ao cliente
CREATE OR REPLACE FUNCTION public.owner_send_commission_quote(
  p_store_id uuid,
  p_request_id uuid,
  p_price numeric,
  p_delivery_days integer,
  p_included_revisions integer DEFAULT 1,
  p_valid_days integer DEFAULT 7,
  p_notes text DEFAULT NULL
)
RETURNS public.commission_quotes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_req public.commission_requests;
  v_next_version integer;
  v_quote public.commission_quotes;
BEGIN
  IF NOT public.is_store_member(p_store_id, ARRAY['owner']) THEN
    RAISE EXCEPTION 'Apenas o proprietário da loja pode enviar orçamentos.';
  END IF;

  IF p_price IS NULL OR p_price <= 0 THEN
    RAISE EXCEPTION 'O valor do orçamento deve ser maior que zero.';
  END IF;

  SELECT * INTO v_req
  FROM public.commission_requests
  WHERE id = p_request_id AND store_id = p_store_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solicitação de encomenda não encontrada.';
  END IF;

  IF v_req.accepted_quote_id IS NOT NULL THEN
    RAISE EXCEPTION 'Esta encomenda já possui um orçamento aceito.';
  END IF;

  IF v_req.status IN ('cancelled', 'rejected', 'completed') THEN
    RAISE EXCEPTION 'Não é possível orçar uma encomenda no status %.', v_req.status;
  END IF;

  -- Marca propostas anteriores em aberto como substituídas
  UPDATE public.commission_quotes
  SET status = 'superseded'
  WHERE commission_request_id = p_request_id
    AND store_id = p_store_id
    AND status IN ('draft', 'sent');

  SELECT COALESCE(MAX(version), 0) + 1 INTO v_next_version
  FROM public.commission_quotes
  WHERE commission_request_id = p_request_id;

  INSERT INTO public.commission_quotes (
    store_id,
    commission_request_id,
    version,
    status,
    price,
    currency,
    scope_snapshot,
    delivery_days,
    included_revisions,
    valid_until
  )
  VALUES (
    p_store_id,
    p_request_id,
    v_next_version,
    'sent',
    round(p_price::numeric, 2),
    'BRL',
    jsonb_build_object('notes', COALESCE(NULLIF(trim(p_notes), ''), 'Proposta de execução personalizada')),
    GREATEST(1, COALESCE(p_delivery_days, 7)),
    GREATEST(0, COALESCE(p_included_revisions, 1)),
    now() + (GREATEST(1, COALESCE(p_valid_days, 7)) || ' days')::interval
  )
  RETURNING * INTO v_quote;

  UPDATE public.commission_requests
  SET status = 'awaiting_acceptance'
  WHERE id = p_request_id;

  INSERT INTO public.commission_status_history (
    store_id, commission_request_id, from_status, to_status, changed_by, reason
  )
  VALUES (
    p_store_id, p_request_id, v_req.status, 'awaiting_acceptance', auth.uid(), 'Orçamento v' || v_next_version || ' enviado'
  );

  INSERT INTO public.commission_messages (
    store_id, commission_request_id, sender_type, sender_id, sender_name, body
  )
  VALUES (
    p_store_id,
    p_request_id,
    'system',
    auth.uid(),
    'Sistema',
    'Orçamento v' || v_next_version || ' enviado no valor de R$ ' || to_char(round(p_price::numeric, 2), 'FM999990D00') ||
      ' • Prazo: ' || GREATEST(1, COALESCE(p_delivery_days, 7)) || ' dia(s) • Revisões inclusas: ' || GREATEST(0, COALESCE(p_included_revisions, 1)) || '.'
  );

  RETURN v_quote;
END;
$$;

REVOKE ALL ON FUNCTION public.owner_send_commission_quote(uuid, uuid, numeric, integer, integer, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_send_commission_quote(uuid, uuid, numeric, integer, integer, integer, text) TO authenticated;

-- 4. RPC atômica para o lojista entregar o arquivo final e liberar o download_grant
CREATE OR REPLACE FUNCTION public.owner_deliver_commission_file(
  p_store_id uuid,
  p_request_id uuid,
  p_storage_path text,
  p_file_name text,
  p_mime_type text,
  p_size_bytes bigint
)
RETURNS public.commission_deliverables
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_req public.commission_requests;
  v_next_version integer;
  v_deliv public.commission_deliverables;
  v_limit integer;
  v_ttl_days integer;
BEGIN
  IF NOT public.is_store_member(p_store_id, ARRAY['owner']) THEN
    RAISE EXCEPTION 'Apenas o proprietário da loja pode enviar entregas de encomenda.';
  END IF;

  SELECT * INTO v_req
  FROM public.commission_requests
  WHERE id = p_request_id AND store_id = p_store_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solicitação de encomenda não encontrada.';
  END IF;

  IF v_req.status NOT IN ('in_production', 'review', 'revision_requested', 'delivered') THEN
    RAISE EXCEPTION 'A encomenda precisa estar paga / em produção antes de enviar a entrega final (status atual: %).', v_req.status;
  END IF;

  -- Arquiva versões anteriores e revoga grants antigos se houver reentrega
  UPDATE public.commission_deliverables
  SET status = 'superseded'
  WHERE commission_request_id = p_request_id AND store_id = p_store_id AND status = 'delivered';

  SELECT COALESCE(MAX(version), 0) + 1 INTO v_next_version
  FROM public.commission_deliverables
  WHERE commission_request_id = p_request_id;

  INSERT INTO public.commission_deliverables (
    store_id, customer_id, commission_request_id,
    storage_path, file_name, mime_type, size_bytes, version, status
  )
  VALUES (
    p_store_id, v_req.customer_id, p_request_id,
    p_storage_path, p_file_name, p_mime_type, p_size_bytes, v_next_version, 'delivered'
  )
  RETURNING * INTO v_deliv;

  SELECT default_download_limit, default_download_ttl_days
  INTO v_limit, v_ttl_days
  FROM public.store_settings
  WHERE store_id = p_store_id;

  INSERT INTO public.download_grants (
    store_id, commission_deliverable_id, customer_id, expires_at, max_downloads
  )
  VALUES (
    p_store_id,
    v_deliv.id,
    v_req.customer_id,
    now() + (COALESCE(v_ttl_days, 30) || ' days')::interval,
    COALESCE(v_limit, 5)
  );

  -- Resolve eventuais revisões pendentes
  UPDATE public.commission_revisions
  SET status = 'resolved', resolved_at = now()
  WHERE commission_request_id = p_request_id AND store_id = p_store_id AND status IN ('requested', 'in_progress');

  UPDATE public.commission_requests
  SET status = 'delivered'
  WHERE id = p_request_id;

  INSERT INTO public.commission_status_history (
    store_id, commission_request_id, from_status, to_status, changed_by, reason
  )
  VALUES (
    p_store_id, p_request_id, v_req.status, 'delivered', auth.uid(), 'Entrega final v' || v_next_version || ' enviada'
  );

  INSERT INTO public.commission_messages (
    store_id, commission_request_id, sender_type, sender_id, sender_name, body
  )
  VALUES (
    p_store_id,
    p_request_id,
    'system',
    auth.uid(),
    'Sistema',
    'Entrega final v' || v_next_version || ' (' || p_file_name || ') enviada e liberada para download!'
  );

  RETURN v_deliv;
END;
$$;

REVOKE ALL ON FUNCTION public.owner_deliver_commission_file(uuid, uuid, text, text, text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_deliver_commission_file(uuid, uuid, text, text, text, bigint) TO authenticated;

-- 5. RPC para o lojista atualizar status de produção/rejeição com histórico e aviso no chat
CREATE OR REPLACE FUNCTION public.owner_update_commission_status(
  p_store_id uuid,
  p_request_id uuid,
  p_to_status text,
  p_reason text DEFAULT NULL
)
RETURNS public.commission_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_req public.commission_requests;
  v_updated public.commission_requests;
BEGIN
  IF NOT public.is_store_member(p_store_id, ARRAY['owner']) THEN
    RAISE EXCEPTION 'Apenas o proprietário da loja pode alterar o status da encomenda.';
  END IF;

  IF p_to_status NOT IN ('in_production', 'review', 'completed', 'rejected', 'cancelled') THEN
    RAISE EXCEPTION 'Transição de status inválida para o lojista: %', p_to_status;
  END IF;

  SELECT * INTO v_req
  FROM public.commission_requests
  WHERE id = p_request_id AND store_id = p_store_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solicitação não encontrada.';
  END IF;

  UPDATE public.commission_requests
  SET status = p_to_status
  WHERE id = p_request_id
  RETURNING * INTO v_updated;

  INSERT INTO public.commission_status_history (
    store_id, commission_request_id, from_status, to_status, changed_by, reason
  )
  VALUES (
    p_store_id, p_request_id, v_req.status, p_to_status, auth.uid(), COALESCE(NULLIF(trim(p_reason), ''), 'Atualização do lojista')
  );

  INSERT INTO public.commission_messages (
    store_id, commission_request_id, sender_type, sender_id, sender_name, body
  )
  VALUES (
    p_store_id,
    p_request_id,
    'system',
    auth.uid(),
    'Sistema',
    'Status atualizado para "' || p_to_status || '"' ||
      CASE WHEN NULLIF(trim(p_reason), '') IS NOT NULL THEN ': ' || trim(p_reason) ELSE '.' END
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.owner_update_commission_status(uuid, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_update_commission_status(uuid, uuid, text, text) TO authenticated;

-- 6. Trigger automático: quando pedido de encomenda é pago (manual ou Mercado Pago), avança para in_production
CREATE OR REPLACE FUNCTION public.sync_commission_on_order_paid()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_req public.commission_requests;
  v_quote public.commission_quotes;
  v_min_required numeric(12,2);
BEGIN
  IF NEW.order_type = 'commission'
     AND NEW.status IN ('paid', 'partially_paid')
     AND (OLD.status IS DISTINCT FROM NEW.status OR OLD.paid_amount IS DISTINCT FROM NEW.paid_amount) THEN
    FOR v_req IN
      SELECT cr.*
      FROM public.order_items oi
      JOIN public.commission_requests cr ON cr.id = oi.commission_request_id
      WHERE oi.order_id = NEW.id
        AND cr.status = 'awaiting_payment'
    LOOP
      v_min_required := NEW.total;
      IF v_req.accepted_quote_id IS NOT NULL THEN
        SELECT * INTO v_quote FROM public.commission_quotes WHERE id = v_req.accepted_quote_id;
        IF FOUND THEN
          v_min_required := COALESCE(v_quote.deposit_amount, v_quote.price);
        END IF;
      END IF;

      IF NEW.paid_amount >= v_min_required THEN
        UPDATE public.commission_requests
        SET status = 'in_production'
        WHERE id = v_req.id;

        INSERT INTO public.commission_status_history (
          store_id, commission_request_id, from_status, to_status, reason
        )
        VALUES (
          v_req.store_id, v_req.id, 'awaiting_payment', 'in_production', 'Pagamento confirmado no pedido ' || NEW.order_number
        );

        INSERT INTO public.commission_messages (
          store_id, commission_request_id, sender_type, sender_name, body
        )
        VALUES (
          v_req.store_id,
          v_req.id,
          'system',
          'Sistema',
          'Pagamento confirmado (' || NEW.order_number || ')! A encomenda entrou em produção.'
        );
      END IF;
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_sync_commission_paid ON public.orders;
CREATE TRIGGER trg_orders_sync_commission_paid
  AFTER UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_commission_on_order_paid();

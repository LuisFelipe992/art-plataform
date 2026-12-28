-- Migration 0003: Audit Logs, Background Jobs & Secure Store Bootstrap RPC
-- Sprint 1 — Fundação, Identidade e Multi-tenancy

CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  actor_user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid NULL,
  metadata_redacted jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_audit_logs_store_created ON public.audit_logs(store_id, created_at DESC);

CREATE POLICY audit_logs_select_owner_or_admin ON public.audit_logs
  FOR SELECT TO authenticated
  USING (
    (store_id IS NOT NULL AND public.is_store_member(store_id, ARRAY['owner']))
    OR public.is_platform_admin()
  );

CREATE TABLE public.background_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  job_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed', 'dead_letter')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
  run_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz NULL,
  locked_by text NULL,
  last_error text NULL,
  idempotency_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.background_jobs ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_background_jobs_poll ON public.background_jobs(status, run_at) WHERE status = 'pending';

CREATE TRIGGER trg_background_jobs_updated_at BEFORE UPDATE ON public.background_jobs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE POLICY background_jobs_select_admin ON public.background_jobs
  FOR SELECT TO authenticated
  USING (public.is_platform_admin());

-- RPC segura para criação de loja + associação atômica do owner autenticado
-- Impede que o frontend defina papel arbitrariamente.
CREATE OR REPLACE FUNCTION public.create_store_with_owner(
  p_name text,
  p_slug text,
  p_description text DEFAULT NULL
)
RETURNS public.stores
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_store public.stores;
  v_clean_slug text;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = v_user_id) THEN
    RAISE EXCEPTION 'Sessão inválida ou expirada. Faça login novamente para criar uma loja.';
  END IF;

  v_clean_slug := lower(trim(p_slug));

  INSERT INTO public.stores (name, slug, description, status)
  VALUES (trim(p_name), v_clean_slug, NULLIF(trim(COALESCE(p_description, '')), ''), 'active')
  RETURNING * INTO v_store;

  INSERT INTO public.store_members (store_id, user_id, role, status)
  VALUES (v_store.id, v_user_id, 'owner', 'active');

  INSERT INTO public.store_settings (store_id)
  VALUES (v_store.id);

  INSERT INTO public.store_themes (store_id)
  VALUES (v_store.id);

  INSERT INTO public.audit_logs (store_id, actor_user_id, action, entity_type, entity_id, metadata_redacted)
  VALUES (
    v_store.id,
    v_user_id,
    'store.created',
    'stores',
    v_store.id,
    jsonb_build_object('slug', v_store.slug, 'name', v_store.name)
  );

  RETURN v_store;
END;
$$;

REVOKE ALL ON FUNCTION public.create_store_with_owner(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_store_with_owner(text, text, text) TO authenticated;

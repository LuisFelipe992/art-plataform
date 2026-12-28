-- Migration 0002: Identity, Tenancy, RLS Helpers, Triggers and Public Views
-- Sprint 1 — Fundação, Identidade e Multi-tenancy

-- 1. Tabelas Base
CREATE TABLE public.profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 1 AND 120),
  avatar_path text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.platform_admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.stores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  description text NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'suspended', 'archived')),
  default_currency char(3) NOT NULL DEFAULT 'BRL',
  locale text NOT NULL DEFAULT 'pt-BR',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.store_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  role text NOT NULL CHECK (role IN ('owner', 'collaborator')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('invited', 'active', 'revoked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, user_id)
);
ALTER TABLE public.store_members ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_store_members_user_id ON public.store_members(user_id);
CREATE INDEX idx_store_members_store_role_status ON public.store_members(store_id, role, status);

CREATE TABLE public.store_settings (
  store_id uuid PRIMARY KEY REFERENCES public.stores(id) ON DELETE RESTRICT,
  contact_email text NOT NULL DEFAULT '',
  whatsapp_number text NULL,
  social_links jsonb NOT NULL DEFAULT '{}'::jsonb,
  policies jsonb NOT NULL DEFAULT '{}'::jsonb,
  default_download_limit integer NOT NULL DEFAULT 5 CHECK (default_download_limit BETWEEN 1 AND 50),
  default_download_ttl_days integer NOT NULL DEFAULT 30 CHECK (default_download_ttl_days BETWEEN 1 AND 365),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.store_themes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL UNIQUE REFERENCES public.stores(id) ON DELETE RESTRICT,
  draft_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  published_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  published_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.store_themes ENABLE ROW LEVEL SECURITY;

-- 2. Funções Helper SQL (Hardened: STABLE SECURITY DEFINER + search_path fixo)
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.platform_admins
    WHERE user_id = auth.uid()
      AND status = 'active'
  );
$$;

REVOKE ALL ON FUNCTION public.is_platform_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_store_member(
  p_store_id uuid,
  p_roles text[] DEFAULT ARRAY['owner']
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.store_members
    WHERE store_id = p_store_id
      AND user_id = auth.uid()
      AND status = 'active'
      AND role = ANY(p_roles)
  );
$$;

REVOKE ALL ON FUNCTION public.is_store_member(uuid, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_store_member(uuid, text[]) TO authenticated;

-- 3. Triggers
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_platform_admins_updated_at BEFORE UPDATE ON public.platform_admins
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_stores_updated_at BEFORE UPDATE ON public.stores
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_store_members_updated_at BEFORE UPDATE ON public.store_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_store_settings_updated_at BEFORE UPDATE ON public.store_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_store_themes_updated_at BEFORE UPDATE ON public.store_themes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_store_members_immutable_store_id BEFORE UPDATE ON public.store_members
  FOR EACH ROW EXECUTE FUNCTION public.prevent_store_id_update();
CREATE TRIGGER trg_store_settings_immutable_store_id BEFORE UPDATE ON public.store_settings
  FOR EACH ROW EXECUTE FUNCTION public.prevent_store_id_update();
CREATE TRIGGER trg_store_themes_immutable_store_id BEFORE UPDATE ON public.store_themes
  FOR EACH ROW EXECUTE FUNCTION public.prevent_store_id_update();

-- Proteção contra remoção ou rebaixamento do último owner ativo
CREATE OR REPLACE FUNCTION public.prevent_last_owner_removal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_other_owners integer;
BEGIN
  IF OLD.role = 'owner' AND OLD.status = 'active' THEN
    IF TG_OP = 'DELETE' OR NEW.role <> 'owner' OR NEW.status <> 'active' THEN
      SELECT COUNT(*) INTO v_other_owners
      FROM public.store_members
      WHERE store_id = OLD.store_id
        AND id <> OLD.id
        AND role = 'owner'
        AND status = 'active';

      IF v_other_owners = 0 THEN
        RAISE EXCEPTION 'Cannot remove, revoke, or demote the last active owner of store %', OLD.store_id;
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_store_members_last_owner
  BEFORE UPDATE OR DELETE ON public.store_members
  FOR EACH ROW EXECUTE FUNCTION public.prevent_last_owner_removal();

-- Criação automática de profile ao registrar usuário no Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, display_name)
  VALUES (
    NEW.id,
    COALESCE(
      NULLIF(trim(NEW.raw_user_meta_data->>'display_name'), ''),
      NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
      'Artista'
    )
  )
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 4. Views Públicas com Proprietário Dedicado e Privilégios Restritos
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'storefront_view_owner') THEN
    CREATE ROLE storefront_view_owner NOLOGIN;
  END IF;
  EXECUTE format('GRANT storefront_view_owner TO %I', current_user);
END $$;

GRANT USAGE ON SCHEMA public TO storefront_view_owner;
GRANT SELECT ON public.stores, public.store_settings, public.store_themes TO storefront_view_owner;

CREATE VIEW public.public_storefront_settings
WITH (security_invoker = false) AS
SELECT
  ss.store_id,
  ss.contact_email,
  ss.whatsapp_number,
  ss.social_links,
  ss.policies,
  ss.default_download_limit,
  ss.default_download_ttl_days
FROM public.store_settings ss
JOIN public.stores s ON s.id = ss.store_id
WHERE s.status = 'active';

CREATE VIEW public.public_storefront_themes
WITH (security_invoker = false) AS
SELECT
  st.store_id,
  st.published_config,
  st.published_at
FROM public.store_themes st
JOIN public.stores s ON s.id = st.store_id
WHERE s.status = 'active'
  AND st.published_at IS NOT NULL;

GRANT CREATE ON SCHEMA public TO storefront_view_owner;
ALTER VIEW public.public_storefront_settings OWNER TO storefront_view_owner;
ALTER VIEW public.public_storefront_themes OWNER TO storefront_view_owner;
REVOKE CREATE ON SCHEMA public FROM storefront_view_owner;

REVOKE ALL ON public.public_storefront_settings FROM PUBLIC;
REVOKE ALL ON public.public_storefront_themes FROM PUBLIC;
GRANT SELECT ON public.public_storefront_settings TO anon, authenticated;
GRANT SELECT ON public.public_storefront_themes TO anon, authenticated;

-- Revoga SELECT direto de anon nas tabelas base protegidas por view
REVOKE ALL ON public.store_settings FROM anon;
REVOKE ALL ON public.store_themes FROM anon;

-- 5. Políticas RLS
-- profiles
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- platform_admins (somente leitura do próprio registro ou admin)
CREATE POLICY platform_admins_select ON public.platform_admins
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_platform_admin());

-- stores
CREATE POLICY stores_select_view_owner ON public.stores
  FOR SELECT TO storefront_view_owner
  USING (status = 'active');

CREATE POLICY stores_select_public_or_owner ON public.stores
  FOR SELECT TO anon, authenticated
  USING (
    status = 'active'
    OR public.is_store_member(id, ARRAY['owner'])
    OR public.is_platform_admin()
  );

CREATE POLICY stores_insert_admin ON public.stores
  FOR INSERT TO authenticated
  WITH CHECK (public.is_platform_admin());

CREATE POLICY stores_update_owner_or_admin ON public.stores
  FOR UPDATE TO authenticated
  USING (
    public.is_store_member(id, ARRAY['owner'])
    OR public.is_platform_admin()
  )
  WITH CHECK (
    public.is_store_member(id, ARRAY['owner'])
    OR public.is_platform_admin()
  );

-- store_members (no MVP, apenas owner gerencia membros; colaborador não tem acesso administrativo)
CREATE POLICY store_members_select ON public.store_members
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_store_member(store_id, ARRAY['owner'])
    OR public.is_platform_admin()
  );

CREATE POLICY store_members_insert_owner ON public.store_members
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_store_member(store_id, ARRAY['owner'])
    OR public.is_platform_admin()
  );

CREATE POLICY store_members_update_owner ON public.store_members
  FOR UPDATE TO authenticated
  USING (
    public.is_store_member(store_id, ARRAY['owner'])
    OR public.is_platform_admin()
  )
  WITH CHECK (
    public.is_store_member(store_id, ARRAY['owner'])
    OR public.is_platform_admin()
  );

CREATE POLICY store_members_delete_owner ON public.store_members
  FOR DELETE TO authenticated
  USING (
    public.is_store_member(store_id, ARRAY['owner'])
    OR public.is_platform_admin()
  );

-- store_settings (somente owner, platform_admin e view owner controlado)
CREATE POLICY store_settings_select_view_owner ON public.store_settings
  FOR SELECT TO storefront_view_owner
  USING (true);

CREATE POLICY store_settings_select_owner ON public.store_settings
  FOR SELECT TO authenticated
  USING (
    public.is_store_member(store_id, ARRAY['owner'])
    OR public.is_platform_admin()
  );

CREATE POLICY store_settings_update_owner ON public.store_settings
  FOR UPDATE TO authenticated
  USING (
    public.is_store_member(store_id, ARRAY['owner'])
    OR public.is_platform_admin()
  )
  WITH CHECK (
    public.is_store_member(store_id, ARRAY['owner'])
    OR public.is_platform_admin()
  );

-- store_themes (somente owner, platform_admin e view owner controlado)
CREATE POLICY store_themes_select_view_owner ON public.store_themes
  FOR SELECT TO storefront_view_owner
  USING (true);

CREATE POLICY store_themes_select_owner ON public.store_themes
  FOR SELECT TO authenticated
  USING (
    public.is_store_member(store_id, ARRAY['owner'])
    OR public.is_platform_admin()
  );

CREATE POLICY store_themes_update_owner ON public.store_themes
  FOR UPDATE TO authenticated
  USING (
    public.is_store_member(store_id, ARRAY['owner'])
    OR public.is_platform_admin()
  )
  WITH CHECK (
    public.is_store_member(store_id, ARRAY['owner'])
    OR public.is_platform_admin()
  );

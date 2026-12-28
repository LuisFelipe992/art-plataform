-- Migration 0004: Catalog, Media Metadata, Private Files & Bundles
-- Sprint 2 — Storefront e Design System

-- 1. Tabelas
CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 100),
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  description text NULL,
  sort_order integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, id),
  UNIQUE (store_id, slug)
);
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_categories_store_sort ON public.categories(store_id, sort_order);

CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  category_id uuid NULL,
  type text NOT NULL CHECK (type IN ('digital_art', 'bundle')),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 160),
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'processing', 'published', 'archived')),
  price numeric(12,2) NOT NULL CHECK (price >= 0),
  compare_at_price numeric(12,2) NULL CHECK (compare_at_price IS NULL OR compare_at_price >= price),
  currency char(3) NOT NULL DEFAULT 'BRL',
  license_terms_version text NOT NULL DEFAULT 'v1',
  published_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, id),
  UNIQUE (store_id, slug),
  UNIQUE (store_id, id, type),
  FOREIGN KEY (store_id, category_id) REFERENCES public.categories(store_id, id) ON DELETE RESTRICT
);
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_products_store_status_pub ON public.products(store_id, status, published_at DESC);

CREATE TABLE public.product_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL,
  product_id uuid NOT NULL,
  storage_path text NOT NULL,
  media_kind text NOT NULL CHECK (media_kind IN ('thumbnail', 'preview', 'gallery')),
  mime_type text NOT NULL,
  width integer NULL CHECK (width IS NULL OR width > 0),
  height integer NULL CHECK (height IS NULL OR height > 0),
  processing_status text NOT NULL DEFAULT 'pending' CHECK (processing_status IN ('pending', 'processing', 'ready', 'failed')),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (store_id, product_id) REFERENCES public.products(store_id, id) ON DELETE CASCADE
);
ALTER TABLE public.product_media ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_product_media_product_sort ON public.product_media(product_id, sort_order);

CREATE TABLE public.product_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL,
  product_id uuid NOT NULL,
  storage_path text NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  checksum text NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  status text NOT NULL DEFAULT 'pending_scan' CHECK (status IN ('pending_scan', 'ready', 'rejected', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (store_id, product_id) REFERENCES public.products(store_id, id) ON DELETE RESTRICT
);
ALTER TABLE public.product_files ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.bundle_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL,
  bundle_product_id uuid NOT NULL,
  included_product_id uuid NOT NULL,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bundle_product_id, included_product_id),
  CHECK (bundle_product_id <> included_product_id),
  FOREIGN KEY (store_id, bundle_product_id) REFERENCES public.products(store_id, id) ON DELETE CASCADE,
  FOREIGN KEY (store_id, included_product_id) REFERENCES public.products(store_id, id) ON DELETE RESTRICT
);
ALTER TABLE public.bundle_items ENABLE ROW LEVEL SECURITY;

-- 2. Triggers
CREATE TRIGGER trg_categories_updated_at BEFORE UPDATE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_products_updated_at BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_product_files_updated_at BEFORE UPDATE ON public.product_files
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_categories_immutable_store_id BEFORE UPDATE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.prevent_store_id_update();
CREATE TRIGGER trg_products_immutable_store_id BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.prevent_store_id_update();
CREATE TRIGGER trg_product_media_immutable_store_id BEFORE UPDATE ON public.product_media
  FOR EACH ROW EXECUTE FUNCTION public.prevent_store_id_update();
CREATE TRIGGER trg_product_files_immutable_store_id BEFORE UPDATE ON public.product_files
  FOR EACH ROW EXECUTE FUNCTION public.prevent_store_id_update();
CREATE TRIGGER trg_bundle_items_immutable_store_id BEFORE UPDATE ON public.bundle_items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_store_id_update();

-- Anti-ciclo e anti-bundle-em-bundle
CREATE OR REPLACE FUNCTION public.validate_bundle_item_types()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_bundle_type text;
  v_included_type text;
BEGIN
  SELECT type INTO v_bundle_type
  FROM public.products
  WHERE id = NEW.bundle_product_id AND store_id = NEW.store_id;

  SELECT type INTO v_included_type
  FROM public.products
  WHERE id = NEW.included_product_id AND store_id = NEW.store_id;

  IF v_bundle_type IS DISTINCT FROM 'bundle' THEN
    RAISE EXCEPTION 'bundle_product_id must reference a product of type bundle';
  END IF;

  IF v_included_type IS DISTINCT FROM 'digital_art' THEN
    RAISE EXCEPTION 'included_product_id must reference a product of type digital_art (nested bundles are not allowed)';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_bundle_items_validate_types
  BEFORE INSERT OR UPDATE ON public.bundle_items
  FOR EACH ROW EXECUTE FUNCTION public.validate_bundle_item_types();

-- 3. Políticas RLS
-- categories
CREATE POLICY categories_select_public_or_owner ON public.categories
  FOR SELECT TO anon, authenticated
  USING (
    (
      status = 'active'
      AND EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.status = 'active')
    )
    OR public.is_store_member(store_id, ARRAY['owner'])
    OR public.is_platform_admin()
  );

CREATE POLICY categories_write_owner ON public.categories
  FOR ALL TO authenticated
  USING (public.is_store_member(store_id, ARRAY['owner']) OR public.is_platform_admin())
  WITH CHECK (public.is_store_member(store_id, ARRAY['owner']) OR public.is_platform_admin());

-- products
CREATE POLICY products_select_public_or_owner ON public.products
  FOR SELECT TO anon, authenticated
  USING (
    (
      status = 'published'
      AND EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id AND s.status = 'active')
    )
    OR public.is_store_member(store_id, ARRAY['owner'])
    OR public.is_platform_admin()
  );

CREATE POLICY products_write_owner ON public.products
  FOR ALL TO authenticated
  USING (public.is_store_member(store_id, ARRAY['owner']) OR public.is_platform_admin())
  WITH CHECK (public.is_store_member(store_id, ARRAY['owner']) OR public.is_platform_admin());

-- product_media
CREATE POLICY product_media_select_public_or_owner ON public.product_media
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.products p
      JOIN public.stores s ON s.id = p.store_id
      WHERE p.id = product_id
        AND p.store_id = product_media.store_id
        AND p.status = 'published'
        AND s.status = 'active'
    )
    OR public.is_store_member(store_id, ARRAY['owner'])
    OR public.is_platform_admin()
  );

CREATE POLICY product_media_write_owner ON public.product_media
  FOR ALL TO authenticated
  USING (public.is_store_member(store_id, ARRAY['owner']) OR public.is_platform_admin())
  WITH CHECK (public.is_store_member(store_id, ARRAY['owner']) OR public.is_platform_admin());

-- product_files (privado: nunca visível para anon/cliente; somente owner da loja)
CREATE POLICY product_files_owner_only ON public.product_files
  FOR ALL TO authenticated
  USING (public.is_store_member(store_id, ARRAY['owner']) OR public.is_platform_admin())
  WITH CHECK (public.is_store_member(store_id, ARRAY['owner']) OR public.is_platform_admin());

-- bundle_items
CREATE POLICY bundle_items_select_public_or_owner ON public.bundle_items
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.products p
      JOIN public.stores s ON s.id = p.store_id
      WHERE p.id = bundle_product_id
        AND p.store_id = bundle_items.store_id
        AND p.status = 'published'
        AND s.status = 'active'
    )
    OR public.is_store_member(store_id, ARRAY['owner'])
    OR public.is_platform_admin()
  );

CREATE POLICY bundle_items_write_owner ON public.bundle_items
  FOR ALL TO authenticated
  USING (public.is_store_member(store_id, ARRAY['owner']) OR public.is_platform_admin())
  WITH CHECK (public.is_store_member(store_id, ARRAY['owner']) OR public.is_platform_admin());

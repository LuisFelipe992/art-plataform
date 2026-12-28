-- Migration 0005: Storage Buckets & Strict RLS Policies
-- Sprint 3 — Administração, Catálogo e Upload Seguro

-- 1. Criação dos 5 buckets (2 públicos controlados, 3 estritamente privados)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('store-assets', 'store-assets', true, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp']),
  ('product-previews', 'product-previews', true, 10485760, ARRAY['image/png', 'image/jpeg', 'image/webp']),
  ('product-originals', 'product-originals', false, 104857600, ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'application/zip']),
  ('commission-references', 'commission-references', false, 10485760, ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf']),
  ('commission-deliverables', 'commission-deliverables', false, 104857600, ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'application/zip'])
ON CONFLICT (id) DO NOTHING;

-- 2. Políticas de storage.objects (prefixo obrigatório: {store_id}/...)

-- store-assets: leitura pública; escrita/exclusão apenas owner no prefixo da própria loja (SVG bloqueado)
CREATE POLICY storage_store_assets_public_read ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'store-assets');

CREATE POLICY storage_store_assets_owner_write ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'store-assets'
    AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    AND public.is_store_member(((storage.foldername(name))[1])::uuid, ARRAY['owner'])
    AND lower(storage.extension(name)) IN ('png', 'jpg', 'jpeg', 'webp')
  );

CREATE POLICY storage_store_assets_owner_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'store-assets'
    AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    AND public.is_store_member(((storage.foldername(name))[1])::uuid, ARRAY['owner'])
  );

-- product-previews: leitura pública; escrita exclusiva de service_role (worker de marca d'água)
CREATE POLICY storage_product_previews_public_read ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'product-previews');

-- product-originals: privado (anon/customer nunca lê diretamente; apenas owner gerencia originais da própria loja)
CREATE POLICY storage_product_originals_owner_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'product-originals'
    AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    AND public.is_store_member(((storage.foldername(name))[1])::uuid, ARRAY['owner'])
  );

CREATE POLICY storage_product_originals_owner_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'product-originals'
    AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    AND public.is_store_member(((storage.foldername(name))[1])::uuid, ARRAY['owner'])
  );

-- commission-references & commission-deliverables: privados (apenas owner da loja via RLS direta; clientes acessam via Signed URL)
CREATE POLICY storage_commission_refs_owner_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'commission-references'
    AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    AND public.is_store_member(((storage.foldername(name))[1])::uuid, ARRAY['owner'])
  );

CREATE POLICY storage_commission_deliv_owner_all ON storage.objects
  FOR ALL TO authenticated
  USING (
    bucket_id = 'commission-deliverables'
    AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    AND public.is_store_member(((storage.foldername(name))[1])::uuid, ARRAY['owner'])
  )
  WITH CHECK (
    bucket_id = 'commission-deliverables'
    AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    AND public.is_store_member(((storage.foldername(name))[1])::uuid, ARRAY['owner'])
  );

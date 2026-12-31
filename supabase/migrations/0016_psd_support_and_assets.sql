-- Migration 0016: Suporte a .PSD, formatos extras de imagem, limpeza segura de originais e roles de arquivo

-- 1. Atualiza tipos MIME aceitos no bucket privado product-originals (inclui PSD, GIF, BMP)
UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/vnd.adobe.photoshop',
  'application/x-photoshop',
  'application/pdf',
  'application/zip'
]
WHERE id = 'product-originals';

-- 2. Política de exclusão no bucket product-originals apenas para owner da loja (necessária para substituir arquivos sem acúmulo órfão)
DROP POLICY IF EXISTS storage_product_originals_owner_delete ON storage.objects;
CREATE POLICY storage_product_originals_owner_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'product-originals'
    AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    AND public.is_store_member(((storage.foldername(name))[1])::uuid, ARRAY['owner'])
  );

-- 3. Política de UPDATE no bucket store-assets para owner da loja
DROP POLICY IF EXISTS storage_store_assets_owner_update ON storage.objects;
CREATE POLICY storage_store_assets_owner_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'store-assets'
    AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    AND public.is_store_member(((storage.foldername(name))[1])::uuid, ARRAY['owner'])
  )
  WITH CHECK (
    bucket_id = 'store-assets'
    AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    AND public.is_store_member(((storage.foldername(name))[1])::uuid, ARRAY['owner'])
    AND lower(storage.extension(name)) IN ('png', 'jpg', 'jpeg', 'webp')
  );

-- 4. Diferenciação explícita entre arquivo principal ('main') e arquivo editável ('psd') em product_files
ALTER TABLE public.product_files
  ADD COLUMN IF NOT EXISTS file_role text NOT NULL DEFAULT 'main'
  CHECK (file_role IN ('main', 'psd'));

CREATE INDEX IF NOT EXISTS idx_product_files_product_role_status
  ON public.product_files(product_id, file_role, status, version DESC);

-- 5. Permite exclusão autenticada (governada por RLS de owner) ao remover produtos sem pedidos ou substituir arquivos não vendidos
GRANT DELETE ON public.product_files TO authenticated;

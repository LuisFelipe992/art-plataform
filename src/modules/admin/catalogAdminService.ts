import { z } from 'zod';
import { supabase } from '@/lib/supabase';
import {
  storeThemeConfigSchema,
  type StoreThemeConfig,
  type StoreWatermarkConfig,
} from '@/modules/storefront/themeSchema';
import { computeSha256Hex, detectFileMagicMime, isRenderableImageMime } from './fileValidation';

export interface AdminCategory {
  id: string;
  store_id: string;
  name: string;
  slug: string;
  description: string | null;
  sort_order: number;
  status: 'active' | 'archived';
}

export interface AdminProductFile {
  id: string;
  product_id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  version: number;
  file_role: 'main' | 'psd';
  storage_path: string;
}

export interface AdminProduct {
  id: string;
  store_id: string;
  category_id: string | null;
  type: 'digital_art' | 'bundle';
  title: string;
  slug: string;
  description: string;
  status: 'draft' | 'processing' | 'published' | 'archived';
  price: number;
  price_usd: number | null;
  compare_at_price: number | null;
  currency: string;
  license_terms_version: string;
  published_at: string | null;
  preview_path?: string | null;
  active_main_file?: AdminProductFile | null;
  active_psd_file?: AdminProductFile | null;
  bundle_product_ids?: string[];
}

export const createProductSchema = z.object({
  store_id: z.string().uuid(),
  category_id: z.string().uuid().nullable().optional(),
  type: z.enum(['digital_art', 'bundle']).default('digital_art'),
  title: z.string().trim().min(2).max(160),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug inválido.'),
  description: z.string().trim().max(4000).default(''),
  price: z.number().min(0),
  price_usd: z.number().min(0).nullable().optional(),
  compare_at_price: z.number().min(0).nullable().optional(),
});

export async function listAdminCategories(storeId: string): Promise<AdminCategory[]> {
  const { data, error } = await supabase
    .from('categories')
    .select('id, store_id, name, slug, description, sort_order, status')
    .eq('store_id', storeId)
    .order('sort_order', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as AdminCategory[];
}

export async function createAdminCategory(storeId: string, name: string, slug: string): Promise<AdminCategory> {
  const { data, error } = await supabase
    .from('categories')
    .insert({ store_id: storeId, name: name.trim(), slug: slug.trim().toLowerCase() })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as AdminCategory;
}

export async function listAdminProducts(storeId: string): Promise<AdminProduct[]> {
  const [{ data, error }, { data: mediaRows }, { data: fileRows }, { data: bundleRows }] = await Promise.all([
    supabase
      .from('products')
      .select(
        'id, store_id, category_id, type, title, slug, description, status, price, price_usd, compare_at_price, currency, license_terms_version, published_at'
      )
      .eq('store_id', storeId)
      .order('created_at', { ascending: false }),
    supabase
      .from('product_media')
      .select('product_id, storage_path, sort_order')
      .eq('store_id', storeId)
      .eq('media_kind', 'preview')
      .order('sort_order', { ascending: true }),
    supabase
      .from('product_files')
      .select('id, product_id, file_name, mime_type, size_bytes, version, file_role, storage_path')
      .eq('store_id', storeId)
      .eq('status', 'ready')
      .order('version', { ascending: false }),
    supabase
      .from('bundle_items')
      .select('bundle_product_id, included_product_id')
      .eq('store_id', storeId),
  ]);

  if (error) throw new Error(error.message);

  const previewMap = new Map<string, string>();
  for (const m of mediaRows ?? []) {
    if (!previewMap.has(m.product_id as string)) {
      previewMap.set(m.product_id as string, m.storage_path as string);
    }
  }

  const bundleMap = new Map<string, string[]>();
  for (const b of bundleRows ?? []) {
    const bid = b.bundle_product_id as string;
    const list = bundleMap.get(bid) ?? [];
    list.push(b.included_product_id as string);
    bundleMap.set(bid, list);
  }

  const mainFileMap = new Map<string, AdminProductFile>();
  const psdFileMap = new Map<string, AdminProductFile>();
  for (const f of fileRows ?? []) {
    const fileItem: AdminProductFile = {
      id: f.id as string,
      product_id: f.product_id as string,
      file_name: f.file_name as string,
      mime_type: f.mime_type as string,
      size_bytes: Number(f.size_bytes),
      version: Number(f.version),
      file_role: ((f as { file_role?: string }).file_role === 'psd' ? 'psd' : 'main'),
      storage_path: f.storage_path as string,
    };
    if (fileItem.file_role === 'psd') {
      if (!psdFileMap.has(fileItem.product_id)) psdFileMap.set(fileItem.product_id, fileItem);
    } else if (!mainFileMap.has(fileItem.product_id)) {
      mainFileMap.set(fileItem.product_id, fileItem);
    }
  }

  return (data ?? []).map((p) => {
    const id = p.id as string;
    return {
      ...(p as AdminProduct),
      price: Number(p.price),
      price_usd: p.price_usd !== null && p.price_usd !== undefined ? Number(p.price_usd) : null,
      compare_at_price: p.compare_at_price !== null ? Number(p.compare_at_price) : null,
      preview_path: previewMap.get(id) ?? null,
      active_main_file: mainFileMap.get(id) ?? null,
      active_psd_file: psdFileMap.get(id) ?? null,
      bundle_product_ids: bundleMap.get(id) ?? [],
    };
  });
}

export async function createAdminProduct(input: z.infer<typeof createProductSchema>): Promise<AdminProduct> {
  const parsed = createProductSchema.parse(input);
  const { data, error } = await supabase
    .from('products')
    .insert({
      store_id: parsed.store_id,
      category_id: parsed.category_id ?? null,
      type: parsed.type,
      title: parsed.title,
      slug: parsed.slug,
      description: parsed.description,
      price: parsed.price,
      price_usd: parsed.price_usd && parsed.price_usd > 0 ? parsed.price_usd : null,
      compare_at_price:
        parsed.compare_at_price && parsed.compare_at_price > parsed.price ? parsed.compare_at_price : null,
      status: 'draft',
    })
    .select()
    .single();
  if (error) {
    if (error.message.includes('products_store_id_slug_key')) {
      throw new Error('Já existe uma arte com este slug nesta loja. Escolha outro slug (ex.: minha-arte-2).');
    }
    throw new Error(error.message);
  }
  return data as AdminProduct;
}

export async function updateAdminProduct(
  storeId: string,
  productId: string,
  input: {
    title: string;
    description: string;
    price: number;
    price_usd?: number | null;
    compare_at_price: number | null;
    category_id: string | null;
  }
): Promise<void> {
  const { error } = await supabase
    .from('products')
    .update({
      title: input.title.trim(),
      description: input.description.trim(),
      price: input.price,
      price_usd: input.price_usd && input.price_usd > 0 ? input.price_usd : null,
      compare_at_price:
        input.compare_at_price && input.compare_at_price > input.price ? input.compare_at_price : null,
      category_id: input.category_id || null,
    })
    .eq('id', productId)
    .eq('store_id', storeId);
  if (error) throw new Error(error.message);
}

export async function createAdminBundle(input: {
  store_id: string;
  title: string;
  slug: string;
  description: string;
  price: number;
  price_usd?: number | null;
  compare_at_price: number | null;
  includedProductIds: string[];
}): Promise<AdminProduct> {
  if (input.includedProductIds.length < 2) {
    throw new Error('Selecione pelo menos 2 artes digitais para montar um Pack promocional.');
  }

  const bundle = await createAdminProduct({
    store_id: input.store_id,
    type: 'bundle',
    title: input.title,
    slug: input.slug,
    description: input.description,
    price: input.price,
    price_usd: input.price_usd ?? null,
    compare_at_price: input.compare_at_price,
    category_id: null,
  });

  const { error: itemsErr } = await supabase.from('bundle_items').insert(
    input.includedProductIds.map((pid) => ({
      store_id: input.store_id,
      bundle_product_id: bundle.id,
      included_product_id: pid,
      quantity: 1,
    }))
  );

  if (itemsErr) {
    await supabase.from('products').delete().eq('id', bundle.id).eq('store_id', input.store_id);
    throw new Error(itemsErr.message);
  }

  return bundle;
}

export async function updateBundleIncludedProducts(
  storeId: string,
  bundleProductId: string,
  includedProductIds: string[]
): Promise<void> {
  if (includedProductIds.length < 2) {
    throw new Error('O Pack promocional deve conter pelo menos 2 artes digitais.');
  }

  const { error: delErr } = await supabase
    .from('bundle_items')
    .delete()
    .eq('store_id', storeId)
    .eq('bundle_product_id', bundleProductId);
  if (delErr) throw new Error(delErr.message);

  const { error: insErr } = await supabase.from('bundle_items').insert(
    includedProductIds.map((pid) => ({
      store_id: storeId,
      bundle_product_id: bundleProductId,
      included_product_id: pid,
      quantity: 1,
    }))
  );
  if (insErr) throw new Error(insErr.message);
}

export async function updateProductStatus(
  storeId: string,
  productId: string,
  status: 'draft' | 'published' | 'archived'
): Promise<void> {
  const payload: Record<string, unknown> = { status };
  if (status === 'published') {
    payload.published_at = new Date().toISOString();
  }
  const { error } = await supabase
    .from('products')
    .update(payload)
    .eq('id', productId)
    .eq('store_id', storeId);
  if (error) throw new Error(error.message);
}

export async function deleteAdminProduct(storeId: string, productId: string): Promise<'deleted' | 'archived'> {
  const { count: orderCount } = await supabase
    .from('order_items')
    .select('id', { count: 'exact', head: true })
    .eq('store_id', storeId)
    .eq('product_id', productId);

  if ((orderCount ?? 0) === 0) {
    const { data: filesToRemove } = await supabase
      .from('product_files')
      .select('storage_path')
      .eq('product_id', productId)
      .eq('store_id', storeId);

    const paths = (filesToRemove ?? []).map((f) => f.storage_path as string).filter(Boolean);
    if (paths.length > 0) {
      await supabase.storage.from('product-originals').remove(paths);
    }

    await supabase.from('product_media').delete().eq('product_id', productId).eq('store_id', storeId);
    await supabase.from('product_files').delete().eq('product_id', productId).eq('store_id', storeId);
  }

  const { error } = await supabase
    .from('products')
    .delete()
    .eq('id', productId)
    .eq('store_id', storeId);

  if (error) {
    // Se já houver pedidos históricos vinculados (ON DELETE RESTRICT), arquiva e libera o slug antigo
    const { data: current } = await supabase
      .from('products')
      .select('slug')
      .eq('id', productId)
      .eq('store_id', storeId)
      .maybeSingle();

    const archivedSlug = `${current?.slug ?? 'item'}-arq-${Date.now().toString(36)}`;
    await supabase
      .from('products')
      .update({ status: 'archived', slug: archivedSlug })
      .eq('id', productId)
      .eq('store_id', storeId);
    return 'archived';
  }
  return 'deleted';
}

export async function uploadProductOriginalFile(
  storeId: string,
  productId: string,
  file: File,
  options?: { fileRole?: 'main' | 'psd'; generatePreview?: boolean; watermark?: StoreWatermarkConfig }
): Promise<{ fileId: string; version: number; checksum: string; previewGenerated: boolean }> {
  const fileRole = options?.fileRole ?? 'main';
  const generatePreview = options?.generatePreview ?? fileRole === 'main';

  const realMime = await detectFileMagicMime(file);
  if (realMime === 'svg' || realMime === 'unknown') {
    throw new Error('Formato de arquivo inválido ou inseguro (verificação por magic bytes).');
  }

  if (fileRole === 'psd' && realMime !== 'image/vnd.adobe.photoshop') {
    throw new Error('O arquivo editável deve ser um .PSD válido (assinatura 8BPS).');
  }

  const checksum = await computeSha256Hex(file);
  const ext = file.name.split('.').pop()?.toLowerCase() || (fileRole === 'psd' ? 'psd' : 'bin');
  const internalName = `${fileRole}-${crypto.randomUUID()}.${ext}`;
  const storagePath = `${storeId}/${productId}/${internalName}`;

  const { error: uploadErr } = await supabase.storage
    .from('product-originals')
    .upload(storagePath, file, { contentType: realMime, upsert: false });
  if (uploadErr) throw new Error(uploadErr.message);

  // Busca versões existentes no produto e pedidos vinculados
  const [{ data: existingFiles }, { count: orderCount }] = await Promise.all([
    supabase
      .from('product_files')
      .select('id, version, file_role, storage_path, status')
      .eq('store_id', storeId)
      .eq('product_id', productId)
      .order('version', { ascending: false }),
    supabase
      .from('order_items')
      .select('id', { count: 'exact', head: true })
      .eq('store_id', storeId)
      .eq('product_id', productId),
  ]);

  const maxVersion = (existingFiles ?? []).reduce((acc, f) => Math.max(acc, Number(f.version)), 0);
  const nextVersion = maxVersion + 1;

  const { data: inserted, error: dbErr } = await supabase
    .from('product_files')
    .insert({
      store_id: storeId,
      product_id: productId,
      storage_path: storagePath,
      file_name: file.name,
      mime_type: realMime,
      size_bytes: file.size,
      checksum,
      version: nextVersion,
      file_role: fileRole,
      status: 'ready',
    })
    .select('id, version, checksum')
    .single();

  if (dbErr) {
    await supabase.storage.from('product-originals').remove([storagePath]);
    throw new Error(dbErr.message);
  }

  // Substitui arquivos anteriores do mesmo papel ('main' ou 'psd') sem acúmulo órfão
  const sameRoleOld = (existingFiles ?? []).filter(
    (f) => ((f as { file_role?: string }).file_role ?? 'main') === fileRole && f.status === 'ready'
  );
  if (sameRoleOld.length > 0) {
    if ((orderCount ?? 0) === 0) {
      const oldIds = sameRoleOld.map((f) => f.id as string);
      const oldPaths = sameRoleOld.map((f) => f.storage_path as string).filter(Boolean);
      await supabase.from('product_files').delete().in('id', oldIds).eq('store_id', storeId);
      if (oldPaths.length > 0) {
        await supabase.storage.from('product-originals').remove(oldPaths);
      }
    } else {
      const oldIds = sameRoleOld.map((f) => f.id as string);
      await supabase
        .from('product_files')
        .update({ status: 'archived' })
        .in('id', oldIds)
        .eq('store_id', storeId);
    }
  }

  let previewGenerated = false;
  if (generatePreview && isRenderableImageMime(realMime)) {
    const preview = await createWatermarkedPreviewPayload(file, options?.watermark);
    if (preview) {
      const { error: prevErr } = await supabase.functions.invoke('process-product-preview', {
        body: {
          storeId,
          productId,
          previewBytesBase64: preview.base64,
          mimeType: preview.mimeType,
        },
      });
      if (prevErr) {
        throw new Error(`Original salvo, mas falha ao gerar prévia: ${prevErr.message}`);
      }
      previewGenerated = true;
    }
  }

  return {
    fileId: inserted.id as string,
    version: Number(inserted.version),
    checksum: inserted.checksum as string,
    previewGenerated,
  };
}

export async function uploadCustomPreviewImage(
  storeId: string,
  productId: string,
  previewFile: File,
  watermark?: StoreWatermarkConfig
): Promise<void> {
  const realMime = await detectFileMagicMime(previewFile);
  if (!isRenderableImageMime(realMime)) {
    throw new Error('A imagem de vitrine deve ser PNG, JPG, WEBP, GIF ou BMP válido.');
  }
  const preview = await createWatermarkedPreviewPayload(previewFile, watermark);
  if (!preview) {
    throw new Error('Não foi possível processar a imagem de prévia.');
  }
  const { error } = await supabase.functions.invoke('process-product-preview', {
    body: {
      storeId,
      productId,
      previewBytesBase64: preview.base64,
      mimeType: preview.mimeType,
    },
  });
  if (error) throw new Error(error.message);
}

export async function removeProductFileByRole(
  storeId: string,
  productId: string,
  fileRole: 'main' | 'psd'
): Promise<void> {
  const [{ data: rows }, { count: orderCount }] = await Promise.all([
    supabase
      .from('product_files')
      .select('id, storage_path')
      .eq('store_id', storeId)
      .eq('product_id', productId)
      .eq('file_role', fileRole)
      .eq('status', 'ready'),
    supabase
      .from('order_items')
      .select('id', { count: 'exact', head: true })
      .eq('store_id', storeId)
      .eq('product_id', productId),
  ]);

  if (!rows || rows.length === 0) return;

  const ids = rows.map((r) => r.id as string);
  const paths = rows.map((r) => r.storage_path as string).filter(Boolean);

  if ((orderCount ?? 0) === 0) {
    await supabase.from('product_files').delete().in('id', ids).eq('store_id', storeId);
    if (paths.length > 0) {
      await supabase.storage.from('product-originals').remove(paths);
    }
  } else {
    await supabase
      .from('product_files')
      .update({ status: 'archived' })
      .in('id', ids)
      .eq('store_id', storeId);
  }
}

export async function uploadStoreAsset(
  storeId: string,
  kind: 'logo' | 'banner',
  file: File
): Promise<string> {
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('A imagem deve ter no máximo 5 MB.');
  }
  const realMime = await detectFileMagicMime(file);
  if (realMime !== 'image/png' && realMime !== 'image/jpeg' && realMime !== 'image/webp') {
    throw new Error('Envie uma imagem PNG, JPG ou WEBP válida (SVG é bloqueado por segurança).');
  }

  const ext = realMime === 'image/jpeg' ? 'jpg' : realMime === 'image/webp' ? 'webp' : 'png';
  const path = `${storeId}/${kind}-${Date.now()}.${ext}`;

  const { error: upErr } = await supabase.storage
    .from('store-assets')
    .upload(path, file, { contentType: realMime, upsert: true });

  if (upErr) throw new Error(upErr.message);

  const { data } = supabase.storage.from('store-assets').getPublicUrl(path);
  return data.publicUrl;
}

export async function createWatermarkedPreviewPayload(
  file: File,
  watermark?: StoreWatermarkConfig
): Promise<{ base64: string; mimeType: 'image/webp' | 'image/jpeg' | 'image/png' } | null> {
  if (typeof document === 'undefined') return null;
  let bitmap: ImageBitmap | null = null;
  try {
    let srcWidth = 0;
    let srcHeight = 0;
    let drawable: CanvasImageSource;

    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
      srcWidth = bitmap.width;
      srcHeight = bitmap.height;
      drawable = bitmap;
    } else {
      const imgUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = imgUrl;
      });
      URL.revokeObjectURL(imgUrl);
      srcWidth = img.naturalWidth || img.width;
      srcHeight = img.naturalHeight || img.height;
      drawable = img;
    }

    const maxDim = 960;
    const scale = Math.min(1, maxDim / Math.max(srcWidth, srcHeight));
    const width = Math.max(1, Math.round(srcWidth * scale));
    const height = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Fundo branco garante renderização limpa para PNG/WEBP/GIF com transparência
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(drawable, 0, 0, width, height);

    const wmEnabled = watermark?.enabled ?? true;
    const wmText = watermark?.text?.trim() || 'ATELIÊ DIGITAL • PRÉVIA';
    const wmLayout = watermark?.layout ?? 'grid';
    const wmColor = watermark?.color ?? 'light';
    const wmOpacity = Math.min(0.85, Math.max(0.1, watermark?.opacity ?? 0.42));

    if (wmEnabled && wmText) {
      const minSide = Math.min(width, height);
      const fgColor =
        wmColor === 'dark'
          ? `rgba(24, 20, 30, ${wmOpacity})`
          : `rgba(255, 255, 255, ${wmOpacity})`;
      const shadowColor =
        wmColor === 'dark'
          ? `rgba(255, 255, 255, ${Math.min(0.55, wmOpacity * 0.7)})`
          : `rgba(20, 16, 26, ${Math.min(0.5, wmOpacity * 0.65)})`;

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (wmLayout === 'bottom') {
        const barH = Math.max(32, Math.round(height * 0.085));
        const fontSize = Math.max(13, Math.round(barH * 0.46));
        ctx.fillStyle =
          wmColor === 'dark'
            ? `rgba(255, 255, 255, ${Math.min(0.82, wmOpacity + 0.2)})`
            : `rgba(20, 16, 26, ${Math.min(0.75, wmOpacity + 0.15)})`;
        ctx.fillRect(0, height - barH, width, barH);
        ctx.font = `bold ${fontSize}px Georgia, serif`;
        ctx.fillStyle = wmColor === 'dark' ? '#1c1721' : '#ffffff';
        ctx.fillText(wmText, width / 2, height - barH / 2);
      } else if (wmLayout === 'center') {
        const fontSize = Math.max(20, Math.round(minSide / 10));
        ctx.font = `bold ${fontSize}px Georgia, serif`;
        ctx.translate(width / 2, height / 2);
        ctx.rotate(-0.35);
        ctx.fillStyle = shadowColor;
        ctx.fillText(wmText, 2, 2);
        ctx.fillStyle = fgColor;
        ctx.fillText(wmText, 0, 0);
      } else {
        const fontSize = Math.max(14, Math.round(minSide / 16));
        ctx.font = `bold ${fontSize}px Georgia, serif`;
        ctx.translate(width / 2, height / 2);
        ctx.rotate(-0.42);
        const stepX = Math.max(190, fontSize * Math.max(10, wmText.length * 0.72));
        const stepY = Math.max(105, fontSize * 5.2);
        const span = Math.hypot(width, height);

        for (let y = -span; y <= span; y += stepY) {
          for (let x = -span; x <= span; x += stepX) {
            ctx.fillStyle = shadowColor;
            ctx.fillText(wmText, x + 1, y + 1);
            ctx.fillStyle = fgColor;
            ctx.fillText(wmText, x, y);
          }
        }
      }
      ctx.restore();
    }

    let dataUrl = canvas.toDataURL('image/webp', 0.86);
    let mimeType: 'image/webp' | 'image/jpeg' | 'image/png' = 'image/webp';
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      mimeType = 'image/jpeg';
    }
    const base64 = dataUrl.split(',')[1] ?? null;
    if (!base64) return null;
    return { base64, mimeType };
  } catch {
    return null;
  } finally {
    bitmap?.close();
  }
}

export async function fetchStoreThemeDraft(storeId: string): Promise<StoreThemeConfig> {
  const { data, error } = await supabase
    .from('store_themes')
    .select('draft_config')
    .eq('store_id', storeId)
    .single();
  if (error) throw new Error(error.message);
  return storeThemeConfigSchema.parse(data?.draft_config ?? {});
}

export async function saveStoreThemeDraft(storeId: string, config: StoreThemeConfig): Promise<void> {
  const parsed = storeThemeConfigSchema.parse(config);
  const { error } = await supabase
    .from('store_themes')
    .update({ draft_config: parsed })
    .eq('store_id', storeId);
  if (error) throw new Error(error.message);
}

export async function publishStoreTheme(storeId: string, config: StoreThemeConfig): Promise<void> {
  const parsed = storeThemeConfigSchema.parse(config);
  const { error } = await supabase
    .from('store_themes')
    .update({
      draft_config: parsed,
      published_config: parsed,
      published_at: new Date().toISOString(),
    })
    .eq('store_id', storeId);
  if (error) throw new Error(error.message);
}

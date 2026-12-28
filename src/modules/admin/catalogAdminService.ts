import { z } from 'zod';
import { supabase } from '@/lib/supabase';
import { storeThemeConfigSchema, type StoreThemeConfig } from '@/modules/storefront/themeSchema';
import { computeSha256Hex, detectFileMagicMime } from './fileValidation';

export interface AdminCategory {
  id: string;
  store_id: string;
  name: string;
  slug: string;
  description: string | null;
  sort_order: number;
  status: 'active' | 'archived';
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
  compare_at_price: number | null;
  currency: string;
  license_terms_version: string;
  published_at: string | null;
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
  const { data, error } = await supabase
    .from('products')
    .select(
      'id, store_id, category_id, type, title, slug, description, status, price, compare_at_price, currency, license_terms_version, published_at'
    )
    .eq('store_id', storeId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((p) => ({
    ...(p as AdminProduct),
    price: Number(p.price),
    compare_at_price: p.compare_at_price !== null ? Number(p.compare_at_price) : null,
  }));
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
  // Remove mídias e arquivos associados primeiro (se não houver pedidos vinculados)
  await supabase.from('product_media').delete().eq('product_id', productId).eq('store_id', storeId);
  await supabase.from('product_files').delete().eq('product_id', productId).eq('store_id', storeId);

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
  file: File
): Promise<{ fileId: string; version: number; checksum: string }> {
  const realMime = await detectFileMagicMime(file);
  if (realMime === 'svg' || realMime === 'unknown') {
    throw new Error('Formato de arquivo inválido ou inseguro (verificação por magic bytes).');
  }

  const checksum = await computeSha256Hex(file);
  const ext = file.name.split('.').pop()?.toLowerCase() || 'bin';
  const internalName = `${crypto.randomUUID()}.${ext}`;
  const storagePath = `${storeId}/${productId}/${internalName}`;

  const { error: uploadErr } = await supabase.storage
    .from('product-originals')
    .upload(storagePath, file, { contentType: realMime, upsert: false });
  if (uploadErr) throw new Error(uploadErr.message);

  // Busca versão atual para incrementar sem sobrescrever histórico
  const { data: existingFiles } = await supabase
    .from('product_files')
    .select('id, version')
    .eq('store_id', storeId)
    .eq('product_id', productId)
    .order('version', { ascending: false })
    .limit(1);

  const nextVersion = existingFiles && existingFiles.length > 0 ? Number(existingFiles[0].version) + 1 : 1;

  if (existingFiles && existingFiles.length > 0) {
    await supabase
      .from('product_files')
      .update({ status: 'archived' })
      .eq('store_id', storeId)
      .eq('product_id', productId)
      .eq('status', 'ready');
  }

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
      status: 'ready',
    })
    .select('id, version, checksum')
    .single();

  if (dbErr) throw new Error(dbErr.message);

  // Se for imagem, gera prévia reduzida com marca d'água e envia ao worker (service_role)
  if (realMime === 'image/png' || realMime === 'image/jpeg' || realMime === 'image/webp') {
    const previewBase64 = await createWatermarkedPreviewBase64(file);
    if (previewBase64) {
      const { error: prevErr } = await supabase.functions.invoke('process-product-preview', {
        body: {
          storeId,
          productId,
          previewBytesBase64: previewBase64,
          mimeType: 'image/png',
        },
      });
      if (prevErr) {
        throw new Error(`Original salvo, mas falha ao gerar prévia: ${prevErr.message}`);
      }
    }
  }

  return {
    fileId: inserted.id as string,
    version: Number(inserted.version),
    checksum: inserted.checksum as string,
  };
}

async function createWatermarkedPreviewBase64(file: File): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  try {
    const imgUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = imgUrl;
    });
    URL.revokeObjectURL(imgUrl);

    const maxDim = 800;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, width, height);
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.font = `bold ${Math.max(16, Math.round(width / 18))}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.translate(width / 2, height / 2);
    ctx.rotate(-0.35);
    ctx.fillText('ATELIÊ DIGITAL • PRÉVIA', 0, 0);
    ctx.restore();

    const dataUrl = canvas.toDataURL('image/png');
    return dataUrl.split(',')[1] ?? null;
  } catch {
    return null;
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

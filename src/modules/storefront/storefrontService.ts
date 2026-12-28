import { supabase } from '@/lib/supabase';
import { parseStoreThemeConfig, type StoreThemeConfig } from './themeSchema';

export interface PublicStore {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  default_currency: string;
}

export interface PublicStoreSettings {
  store_id: string;
  contact_email: string;
  whatsapp_number: string | null;
  social_links: Record<string, string>;
  policies: {
    terms?: string;
    privacy?: string;
    delivery?: string;
    refund?: string;
  };
}

export interface PublicCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
}

export interface PublicProductMedia {
  id: string;
  product_id: string;
  storage_path: string;
  media_kind: 'thumbnail' | 'preview' | 'gallery';
  sort_order: number;
}

export function getPublicPreviewUrl(storagePath: string): string {
  const { data } = supabase.storage.from('product-previews').getPublicUrl(storagePath);
  return data.publicUrl;
}

export interface PublicProduct {
  id: string;
  store_id: string;
  category_id: string | null;
  type: 'digital_art' | 'bundle';
  title: string;
  slug: string;
  description: string;
  price: number;
  compare_at_price: number | null;
  currency: string;
  license_terms_version: string;
  published_at: string | null;
  media?: PublicProductMedia[];
}

export interface PublicStoreBundle {
  store: PublicStore;
  theme: StoreThemeConfig;
  settings: PublicStoreSettings | null;
}

export async function fetchPublicStoreBySlug(slug: string): Promise<PublicStoreBundle | null> {
  const { data: store, error } = await supabase
    .from('stores')
    .select('id, slug, name, description, default_currency')
    .eq('slug', slug)
    .eq('status', 'active')
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!store) return null;

  const [{ data: themeRow }, { data: settingsRow }] = await Promise.all([
    supabase
      .from('public_storefront_themes')
      .select('published_config')
      .eq('store_id', store.id)
      .maybeSingle(),
    supabase
      .from('public_storefront_settings')
      .select('store_id, contact_email, whatsapp_number, social_links, policies')
      .eq('store_id', store.id)
      .maybeSingle(),
  ]);

  return {
    store: store as PublicStore,
    theme: parseStoreThemeConfig(themeRow?.published_config),
    settings: (settingsRow as PublicStoreSettings | null) ?? null,
  };
}

export async function fetchPublicCategories(storeId: string): Promise<PublicCategory[]> {
  const { data, error } = await supabase
    .from('categories')
    .select('id, name, slug, description')
    .eq('store_id', storeId)
    .eq('status', 'active')
    .order('sort_order', { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []) as PublicCategory[];
}

export async function fetchPublicProducts(
  storeId: string,
  filters?: { categoryId?: string; type?: 'digital_art' | 'bundle'; query?: string }
): Promise<PublicProduct[]> {
  let q = supabase
    .from('products')
    .select(
      'id, store_id, category_id, type, title, slug, description, price, compare_at_price, currency, license_terms_version, published_at'
    )
    .eq('store_id', storeId)
    .eq('status', 'published')
    .order('published_at', { ascending: false });

  if (filters?.categoryId) {
    q = q.eq('category_id', filters.categoryId);
  }
  if (filters?.type) {
    q = q.eq('type', filters.type);
  }
  if (filters?.query?.trim()) {
    q = q.ilike('title', `%${filters.query.trim()}%`);
  }

  const { data: products, error } = await q;
  if (error) throw new Error(error.message);
  const list = (products ?? []) as PublicProduct[];
  if (list.length === 0) return [];

  const { data: media } = await supabase
    .from('product_media')
    .select('id, product_id, storage_path, media_kind, sort_order')
    .in(
      'product_id',
      list.map((p) => p.id)
    )
    .eq('processing_status', 'ready')
    .order('sort_order', { ascending: true });

  const mediaByProduct = new Map<string, PublicProductMedia[]>();
  for (const m of (media ?? []) as PublicProductMedia[]) {
    const arr = mediaByProduct.get(m.product_id) ?? [];
    arr.push(m);
    mediaByProduct.set(m.product_id, arr);
  }

  return list.map((p) => ({
    ...p,
    price: Number(p.price),
    compare_at_price: p.compare_at_price !== null ? Number(p.compare_at_price) : null,
    media: mediaByProduct.get(p.id) ?? [],
  }));
}

export async function fetchPublicProductDetail(
  storeId: string,
  productSlug: string
): Promise<{ product: PublicProduct; includedItems: PublicProduct[] } | null> {
  const { data: product, error } = await supabase
    .from('products')
    .select(
      'id, store_id, category_id, type, title, slug, description, price, compare_at_price, currency, license_terms_version, published_at'
    )
    .eq('store_id', storeId)
    .eq('slug', productSlug)
    .eq('status', 'published')
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!product) return null;

  const { data: media } = await supabase
    .from('product_media')
    .select('id, product_id, storage_path, media_kind, sort_order')
    .eq('product_id', product.id)
    .eq('processing_status', 'ready')
    .order('sort_order', { ascending: true });

  let includedItems: PublicProduct[] = [];
  if (product.type === 'bundle') {
    const { data: bundleRows } = await supabase
      .from('bundle_items')
      .select('included_product_id')
      .eq('bundle_product_id', product.id)
      .eq('store_id', storeId);

    const ids = (bundleRows ?? []).map((r) => r.included_product_id as string);
    if (ids.length > 0) {
      const { data: inc } = await supabase
        .from('products')
        .select(
          'id, store_id, category_id, type, title, slug, description, price, compare_at_price, currency, license_terms_version, published_at'
        )
        .in('id', ids)
        .eq('status', 'published');
      includedItems = (inc ?? []) as PublicProduct[];
    }
  }

  return {
    product: {
      ...(product as PublicProduct),
      price: Number(product.price),
      compare_at_price: product.compare_at_price !== null ? Number(product.compare_at_price) : null,
      media: (media ?? []) as PublicProductMedia[],
    },
    includedItems,
  };
}

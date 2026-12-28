import { z } from 'zod';
import { supabase } from '@/lib/supabase';

export interface StoreRecord {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  status: 'draft' | 'active' | 'suspended' | 'archived';
  default_currency: string;
  locale: string;
  created_at: string;
}

export const createStoreSchema = z.object({
  name: z.string().trim().min(2, 'Informe ao menos 2 caracteres para o nome.').max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug deve conter apenas letras minúsculas, números e hífens.'),
  description: z.string().trim().max(500).optional(),
});

export type CreateStoreInput = z.infer<typeof createStoreSchema>;

export async function listOwnedStores(userId: string): Promise<StoreRecord[]> {
  const { data: memberships, error: memError } = await supabase
    .from('store_members')
    .select('store_id')
    .eq('user_id', userId)
    .eq('role', 'owner')
    .eq('status', 'active');

  if (memError) throw new Error(memError.message);
  const storeIds = (memberships ?? []).map((m) => m.store_id as string);
  if (storeIds.length === 0) return [];

  const { data: stores, error: storeError } = await supabase
    .from('stores')
    .select('id, slug, name, description, status, default_currency, locale, created_at')
    .in('id', storeIds)
    .order('created_at', { ascending: false });

  if (storeError) throw new Error(storeError.message);
  return (stores ?? []) as StoreRecord[];
}

export async function createStoreWithOwner(input: CreateStoreInput): Promise<StoreRecord> {
  const parsed = createStoreSchema.parse(input);

  // RPC SECURITY DEFINER garante criação atômica + vínculo como owner autenticado
  const { data, error } = await supabase.rpc('create_store_with_owner', {
    p_name: parsed.name,
    p_slug: parsed.slug,
    p_description: parsed.description ?? null,
  });

  if (error) throw new Error(error.message);
  return data as StoreRecord;
}

export async function updateStoreDetails(
  storeId: string,
  input: { name: string; description?: string | null }
): Promise<void> {
  const { error } = await supabase
    .from('stores')
    .update({
      name: input.name.trim(),
      description: input.description?.trim() || null,
    })
    .eq('id', storeId);

  if (error) throw new Error(error.message);
}

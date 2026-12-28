import { z } from 'zod';
import { supabase } from '@/lib/supabase';

export interface CommissionServiceRecord {
  id: string;
  store_id: string;
  title: string;
  description: string;
  pricing_mode: 'fixed' | 'quote';
  fixed_price: number | null;
  included_revisions: number;
  estimated_days: number;
  status: 'active' | 'archived';
}

export interface CommissionRequestRecord {
  id: string;
  store_id: string;
  customer_id: string;
  service_id: string;
  status: string;
  briefing_data: Record<string, unknown>;
  requested_due_date: string | null;
  accepted_quote_id: string | null;
  created_at: string;
}

export const createCommissionServiceSchema = z.object({
  store_id: z.string().uuid(),
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().max(2000).default(''),
  pricing_mode: z.enum(['fixed', 'quote']),
  fixed_price: z.number().min(0).nullable().optional(),
  included_revisions: z.number().int().min(0).default(1),
  estimated_days: z.number().int().min(1).default(7),
});

export async function listPublicCommissionServices(storeId: string): Promise<CommissionServiceRecord[]> {
  const { data, error } = await supabase
    .from('commission_services')
    .select('id, store_id, title, description, pricing_mode, fixed_price, included_revisions, estimated_days, status')
    .eq('store_id', storeId)
    .eq('status', 'active')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((s) => ({
    ...(s as CommissionServiceRecord),
    fixed_price: s.fixed_price !== null ? Number(s.fixed_price) : null,
  }));
}

export async function createAdminCommissionService(
  input: z.infer<typeof createCommissionServiceSchema>
): Promise<CommissionServiceRecord> {
  const parsed = createCommissionServiceSchema.parse(input);
  const { data, error } = await supabase
    .from('commission_services')
    .insert({
      store_id: parsed.store_id,
      title: parsed.title,
      description: parsed.description,
      pricing_mode: parsed.pricing_mode,
      fixed_price: parsed.pricing_mode === 'fixed' ? (parsed.fixed_price ?? 0) : null,
      included_revisions: parsed.included_revisions,
      estimated_days: parsed.estimated_days,
    })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as CommissionServiceRecord;
}

export async function listAdminCommissionRequests(storeId: string): Promise<CommissionRequestRecord[]> {
  const { data, error } = await supabase
    .from('commission_requests')
    .select('id, store_id, customer_id, service_id, status, briefing_data, requested_due_date, accepted_quote_id, created_at')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as CommissionRequestRecord[];
}

import { z } from 'zod';
import { supabase } from '@/lib/supabase';
import { detectFileMagicMime } from '@/modules/admin/fileValidation';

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
  briefing_data: {
    goal?: string;
    dimensions?: string;
    notes?: string;
    service_title?: string;
  };
  requested_due_date: string | null;
  accepted_quote_id: string | null;
  created_at: string;
  customer_name?: string;
  customer_email?: string;
  service_title?: string;
  service_pricing_mode?: 'fixed' | 'quote';
  service_fixed_price?: number | null;
  service_estimated_days?: number;
  service_included_revisions?: number;
}

export interface CommissionQuoteRecord {
  id: string;
  commission_request_id: string;
  version: number;
  status: string;
  price: number;
  delivery_days: number;
  included_revisions: number;
  valid_until: string;
  scope_snapshot?: { notes?: string };
  created_at: string;
}

export interface CommissionMessageRecord {
  id: string;
  sender_type: 'customer' | 'owner' | 'system';
  sender_name?: string | null;
  body: string;
  created_at: string;
}

export interface CommissionAttachmentRecord {
  id: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  signedUrl?: string | null;
}

export interface CommissionDeliverableRecord {
  id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  version: number;
  status: string;
  delivered_at: string;
}

export interface CommissionRevisionRecord {
  id: string;
  revision_number: number;
  request_description: string;
  status: string;
  created_at: string;
  resolved_at: string | null;
}

export const COMMISSION_STATUS_LABELS: Record<string, string> = {
  requested: 'Solicitada (aguardando orçamento)',
  quoted: 'Orçada',
  awaiting_acceptance: 'Orçamento enviado ao cliente',
  awaiting_payment: 'Aguardando pagamento',
  in_production: 'Em produção',
  review: 'Em revisão',
  revision_requested: 'Revisão solicitada pelo cliente',
  approved: 'Aprovada',
  delivered: 'Arte final entregue',
  completed: 'Concluída',
  rejected: 'Recusada',
  cancelled: 'Cancelada',
  expired: 'Expirada',
};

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

export async function archiveAdminCommissionService(storeId: string, serviceId: string): Promise<void> {
  const { error } = await supabase
    .from('commission_services')
    .update({ status: 'archived' })
    .eq('store_id', storeId)
    .eq('id', serviceId);
  if (error) throw new Error(error.message);
}

export async function listAdminCommissionRequests(storeId: string): Promise<CommissionRequestRecord[]> {
  const { data, error } = await supabase
    .from('commission_requests')
    .select(
      'id, store_id, customer_id, service_id, status, briefing_data, requested_due_date, accepted_quote_id, created_at, customers(name, email_normalized), commission_services(title, pricing_mode, fixed_price, estimated_days, included_revisions)'
    )
    .eq('store_id', storeId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => {
    const cust = row.customers as unknown as { name?: string; email_normalized?: string } | null;
    const srv = row.commission_services as unknown as {
      title?: string;
      pricing_mode?: 'fixed' | 'quote';
      fixed_price?: number | null;
      estimated_days?: number;
      included_revisions?: number;
    } | null;

    return {
      id: row.id as string,
      store_id: row.store_id as string,
      customer_id: row.customer_id as string,
      service_id: row.service_id as string,
      status: row.status as string,
      briefing_data: (row.briefing_data as CommissionRequestRecord['briefing_data']) ?? {},
      requested_due_date: row.requested_due_date as string | null,
      accepted_quote_id: row.accepted_quote_id as string | null,
      created_at: row.created_at as string,
      customer_name: cust?.name ?? 'Cliente',
      customer_email: cust?.email_normalized ?? '',
      service_title: srv?.title ?? (row.briefing_data as { service_title?: string })?.service_title ?? 'Serviço',
      service_pricing_mode: srv?.pricing_mode,
      service_fixed_price: srv?.fixed_price !== null && srv?.fixed_price !== undefined ? Number(srv.fixed_price) : null,
      service_estimated_days: srv?.estimated_days,
      service_included_revisions: srv?.included_revisions,
    };
  });
}

export async function fetchAdminCommissionDetail(storeId: string, requestId: string) {
  const [quotesRes, messagesRes, attRes, delivRes, revRes, orderItemRes] = await Promise.all([
    supabase
      .from('commission_quotes')
      .select('*')
      .eq('store_id', storeId)
      .eq('commission_request_id', requestId)
      .order('version', { ascending: false }),
    supabase
      .from('commission_messages')
      .select('id, sender_type, sender_name, body, created_at')
      .eq('store_id', storeId)
      .eq('commission_request_id', requestId)
      .order('created_at', { ascending: true }),
    supabase
      .from('commission_attachments')
      .select('id, storage_path, mime_type, size_bytes')
      .eq('store_id', storeId)
      .eq('commission_request_id', requestId),
    supabase
      .from('commission_deliverables')
      .select('id, file_name, mime_type, size_bytes, version, status, delivered_at')
      .eq('store_id', storeId)
      .eq('commission_request_id', requestId)
      .order('version', { ascending: false }),
    supabase
      .from('commission_revisions')
      .select('id, revision_number, request_description, status, created_at, resolved_at')
      .eq('store_id', storeId)
      .eq('commission_request_id', requestId)
      .order('revision_number', { ascending: true }),
    supabase
      .from('order_items')
      .select('order_id, orders(id, order_number, status, total, paid_amount, currency)')
      .eq('store_id', storeId)
      .eq('commission_request_id', requestId)
      .limit(1)
      .maybeSingle(),
  ]);

  if (quotesRes.error) throw new Error(quotesRes.error.message);
  if (messagesRes.error) throw new Error(messagesRes.error.message);

  const attachments: CommissionAttachmentRecord[] = [];
  for (const att of attRes.data ?? []) {
    const { data: signed } = await supabase.storage
      .from('commission-references')
      .createSignedUrl(att.storage_path as string, 300);
    attachments.push({
      id: att.id as string,
      storage_path: att.storage_path as string,
      mime_type: att.mime_type as string,
      size_bytes: Number(att.size_bytes),
      signedUrl: signed?.signedUrl ?? null,
    });
  }

  const linkedOrder = (orderItemRes.data?.orders as unknown as {
    id: string;
    order_number: string;
    status: string;
    total: number;
    paid_amount: number;
    currency: string;
  } | null) ?? null;

  return {
    quotes: ((quotesRes.data ?? []) as CommissionQuoteRecord[]).map((q) => ({
      ...q,
      price: Number(q.price),
    })),
    messages: (messagesRes.data ?? []) as CommissionMessageRecord[],
    attachments,
    deliverables: (delivRes.data ?? []) as CommissionDeliverableRecord[],
    revisions: (revRes.data ?? []) as CommissionRevisionRecord[],
    order: linkedOrder,
  };
}

export async function sendOwnerCommissionMessage(
  storeId: string,
  requestId: string,
  body: string,
  senderName = 'Artista / Loja'
): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  const { error } = await supabase.from('commission_messages').insert({
    store_id: storeId,
    commission_request_id: requestId,
    sender_type: 'owner',
    sender_id: userData.user?.id ?? null,
    sender_name: senderName,
    body: body.trim(),
  });
  if (error) throw new Error(error.message);
}

export async function sendOwnerCommissionQuote(input: {
  storeId: string;
  requestId: string;
  price: number;
  deliveryDays: number;
  includedRevisions: number;
  validDays: number;
  notes: string;
}): Promise<void> {
  const { error } = await supabase.rpc('owner_send_commission_quote', {
    p_store_id: input.storeId,
    p_request_id: input.requestId,
    p_price: input.price,
    p_delivery_days: input.deliveryDays,
    p_included_revisions: input.includedRevisions,
    p_valid_days: input.validDays,
    p_notes: input.notes,
  });
  if (error) throw new Error(error.message);
}

export async function updateOwnerCommissionStatus(
  storeId: string,
  requestId: string,
  toStatus: 'in_production' | 'review' | 'completed' | 'rejected' | 'cancelled',
  reason?: string
): Promise<void> {
  const { error } = await supabase.rpc('owner_update_commission_status', {
    p_store_id: storeId,
    p_request_id: requestId,
    p_to_status: toStatus,
    p_reason: reason ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function deliverOwnerCommissionFile(storeId: string, requestId: string, file: File): Promise<void> {
  const realMime = await detectFileMagicMime(file);
  if (realMime === 'svg' || realMime === 'unknown') {
    throw new Error('Formato de arquivo inválido ou inseguro. Envie PNG, JPG, WEBP, GIF, BMP, PSD, PDF ou ZIP.');
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || 'bin';
  const storagePath = `${storeId}/${requestId}/${crypto.randomUUID()}.${ext}`;

  const { error: upErr } = await supabase.storage
    .from('commission-deliverables')
    .upload(storagePath, file, { contentType: realMime, upsert: false });
  if (upErr) throw new Error(upErr.message);

  const { error: rpcErr } = await supabase.rpc('owner_deliver_commission_file', {
    p_store_id: storeId,
    p_request_id: requestId,
    p_storage_path: storagePath,
    p_file_name: file.name,
    p_mime_type: realMime,
    p_size_bytes: file.size,
  });

  if (rpcErr) {
    await supabase.storage.from('commission-deliverables').remove([storagePath]);
    throw new Error(rpcErr.message);
  }
}

// --- Portal do Cliente Convidado (commission-portal Edge Function) ---

async function invokePortal<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('commission-portal', { body });
  if (error) {
    let msg = error.message;
    if (typeof (error as { context?: { json?: () => Promise<{ error?: string }> } }).context?.json === 'function') {
      try {
        const parsed = await (error as { context: { json: () => Promise<{ error?: string }> } }).context.json();
        if (parsed?.error) msg = parsed.error;
      } catch {
        // fallback
      }
    }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(String(data.error));
  return data as T;
}

export async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result ?? '');
      resolve(res.split(',')[1] ?? '');
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de referência.'));
    reader.readAsDataURL(file);
  });
}

export async function createGuestCommissionRequest(input: {
  storeId: string;
  serviceId: string;
  customerName: string;
  customerEmail: string;
  goal: string;
  dimensions: string;
  notes?: string;
  requestedDueDate?: string;
  referenceFile?: File | null;
}): Promise<{ requestId: string; guestAccessToken: string }> {
  let refPayload: { fileName: string; base64: string } | null = null;
  if (input.referenceFile) {
    const realMime = await detectFileMagicMime(input.referenceFile);
    if (realMime !== 'image/png' && realMime !== 'image/jpeg' && realMime !== 'image/webp' && realMime !== 'application/pdf') {
      throw new Error('A referência deve ser PNG, JPG, WEBP ou PDF válido.');
    }
    if (input.referenceFile.size > 8 * 1024 * 1024) {
      throw new Error('O arquivo de referência deve ter no máximo 8 MB.');
    }
    refPayload = {
      fileName: input.referenceFile.name,
      base64: await fileToBase64(input.referenceFile),
    };
  }

  return invokePortal<{ requestId: string; guestAccessToken: string }>({
    action: 'create_request',
    storeId: input.storeId,
    serviceId: input.serviceId,
    customerName: input.customerName,
    customerEmail: input.customerEmail,
    briefingData: {
      goal: input.goal,
      dimensions: input.dimensions,
      notes: input.notes ?? '',
    },
    requestedDueDate: input.requestedDueDate || null,
    referenceFile: refPayload,
  });
}

export interface GuestCommissionPortalData {
  request: {
    id: string;
    store_id: string;
    status: string;
    briefing_data: { goal?: string; dimensions?: string; notes?: string; service_title?: string };
    requested_due_date: string | null;
    accepted_quote_id: string | null;
    created_at: string;
  };
  customer: { id: string; name: string; email_normalized: string } | null;
  service: { id: string; title: string; pricing_mode: string; included_revisions: number; estimated_days: number } | null;
  quotes: CommissionQuoteRecord[];
  messages: CommissionMessageRecord[];
  attachments: CommissionAttachmentRecord[];
  deliverables: CommissionDeliverableRecord[];
  grants: Array<{
    id: string;
    commission_deliverable_id: string;
    max_downloads: number;
    download_count: number;
    expires_at: string;
    revoked_at: string | null;
  }>;
  revisions: CommissionRevisionRecord[];
  order: {
    id: string;
    order_number: string;
    status: string;
    total: number;
    paid_amount: number;
    currency: string;
  } | null;
  payments: Array<{
    id: string;
    payment_connection_id: string;
    provider: string;
    status: string;
    amount: number;
    currency: string;
    pix_qr_code?: string | null;
    pix_qr_code_base64?: string | null;
    checkout_url?: string | null;
  }>;
  connections: Array<{
    id: string;
    provider: string;
    external_account_reference: string | null;
    details: Record<string, string>;
  }>;
}

export async function fetchGuestCommissionDetail(requestId: string, guestAccessToken?: string) {
  return invokePortal<GuestCommissionPortalData>({
    action: 'get_request',
    requestId,
    guestAccessToken,
  });
}

export async function sendGuestCommissionMessage(requestId: string, guestAccessToken: string | undefined, body: string) {
  return invokePortal<{ message: CommissionMessageRecord }>({
    action: 'send_message',
    requestId,
    guestAccessToken,
    body,
  });
}

export async function acceptGuestCommissionQuote(
  requestId: string,
  guestAccessToken: string | undefined,
  quoteId: string,
  paymentConnectionId?: string,
  redirectUrl?: string
) {
  return invokePortal<{ status: string; orderId: string }>({
    action: 'accept_quote',
    requestId,
    guestAccessToken,
    quoteId,
    paymentConnectionId,
    redirectUrl,
  });
}

export async function requestGuestCommissionRevision(
  requestId: string,
  guestAccessToken: string | undefined,
  description: string
) {
  return invokePortal<{ status: string; revisionNumber: number }>({
    action: 'request_revision',
    requestId,
    guestAccessToken,
    description,
  });
}

export async function approveGuestCommissionDelivery(requestId: string, guestAccessToken?: string) {
  return invokePortal<{ status: string }>({
    action: 'approve_delivery',
    requestId,
    guestAccessToken,
  });
}

export interface RecoveredCustomerActivity {
  email: string;
  orders: Array<{
    id: string;
    order_number: string;
    order_type: string;
    status: string;
    total: number;
    currency: string;
    created_at: string;
  }>;
  commissions: Array<{
    id: string;
    status: string;
    serviceTitle: string;
    created_at: string;
  }>;
}

export async function recoverAuthenticatedCustomerActivity(storeId: string): Promise<RecoveredCustomerActivity> {
  const { data, error } = await supabase.functions.invoke('recover-customer-access', {
    body: { storeId },
  });
  if (error || data?.error) {
    throw new Error(data?.error ?? error?.message ?? 'Erro ao carregar pedidos por e-mail.');
  }
  return data as RecoveredCustomerActivity;
}

// --- Histórico local de encomendas do navegador ---

export interface RecentCommissionEntry {
  requestId: string;
  serviceTitle: string;
  guestToken: string;
  createdAt: string;
}

export function loadRecentCommissions(storeId: string): RecentCommissionEntry[] {
  try {
    const raw = localStorage.getItem(`atelie_recent_commissions_${storeId}`);
    return raw ? (JSON.parse(raw) as RecentCommissionEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveRecentCommission(storeId: string, entry: RecentCommissionEntry): void {
  const current = loadRecentCommissions(storeId).filter((c) => c.requestId !== entry.requestId);
  localStorage.setItem(`atelie_recent_commissions_${storeId}`, JSON.stringify([entry, ...current].slice(0, 20)));
}

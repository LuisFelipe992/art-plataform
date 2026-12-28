-- Migration 0011: Explicit Table Privileges for Supabase Cloud Compatibility
-- Garante que anon e authenticated tenham os GRANTs de tabela necessários
-- enquanto RLS e políticas de coluna controlam o acesso efetivo.

GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- Leitura pública (filtrada por RLS para ativo/publicado)
GRANT SELECT ON
  public.stores,
  public.categories,
  public.products,
  public.product_media,
  public.bundle_items,
  public.commission_services,
  public.reviews
TO anon, authenticated;

-- Identidade e Tenancy
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT ON public.platform_admins TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.stores TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_members TO authenticated;
GRANT SELECT, UPDATE ON public.store_settings, public.store_themes TO authenticated;

-- Catálogo e Mídia
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.categories,
  public.products,
  public.product_media,
  public.bundle_items
TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.product_files TO authenticated;

-- Clientes, Pedidos e Pagamentos
GRANT SELECT ON
  public.customers,
  public.orders,
  public.order_items,
  public.payments,
  public.payment_events
TO authenticated;
REVOKE UPDATE ON public.customers FROM authenticated;
GRANT UPDATE (name, phone) ON public.customers TO authenticated;

GRANT SELECT, INSERT, UPDATE ON public.payment_connections TO authenticated;
REVOKE ALL ON public.payment_connection_secrets FROM anon, authenticated;

-- Encomendas
GRANT SELECT, INSERT, UPDATE, DELETE ON public.commission_services TO authenticated;
GRANT SELECT, UPDATE ON public.commission_requests, public.commission_revisions TO authenticated;
GRANT SELECT, INSERT ON
  public.commission_quotes,
  public.commission_attachments,
  public.commission_messages,
  public.commission_deliverables
TO authenticated;
GRANT SELECT ON public.commission_status_history TO authenticated;

-- Downloads
GRANT SELECT ON public.download_grants, public.download_logs TO authenticated;
GRANT UPDATE (revoked_at) ON public.download_grants TO authenticated;

-- Marketing, Avaliações e Analytics
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coupons TO authenticated;
GRANT SELECT ON public.coupon_redemptions, public.analytics_events, public.audit_logs TO authenticated;
GRANT INSERT ON public.reviews TO authenticated;
GRANT UPDATE (owner_reply, status) ON public.reviews TO authenticated;

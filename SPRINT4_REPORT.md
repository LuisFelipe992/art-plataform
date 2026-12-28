# Relatório da Sprint 4 — Pedidos, Checkout Convidado, Pagamentos e Downloads

**Versão:** 1.0.0  
**Data:** 28/12/2026  
**Status:** Concluída e validada localmente.

---

## 1. Entregáveis Implementados
- **Migrations `0006`–`0008`:**
  - [`0006_customers_and_orders.sql`](file:///c:/xampp/htdocs/art-plataform/supabase/migrations/0006_customers_and_orders.sql): `customers` (restrição `GRANT UPDATE (name, phone)`), `orders` (consolidação financeira, proteção contra regressão de `completed`), `order_items` (arco exclusivo, FKs compostas, imutabilidade pós-`draft`).
  - [`0007_payments_and_connections.sql`](file:///c:/xampp/htdocs/art-plataform/supabase/migrations/0007_payments_and_connections.sql): `payment_connections`, `payment_connection_secrets` (RLS sem políticas para `anon`/`authenticated`), `payments` (máquina de estados monotônica), `payment_events` (`locked_until`/`locked_by`).
  - [`0008_downloads.sql`](file:///c:/xampp/htdocs/art-plataform/supabase/migrations/0008_downloads.sql): `download_grants`, `download_logs`, RPC atômica `consume_download_grant()` e RPC transacional `process_payment_webhook_event()`.
- **Edge Functions:** [`create-digital-checkout`](file:///c:/xampp/htdocs/art-plataform/supabase/functions/create-digital-checkout/index.ts), [`payment-webhook`](file:///c:/xampp/htdocs/art-plataform/supabase/functions/payment-webhook/index.ts) e [`issue-download-url`](file:///c:/xampp/htdocs/art-plataform/supabase/functions/issue-download-url/index.ts).
- **Frontend & Adaptador:** [`paymentProvider.ts`](file:///c:/xampp/htdocs/art-plataform/src/modules/payments/paymentProvider.ts) (`PaymentProvider` + `SandboxPaymentProvider`), [`cartStore.ts`](file:///c:/xampp/htdocs/art-plataform/src/modules/cart/cartStore.ts), [`CheckoutPage.tsx`](file:///c:/xampp/htdocs/art-plataform/src/modules/checkout/CheckoutPage.tsx) e [`OrderStatusPage.tsx`](file:///c:/xampp/htdocs/art-plataform/src/modules/checkout/OrderStatusPage.tsx).

## 2. Evidências Reais dos Testes
- **`npm.cmd run typecheck` + `npm.cmd run build`:** Passou (`0` erros).
- **`npm.cmd test` (`vitest run`):** **9 passed (9)** (`4` arquivos).
- **`node --test tests/sprint1-rls-live.test.mjs tests/sprint2-catalog-rls-live.test.mjs tests/sprint3-storage-rls-live.test.mjs tests/sprint4-orders-payments-rls-live.test.mjs`:** **25 passed, 0 failed, 0 skipped** no Supabase local (incluindo webhook concorrente idempotente, eventos fora de ordem, segredos isolados, limite atômico de download e revogação imediata pós-reembolso).

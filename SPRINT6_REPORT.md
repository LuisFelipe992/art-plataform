# Relatório da Sprint 6 — Cupons, Avaliações Verificadas, Analytics e Notificações

**Versão:** 1.0.0  
**Data:** 28/12/2026  
**Status:** Concluída e validada localmente.

---

## 1. Entregáveis Implementados
- **Migration `0010` ([0010_coupons_reviews_analytics.sql](file:///c:/xampp/htdocs/art-plataform/supabase/migrations/0010_coupons_reviews_analytics.sql)):**
  - `coupons` e `coupon_redemptions` com RPC atômica `reserve_coupon_for_order()` (`SELECT ... FOR UPDATE`, expiração de 30 min e controle de concorrência).
  - `reviews` com `UNIQUE (order_item_id)` e política `reviews_insert_verified_buyer` exigindo pedido pago pertencente ao cliente autenticado.
  - `analytics_events` minimizado e isolado por `store_id`.
- **Adaptadores de Notificação:** [`notificationProviders.ts`](file:///c:/xampp/htdocs/art-plataform/src/modules/notifications/notificationProviders.ts) (`EmailProvider`, `WhatsAppProvider`, `SandboxEmailProvider`).

## 2. Evidências Reais dos Testes
- **`npm.cmd run typecheck` + `npm.cmd run build`:** Passou (`0` erros).
- **`npm.cmd test` (`vitest run`):** **9 passed (9)** (`4` arquivos).
- **`node --test tests/sprint1-rls-live.test.mjs ... tests/sprint6-coupons-reviews-rls-live.test.mjs`:** **34 passed, 0 failed, 0 skipped** no Supabase local (reserva concorrente de cupom, review verificada e isolamento de `analytics_events`).

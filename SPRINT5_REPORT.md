# Relatório da Sprint 5 — Encomendas Personalizadas

**Versão:** 1.0.0  
**Data:** 28/12/2026  
**Status:** Concluída e validada localmente.

---

## 1. Entregáveis Implementados
- **Migration `0009` ([0009_commissions.sql](file:///c:/xampp/htdocs/art-plataform/supabase/migrations/0009_commissions.sql)):**
  - Tabelas `commission_services`, `commission_requests`, `commission_quotes`, `commission_attachments`, `commission_messages`, `commission_revisions`, `commission_deliverables`, `commission_status_history`.
  - **FKs tardias:** `fk_accepted_quote` em `commission_requests`, `fk_order_item_commission` em `order_items` e `fk_grant_deliverable` em `download_grants` (com `(store_id, customer_id, ...)`).
  - **RPCs transacionais:** `accept_commission_quote()` (idempotente contra duplo clique, bloqueia orçamento expirado) e `transition_commission_production()` (exige sinal/pagamento mínimo antes de `in_production`).
- **Frontend:** [`commissionService.ts`](file:///c:/xampp/htdocs/art-plataform/src/modules/commissions/commissionService.ts), [`StoreCommissionsPage.tsx`](file:///c:/xampp/htdocs/art-plataform/src/modules/commissions/StoreCommissionsPage.tsx) (`/loja/:slug/encomendas`, separada do carrinho) e [`CommissionAdminTab.tsx`](file:///c:/xampp/htdocs/art-plataform/src/modules/commissions/CommissionAdminTab.tsx).

## 2. Evidências Reais dos Testes
- **`npm.cmd run typecheck` + `npm.cmd run build`:** Passou (`0` erros).
- **`npm.cmd test` (`vitest run`):** **9 passed (9)** (`4` arquivos).
- **`node --test tests/sprint1-rls-live.test.mjs ... tests/sprint5-commissions-rls-live.test.mjs`:** **30 passed, 0 failed, 0 skipped** no Supabase local (orçamento expirado rejeitado, duplo clique cria apenas 1 pedido, produção bloqueada antes do sinal e liberada com `partially_paid`, isolamento RLS entre lojas).

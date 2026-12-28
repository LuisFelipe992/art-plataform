# Plano Incremental de Migrations (Revisão Técnica 3)

**Versão:** 3.0.0  
**Data:** 28/12/2026  
**Regra:** Nenhuma migration deve ser executada em produção sem revisão humana e testes prévios em banco local/dev com 2 tenants (A e B).

---

## Ordem Topológica de Execução (Sem Referências Futuras)

| Ordem | Arquivo Sugerido | Escopo e Ordem Interna (Tabelas → Funções → Triggers → Views → Constraints) | Pré-requisitos / Validações |
|---|---|---|---|
| **01** | `0001_extensions_and_helpers.sql` | Extensões (`pgcrypto`), funções utilitárias `set_updated_at()` e `prevent_store_id_update()`. | Nenhuma tabela ainda. |
| **02** | `0002_identity_and_tenancy.sql` | 1. Tabelas: `profiles`, `platform_admins`, `stores`, `store_members`, `store_settings`, `store_themes`.<br>2. Funções helper: `is_platform_admin()`, `is_store_member()` (`STABLE SECURITY DEFINER`, `search_path = public, auth, pg_temp`, `REVOKE ALL FROM PUBLIC`).<br>3. Triggers: `prevent_last_owner_removal()` em `store_members`, `prevent_store_id_update()`.<br>4. Views públicas: `public_storefront_settings`, `public_storefront_themes` (`OWNER TO storefront_view_owner`, `security_invoker = false`, `GRANT SELECT` apenas para `anon, authenticated`). | `REVOKE SELECT` nas tabelas base `store_settings` e `store_themes` para `anon` e `authenticated`. |
| **03** | `0003_audit_and_jobs.sql` | Tabelas `audit_logs` (append-only) e `background_jobs` (`locked_until`, `locked_by`, `idempotency_key`). | RLS estrita; `audit_logs` sem `UPDATE`/`DELETE`. |
| **04** | `0004_catalog_and_bundles.sql` | 1. Tabelas: `categories`, `products`, `product_media`, `product_files`, `bundle_items`.<br>2. Constraints: `UNIQUE (store_id, id)` e FKs compostas `(store_id, ...)`.<br>3. Trigger: anti-ciclo e anti-bundle-em-bundle em `bundle_items`. | Índices `(store_id, status, published_at)` e `(store_id, slug)`. |
| **05** | `0005_customers_and_orders.sql` | 1. Tabelas: `customers`, `orders`, `order_items` (**coluna `commission_request_id` criada como `uuid NULL` ainda sem FK**).<br>2. Privilégios: `REVOKE UPDATE ON customers FROM authenticated; GRANT UPDATE (name, phone) ON customers TO authenticated`.<br>3. Constraints: `UNIQUE (store_id, customer_id, id)`, `UNIQUE (id, order_type)` + FK composta `(order_id, item_type)`, arco exclusivo em `order_items`, `paid_amount`/`refunded_amount`.<br>4. Trigger: imutabilidade de `order_items` quando `orders.status <> 'draft'`. | Sem dependência circular com `commission_requests`. |
| **06** | `0006_payments_and_connections.sql` | 1. Tabelas: `payment_connections`, `payment_connection_secrets`, `payments` (com `payment_connection_id`), `payment_events` (com `payment_connection_id`, `locked_until`, `locked_by`).<br>2. Constraints: FKs compostas `(store_id, payment_connection_id)`, `UNIQUE (payment_connection_id, provider_payment_id)`, `UNIQUE (payment_connection_id, provider_event_id)`.<br>3. Triggers: validação monotônica de transição de `payments.status` e proteção contra regressão de `orders.status = 'completed'`. | `payment_connection_secrets` com RLS ativa e zero políticas para `anon`/`authenticated`. |
| **07** | `0007_commissions.sql` | 1. Tabelas: `commission_services`, `commission_requests`, `commission_quotes`, `commission_attachments`, `commission_messages`, `commission_revisions`, `commission_deliverables` (com `customer_id`), `commission_status_history`.<br>2. **FKs tardias (`ALTER TABLE`):**<br>   - `commission_requests`: `ADD CONSTRAINT fk_accepted_quote FOREIGN KEY (id, accepted_quote_id) REFERENCES commission_quotes(commission_request_id, id)`.<br>   - `order_items`: `ADD CONSTRAINT fk_order_item_commission FOREIGN KEY (store_id, customer_id, commission_request_id) REFERENCES commission_requests(store_id, customer_id, id) ON DELETE RESTRICT`. | Garante integridade de mesmo cliente (`customer_id`) e mesmo tenant (`store_id`) sem ciclo. |
| **08** | `0008_downloads.sql` | 1. Tabelas: `download_grants`, `download_logs`.<br>2. Constraints: FKs compostas `(store_id, customer_id, order_item_id)` e `(store_id, customer_id, commission_deliverable_id)`, arco exclusivo.<br>3. RPC atômica: `consume_download_grant()`. | `download_grants` somente `SELECT` para `authenticated` (clientes). |
| **09** | `0009_coupons_reviews_analytics.sql` | 1. Tabelas: `coupons`, `coupon_redemptions`, `reviews`, `analytics_events`.<br>2. RPC atômica: reserva/consumo de cupom sob `FOR UPDATE`. | `UNIQUE (order_item_id)` em `reviews`. |
| **10** | `0010_storage_buckets_and_policies.sql` | Criação dos 5 buckets (`store-assets`, `product-previews`, `product-originals`, `commission-references`, `commission-deliverables`) e políticas RLS de `storage.objects`. | Buckets privados bloqueados para leitura direta; `product-previews` escrita exclusiva `service_role`. |
| **11** | `seed.sql` (Apenas Local/Dev) | Seed de 1 loja piloto + 2 tenants sintéticos (Loja A e Loja B) para suíte de testes de isolamento. | Nunca executar seed de teste em produção. |

---

## Regras de Governança de Migrations
1. Toda tabela criada já nasce com `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` na mesma migration.
2. Nenhuma migration contém segredos, chaves reais ou dados pessoais reais.
3. Alterações destrutivas (`DROP COLUMN`, `DROP TABLE`) exigem migration de transição e aprovação explícita.

# Changelog — Revisões Técnicas da Sprint 0

**Versão:** 3.0.0  
**Data:** 28/12/2026  
**Escopo:** Adequação integral às Revisões Técnicas 2 e 3 antes da liberação da Sprint 1 (sem criação de migrations ou código de produção).

---

## Alterações da Revisão Técnica 3

### 1. Pagamentos e Conexões ([ERD.md](file:///c:/xampp/htdocs/art-plataform/docs/ERD.md), [PAYMENTS_SPEC.md](file:///c:/xampp/htdocs/art-plataform/docs/PAYMENTS_SPEC.md))
- Adicionado `payment_connection_id` em `payments` e `payment_events` com FK composta `(store_id, payment_connection_id) REFERENCES payment_connections(store_id, id)`.
- Índices únicos ajustados para `(payment_connection_id, provider_payment_id)` em `payments` e `(payment_connection_id, provider_event_id)` em `payment_events`.
- Roteamento e verificação de assinatura de webhooks vinculados à `payment_connection_id` específica.

### 2. Migrations ([MIGRATION_PLAN.md](file:///c:/xampp/htdocs/art-plataform/docs/MIGRATION_PLAN.md))
- Resolvida a dependência entre `order_items` e `commission_requests`: `0005` cria `order_items.commission_request_id` sem FK, e `0007` adiciona a FK composta tardia `(store_id, customer_id, commission_request_id)` após `commission_requests` e `commission_quotes` existirem.
- Ordem interna de cada migration padronizada em: Tabelas → Funções → Triggers → Views → Constraints/FKs tardias.

### 3. Idempotência e Concorrência ([ERD.md](file:///c:/xampp/htdocs/art-plataform/docs/ERD.md), [PAYMENTS_SPEC.md](file:///c:/xampp/htdocs/art-plataform/docs/PAYMENTS_SPEC.md))
- Adicionados `locked_until`, `locked_by` e `processing_status = 'processing'` em `payment_events`.
- Formalizado claim/lock atômico via `UPDATE ... WHERE processing_status IN ('received','failed') AND (locked_until IS NULL OR locked_until < now()) RETURNING *`, impedindo processamento simultâneo ou reemissão de `download_grants`.

### 4. Integridade entre Clientes ([ERD.md](file:///c:/xampp/htdocs/art-plataform/docs/ERD.md))
- Adicionado `UNIQUE (store_id, customer_id, id)` em `orders`, `commission_requests`, `order_items` e `commission_deliverables`.
- `order_items` e `download_grants` usam FKs compostas com `(store_id, customer_id, ...)` garantindo mesmo cliente sob concorrência.
- `commission_requests.accepted_quote_id` protegido por FK composta `(id, accepted_quote_id) REFERENCES commission_quotes(commission_request_id, id)`.

### 5. RLS e Governança ([RLS_MATRIX.md](file:///c:/xampp/htdocs/art-plataform/docs/RLS_MATRIX.md))
- Definido proprietário (`storefront_view_owner`, `NOLOGIN`, não-superusuário) e privilégios explícitos (`REVOKE ALL FROM PUBLIC`, `GRANT SELECT ... TO anon, authenticated`) nas views públicas.
- `collaborator` sem acesso administrativo no MVP (políticas administrativas restritas a `ARRAY['owner']`).
- Adicionada proteção por trigger contra remoção, revogação ou rebaixamento do último `owner` ativo de uma loja.

### 6. Estados Financeiros ([ERD.md](file:///c:/xampp/htdocs/art-plataform/docs/ERD.md), [PAYMENTS_SPEC.md](file:///c:/xampp/htdocs/art-plataform/docs/PAYMENTS_SPEC.md))
- Formalizado comportamento de `unknown` (bloqueia `download_grants`, dispara conciliação `getPaymentStatus()`).
- Bloqueada regressão de `orders.status = 'completed'` por eventos atrasados (`completed` só transiciona para `partially_refunded` ou `refunded`).

### 7. Kits e Armazenamento ([STORAGE_AND_WORKERS_SPEC.md](file:///c:/xampp/htdocs/art-plataform/docs/STORAGE_AND_WORKERS_SPEC.md))
- Congelamento de `{ product_id, product_file_id, version, checksum }` em `bundle_items_snapshot`.
- Substituição de arquivos cria nova versão (`version + 1`) e arquiva a anterior sem sobrescrever o objeto no bucket.
- Documentados riscos de ZIP (zip bomb, path traversal `../`, executáveis internos) e bloqueio de ZIP em `commission-references`.

### 8. Testes ([TENANT_ISOLATION_TEST_PLAN.md](file:///c:/xampp/htdocs/art-plataform/docs/TENANT_ISOLATION_TEST_PLAN.md), [TEST_EXECUTION_REPORT.md](file:///c:/xampp/htdocs/art-plataform/docs/TEST_EXECUTION_REPORT.md))
- Expandido plano para **30 cenários (`T-01` a `T-30`)** e criadas as suítes executáveis `tests/sprint0-domain-contracts.test.mjs` (6/6 aprovados) e `tests/sprint0-rls-integration.test.mjs` (30 cenários prontos, `SKIPPED` até a Sprint 1).

---

## Resumo da Revisão Técnica 2 (Base Consolidada)
- Especificação completa de colunas/tipos/constraints no ERD, separação de `payment_connection_secrets`, restrição `GRANT UPDATE (name, phone)` em `customers`, `download_grants` imutável pelo cliente, magic bytes e `dead_letter` em `background_jobs`.

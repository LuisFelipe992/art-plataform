# Plano de Testes de Isolamento, Segurança e Concorrência (Revisão Técnica 3)

**Versão:** 3.0.0  
**Data:** 28/12/2026  
**Objetivo:** Validar no banco (RLS), Storage e Edge Functions que isolamento multi-tenant, menor privilégio, integridade de campos e concorrência resistem a ataques e falhas.

---

## 1. Massa de Dados Sintética (Seed de Teste)
- **Tenant A (`store_a`):** `owner_a`, `collab_a`, `customer_a`, `product_a_pub`, `product_a_draft`, `order_a`, `commission_a`.
- **Tenant B (`store_b`):** `owner_b`, `customer_b`, `product_b_pub`, `order_b`, `commission_b`.
- **Visitante (`anon`):** sem sessão autenticada.

---

## 2. Casos de Teste Obrigatórios

### 2.1 Isolamento Multi-Tenant e IDOR
- **T-01 (Catálogo):** `anon` vê apenas `product_a_pub` (nunca `product_a_draft`); `owner_b` não lê nem edita `product_a_*`.
- **T-02 (Pedidos e Clientes):** `owner_a` vê apenas `order_a`; `customer_a` não acessa `order_b` nem outro pedido de `store_a` de terceiro (mesmo com UUID válido).
- **T-03 (Guest Token):** Token de `order_a` rejeitado ao consultar `order_b`; resposta de checkout não revela existência de e-mail cadastrado.

### 2.2 Escalada de Privilégios
- **T-04 (`platform_admins`):** `owner_a` ou `customer_a` tentando `INSERT`/`UPDATE` em `platform_admins` → **Negado (RLS)**.
- **T-05 (`store_members`):** `collab_a` tentando alterar próprio `role` para `'owner'` ou inserir novo membro → **Negado**.
- **T-06 (`payment_connection_secrets`):** `owner_a`, `collab_a`, `customer_a` e `platform_admin` tentando `SELECT` em `payment_connection_secrets` → **Negado (0 linhas / erro permissão)**.
- **T-07 (Membro revogado):** `owner_a` com `status = 'revoked'` em `store_members` perde acesso imediato a pedidos e produtos de `store_a`.

### 2.3 Manipulação de Campos Sensíveis
- **T-08 (`customers`):** `customer_a` tentando `UPDATE` em `user_id`, `store_id`, `email_normalized` ou `marketing_consent_at` → **Negado (privilégio de coluna restrito a `name, phone`)**.
- **T-09 (`store_themes` / `store_settings`):** `anon` tentando `SELECT` direto na tabela base `store_themes` ou buscando `draft_config` → **Negado**; apenas `public_storefront_themes` (sem `draft_config`) acessível.
- **T-10 (`download_grants`):** `customer_a` tentando `UPDATE download_grants SET download_count = 0` ou `expires_at = ...` → **Negado**.
- **T-11 (`orders` / `order_items`):** Tentativa de alterar `store_id` via `UPDATE` ou modificar `order_items` com `orders.status <> 'draft'` → **Negado**.
- **T-12 (Checkout):** Payload com `price = 0.01` ou `status = 'paid'` enviado pelo browser é ignorado; backend recalcula pelo catálogo.

### 2.4 Concorrência e Idempotência
- **T-13 (Webhook Duplicado / Simultâneo):** Disparar 2 requisições paralelas com o mesmo `provider_event_id` → apenas 1 processa, `paid_amount` não duplica e `download_grants` não é duplicado.
- **T-14 (Webhook Fora de Ordem):** Receber evento `expired`/`pending` após `paid` → evento marcado como `ignored`, pedido permanece `paid`.
- **T-15 (Último `download_grant`):** `max_downloads = 1`, disparar 2 downloads simultâneos → exatamente 1 recebe Signed URL (`200`), o segundo recebe `403`.
- **T-16 (Cupom Concorrente):** Cupom com `max_redemptions = 1`, 2 checkouts simultâneos → exatamente 1 reserva o cupom, o outro falha na validação.
- **T-17 (Aceite Duplo de Orçamento):** 2 cliques simultâneos no aceite de `commission_quotes` → cria apenas 1 `orders` (`order_type = 'commission'`).

### 2.5 Acesso a Arquivos e Storage
- **T-18 (Buckets Privados):** `anon` e `customer_a` tentando acesso direto a `product-originals/{store_a}/...` ou `commission-deliverables/{store_a}/...` → **Negado**.
- **T-19 (Upload Malicioso):** Enviar arquivo `.svg` ou `.exe` renomeado para `.png` em `store-assets` / `commission-references` → **Rejeitado por validação de magic bytes**.
- **T-20 (Escrita em `product-previews`):** `owner_a` ou `customer_a` tentando upload direto em `product-previews` → **Negado (exclusivo `service_role`)**.
- **T-21 (Pós-Reembolso / Chargeback):** Após `refunded` ou `disputed`, `download_grants` tem `revoked_at` preenchido e nova tentativa de download retorna `403`.

### 2.6 Conexões de Pagamento, Governança, Estados e Kits (Revisão 3)
- **T-22 (Conexão de Pagamento Cross-Tenant):** Tentar inserir `payments` ou processar webhook na `store_a` referenciando `payment_connection_id` da `store_b` → **Rejeitado por FK composta `(store_id, payment_connection_id)`**.
- **T-23 (Claim Atômico de Webhook):** 2 workers concorrentes tentando dar claim no mesmo `payment_events` → apenas 1 obtém o lock (`processing`), o segundo recebe `0` linhas e não reemite grants.
- **T-24 (Integridade de Cliente e Orçamento):** Tentar vincular `order_items` de `customer_a` a `commission_requests` de outro cliente, `download_grants` a outro `customer_id`, ou `accepted_quote_id` de outra solicitação → **Rejeitado por FKs compostas**.
- **T-25 (Colaborador Bloqueado no MVP):** `collab_a` tentando ler/editar produtos ou pedidos administrativos de `store_a` → **Negado no MVP (acesso exclusivo `owner`)**.
- **T-26 (Último Owner, Transferência e Revogação):** Tentar remover ou rebaixar o único `owner` ativo de `store_a` → **Negado por trigger**; após adicionar segundo `owner`, rebaixar/revogar o primeiro é **Permitido** e revoga acesso imediatamente.
- **T-27 (Estado `unknown`):** Pagamento em `unknown` → não cria nem libera `download_grants`; conciliação posterior para `paid` libera normalmente.
- **T-28 (Não-Regressão de `completed`):** Pedido `completed` recebendo webhook atrasado `expired` ou `pending` → evento marcado `ignored`, pedido permanece `completed`.
- **T-29 (Snapshot Imutável de Kits):** Comprar kit com `product_file` `v1`, substituir arquivo por `v2` (`v1` vai para `archived`) → pedido anterior continua referenciando `v1` e seu `checksum` original.
- **T-30 (Riscos de ZIP e Anexos):** Upload de ZIP em `commission-references` ou ZIP com `../` / `.exe` interno → **Rejeitado**.

---

## 3. Suítes Executáveis e Critérios Objetivos de Aprovação
- **Suíte de Contratos/Domínio (sem DB):** `tests/sprint0-domain-contracts.test.mjs` (`node --test`).
- **Suíte de Integração RLS/DB (requer Supabase local + migrations na Sprint 1):** `tests/sprint0-rls-integration.test.mjs` (`node --test`).

1. **100% de aprovação** nos testes `T-01` a `T-30` em ambiente local/dev antes de avançar para funcionalidades comerciais da Sprint 1+.
2. **Verificação automática de catálogo PostgreSQL:** query em `pg_tables` (`schemaname = 'public'`) confirmando `rowsecurity = true` em **100% das tabelas** criadas.
3. **Zero políticas `USING (true)`** em tabelas com dados comerciais ou PII.

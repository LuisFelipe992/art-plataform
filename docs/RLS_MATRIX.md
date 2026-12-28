# Matriz RLS e Controle de Acesso (Revisão Técnica 3)

**Versão:** 3.0.0  
**Data:** 28/12/2026  
**Princípio:** Negar por padrão (`ENABLE ROW LEVEL SECURITY` em 100% das tabelas expostas pela API).

---

## 1. Papéis (Actors)

| Papel | Descrição |
|---|---|
| **Anon (Visitante)** | Usuário não autenticado navegando na loja pública ou acessando pedido convidado via Edge Function com token válido. |
| **Customer (Cliente)** | Usuário autenticado (`auth.uid()`) com registro em `customers` vinculado ao seu `user_id` verificado. |
| **Collaborator** | Membro em `store_members` com `role = 'collaborator'`. **No MVP, não recebe acesso administrativo via RLS** (reservado para fase pós-MVP; todas as políticas administrativas exigem `role = 'owner'`). |
| **Owner (Proprietário)** | Membro ativo em `store_members` com `role = 'owner'` para o `store_id` em questão. |
| **Platform Admin** | Usuário listado em `platform_admins` com `status = 'active'`. |
| **Service Role** | Backend / Edge Functions / Workers (bypassa RLS; **proibido** no frontend). |

---

## 2. Hardening de Helpers SQL e Views Públicas

### 2.1 Funções Helper
Definidas com `STABLE SECURITY DEFINER`, `SET search_path = public, auth, pg_temp`, `REVOKE ALL ON FUNCTION ... FROM PUBLIC` e `GRANT EXECUTE ... TO authenticated`:
- `is_platform_admin()` → `EXISTS (SELECT 1 FROM public.platform_admins WHERE user_id = auth.uid() AND status = 'active')`
- `is_store_member(p_store_id uuid, p_roles text[] DEFAULT ARRAY['owner'])` → `EXISTS (SELECT 1 FROM public.store_members WHERE store_id = p_store_id AND user_id = auth.uid() AND status = 'active' AND role = ANY(p_roles))` *(no MVP, políticas administrativas passam explicitamente `ARRAY['owner']`)*
- `is_customer_of_order(p_order_id uuid)` → verifica posse do pedido via `customers.user_id = auth.uid()`.

### 2.2 Segurança, Proprietário e Privilégios das Views Públicas (`public_storefront_*`)
- `anon` e `authenticated` (clientes) **não** recebem `SELECT` nas tabelas base `store_settings` e `store_themes`.
- Views `public_storefront_settings` e `public_storefront_themes`:
  - **Proprietário (`OWNER TO`):** role dedicada de leitura controlada (ex.: `storefront_view_owner`, `NOLOGIN`, sem privilégio de escrita e sem ser superusuário).
  - **Modo de execução:** `WITH (security_invoker = false)` para ler as tabelas base sem expor RLS ao visitante, aplicando filtro estrito `WHERE s.status = 'active'`.
  - **Colunas:** `public_storefront_themes` expõe **apenas** `store_id`, `published_config`, `published_at` (nunca `draft_config`); `public_storefront_settings` expõe **apenas** `store_id`, `contact_email`, `social_links`, `policies` e `whatsapp_number` público.
  - **Privilégios:** `REVOKE ALL ON public_storefront_* FROM PUBLIC; GRANT SELECT ON public_storefront_* TO anon, authenticated;`.

### 2.3 Governança de `store_members` (Último `owner` e Transferência)
- **Proteção do último `owner` ativo:** Trigger `BEFORE UPDATE OR DELETE ON store_members` impede remover, revogar (`status <> 'active'`) ou rebaixar (`role <> 'owner'`) o último `owner` ativo de uma loja.
- **Transferência de propriedade:** Ocorre promovendo/inserindo o novo `owner` ativo primeiro e só depois revogando/rebaixando o anterior (auditado em `audit_logs`).

### 2.3 Restrição de Campos Sensíveis e Imutabilidade
- **`customers`:** `UPDATE` na tabela é revogado para `authenticated`. Concedido apenas `GRANT UPDATE (name, phone) ON customers TO authenticated` com RLS `USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())`. Campos `store_id`, `user_id`, `email_normalized` e `marketing_consent_*` **não** podem ser alterados diretamente pelo cliente.
- **`download_grants`:** Clientes (`authenticated`) têm **apenas `SELECT`** dos próprios grants. `INSERT`, `UPDATE` e `DELETE` são estritamente negados ao cliente; incremento de `download_count` ocorre exclusivamente via RPC/Edge Function com `service_role`.
- **`payment_connection_secrets`:** RLS ativada com **zero políticas** para `anon` e `authenticated`. Nem `owner` nem `platform_admin` leem referências do Vault via PostgREST — apenas `service_role` em Edge Functions.
- **`store_id`:** Imutável após `INSERT` em todas as tabelas (trigger de proteção + `WITH CHECK` em `UPDATE`).

---

## 3. Matriz de Permissões por Tabela

| Tabela | Anon | Customer | Owner / Collaborator | Platform Admin | Service Role |
|---|---|---|---|---|---|
| **`stores`** | `SELECT` (`status='active'`) | `SELECT` (`status='active'`) | `SELECT`, `UPDATE` (só `owner`, não muda `status` global) | `SELECT`, `INSERT`, `UPDATE` | Full |
| **`store_members`** | Negado | Negado | `SELECT` própria loja; `CRUD` apenas `owner` (sem auto-promoção a `platform_admin`) | `SELECT`, `INSERT` (bootstrap) | Full |
| **`store_settings`** | **Negado** (usa view pública) | **Negado** (usa view pública) | `SELECT`, `UPDATE` (apenas `owner`) | `SELECT` | Full |
| **`store_themes`** | **Negado** (usa view pública) | **Negado** (usa view pública) | `SELECT`, `UPDATE` `draft_config` e publicar | `SELECT` | Full |
| **`payment_connections`** | Negado | Negado | `SELECT` metadados; `INSERT`/`UPDATE` apenas `owner` | `SELECT` metadados | Full |
| **`payment_connection_secrets`** | **Negado** | **Negado** | **Negado** | **Negado** | Full (Vault) |
| **`categories`** | `SELECT` (`status='active'`) | `SELECT` (`status='active'`) | `CRUD` própria loja | `SELECT` | Full |
| **`products`** | `SELECT` (`status='published'` e loja ativa) | `SELECT` (`status='published'`) | `CRUD` própria loja | `SELECT` | Full |
| **`product_media`** | `SELECT` (produto `published`) | `SELECT` (produto `published`) | `CRUD` própria loja | `SELECT` | Full |
| **`product_files`** | **Negado** | **Negado** | `SELECT`, `INSERT` (via backend) própria loja | Negado | Full |
| **`bundle_items`** | `SELECT` (bundle `published`) | `SELECT` (bundle `published`) | `CRUD` própria loja | `SELECT` | Full |
| **`customers`** | Negado | `SELECT`; `UPDATE` **apenas `(name, phone)`** (`user_id = auth.uid()`) | `SELECT` clientes própria loja | Negado | Full |
| **`orders`** | Negado | `SELECT` próprios pedidos | `SELECT` própria loja | Negado | Full |
| **`order_items`** | Negado | `SELECT` itens dos próprios pedidos | `SELECT` própria loja | Negado | Full |
| **`payments`** | Negado | `SELECT` próprios pedidos | `SELECT` própria loja | Negado | Full |
| **`payment_events`** | Negado | Negado | `SELECT` resumo redigido (`owner`) | Negado | Full |
| **`commission_services`** | `SELECT` (`status='active'`) | `SELECT` (`status='active'`) | `CRUD` própria loja | `SELECT` | Full |
| **`commission_requests`** | Negado | `SELECT`, `INSERT` (próprio `customer_id`) | `SELECT`, `UPDATE` própria loja | Negado | Full |
| **`commission_quotes`** | Negado | `SELECT` próprias solicitações | `SELECT`, `INSERT` própria loja | Negado | Full |
| **`commission_attachments`** | Negado | `SELECT`, `INSERT` próprias solicitações | `SELECT` própria loja | Negado | Full |
| **`commission_messages`** | Negado | `SELECT`, `INSERT` próprias solicitações | `SELECT`, `INSERT` própria loja | Negado | Full |
| **`commission_revisions`** | Negado | `SELECT`, `INSERT` próprias solicitações | `SELECT`, `UPDATE` própria loja | Negado | Full |
| **`commission_deliverables`** | Negado | `SELECT` metadados próprias encomendas | `SELECT`, `INSERT` própria loja | Negado | Full |
| **`commission_status_history`** | Negado | `SELECT` próprias solicitações | `SELECT` própria loja | Negado | Full (append-only) |
| **`download_grants`** | Negado | **`SELECT` apenas** (próprios grants) | `SELECT`, `UPDATE (revoked_at)` (`owner`) | Negado | Full |
| **`download_logs`** | Negado | Negado | `SELECT` própria loja | Negado | Full |
| **`coupons`** | Negado | Negado | `CRUD` própria loja | Negado | Full |
| **`coupon_redemptions`** | Negado | `SELECT` próprios usos | `SELECT` própria loja | Negado | Full |
| **`reviews`** | `SELECT` (`status='published'`) | `SELECT` publicadas; `INSERT` se elegível | `SELECT`, `UPDATE (owner_reply, status)` | Negado | Full |
| **`analytics_events`** | Negado | Negado | `SELECT` própria loja | Negado | Full |
| **`audit_logs`** | Negado | Negado | `SELECT` própria loja (`owner`) | `SELECT` globais | Full (append-only) |
| **`background_jobs`** | Negado | Negado | `SELECT` status de mídia própria loja (opcional/restrito) | `SELECT` | Full |

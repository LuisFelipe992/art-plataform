# ERD — Modelo Entidade-Relacionamento (Revisão Técnica 3)

**Versão:** 3.0.0  
**Data:** 28/12/2026  
**Banco:** PostgreSQL (Supabase)  
**Status:** Revisão 3 Sprint 0 — Não executar como migration sem aprovação humana.

---

## 1. Diagrama Entidade-Relacionamento (Sem Ciclos)

```mermaid
erDiagram
    stores ||--o{ store_members : has
    stores ||--|| store_settings : has
    stores ||--|| store_themes : has
    stores ||--o{ payment_connections : configures
    stores ||--o{ categories : organizes
    stores ||--o{ products : sells
    stores ||--o{ customers : owns
    stores ||--o{ orders : receives
    stores ||--o{ commission_services : offers
    stores ||--o{ commission_requests : receives
    stores ||--o{ coupons : defines
    stores ||--o{ analytics_events : tracks
    stores ||--o{ audit_logs : logs
    stores ||--o{ background_jobs : queues

    profiles ||--o{ store_members : belongs_to
    profiles ||--o{ customers : links_to
    profiles ||--o| platform_admins : is_admin

    payment_connections ||--|| payment_connection_secrets : Vault_refs
    payment_connections ||--o{ payments : processes
    payment_connections ||--o{ payment_events : receives

    categories ||--o{ products : classifies
    products ||--o{ product_media : displays
    products ||--o{ product_files : delivers
    products ||--o{ bundle_items : bundle_parent
    products ||--o{ bundle_items : included_item

    customers ||--o{ orders : places
    customers ||--o{ commission_requests : submits
    customers ||--o{ download_grants : owns
    customers ||--o{ reviews : writes
    customers ||--o{ coupon_redemptions : redeems

    orders ||--o{ order_items : contains
    orders ||--o{ payments : settled_by
    orders ||--o{ coupon_redemptions : applies

    payments ||--o{ payment_events : receives

    products ||--o{ order_items : referenced_in
    commission_requests ||--o| order_items : linked_via_item
    order_items ||--o{ download_grants : authorizes
    order_items ||--o| reviews : reviewed_by

    commission_services ||--o{ commission_requests : instantiates
    commission_requests ||--o{ commission_quotes : quoted_by
    commission_requests ||--o{ commission_attachments : has_refs
    commission_requests ||--o{ commission_messages : has_chat
    commission_requests ||--o{ commission_revisions : has_revisions
    commission_requests ||--o{ commission_deliverables : delivers
    commission_requests ||--o{ commission_status_history : audits
    commission_deliverables ||--o{ download_grants : authorizes

    coupons ||--o{ coupon_redemptions : tracks
    download_grants ||--o{ download_logs : records
```

> **Resolução do Relacionamento Circular:** `commission_requests.order_id` foi **removido**. O vínculo canônico entre `commission_requests` e `orders` passa exclusivamente por `order_items(commission_request_id)` com índice único parcial `UNIQUE (commission_request_id) WHERE commission_request_id IS NOT NULL`, garantindo relação 1:1 sem dependência circular.

---

## 2. Regras Transversais de Integridade

1. **FKs Compostas Cross-Tenant e Cross-Customer:**
   - Toda tabela-pai tenant-scoped possui `UNIQUE (store_id, id)` e tabelas-filhas referenciam `(store_id, <parent_id>)` com `ON DELETE RESTRICT`.
   - Para garantir **mesmo cliente** sob concorrência: `orders`, `commission_requests`, `order_items` e `commission_deliverables` expõem `UNIQUE (store_id, customer_id, id)`. Assim:
     - `order_items` referencia `(store_id, customer_id, order_id)` em `orders` e `(store_id, customer_id, commission_request_id)` em `commission_requests`.
     - `download_grants` referencia `(store_id, customer_id, order_item_id)` em `order_items` e `(store_id, customer_id, commission_deliverable_id)` em `commission_deliverables`.
   - Para garantir que `accepted_quote_id` pertença à própria solicitação: `commission_quotes` expõe `UNIQUE (commission_request_id, id)` e `commission_requests` referencia `FOREIGN KEY (id, accepted_quote_id) REFERENCES commission_quotes(commission_request_id, id)` (adicionada após criação de `commission_quotes`).
2. **Imutabilidade de `store_id`:** Trigger ou revogação de `UPDATE` impede alteração de `store_id` após `INSERT` em qualquer tabela.
3. **Timestamps e Moeda:** Todas as datas em `timestamptz` (default `now()`); valores monetários em `numeric(12,2)` (nunca `float`); moeda explícita (`char(3)`, default `'BRL'`).

---

## 3. Especificação Completa de Tabelas, Colunas, Tipos e Constraints

### 3.1 Identidade, Plataforma e Tenancy

#### `profiles`
| Coluna | Tipo | Nulabilidade | Default / Constraints |
|---|---|---|---|
| `user_id` | `uuid` | `NOT NULL` | `PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE` |
| `display_name` | `text` | `NOT NULL` | `CHECK (char_length(trim(display_name)) BETWEEN 1 AND 120)` |
| `avatar_path` | `text` | `NULL` | — |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` |
| `updated_at` | `timestamptz` | `NOT NULL` | `now()` |

#### `platform_admins`
| Coluna | Tipo | Nulabilidade | Default / Constraints |
|---|---|---|---|
| `user_id` | `uuid` | `NOT NULL` | `PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT` |
| `status` | `text` | `NOT NULL` | `'active' CHECK (status IN ('active', 'suspended'))` |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` |
| `updated_at` | `timestamptz` | `NOT NULL` | `now()` |

#### `stores`
| Coluna | Tipo | Nulabilidade | Default / Constraints |
|---|---|---|---|
| `id` | `uuid` | `NOT NULL` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `slug` | `text` | `NOT NULL` | `UNIQUE`, `CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$')` |
| `name` | `text` | `NOT NULL` | `CHECK (char_length(trim(name)) BETWEEN 2 AND 120)` |
| `description` | `text` | `NULL` | — |
| `status` | `text` | `NOT NULL` | `'draft' CHECK (status IN ('draft', 'active', 'suspended', 'archived'))` |
| `default_currency` | `char(3)` | `NOT NULL` | `'BRL'` |
| `locale` | `text` | `NOT NULL` | `'pt-BR'` |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` |
| `updated_at` | `timestamptz` | `NOT NULL` | `now()` |

#### `store_members`
| Coluna | Tipo | Nulabilidade | Default / Constraints |
|---|---|---|---|
| `id` | `uuid` | `NOT NULL` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `store_id` | `uuid` | `NOT NULL` | `REFERENCES stores(id) ON DELETE RESTRICT` |
| `user_id` | `uuid` | `NOT NULL` | `REFERENCES auth.users(id) ON DELETE RESTRICT` |
| `role` | `text` | `NOT NULL` | `CHECK (role IN ('owner', 'collaborator'))` |
| `status` | `text` | `NOT NULL` | `'active' CHECK (status IN ('invited', 'active', 'revoked'))` |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` |
| `updated_at` | `timestamptz` | `NOT NULL` | `now()` |
- Constraints: `UNIQUE (store_id, user_id)`.

#### `store_settings`
| Coluna | Tipo | Nulabilidade | Default / Constraints |
|---|---|---|---|
| `store_id` | `uuid` | `NOT NULL` | `PRIMARY KEY REFERENCES stores(id) ON DELETE RESTRICT` |
| `contact_email` | `text` | `NOT NULL` | — |
| `whatsapp_number` | `text` | `NULL` | — |
| `social_links` | `jsonb` | `NOT NULL` | `'{}'::jsonb` |
| `policies` | `jsonb` | `NOT NULL` | `'{}'::jsonb` (termos, privacidade, entrega, reembolso) |
| `default_download_limit` | `integer` | `NOT NULL` | `5 CHECK (default_download_limit BETWEEN 1 AND 50)` |
| `default_download_ttl_days` | `integer` | `NOT NULL` | `30 CHECK (default_download_ttl_days BETWEEN 1 AND 365)` |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` |
| `updated_at` | `timestamptz` | `NOT NULL` | `now()` |

#### `store_themes`
| Coluna | Tipo | Nulabilidade | Default / Constraints |
|---|---|---|---|
| `id` | `uuid` | `NOT NULL` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `store_id` | `uuid` | `NOT NULL` | `UNIQUE REFERENCES stores(id) ON DELETE RESTRICT` |
| `draft_config` | `jsonb` | `NOT NULL` | `'{}'::jsonb` |
| `published_config` | `jsonb` | `NOT NULL` | `'{}'::jsonb` |
| `published_at` | `timestamptz` | `NULL` | — |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` |
| `updated_at` | `timestamptz` | `NOT NULL` | `now()` |

#### `payment_connections` (Metadados seguros)
| Coluna | Tipo | Nulabilidade | Default / Constraints |
|---|---|---|---|
| `id` | `uuid` | `NOT NULL` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `store_id` | `uuid` | `NOT NULL` | `REFERENCES stores(id) ON DELETE RESTRICT` |
| `provider` | `text` | `NOT NULL` | `CHECK (provider IN ('asaas', 'mercado_pago', 'efi'))` |
| `status` | `text` | `NOT NULL` | `'pending' CHECK (status IN ('pending', 'active', 'disabled', 'revoked'))` |
| `external_account_reference` | `text` | `NULL` | — |
| `capabilities` | `jsonb` | `NOT NULL` | `'{}'::jsonb` |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` |
| `updated_at` | `timestamptz` | `NOT NULL` | `now()` |
- Constraints: `UNIQUE (store_id, id)`, `UNIQUE (store_id, provider)`.

#### `payment_connection_secrets` (Isolada — acesso exclusivo `service_role`)
| Coluna | Tipo | Nulabilidade | Default / Constraints |
|---|---|---|---|
| `connection_id` | `uuid` | `NOT NULL` | `PRIMARY KEY` |
| `store_id` | `uuid` | `NOT NULL` | `FOREIGN KEY (store_id, connection_id) REFERENCES payment_connections(store_id, id) ON DELETE CASCADE` |
| `credential_secret_reference` | `text` | `NOT NULL` | Referência ao Supabase Vault (`vault.secrets`) |
| `webhook_secret_reference` | `text` | `NULL` | Referência ao Supabase Vault (`vault.secrets`) |
| `rotated_at` | `timestamptz` | `NULL` | — |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` |
| `updated_at` | `timestamptz` | `NOT NULL` | `now()` |

---

### 3.2 Catálogo, Mídia e Kits (Bundles)

#### `categories`
| Coluna | Tipo | Nulabilidade | Default / Constraints |
|---|---|---|---|
| `id` | `uuid` | `NOT NULL` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `store_id` | `uuid` | `NOT NULL` | `REFERENCES stores(id) ON DELETE RESTRICT` |
| `name` | `text` | `NOT NULL` | — |
| `slug` | `text` | `NOT NULL` | `CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$')` |
| `description` | `text` | `NULL` | — |
| `sort_order` | `integer` | `NOT NULL` | `0` |
| `status` | `text` | `NOT NULL` | `'active' CHECK (status IN ('active', 'archived'))` |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` |
| `updated_at` | `timestamptz` | `NOT NULL` | `now()` |
- Constraints: `UNIQUE (store_id, id)`, `UNIQUE (store_id, slug)`.

#### `products`
| Coluna | Tipo | Nulabilidade | Default / Constraints |
|---|---|---|---|
| `id` | `uuid` | `NOT NULL` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `store_id` | `uuid` | `NOT NULL` | `REFERENCES stores(id) ON DELETE RESTRICT` |
| `category_id` | `uuid` | `NULL` | `FOREIGN KEY (store_id, category_id) REFERENCES categories(store_id, id) ON DELETE RESTRICT` |
| `type` | `text` | `NOT NULL` | `CHECK (type IN ('digital_art', 'bundle'))` |
| `title` | `text` | `NOT NULL` | `CHECK (char_length(trim(title)) BETWEEN 2 AND 160)` |
| `slug` | `text` | `NOT NULL` | `CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$')` |
| `description` | `text` | `NOT NULL` | `''` |
| `status` | `text` | `NOT NULL` | `'draft' CHECK (status IN ('draft', 'processing', 'published', 'archived'))` |
| `price` | `numeric(12,2)` | `NOT NULL` | `CHECK (price >= 0)` |
| `compare_at_price` | `numeric(12,2)` | `NULL` | `CHECK (compare_at_price IS NULL OR compare_at_price >= price)` |
| `currency` | `char(3)` | `NOT NULL` | `'BRL'` |
| `license_terms_version` | `text` | `NOT NULL` | `'v1'` |
| `published_at` | `timestamptz` | `NULL` | — |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` |
| `updated_at` | `timestamptz` | `now()` | — |
- Constraints: `UNIQUE (store_id, id)`, `UNIQUE (store_id, slug)`, `UNIQUE (store_id, id, type)`.

#### `product_media`
| Coluna | Tipo | Nulabilidade | Default / Constraints |
|---|---|---|---|
| `id` | `uuid` | `NOT NULL` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `store_id` | `uuid` | `NOT NULL` | — |
| `product_id` | `uuid` | `NOT NULL` | `FOREIGN KEY (store_id, product_id) REFERENCES products(store_id, id) ON DELETE CASCADE` |
| `storage_path` | `text` | `NOT NULL` | — |
| `media_kind` | `text` | `NOT NULL` | `CHECK (media_kind IN ('thumbnail', 'preview', 'gallery'))` |
| `mime_type` | `text` | `NOT NULL` | — |
| `width` | `integer` | `NULL` | `CHECK (width IS NULL OR width > 0)` |
| `height` | `integer` | `NULL` | `CHECK (height IS NULL OR height > 0)` |
| `processing_status` | `text` | `NOT NULL` | `'pending' CHECK (processing_status IN ('pending', 'processing', 'ready', 'failed'))` |
| `sort_order` | `integer` | `NOT NULL` | `0` |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` |

#### `product_files`
| Coluna | Tipo | Nulabilidade | Default / Constraints |
|---|---|---|---|
| `id` | `uuid` | `NOT NULL` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `store_id` | `uuid` | `NOT NULL` | — |
| `product_id` | `uuid` | `NOT NULL` | `FOREIGN KEY (store_id, product_id) REFERENCES products(store_id, id) ON DELETE RESTRICT` |
| `storage_path` | `text` | `NOT NULL` | Bucket privado `product-originals` |
| `file_name` | `text` | `NOT NULL` | — |
| `mime_type` | `text` | `NOT NULL` | Validado por magic bytes |
| `size_bytes` | `bigint` | `NOT NULL` | `CHECK (size_bytes > 0)` |
| `checksum` | `text` | `NOT NULL` | SHA-256 do arquivo |
| `version` | `integer` | `NOT NULL` | `1 CHECK (version > 0)` |
| `status` | `text` | `NOT NULL` | `'pending_scan' CHECK (status IN ('pending_scan', 'ready', 'rejected', 'archived'))` |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` |
| `updated_at` | `timestamptz` | `NOT NULL` | `now()` |

#### `bundle_items`
| Coluna | Tipo | Nulabilidade | Default / Constraints |
|---|---|---|---|
| `id` | `uuid` | `NOT NULL` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `store_id` | `uuid` | `NOT NULL` | — |
| `bundle_product_id` | `uuid` | `NOT NULL` | `FOREIGN KEY (store_id, bundle_product_id) REFERENCES products(store_id, id) ON DELETE CASCADE` |
| `included_product_id` | `uuid` | `NOT NULL` | `FOREIGN KEY (store_id, included_product_id) REFERENCES products(store_id, id) ON DELETE RESTRICT` |
| `quantity` | `integer` | `NOT NULL` | `1 CHECK (quantity > 0)` |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` |
- Constraints: `UNIQUE (bundle_product_id, included_product_id)`, `CHECK (bundle_product_id <> included_product_id)`. Trigger garante `bundle_product_id.type = 'bundle'` e `included_product_id.type = 'digital_art'`.

---

### 3.3 Clientes, Pedidos, Itens e Snapshots Imutáveis

#### `customers`
| Coluna | Tipo | Nulabilidade | Default / Constraints |
|---|---|---|---|
| `id` | `uuid` | `NOT NULL` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `store_id` | `uuid` | `NOT NULL` | `REFERENCES stores(id) ON DELETE RESTRICT` |
| `user_id` | `uuid` | `NULL` | `REFERENCES auth.users(id) ON DELETE SET NULL` |
| `email_normalized` | `text` | `NOT NULL` | `CHECK (email_normalized = lower(trim(email_normalized)))` |
| `name` | `text` | `NOT NULL` | — |
| `phone` | `text` | `NULL` | — |
| `marketing_consent_at` | `timestamptz` | `NULL` | — |
| `marketing_consent_source` | `text` | `NULL` | — |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` |
| `updated_at` | `timestamptz` | `NOT NULL` | `now()` |
- Constraints: `UNIQUE (store_id, id)`, `UNIQUE (store_id, email_normalized)`, `UNIQUE (store_id, user_id) WHERE user_id IS NOT NULL`.

#### `orders`
| Coluna | Tipo | Nulabilidade | Default / Constraints |
|---|---|---|---|
| `id` | `uuid` | `NOT NULL` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `store_id` | `uuid` | `NOT NULL` | — |
| `customer_id` | `uuid` | `NOT NULL` | `FOREIGN KEY (store_id, customer_id) REFERENCES customers(store_id, id) ON DELETE RESTRICT` |
| `order_number` | `text` | `NOT NULL` | — |
| `order_type` | `text` | `NOT NULL` | `CHECK (order_type IN ('digital_product', 'commission'))` |
| `status` | `text` | `NOT NULL` | `'draft' CHECK (status IN ('draft','pending_payment','partially_paid','paid','processing','completed','cancelled','expired','partially_refunded','refunded'))` |
| `currency` | `char(3)` | `NOT NULL` | `'BRL'` |
| `subtotal` | `numeric(12,2)` | `NOT NULL` | `CHECK (subtotal >= 0)` |
| `discount_total` | `numeric(12,2)` | `NOT NULL` | `0 CHECK (discount_total >= 0)` |
| `tax_total` | `numeric(12,2)` | `NOT NULL` | `0 CHECK (tax_total >= 0)` |
| `total` | `numeric(12,2)` | `NOT NULL` | `CHECK (total >= 0)` |
| `paid_amount` | `numeric(12,2)` | `NOT NULL` | `0 CHECK (paid_amount >= 0)` |
| `refunded_amount` | `numeric(12,2)` | `NOT NULL` | `0 CHECK (refunded_amount >= 0 AND refunded_amount <= paid_amount)` |
| `billing_snapshot` | `jsonb` | `NOT NULL` | `'{}'::jsonb` |
| `guest_access_token_hash` | `text` | `NULL` | SHA-256 (hex/base64) |
| `guest_access_expires_at` | `timestamptz` | `NULL` | — |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` |
| `updated_at` | `timestamptz` | `NOT NULL` | `now()` |
- Constraints: `UNIQUE (store_id, id)`, `UNIQUE (store_id, order_number)`, `UNIQUE (id, order_type)`, `UNIQUE (store_id, customer_id, id)`.

#### `order_items` (Snapshots Imutáveis)
| Coluna | Tipo | Nulabilidade | Default / Constraints |
|---|---|---|---|
| `id` | `uuid` | `NOT NULL` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `store_id` | `uuid` | `NOT NULL` | — |
| `customer_id` | `uuid` | `NOT NULL` | — |
| `order_id` | `uuid` | `NOT NULL` | — |
| `item_type` | `text` | `NOT NULL` | `CHECK (item_type IN ('digital_product', 'commission'))` |
| `product_id` | `uuid` | `NULL` | `FOREIGN KEY (store_id, product_id) REFERENCES products(store_id, id) ON DELETE RESTRICT` |
| `commission_request_id` | `uuid` | `NULL` | `FOREIGN KEY (store_id, customer_id, commission_request_id) REFERENCES commission_requests(store_id, customer_id, id) ON DELETE RESTRICT` *(adicionada na migration `0007` após `commission_requests`)* |
| `title_snapshot` | `text` | `NOT NULL` | — |
| `description_snapshot` | `text` | `NOT NULL` | `''` |
| `unit_price` | `numeric(12,2)` | `NOT NULL` | `CHECK (unit_price >= 0)` |
| `quantity` | `integer` | `NOT NULL` | `1 CHECK (quantity > 0)` |
| `discount_total` | `numeric(12,2)` | `NOT NULL` | `0 CHECK (discount_total >= 0)` |
| `line_total` | `numeric(12,2)` | `NOT NULL` | `CHECK (line_total >= 0)` |
| `license_snapshot` | `jsonb` | `NOT NULL` | `'{}'::jsonb` |
| `metadata_snapshot` | `jsonb` | `NOT NULL` | `'{}'::jsonb` (para kits: `bundle_items_snapshot` congelando `product_id`, `product_file_id`, `version` e `checksum`) |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` |
- Constraints:
  - `UNIQUE (store_id, id)`, `UNIQUE (store_id, customer_id, id)`
  - `FOREIGN KEY (store_id, customer_id, order_id) REFERENCES orders(store_id, customer_id, id) ON DELETE RESTRICT`
  - `FOREIGN KEY (order_id, item_type) REFERENCES orders(id, order_type) ON DELETE RESTRICT`
  - `CHECK ((item_type = 'digital_product' AND product_id IS NOT NULL AND commission_request_id IS NULL) OR (item_type = 'commission' AND commission_request_id IS NOT NULL AND product_id IS NULL))`
  - `UNIQUE (commission_request_id) WHERE commission_request_id IS NOT NULL`
  - **Imutabilidade:** Trigger bloqueia `UPDATE`/`DELETE` em `order_items` quando `orders.status <> 'draft'`.

---

### 3.4 Pagamentos e Eventos

#### `payments`
| Coluna | Tipo | Nulabilidade | Default / Constraints |
|---|---|---|---|
| `id` | `uuid` | `NOT NULL` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `store_id` | `uuid` | `NOT NULL` | — |
| `order_id` | `uuid` | `NOT NULL` | `FOREIGN KEY (store_id, order_id) REFERENCES orders(store_id, id) ON DELETE RESTRICT` |
| `payment_connection_id` | `uuid` | `NOT NULL` | `FOREIGN KEY (store_id, payment_connection_id) REFERENCES payment_connections(store_id, id) ON DELETE RESTRICT` |
| `provider` | `text` | `NOT NULL` | `CHECK (provider IN ('asaas', 'mercado_pago', 'efi'))` |
| `provider_payment_id` | `text` | `NULL` | — |
| `status` | `text` | `NOT NULL` | `'created' CHECK (status IN ('created','pending','authorized','paid','failed','expired','cancelled','partially_refunded','refunded','disputed','chargeback','unknown'))` |
| `amount` | `numeric(12,2)` | `NOT NULL` | `CHECK (amount > 0)` |
| `currency` | `char(3)` | `NOT NULL` | `'BRL'` |
| `fee_amount` | `numeric(12,2)` | `NOT NULL` | `0 CHECK (fee_amount >= 0)` |
| `net_amount` | `numeric(12,2)` | `NOT NULL` | `0 CHECK (net_amount >= 0)` |
| `payment_method` | `text` | `NOT NULL` | `CHECK (payment_method IN ('pix', 'card', 'boleto', 'other'))` |
| `idempotency_key` | `text` | `NOT NULL` | — |
| `paid_at` | `timestamptz` | `NULL` | — |
| `refunded_amount` | `numeric(12,2)` | `NOT NULL` | `0 CHECK (refunded_amount >= 0 AND refunded_amount <= amount)` |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` |
| `updated_at` | `timestamptz` | `NOT NULL` | `now()` |
- Constraints: `UNIQUE (store_id, id)`, `UNIQUE (store_id, idempotency_key)`, `UNIQUE (payment_connection_id, provider_payment_id) WHERE provider_payment_id IS NOT NULL`.

#### `payment_events`
| Coluna | Tipo | Nulabilidade | Default / Constraints |
|---|---|---|---|
| `id` | `uuid` | `NOT NULL` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `store_id` | `uuid` | `NOT NULL` | — |
| `payment_connection_id` | `uuid` | `NOT NULL` | `FOREIGN KEY (store_id, payment_connection_id) REFERENCES payment_connections(store_id, id) ON DELETE RESTRICT` |
| `payment_id` | `uuid` | `NULL` | `FOREIGN KEY (store_id, payment_id) REFERENCES payments(store_id, id) ON DELETE RESTRICT` |
| `provider` | `text` | `NOT NULL` | — |
| `provider_event_id` | `text` | `NULL` | — |
| `event_type` | `text` | `NOT NULL` | — |
| `payload_redacted` | `jsonb` | `NOT NULL` | `'{}'::jsonb` |
| `signature_valid` | `boolean` | `NOT NULL` | — |
| `processing_status` | `text` | `NOT NULL` | `'received' CHECK (processing_status IN ('received','processing','processed','ignored','failed'))` |
| `locked_until` | `timestamptz` | `NULL` | Claim/lock atômico para processamento concorrente |
| `locked_by` | `text` | `NULL` | — |
| `received_at` | `timestamptz` | `NOT NULL` | `now()` |
| `processed_at` | `timestamptz` | `NULL` | — |
- Constraints: `UNIQUE (payment_connection_id, provider_event_id) WHERE provider_event_id IS NOT NULL`.

---

### 3.5 Encomendas Personalizadas

#### `commission_services`
`id` (PK), `store_id` (FK `stores`), `title` (`NOT NULL`), `description` (`NOT NULL DEFAULT ''`), `pricing_mode` (`CHECK (pricing_mode IN ('fixed','quote'))`), `fixed_price` (`numeric(12,2) NULL CHECK (fixed_price IS NULL OR fixed_price >= 0)`), `deposit_policy` (`jsonb NOT NULL DEFAULT '{}'`), `included_revisions` (`integer NOT NULL DEFAULT 1 CHECK (included_revisions >= 0)`), `estimated_days` (`integer NOT NULL CHECK (estimated_days > 0)`), `status` (`CHECK (status IN ('active','archived'))`), `created_at`, `updated_at`. `UNIQUE (store_id, id)`.

#### `commission_requests` (Sem `order_id` — vínculo via `order_items`)
`id` (PK), `store_id`, `customer_id` (FK `(store_id, customer_id)`), `service_id` (FK `(store_id, service_id)`), `status` (`CHECK (status IN ('requested','quoted','awaiting_acceptance','awaiting_payment','in_production','review','revision_requested','approved','delivered','completed','rejected','cancelled','expired'))`), `briefing_data` (`jsonb NOT NULL`), `requested_due_date` (`date NULL`), `accepted_quote_id` (`uuid NULL`, FK composta `(id, accepted_quote_id) REFERENCES commission_quotes(commission_request_id, id)` adicionada após `commission_quotes`), `created_at`, `updated_at`. `UNIQUE (store_id, id)`, `UNIQUE (store_id, customer_id, id)`.

#### `commission_quotes`
`id` (PK), `store_id`, `commission_request_id` (FK `(store_id, commission_request_id)`), `version` (`integer NOT NULL CHECK (version > 0)`), `status` (`CHECK (status IN ('draft','sent','accepted','rejected','expired','superseded'))`), `price` (`numeric(12,2) NOT NULL CHECK (price > 0)`), `deposit_amount` (`numeric(12,2) NULL CHECK (deposit_amount IS NULL OR (deposit_amount > 0 AND deposit_amount <= price))`), `currency` (`char(3) NOT NULL DEFAULT 'BRL'`), `scope_snapshot` (`jsonb NOT NULL`), `delivery_days` (`integer NOT NULL CHECK (delivery_days > 0)`), `included_revisions` (`integer NOT NULL CHECK (included_revisions >= 0)`), `valid_until` (`timestamptz NOT NULL`), `accepted_at` (`timestamptz NULL`), `created_at`. `UNIQUE (commission_request_id, version)`, `UNIQUE (commission_request_id, id)`, `UNIQUE (store_id, id)`.

#### `commission_attachments` / `commission_messages` / `commission_revisions` / `commission_deliverables` / `commission_status_history`
Todas com `store_id`, FK composta `(store_id, commission_request_id) REFERENCES commission_requests(store_id, id)`, `created_at timestamptz NOT NULL DEFAULT now()`. `commission_deliverables` inclui `customer_id` (FK `(store_id, customer_id, commission_request_id)`), `UNIQUE (store_id, id)`, `UNIQUE (store_id, customer_id, id)` e `UNIQUE (commission_request_id, version)`.

---

### 3.6 Downloads, Marketing, Auditoria e Jobs

#### `download_grants`
| Coluna | Tipo | Nulabilidade | Default / Constraints |
|---|---|---|---|
| `id` | `uuid` | `NOT NULL` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `store_id` | `uuid` | `NOT NULL` | — |
| `order_item_id` | `uuid` | `NULL` | `FOREIGN KEY (store_id, customer_id, order_item_id) REFERENCES order_items(store_id, customer_id, id) ON DELETE RESTRICT` |
| `commission_deliverable_id` | `uuid` | `NULL` | `FOREIGN KEY (store_id, customer_id, commission_deliverable_id) REFERENCES commission_deliverables(store_id, customer_id, id) ON DELETE RESTRICT` |
| `customer_id` | `uuid` | `NOT NULL` | `FOREIGN KEY (store_id, customer_id) REFERENCES customers(store_id, id) ON DELETE RESTRICT` |
| `token_hash` | `text` | `NULL` | — |
| `expires_at` | `timestamptz` | `NOT NULL` | — |
| `max_downloads` | `integer` | `NOT NULL` | `CHECK (max_downloads > 0)` |
| `download_count` | `integer` | `NOT NULL` | `0 CHECK (download_count >= 0 AND download_count <= max_downloads)` |
| `revoked_at` | `timestamptz` | `NULL` | — |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` |
- Constraints: `UNIQUE (store_id, id)`, `CHECK ((order_item_id IS NOT NULL) <> (commission_deliverable_id IS NOT NULL))`.

#### `download_logs`
`id` (PK), `store_id`, `download_grant_id` (FK `(store_id, download_grant_id)`), `downloaded_at` (`timestamptz NOT NULL DEFAULT now()`), `result` (`CHECK (result IN ('issued','denied_expired','denied_revoked','denied_limit','denied_unpaid'))`), `request_fingerprint_hash` (`text NULL`).

#### `coupons` & `coupon_redemptions`
- `coupons`: `id`, `store_id`, `code_normalized` (`UNIQUE (store_id, code_normalized)`), `discount_type` (`'percent' | 'fixed'`), `discount_value` (`numeric(12,2) CHECK (discount_value > 0)`), `starts_at`, `ends_at`, `max_redemptions`, `max_per_customer`, `minimum_order_amount`, `status` (`'active' | 'paused' | 'archived'`), `scope_config` (`jsonb`), `UNIQUE (store_id, id)`.
- `coupon_redemptions`: `id`, `store_id`, `coupon_id` (FK `(store_id, coupon_id)`), `customer_id` (FK `(store_id, customer_id)`), `order_id` (FK `(store_id, order_id)`), `discount_amount` (`numeric(12,2)`), `status` (`'reserved' | 'applied' | 'released'`), `expires_at` (`timestamptz NULL`), `created_at`.

#### `reviews`
`id` (PK), `store_id`, `customer_id` (FK `(store_id, customer_id)`), `order_item_id` (`UNIQUE`, FK `(store_id, order_item_id)`), `rating` (`smallint CHECK (rating BETWEEN 1 AND 5)`), `body` (`text`), `status` (`'pending' | 'published' | 'hidden'`), `owner_reply` (`text NULL`), `published_at`, `created_at`, `updated_at`.

#### `analytics_events`, `audit_logs` e `background_jobs`
- `analytics_events`: `id`, `store_id`, `event_name`, `anonymous_session_id`, `customer_id NULL`, `entity_type`, `entity_id`, `properties` (`jsonb`), `occurred_at`.
- `audit_logs`: `id`, `store_id NULL`, `actor_user_id NULL`, `action`, `entity_type`, `entity_id`, `metadata_redacted` (`jsonb`), `created_at`.
- `background_jobs`: `id`, `store_id NULL`, `job_type`, `payload` (`jsonb`), `status` (`'pending' | 'running' | 'completed' | 'failed' | 'dead_letter'`), `attempts` (`int DEFAULT 0`), `max_attempts` (`int DEFAULT 5`), `run_at` (`timestamptz DEFAULT now()`), `locked_until` (`timestamptz NULL`), `locked_by` (`text NULL`), `last_error` (`text NULL`), `idempotency_key` (`text UNIQUE`), `created_at`, `updated_at`.

---

## 4. Máquinas de Estados Formais

### 4.1 `payments.status` (Monotônica — proíbe regressão)
- `created` → `pending` | `cancelled` | `failed` | `unknown`
- `pending` → `authorized` | `paid` | `failed` | `expired` | `cancelled` | `unknown`
- `authorized` → `paid` | `cancelled` | `failed` | `unknown`
- `unknown` → `pending` | `authorized` | `paid` | `failed` | `expired` | `cancelled` *(apenas após conciliação `getPaymentStatus()`; nunca libera download enquanto `unknown`)*
- `paid` → `partially_refunded` | `refunded` | `disputed`
- `partially_refunded` → `refunded` | `disputed`
- `disputed` → `chargeback` | `paid` *(se disputa ganha)*
- Estados terminais sem retorno: `failed`, `expired`, `cancelled`, `refunded`, `chargeback`.

### 4.2 `orders.status`
- `draft` → `pending_payment` | `cancelled`
- `pending_payment` → `partially_paid` | `paid` | `expired` | `cancelled`
- `partially_paid` → `paid` | `partially_refunded` | `refunded` | `cancelled`
- `paid` → `processing` | `completed` | `partially_refunded` | `refunded`
- `processing` → `completed` | `partially_refunded` | `refunded`
- `completed` → `partially_refunded` | `refunded` *(regressão para `pending_payment`, `partially_paid`, `paid`, `processing`, `expired` ou `cancelled` é **proibida**)*
- `partially_refunded` → `refunded`

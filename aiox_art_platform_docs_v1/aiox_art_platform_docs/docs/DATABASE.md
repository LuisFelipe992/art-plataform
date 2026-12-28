# Modelo de dados — proposta preliminar

**Importante:** este documento é um modelo lógico para revisão. Não executar como migration sem revisar constraints, tipos, índices, exclusões, políticas RLS e fluxos transacionais.

## 1. Convenções
- PostgreSQL.
- UUID como chave primária.
- `created_at` e `updated_at` em tabelas mutáveis.
- Valores monetários em `numeric(12,2)` e moeda explícita (`BRL`); nunca usar float.
- Datas persistidas em `timestamptz`.
- `store_id` em toda entidade tenant-scoped.
- `auth.users` do Supabase como identidade de autenticação; `profiles` como dados de perfil.
- Soft delete/arquivamento para produtos e lojas quando histórico comercial exigir retenção.
- Não armazenar dados completos de cartão.

## 2. Identidade e tenant
### stores
`id`, `slug`, `name`, `description`, `status`, `default_currency`, `locale`, `created_at`, `updated_at`.

### store_members
`id`, `store_id`, `user_id`, `role`, `status`, `created_at`; unique (`store_id`,`user_id`).

### profiles
`user_id` FK `auth.users`, `display_name`, `avatar_path`, timestamps.

### store_settings
`store_id` unique, `contact_email`, `whatsapp_number`, `social_links` (JSON validado), `policies` (ou tabelas específicas), timestamps.

### store_themes
`id`, `store_id`, `draft_config` JSONB, `published_config` JSONB, `published_at`, timestamps. Validar schema e restringir tokens permitidos; nunca aceitar CSS arbitrário.

### payment_connections
`id`, `store_id`, `provider`, `status`, `external_account_reference`, `credential_secret_reference`, `capabilities` JSONB, timestamps. Segredos em vault/secret manager; não armazenar token em coluna legível pela aplicação cliente.

## 3. Catálogo
### categories
`id`, `store_id`, `name`, `slug`, `description`, `sort_order`, `status`.

### products
`id`, `store_id`, `category_id`, `type` (digital_art ou bundle, se bundle for representado como produto), `title`, `slug`, `description`, `status`, `price`, `compare_at_price`, `currency`, `license_terms_version`, `published_at`, timestamps.

### product_media
`id`, `store_id`, `product_id`, `storage_path`, `media_kind` (thumbnail, preview, gallery), `mime_type`, `width`, `height`, `processing_status`, `sort_order`.

### product_files
`id`, `store_id`, `product_id`, `storage_path`, `file_name`, `mime_type`, `size_bytes`, `checksum`, `version`, `status`, timestamps. Somente metadados/path; bucket privado.

### bundles
`id`, `store_id`, `product_id` (produto tipo bundle), `status`.

### bundle_items
`id`, `store_id`, `bundle_product_id`, `included_product_id`, `quantity`; impedir ciclos e bundle dentro de bundle no MVP, salvo decisão explícita.

### product_tags / product_tag_links
Opcional para tags normalizadas, se filtro por tags fizer parte do MVP.

## 4. Clientes, pedidos e itens
### customers
`id`, `store_id`, `user_id` nullable, `email_normalized`, `name`, `phone`, `marketing_consent_at`, `marketing_consent_source`, timestamps. Unique apropriado por loja/e-mail; cuidado com merge de convidados e usuários.

### orders
`id`, `store_id`, `customer_id`, `order_number`, `order_type` (digital_product ou commission), `status`, `currency`, `subtotal`, `discount_total`, `tax_total`, `total`, `billing_snapshot` JSONB mínimo, `guest_access_token_hash` ou mecanismo equivalente, timestamps. Nunca guardar token em texto puro.

### order_items
`id`, `store_id`, `order_id`, `item_type`, `product_id` nullable, `commission_request_id` nullable, `title_snapshot`, `description_snapshot`, `unit_price`, `quantity`, `discount_total`, `line_total`, `license_snapshot`, `metadata_snapshot`.

O modelo deve impedir itens incompatíveis com `order_type`. Definir constraints/triggers ou modelagem especializada após revisão.

## 5. Pagamentos
### payments
`id`, `store_id`, `order_id`, `provider`, `provider_payment_id`, `status`, `amount`, `currency`, `fee_amount`, `net_amount`, `payment_method`, `idempotency_key`, `paid_at`, `refunded_amount`, timestamps. Unique (`provider`,`provider_payment_id`) quando não nulo.

### payment_events
`id`, `store_id`, `payment_id`, `provider_event_id`, `event_type`, `payload_redacted`, `signature_valid`, `received_at`, `processed_at`, `processing_status`. Unique por provedor/evento quando aplicável.

## 6. Encomendas
### commission_services
`id`, `store_id`, `title`, `description`, `pricing_mode` (fixed ou quote), `fixed_price` nullable, `deposit_policy`, `included_revisions`, `estimated_days`, `status`, timestamps.

### commission_requests
`id`, `store_id`, `customer_id`, `service_id`, `status`, `briefing_data` JSONB validado, `requested_due_date`, `accepted_quote_id` nullable, `order_id` nullable, timestamps.

### commission_quotes
`id`, `store_id`, `commission_request_id`, `version`, `status`, `price`, `deposit_amount` nullable, `currency`, `scope_snapshot`, `delivery_days`, `included_revisions`, `valid_until`, `accepted_at`, timestamps. Não sobrescrever versão aceita.

### commission_attachments
`id`, `store_id`, `commission_request_id`, `storage_path`, `mime_type`, `size_bytes`, `scan_status`, `created_at`. Bucket privado.

### commission_messages
`id`, `store_id`, `commission_request_id`, `sender_type`, `sender_id` nullable, `body`, `created_at`.

### commission_revisions
`id`, `store_id`, `commission_request_id`, `revision_number`, `request_description`, `status`, `created_at`, `resolved_at`.

### commission_deliverables
`id`, `store_id`, `commission_request_id`, `storage_path`, `file_name`, `mime_type`, `size_bytes`, `version`, `status`, `delivered_at`.

### commission_status_history
`id`, `store_id`, `commission_request_id`, `from_status`, `to_status`, `changed_by`, `reason`, `created_at`.

Financeiro (payments) e produção (commission_requests) têm estados independentes. Sinal e saldo podem ser payments distintos associados ao mesmo order.

## 7. Downloads
### download_grants
`id`, `store_id`, `order_item_id` ou `commission_deliverable_id` (um dos dois), `customer_id`, `token_hash`, `expires_at`, `max_downloads`, `download_count`, `revoked_at`, `created_at`.

### download_logs
`id`, `store_id`, `download_grant_id`, `downloaded_at`, `result`, `request_fingerprint_hash` opcional. Evitar guardar IP/user-agent integral sem necessidade e política de retenção.

## 8. Marketing, avaliação e analytics
### coupons
`id`, `store_id`, `code_normalized`, `discount_type`, `discount_value`, `starts_at`, `ends_at`, `max_redemptions`, `max_per_customer`, `minimum_order_amount`, `status`, `scope_config` JSONB validado.

### coupon_redemptions
`id`, `store_id`, `coupon_id`, `customer_id`, `order_id`, `discount_amount`, `status`, `created_at`.

### reviews
`id`, `store_id`, `customer_id`, `order_item_id`, `rating`, `body`, `status`, `owner_reply`, `published_at`, timestamps. Unique por item elegível.

### analytics_events
`id`, `store_id`, `event_name`, `anonymous_session_id` (pseudônimo), `customer_id` nullable, `entity_type`, `entity_id`, `properties` JSONB allowlisted, `occurred_at`. Não incluir dados pessoais desnecessários.

### audit_logs
`id`, `store_id` nullable para ações globais, `actor_user_id`, `action`, `entity_type`, `entity_id`, `metadata_redacted`, `created_at`.

## 9. Índices esperados
- Índices em todas as FKs usadas em joins.
- `products(store_id,status,published_at)`.
- `products(store_id,slug)` unique.
- `orders(store_id,created_at desc)`.
- `orders(store_id,order_number)` unique.
- `payments(order_id,status)`.
- `commission_requests(store_id,status,created_at desc)`.
- `customers(store_id,email_normalized)` unique conforme regra de merge.
- `coupons(store_id,code_normalized)` unique.
- `analytics_events(store_id,event_name,occurred_at)`.

## 10. Questões para decisão antes das migrations
1. Guest access: magic link por e-mail, OTP ou conta obrigatória apenas para área persistente?
2. Política de merge de customer convidado com perfil autenticado.
3. Regras fiscais e emissão de documentos, se aplicável.
4. Como reservar cupom/estoque lógico durante pagamento pendente e expirar reserva.
5. Política de retenção de dados financeiros, logs e anexos.
6. Se kit entrega arquivos individuais, ZIP gerado ou ambos.
7. Política de preço e saldo de encomendas.
8. Se encomendas fixas exigem briefing obrigatório.

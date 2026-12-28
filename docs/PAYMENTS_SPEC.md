# Especificação de Pagamentos, Webhooks e Reembolsos (Revisão Técnica 3)

**Versão:** 2.0.0  
**Data:** 28/12/2026  
**Status:** Revisão 3 Sprint 0 — Gateway ainda não escolhido (`D-004`).

---

## 1. Transições de Estado Formais

### 1.1 `payments.status`
Transições válidas (qualquer outra transição é rejeitada e registrada em `audit_logs`):
- `created` → `pending`, `cancelled`, `failed`, `unknown`
- `pending` → `authorized`, `paid`, `failed`, `expired`, `cancelled`, `unknown`
- `authorized` → `paid`, `cancelled`, `failed`, `unknown`
- `unknown` → `pending`, `authorized`, `paid`, `failed`, `expired`, `cancelled` *(comportamento formal: ocorre quando o provedor retorna status não mapeado; **bloqueia** liberação de `download_grants`, dispara job de conciliação `getPaymentStatus()` e só transiciona após resposta explícita do provedor)*
- `paid` → `partially_refunded`, `refunded`, `disputed`
- `partially_refunded` → `refunded`, `disputed`
- `disputed` → `chargeback`, `paid` *(reversão se disputa vencida pela loja)*
- **Terminais:** `failed`, `expired`, `cancelled`, `refunded`, `chargeback`.

### 1.2 Reflexo em `orders.status` (Sinal + Saldo e Não-Regressão de `completed`)
Ao processar um pagamento dentro de transação com `SELECT ... FOR UPDATE` no pedido:
- Soma `paid_amount` de todos os `payments` em `('paid', 'partially_refunded', 'refunded')` e `refunded_amount` de todos os reembolsos/chargebacks.
- **Proteção de `completed`:** Se `orders.status = 'completed'`, eventos atrasados de `pending`, `expired`, `cancelled` ou `partially_paid` **nunca** fazem o pedido regredir. `completed` só transiciona para `partially_refunded` ou `refunded`.
- Caso contrário:
  - Se `paid_amount > 0 AND paid_amount < total`: `orders.status = 'partially_paid'`.
  - Se `paid_amount >= total` e `refunded_amount == 0`: `orders.status = 'paid'` (ou `'processing'`/`'completed'` conforme entrega).
  - Se `refunded_amount > 0 AND refunded_amount < paid_amount`: `orders.status = 'partially_refunded'`.
  - Se `refunded_amount >= paid_amount` (ou `chargeback` integral): `orders.status = 'refunded'`.

---

## 2. Protocolo de Webhooks (Conexão, Claim Atômico e Idempotência)

1. **Roteamento e Autenticidade por Conexão:** O endpoint identifica `payment_connection_id` (via parâmetro de rota `/webhooks/:provider/:connectionId`), carrega o `webhook_secret_reference` daquela conexão em `payment_connection_secrets` (Vault) e valida a assinatura HMAC/token. Rejeita com `401` se inválida ou se a conexão estiver `disabled`/`revoked`.
2. **Registro e Claim Atômico (Anti-Concorrência):**
   - `INSERT INTO payment_events (...) ON CONFLICT (payment_connection_id, provider_event_id) DO NOTHING`.
   - Em seguida, executa claim atômico:
     `UPDATE payment_events SET processing_status = 'processing', locked_until = now() + interval '2 minutes', locked_by = $worker_id WHERE payment_connection_id = $1 AND provider_event_id = $2 AND processing_status IN ('received', 'failed') AND (locked_until IS NULL OR locked_until < now()) RETURNING *`.
   - Se retornar `0` linhas (já `processed` ou sendo processado por outro worker), retorna `200 OK` imediatamente sem alterar valores financeiros nem reemitir `download_grants`.
3. **Validação Cruzada Obrigatória:** Antes de confirmar `paid`:
   - `payments` localizado por `(payment_connection_id, provider_payment_id)` (garantindo que pertence à mesma `store_id` e conexão).
   - `event.amount == payments.amount` e `event.currency == payments.currency`.
   - `event.account_id` corresponde a `payment_connections.external_account_reference`.
4. **Eventos Fora de Ordem:**
   - Se chegar evento `pending` ou `expired` após `payments.status = 'paid'` (ou `orders.status = 'completed'`), marcar evento como `ignored` (transição regressiva proibida).
   - Se chegar evento `refunded` antes de `paid`, consultar `PaymentProvider.getPaymentStatus()` server-to-server para obter o estado real antes de aplicar.
5. **Conciliação Ativa:** Job periódico em `background_jobs` consulta `getPaymentStatus()` para pagamentos em `pending` ou `unknown` há mais de 5 minutos e expira reservas de cupom quando o Pix vencer.

---

## 3. Reembolsos Parciais, Totais e Chargebacks

- **Reembolso Total (`refunded`):**
  - Atualiza `payments.status = 'refunded'` e `orders.status = 'refunded'`.
  - **Efeito imediato:** `UPDATE download_grants SET revoked_at = now() WHERE order_item_id IN (...) AND revoked_at IS NULL`.
  - Se for encomenda em produção, move `commission_requests.status` para `cancelled` e registra em `commission_status_history`.
- **Reembolso Parcial (`partially_refunded`):**
  - Atualiza `payments.refunded_amount` e `orders.status = 'partially_refunded'`.
  - Mantém `download_grants` ativos por padrão (ex.: ajuste comercial em encomenda), salvo revogação manual explícita pelo `owner` registrada em `audit_logs`.
- **Disputa / Chargeback (`disputed` / `chargeback`):**
  - Ao entrar em `disputed`, suspende/revoga preventivamente `download_grants` ativos do pedido e notifica o `owner` com prioridade alta.
  - Se confirmado `chargeback`, revoga permanentemente os grants, registra perda em `audit_logs` e bloqueia novas compras automáticas daquele `customer` até revisão.

---

## 4. Critérios Comparativos de Gateway (A Validar Antes da Sprint 4)

Não será escolhido gateway sem verificação da documentação oficial atualizada nos itens abaixo:

| Critério | Asaas | Mercado Pago | Efí (Gerencianet) |
|---|---|---|---|
| **Modelo Multi-loja** | Validar subcontas vs. API Key por loja | Validar OAuth/Marketplace vs. conta por loja | Validar conta por loja vs. API |
| **Pix Dinâmico + Copia e Cola** | Validar | Validar | Validar |
| **Webhooks + Assinatura** | Validar header/HMAC | Validar x-signature + consulta API | Validar mTLS / HMAC |
| **Reembolso / MED via API** | Validar | Validar | Validar |
| **Sandbox fiel à produção** | Validar | Validar | Validar |
| **Taxas, Liquidação e KYC** | Validar com o cliente | Validar com o cliente | Validar com o cliente |

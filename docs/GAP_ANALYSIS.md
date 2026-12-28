# Análise de Lacunas e Riscos — Plataforma de Artes Digitais

**Versão:** 1.0.0  
**Data:** 28/12/2026  
**Status:** Entregável Sprint 0 — Aguardando revisão humana  

---

## 1. Resumo da Análise Crítica

A especificação base (`aiox_art_platform_docs_v1`) apresenta excelente maturidade de domínio (separação entre produtos digitais e encomendas, separação financeiro vs. produção, RLS multi-tenant, privacidade de originais). Contudo, antes de iniciar migrations ou código de produção, foram identificadas **lacunas estruturais, ambiguidades de regras de negócio e riscos técnicos** que precisam de definição explícita.

---

## 2. Lacunas e Riscos Classificados por Severidade

### 🔴 Críticos (Bloqueadores para Sprint 1–4)

| ID | Área | Lacuna / Risco | Impacto | Recomendação |
|---|---|---|---|---|
| **GAP-01** | **Pagamentos & Multi-tenancy** | `RN-014` define que a conta de recebimento é da loja/proprietário, mas `D-004` deixa o gateway em aberto e `SRS` proíbe split automático no MVP. Se o gateway escolhido não suportar múltiplas contas/subcontas por loja com credenciais isoladas (ou se exigir conta única da plataforma), há conflito direto entre modelo jurídico/financeiro e implementação. | Bloqueia modelagem de `payment_connections`, onboarding de novas lojas e fluxo de liquidação. | Avaliar Asaas, Mercado Pago e Efí com foco em: (a) credencial por loja (BYO key no Vault) vs. (b) subcontas/OAuth. No piloto (1 loja), BYO key por loja em `payment_connections` + Vault resolve sem split. |
| **GAP-02** | **Modelo de Dados (`orders` / `order_items`)** | `DATABASE.md` cita que `order_items` tem `product_id` nullable e `commission_request_id` nullable, e pede para "impedir itens incompatíveis com `order_type`", mas não define a constraint exata nem como `orders.status` reflete múltiplos `payments` (ex.: sinal pago + saldo pendente). | Risco de pedidos híbridos inválidos, inconsistência entre `orders.status` e soma dos `payments`, e falhas na liberação de downloads. | Adicionar `CHECK` constraint em `order_items` vinculada a `order_type` (ou tabela/coluna discriminadora) e definir máquina de estados derivada/validada no backend (`paid_amount` vs `total`). |
| **GAP-03** | **Guest Checkout & Vinculação de Conta** | `SECURITY.md` exige token em hash e prova de posse do e-mail para vincular conta, mas não define o mecanismo exato de acesso pós-compra (magic link vs. token na URL + OTP) nem o comportamento quando um e-mail já tem conta registrada e compra como convidado. | Risco de vazamento de PII (enumeração de e-mails), perda de acesso a downloads ou sequestro de conta por merge indevido. | Adotar token aleatório (256 bits) armazenado como SHA-256 em `orders.guest_access_token_hash` (ou tabela `guest_access_tokens`) para consulta restrita ao pedido, e vinculação de conta **somente** após autenticação verificada do e-mail via Supabase Auth (OTP/Magic Link). |
| **GAP-04** | **Processamento Assíncrono (Supabase Edge Functions)** | `ARCHITECTURE.md` e `SRS.md` preveem geração de thumbnail, marca d'água e possível ZIP de kits em Edge Functions. Edge Functions (Deno) têm limites rígidos de CPU, memória e tempo de execução; manipular imagens de alta resolução (ex.: artes 300 DPI / 50+ MB) ou gerar ZIPs grandes dentro de Edge Function pode causar OOM/timeout. | Falha silenciosa na publicação de produtos, travamento de uploads e impossibilidade de entregar kits pesados. | Usar tabela de fila (`background_jobs`) com worker dedicado/assíncrono; para processamento pesado de imagem/ZIP, prever worker externo (ex.: container/Node/Sharp/ImageMagick ou serviço de transformação) ou limitar resolução/tamanho no MVP com processamento em streaming. |
| **GAP-05** | **Reserva e Concorrência de Cupons** | `PAYMENTS_AND_ORDERS.md` deixa em aberto se o cupom é reservado no checkout (pagamento pendente) ou consumido apenas na confirmação. Sem reserva, dois usuários podem usar o último cupom simultaneamente; com reserva sem expiração, pedidos abandonados esgotam o cupom. | Perda financeira (uso acima do limite) ou bloqueio falso de cupons por carrinhos abandonados. | Reservar `coupon_redemptions` com status `reserved` e `expires_at` vinculado à expiração da cobrança (ex.: Pix 30 min), liberando via job de expiração caso não pago. |

---

### 🟠 Altos (Riscos de Segurança, Domínio e Operação)

| ID | Área | Lacuna / Risco | Impacto | Recomendação |
|---|---|---|---|---|
| **GAP-06** | **Orçamento Aceito → Pedido** | `COMMISSIONS.md` descreve o fluxo `orçamento → aceite → pedido`, mas não detalha a atomicidade: o que acontece se o cliente clicar duas vezes, se o orçamento expirar durante o clique, ou se o pagamento do sinal falhar/expirar após o aceite. | Duplicidade de pedidos, aceitação de orçamento vencido ou encomenda travada em `awaiting_payment`. | Executar aceite via RPC/Edge Function transacional com lock na linha de `commission_requests`, checagem de `valid_until > now()`, imutabilidade da `commission_quotes` aceita e chave de idempotência. |
| **GAP-07** | **Kits (Bundles) — Entrega e Preço** | `DATABASE.md` pergunta se kit entrega arquivos individuais, ZIP gerado ou ambos; também não define se a edição/arquivamento de um produto componente afeta kits já vendidos ou publicados. | Quebra de entrega em kits se um item componente for arquivado, ou falha ao gerar ZIPs grandes. | No MVP: entregar arquivos individuais listados no `order_item` (via `download_grants` por arquivo ou por item expandido), evitando geração de ZIP sob demanda; bloquear arquivamento de produto vinculado a bundle ativo sem aviso. |
| **GAP-08** | **Reembolso vs. `download_grants`** | `PAYMENTS_AND_ORDERS.md` pede política explícita para efeito do reembolso nos grants, e `SECURITY.md` exige revogação. Não está definido se reembolso parcial revoga grants ou apenas reembolso total. | Cliente continuar baixando após reembolso total, ou perder acesso indevidamente em desconto/reembolso parcial de encomenda. | Regra padrão recomendada: reembolso **total** revoga imediatamente todos os `download_grants` ativos (`revoked_at = now()`); reembolso parcial em encomenda mantém acesso conforme acordo registrado. |
| **GAP-09** | **Upload Malware Scanning & SVG** | `SECURITY.md` recomenda antivírus/malware scanning para anexos de clientes (`commission_attachments`) e proíbe SVG arbitrário. Supabase Storage não oferece antivírus nativo out-of-the-box. | Risco de upload malicioso em anexos de encomendas abertos pelo artista no desktop. | No MVP: restringir MIME types rigorosamente via magic bytes no backend (PNG, JPG, WEBP, PDF seguro), bloquear SVG/executáveis, limitar tamanho (ex.: 10 MB/anexo) e isolar em bucket privado; avaliar scanner assíncrono (ClamAV/API) antes de abrir para múltiplas lojas. |
| **GAP-10** | **Superadmin & Auditoria** | `SRS.md` menciona Superadministrador da plataforma, mas `DATABASE.md` modela apenas `store_members` por loja. Não há tabela/claim explícita para `platform_admins`. | Dificuldade para administrar criação da loja piloto, suspensões (`RF-094`) e auditoria global sem usar `service_role` manualmente. | Criar tabela `platform_admins` (ou claim controlado + tabela auditada) separada de `store_members`, com log obrigatório em `audit_logs`. |

---

### 🟡 Médios (Refinamentos de Escopo e UX)

| ID | Área | Lacuna / Risco | Impacto | Recomendação |
|---|---|---|---|---|
| **GAP-11** | **Encomendas Fixas + Briefing** | `DATABASE.md` questiona se encomendas de preço fixo exigem briefing obrigatório. | Fluxo de contratação incompleto se o cliente pagar sem informar o que deseja. | Exigir briefing mínimo obrigatório também para serviços de preço fixo antes da criação do pedido. |
| **GAP-12** | **Limites de Download e Reemissão** | `RF-064` prevê limite configurável e reemissão controlada, mas não define valores padrão (ex.: 5 downloads, 30 dias). | Suporte manual excessivo ou links eternos. | Definir padrão configurável por loja (sugestão MVP: 5 downloads, validade de 30 dias, com botão de reemissão no painel do lojista). |
| **GAP-13** | **WhatsApp Business API & Custos** | `SRS.md` inclui WhatsApp quando configurado, mas não define provedor nem modelo de template/opt-in (Meta Cloud API exige templates pré-aprovados e cobrança por conversa). | Retrabalho se implementar disparo livre sem suporte a templates ou sem consentimento LGPD separado. | Manter interface `WhatsAppProvider` pronta no domínio, mas adiar integração concreta para Sprint 6 após escolha de provedor e aprovação de custos. |
| **GAP-14** | **Retenção LGPD e Dados Fiscais** | `DATABASE.md` e `SECURITY.md` citam regras fiscais e retenção de logs/anexos, mas não há política temporal nem definição de emissão de NF-e/NFS-e. | Risco regulatório em produção. | Definir que emissão fiscal é externa ao MVP (ou responsabilidade da loja fora da plataforma), e fixar janelas de retenção (ex.: `analytics_events` 12 meses, `download_logs` 12 meses, pedidos/pagamentos 5 anos). |

---

## 3. Análise Obrigatória (Checklist da Sprint 0)

1. **Múltiplos pagamentos por pedido:** Suportado pela relação `orders (1) -> (N) payments`. Necessário consolidar `paid_amount`, `refunded_amount` e `balance_due` (calculado ou mantido transacionalmente) para suportar sinal + saldo em encomendas.
2. **Estado financeiro vs. Estado de produção:** Estritamente separados. `orders.status` + `payments.status` governam dinheiro; `commission_requests.status` governa produção. A transição para `in_production` exige verificação explícita da regra financeira configurada (ex.: integral pago ou sinal pago).
3. **Orçamento aceito → Pedido:** Deve ocorrer em transação única no backend: validar orçamento (`status = 'sent'`, `valid_until > now()`), marcar orçamento como `accepted`, congelar `accepted_quote_id` em `commission_requests`, criar `orders` (`order_type = 'commission'`) + `order_items` com snapshot do orçamento, e gerar a primeira intenção de pagamento (sinal ou total).
4. **Guest checkout e vinculação:** Token criptográfico único por pedido (armazenado em hash SHA-256) dá acesso somente leitura ao status e disparo de download (se pago). Vinculação a uma conta `auth.users` só ocorre quando o usuário autentica via Supabase Auth com o mesmo e-mail verificado.
5. **Constraints de bundle, cupom e avaliação:**
   - `bundle_items`: `CHECK (bundle_product_id <> included_product_id)` + trigger/validação impedindo que `included_product_id` seja do tipo `bundle`.
   - `coupons`: unicidade `(store_id, code_normalized)`, controle concorrente via `SELECT ... FOR UPDATE` ou RPC atômica inserindo `coupon_redemptions` com status `reserved` + expiração.
   - `reviews`: `UNIQUE (order_item_id)` + validação de que o `order_item` pertence a pedido pago/entregue do `customer_id`.
6. **Autorização de downloads:** Backend (Edge Function) valida JWT ou guest token → localiza `download_grant` → verifica `revoked_at IS NULL`, `expires_at > now()`, `download_count < max_downloads`, `orders.status IN ('paid', 'partially_refunded', 'completed')` → incrementa `download_count` atomicamente → gera Signed URL de 60 segundos → grava `download_logs`. Path do storage nunca vai para o cliente antes dessa checagem.
7. **Limitações Supabase Storage / Edge Functions:** Edge Functions têm timeout de parede/CPU e limite de memória (~150MB–256MB dependendo do plano/runtime). Processamento pesado de marca d'água em artes grandes deve usar fila assíncrona (`background_jobs`) e worker apropriado (ou limitar resolução de upload no MVP e usar biblioteca leve/serviço externo de imagem).
8. **Gateways (Asaas vs. Mercado Pago vs. Efí):** Análise comparativa incluída em `OPEN_QUESTIONS.md` / `DECISIONS.md` sem escolha prematura; requer validação contratual e técnica de onboarding/KYC e recebimento por loja.
9. **Provedores de E-mail e WhatsApp:** Interface abstrata no MVP; e-mail transacional é obrigatório (ex.: Resend, Postmark ou Amazon SES), WhatsApp é opcional/condicional após definição de provedor e custos.
10. **MVP vs. Futuro:** Detalhado em `IMPLEMENTATION_PLAN.md` (ex.: MVP = 1 loja piloto, Pix via 1 gateway, e-mail transacional, entrega individual em kits; Futuro = múltiplas lojas self-service, WhatsApp ativo, antivírus assíncrono avançado, domínio customizado automático, colaboradores granulares).

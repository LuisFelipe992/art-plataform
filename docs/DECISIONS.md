# Registro de Decisões do Produto e Arquitetura

**Versão:** 1.1.0  
**Data:** 28/12/2026  
**Origem:** Consolidado a partir de `aiox_art_platform_docs_v1` + Análise Sprint 0  

---

## 1. Decisões Confirmadas (Aprovadas)

| ID | Decisão | Estado | Observação |
|---|---|---|---|
| **D-001** | Vender artes digitais prontas e receber encomendas personalizadas | Aprovada | — |
| **D-002** | Encomendas aceitam preço fixo e orçamento manual | Aprovada | — |
| **D-003** | Entrega por plataforma e notificações e-mail/WhatsApp | Aprovada | E-mail é base; WhatsApp condicional à escolha de provedor e consentimento |
| **D-005** | Cada loja terá identidade própria com elementos-base discretos comuns | Aprovada | Tokens JSONB validados; sem CSS arbitrário |
| **D-006** | Checkout de produtos permite compra como visitante | Aprovada | Token forte em hash; conta opcional/posterior |
| **D-007** | Idioma inicial `pt-BR` | Aprovada | Estrutura preparada para i18n futura |
| **D-008** | Carrinho de produtos e fluxo de encomendas separados | Aprovada | `order_type` distinto (`digital_product` vs `commission`) |
| **D-009** | Estrutura multi-tenant desde o início; piloto com uma loja | Aprovada | `store_id` + RLS em todas as tabelas comerciais |
| **D-010** | Supabase como backend inicial | Aprovada | PostgreSQL, Auth, Storage, Edge Functions |
| **D-011** | Cupons, avaliações verificadas, kits e analytics fazem parte do escopo | Aprovada | — |
| **D-012** | Originais privados; prévias públicas com marca d'água | Aprovada | Buckets separados; download via grant + signed URL |
| **D-013** | Pagamento confirmado apenas server-to-server | Aprovada | Webhook autenticado ou consulta API confiável |

---

## 2. Decisões Propostas na Sprint 0 (Aguardando Aprovação Humana)

| ID | Proposta Técnica / Produto | Alternativa Considerada | Impacto |
|---|---|---|---|
| **DP-001** | **Entrega de Kits (Bundles) no MVP:** entregar lista de arquivos individuais dos produtos incluídos, sem gerar ZIP dinâmico no servidor. | Gerar ZIP sob demanda em Edge Function (risco de timeout/memória). | Elimina risco de OOM no Supabase e simplifica `download_grants`. |
| **DP-002** | **Reserva de Cupons:** reservar cupom (`status = 'reserved'`) na criação do pedido pendente com expiração vinculada ao prazo do Pix (ex.: 30 min). | Consumir apenas após pagamento (risco de overselling em concorrência). | Garante limite exato de uso sob concorrência. |
| **DP-003** | **Briefing em Preço Fixo:** exigir preenchimento de briefing mínimo também para encomendas de preço fixo antes de gerar o pedido. | Permitir pagamento antes do briefing. | Evita pedidos pagos sem especificações para o artista produzir. |
| **DP-004** | **Limites Padrão de Download:** `max_downloads = 5`, validade padrão de `30 dias`, com reemissão manual pelo lojista no painel. | Downloads ilimitados ou expiração em 24h. | Equilibra experiência do cliente e controle de abuso. |
| **DP-005** | **Reembolso Total vs. Grants:** reembolso total revoga automaticamente todos os `download_grants` do pedido; reembolso parcial mantém conforme regra da encomenda. | Manter grants ativos após reembolso. | Alinha `PAYMENTS_AND_ORDERS.md` com `SECURITY.md`. |
| **DP-006** | **Encomenda — Aceite e Pedido:** aceite de orçamento é atômico (RPC/Edge Function) e cria imediatamente o `order` tipo `commission` + intenção de pagamento (sinal ou total). | Criar pedido somente após pagamento. | Mantém rastreabilidade financeira e idempotência desde o aceite. |
| **DP-007** | **Superadmin:** criar tabela `platform_admins` separada de `store_members`, com ações registradas em `audit_logs`. | Usar apenas `service_role` ad-hoc no banco. | Permite governança auditável da loja piloto e futuras lojas. |

---

## 3. Decisões Pendentes de Definição Externa (Fornecedores & Políticas)

- **D-004 (Gateway de pagamento):** Escolha entre Asaas, Mercado Pago, Efí (ou equivalente) após validação de KYC, taxas, Pix dinâmico, webhooks e modelo de conta por loja.
- **Provedor de E-mail Transacional:** Escolha (ex.: Resend, Postmark, Amazon SES).
- **Provedor de WhatsApp Business:** Escolha e validação de custos/templates (ex.: Meta Cloud API, Twilio, Zenvia).
- **Hosting do Frontend:** Vercel vs. Cloudflare Pages.
- **Processamento de Imagens:** Estratégia para marca d'água/thumbnail em arquivos pesados (Edge Function vs. worker externo).
- **Política Fiscal:** Definição de emissão de NF-e/NFS-e fora da plataforma no MVP.
- **Identidade da Loja Piloto:** Nome, slug, domínio, paleta inicial e catálogo piloto.

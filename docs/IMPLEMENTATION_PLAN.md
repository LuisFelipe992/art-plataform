# Plano de Implementação (MVP vs. Futuro)

**Versão:** 1.0.0  
**Data:** 28/12/2026  
**Pré-requisito:** Aprovação humana dos entregáveis da Sprint 0 e resolução dos bloqueadores em `OPEN_QUESTIONS.md`.

---

## 1. Escopo MVP vs. Pós-MVP

| Capacidade | MVP (Loja Piloto) | Pós-MVP (Evolução) |
|---|---|---|
| **Tenancy** | Estrutura multi-tenant completa (`store_id` + RLS), 1 loja piloto via seed + 2 tenants de teste | Onboarding self-service de novas lojas, domínios customizados automáticos |
| **Catálogo & Kits** | Produtos digitais, categorias, tags, kits com entrega de arquivos individuais | Geração de ZIP sob demanda (worker externo), variações complexas |
| **Mídia** | Upload privado, prévia com marca d'água via job assíncrono (limites de tamanho definidos) | Pipeline dedicado de alta resolução + antivírus assíncrono (ClamAV/API) |
| **Pagamentos** | 1 gateway (Pix dinâmico + webhook idempotente) via `PaymentProvider` | Múltiplos gateways, cartão de crédito, connected accounts |
| **Encomendas** | Preço fixo (com briefing obrigatório) e orçamento manual versionado, sinal + saldo, revisões e entrega | Aditivos complexos automatizados, fluxos de aprovação multi-etapa |
| **Comunicação** | E-mail transacional (`EmailProvider`) | WhatsApp Business (`WhatsAppProvider`) com templates e opt-in |
| **Admin & Equipe** | `owner` da loja + `platform_admins` | `collaborator` com permissões granulares por módulo |

---

## 2. Roadmap de Sprints e Histórias

### Sprint 1 — Fundação, Tenancy e RLS
- **S1.1:** Setup do repositório, CI, TypeScript estrito, Vitest/Playwright e Supabase local/dev.
- **S1.2:** Migrations `0001` a `0003` (`profiles`, `platform_admins`, `stores`, `store_members`, `store_settings`, `store_themes`, `audit_logs`, `background_jobs`).
- **S1.3:** Suíte automatizada de testes de isolamento Tenant A vs. Tenant B (ver `TENANT_ISOLATION_TEST_PLAN.md`).
- **Critério de Aceite:** 100% dos testes negativos de RLS passando antes de qualquer UI comercial.

### Sprint 2 — Storefront e Design System
- **S2.1:** Sistema de tokens por loja (`store_themes` validado por Zod, sem CSS arbitrário) + layout acessível (WCAG AA).
- **S2.2:** Páginas públicas: Home, Catálogo com busca/filtros, Detalhe do Produto, Kits, Serviços de Encomenda e Páginas Legais.
- **Critério de Aceite:** Apenas produtos `published` de lojas `active` visíveis; LCP/CLS dentro das metas; navegação por teclado funcional.

### Sprint 3 — Painel Administrativo e Catálogo
- **S3.1:** Autenticação de lojista e Dashboard inicial.
- **S3.2:** CRUD de categorias, produtos, kits (com trava anti-ciclo) e preview de tema (`draft` -> `published`).
- **S3.3:** Upload seguro de originais para bucket privado + job assíncrono de thumbnail/marca d'água.
- **Critério de Aceite:** Original inacessível publicamente; upload com MIME inválido rejeitado no servidor.

### Sprint 4 — Carrinho, Checkout Convidado e Pagamentos (Produtos Digitais)
- **S4.1:** Carrinho de produtos digitais (isolado de encomendas) com recálculo server-side.
- **S4.2:** Checkout convidado gerando `orders` + `guest_access_token_hash` + cobrança Pix via `PaymentProvider`.
- **S4.3:** Endpoint de webhook autenticado e idempotente + geração de `download_grants`.
- **S4.4:** Endpoint de download seguro (validação de grant + Signed URL curta + `download_logs`) e vinculação posterior de conta.
- **Critério de Aceite:** Webhook duplicado/inválido não altera estado; frontend não manipula preço; download bloqueado antes de `paid`.

### Sprint 5 — Encomendas Personalizadas
- **S5.1:** CRUD de `commission_services` (fixo ou orçamento) e formulário de briefing com anexos privados.
- **S5.2:** Emissão de orçamentos versionados (`commission_quotes`) e aceite atômico gerando `orders` tipo `commission`.
- **S5.3:** Fluxo de pagamento (integral ou sinal + saldo) e controle de produção (`in_production` -> `review` -> `revisions` -> `delivered`).
- **Critério de Aceite:** Orçamento expirado não é aceito; produção bloqueada até requisito financeiro; saldo pendente visível após sinal.

### Sprint 6 — Marketing, Avaliações e Notificações
- **S6.1:** Cupons com reserva atômica e expiração automática.
- **S6.2:** Avaliações verificadas (1 por `order_item_id` elegível) com resposta do lojista.
- **S6.3:** Integração `EmailProvider` para eventos transacionais (e `WhatsAppProvider` se aprovado).
- **Critério de Aceite:** Concorrência em cupom não excede `max_redemptions`; review não autorizada é rejeitada.

### Sprint 7 — Analytics, Segurança e Go-Live
- **S7.1:** Eventos analíticos minimizados (sem PII) e painel financeiro (bruto, taxas, reembolsos, líquido).
- **S7.2:** Testes E2E completos (Playwright), revisão LGPD, pentest/auditoria de RLS e homologação em Staging.
- **Critério de Aceite:** Checklist de produção 100% assinado.

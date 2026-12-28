# Arquitetura técnica

## 1. Estilo arquitetural
Monólito modular com fronteiras de domínio claras. Não introduzir microsserviços no MVP. O frontend pode ser uma aplicação React única com rotas públicas, administrativas e de cliente.

## 2. Stack proposta
- Frontend: React + TypeScript + Vite.
- UI: biblioteca de componentes acessíveis (decisão final após protótipo), CSS variables/design tokens.
- Backend inicial: Supabase (PostgreSQL, Auth, Storage, Edge Functions).
- Validação: schemas compartilhados/servidor (ex.: Zod) sem confiar em validação client-side.
- Testes: Vitest + Testing Library; Playwright para E2E; testes SQL/RLS.
- Versionamento: GitHub.
- Hosting: Vercel ou Cloudflare Pages, decisão após validar build, rotas e funções.
- Observabilidade: logs do provedor + ferramenta de erro/telemetria a escolher.

## 3. Camadas
1. **Presentation:** páginas, layouts, componentes e estado de interface.
2. **Application:** casos de uso (criar pedido, publicar produto, aceitar orçamento).
3. **Domain:** entidades, regras e estados; sem dependência direta de UI.
4. **Infrastructure:** Supabase clients, gateway adapters, e-mail/WhatsApp adapters, processamento de imagens.

Não colocar lógica financeira, autorização ou geração de acesso a originais apenas em componentes React.

## 4. Módulos
- identity-access
- stores-tenancy
- storefront-theme
- catalog
- media-processing
- cart-checkout
- orders
- payments
- commissions
- delivery-downloads
- customers
- coupons
- reviews
- analytics
- notifications
- audit

## 5. Fluxos separados
- **Produto digital:** catálogo → carrinho de produtos → checkout convidado → pedido → pagamento → autorização de download.
- **Encomenda:** página de serviço → briefing/solicitação → preço fixo ou orçamento → aceite → pedido de encomenda → pagamento(s) → produção → revisão/aprovação → entrega.

Não misturar carrinhos. Pode haver tabelas financeiras compartilhadas, mas o domínio deve preservar `order_type` ou entidade equivalente e regras distintas.

## 6. Multi-tenancy
`stores` é a raiz do tenant. Dados comerciais devem conter `store_id` diretamente ou derivá-lo por relação segura. Para autorização, preferir políticas RLS que validem associação em `store_members` e papel. Não confiar em `store_id` enviado pelo browser sem validação.

O primeiro piloto terá uma loja criada por seed/admin. Não implementar cadastro público irrestrito de novas lojas no MVP.

## 7. Integrações
Definir portas/interfaces para:
- PaymentProvider
- EmailProvider
- WhatsAppProvider
- ImageProcessor

Adaptadores concretos só devem ser implementados depois da escolha e análise documental do fornecedor. Não inventar endpoints ou assumir recursos de split/connected accounts.

## 8. Processamento assíncrono
Geração de prévias, marca d'água, notificações e rotinas demoradas devem ser processadas de modo confiável. Para MVP, avaliar Supabase Edge Functions + fila/tabela de jobs com tentativas e estado; evitar trabalho longo dentro da requisição HTTP. Definir política de retry, idempotência e dead-letter/manual recovery.

## 9. Ambientes
- Local: Supabase CLI/local stack quando viável.
- Development: projeto Supabase não produtivo.
- Staging: gateway sandbox e dados sintéticos.
- Production: projeto separado, segredos e domínio próprios.

## 10. Estrutura sugerida
```text
src/
  app/
  routes/
  components/
    ui/
    storefront/
    admin/
    customer/
  modules/
    auth/
    stores/
    catalog/
    media/
    cart/
    orders/
    payments/
    commissions/
    downloads/
    coupons/
    reviews/
    analytics/
    notifications/
  lib/
  services/
  styles/
supabase/
  migrations/
  functions/
  seed.sql
docs/
tests/
```

## 11. Decisões ainda pendentes
- Gateway e capacidade de onboarding/contas conectadas.
- Provedor de e-mail transacional.
- Provedor WhatsApp Business/API e custos.
- Serviço/biblioteca de processamento de imagens.
- Hosting final.
- Política exata de retenção, limites de upload e downloads.
- Necessidade de autenticação de cliente no MVP além de magic link/link seguro.

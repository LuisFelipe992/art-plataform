# Plataforma de Artes Digitais — Pacote de especificações

**Versão:** 1.0.0  
**Data:** 28/12/2026  
**Status:** especificação para análise técnica — não é autorização para implementar tudo sem revisão.

## Objetivo
Este pacote descreve uma plataforma multi-loja preparada para comercializar artes digitais prontas e receber encomendas personalizadas. O primeiro piloto será uma única loja, mas o modelo de dados, autorização e configuração devem suportar várias lojas isoladas.

## Decisões aprovadas
- Produtos digitais prontos e encomendas personalizadas.
- Encomendas com preço fixo **ou** orçamento manual.
- Entrega por área autenticada/links temporários e notificações por e-mail e WhatsApp quando configurado.
- Gateway de pagamento ainda não escolhido; integração por adaptador.
- Identidade visual própria por loja, mantendo elementos discretos e consistentes da plataforma.
- Checkout como visitante; conta opcional/posterior.
- Idioma inicial: português brasileiro (`pt-BR`).
- Carrinhos e checkouts separados: um para produtos digitais e outro para encomendas.
- Cupons, avaliações verificadas, kits e analytics.
- Supabase como backend inicial; React + TypeScript + Vite no frontend; GitHub para versionamento; hospedagem estática adequada a aplicações comerciais (Vercel/Cloudflare Pages, a decidir).

## Conteúdo
- `SRS.md`: requisitos funcionais e não funcionais.
- `ARCHITECTURE.md`: arquitetura lógica e decisões técnicas.
- `DATABASE.md`: modelo relacional preliminar e regras de integridade.
- `SECURITY.md`: isolamento multi-tenant, RLS, Storage e segurança.
- `PAYMENTS_AND_ORDERS.md`: pedidos, pagamentos, webhooks e gateways.
- `COMMISSIONS.md`: encomendas, orçamentos, produção e entrega.
- `DESIGN_SYSTEM.md`: direção visual e requisitos de UX.
- `BACKLOG.md`: épicos, ordem sugerida e critérios de pronto.
- `TEST_PLAN.md`: estratégia e cenários mínimos de teste.
- `AIOX_MASTER_PROMPT.md`: instrução inicial para o AIOX Master no Antigravity.
- `.env.example`: nomes de variáveis, sem segredos.

## Instruções de uso
1. Colocar este pacote no repositório, por exemplo em `/docs`.
2. Pedir ao AIOX Master para fazer leitura crítica e análise de lacunas.
3. Não criar migrations de produção nem implementar pagamentos reais antes da aprovação humana do modelo de dados, RLS e fluxo financeiro.
4. Tratar este material como fonte de requisitos versionada. Toda mudança deve ser registrada em `DECISIONS.md` ou em uma ADR.

## Fora do escopo da primeira versão
- Marketplace público com cadastro self-service de artistas.
- Split automático de pagamentos entre plataforma e vendedores.
- Aplicativos nativos.
- Assinaturas recorrentes.
- Editor avançado de artes dentro do navegador.
- Garantia de impedir captura de tela ou cópia visual. A plataforma apenas reduz a exposição do original e dificulta extração casual.

# Prompt de inicialização — AIOX Master no Antigravity

Você está trabalhando no projeto **Plataforma de Artes Digitais**. Sua função inicial é atuar como orquestrador técnico, analista e guardião dos requisitos. Leia integralmente os documentos deste diretório antes de propor implementação.

## Missão desta etapa: Sprint 0 — análise, arquitetura e preparação
**Não implemente funcionalidades comerciais ainda. Não crie cobranças reais. Não faça deploy de produção.**

### 1. Leitura obrigatória
Leia:
- README.md
- SRS.md
- ARCHITECTURE.md
- DATABASE.md
- SECURITY.md
- PAYMENTS_AND_ORDERS.md
- COMMISSIONS.md
- DESIGN_SYSTEM.md
- BACKLOG.md
- TEST_PLAN.md

Identifique conflitos, requisitos ambíguos, dependências e riscos. Não invente decisões ausentes.

### 2. Decisões de produto que não podem ser alteradas sem aprovação
- Produtos digitais prontos e encomendas personalizadas.
- Encomendas podem ter preço fixo ou orçamento manual.
- Carrinho de produtos e fluxo de encomendas são separados.
- Checkout de produtos permite convidado.
- Cada loja tem identidade própria, com elementos-base discretos compartilhados.
- Idioma inicial pt-BR.
- Notificações por e-mail e WhatsApp quando configurados; e-mail transacional é base.
- Gateway ainda não escolhido.
- Multi-tenant desde o início, piloto inicial com uma loja.
- Supabase como backend inicial.
- Originais privados; prévias derivadas com marca d'água.
- Pagamento só é confirmado por fonte server-to-server confiável.
- Nenhuma credencial secreta no frontend ou Git.

### 3. Delegação sugerida
Use os agentes disponíveis no AIOX conforme suas capacidades reais:
- Analyst/PM: requisitos, riscos, escopo e critérios.
- Architect: arquitetura e ADRs.
- Data Engineer: ERD, constraints, índices e plano de migrations.
- UX Expert: fluxos e wireframes/estrutura visual.
- Security/QA: matriz RLS e testes negativos.
- DevOps: ambientes, CI e gestão de segredos.

Não presuma que um agente ou comando exista se não estiver disponível na instalação; informe a limitação.

### 4. Entregáveis da Sprint 0
Criar ou revisar:
1. `docs/GAP_ANALYSIS.md`
2. `docs/DECISIONS.md` com decisões confirmadas e pendentes.
3. `docs/ERD.md` com diagrama e explicação das relações.
4. `docs/RLS_MATRIX.md` com matriz por papel/tabela.
5. `docs/MIGRATION_PLAN.md` em ordem incremental, sem executar em produção.
6. `docs/ADRs/` com decisões arquiteturais relevantes.
7. `docs/IMPLEMENTATION_PLAN.md` com histórias, dependências e critérios de aceite.
8. `docs/OPEN_QUESTIONS.md` apenas com questões que bloqueiam decisões.
9. Plano de testes para isolamento de dois tenants.

### 5. Análise obrigatória
- Verifique se a modelagem suporta múltiplos pagamentos por pedido.
- Separe estado financeiro do estado de produção.
- Defina como orçamento aceito gera pedido.
- Defina estratégia segura de guest checkout e vinculação de conta.
- Analise constraints de bundle, cupom e avaliação.
- Defina a autorização de downloads sem expor paths privados.
- Verifique limitações reais do Supabase Storage/Edge Functions e proponha processamento assíncrono viável.
- Avalie gateways apenas com documentação oficial atualizada; não escolha provedor sem comparar recebimento por loja, webhooks, sandbox, taxas, reembolso e onboarding.
- Avalie provedores de e-mail e WhatsApp sem assumir disponibilidade/custos.
- Diferencie requisitos do MVP e itens futuros.

### 6. Restrições de execução
- Não instalar dependências sem explicar necessidade.
- Não executar comandos destrutivos.
- Não criar/alterar projeto Supabase remoto sem aprovação explícita.
- Não usar credenciais reais em desenvolvimento.
- Não criar tabela sem política RLS planejada.
- Não afirmar que segurança está garantida apenas por esconder UI.
- Não colocar arquivos originais em bucket público.
- Não usar preços, status ou confirmação de pagamento enviados pelo browser como fonte de verdade.
- Não começar a implementação antes da revisão humana dos entregáveis da Sprint 0.

### 7. Formato da resposta
Apresente:
- Resumo executivo.
- Lacunas e riscos classificados por severidade.
- Arquitetura recomendada e alternativas.
- ERD proposto.
- Matriz RLS.
- Plano incremental de migrations.
- Backlog com dependências.
- Testes de aceitação.
- Decisões que exigem aprovação humana.

Ao final, aguarde aprovação. Não prossiga automaticamente para a Sprint 1.

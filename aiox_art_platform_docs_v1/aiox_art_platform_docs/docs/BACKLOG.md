# Backlog inicial e plano de execução

## Sprint 0 — descoberta e fundação
- [ ] Revisar todos os documentos.
- [ ] Resolver decisões em aberto.
- [ ] Criar ADRs.
- [ ] Definir stack de UI e hosting.
- [ ] Criar repositório e pipeline.
- [ ] Configurar Supabase dev/local.
- [ ] Criar matriz de permissões.
- [ ] Propor ERD e migrations revisadas.
- [ ] Escrever testes de isolamento antes de dados sensíveis.

**Saída:** arquitetura e plano aprovados. Não construir checkout real nesta sprint.

## Sprint 1 — tenancy e identidade
- [ ] Auth e profiles.
- [ ] Stores e store_members.
- [ ] Helpers de autorização.
- [ ] RLS para duas lojas de teste.
- [ ] Seed de tenant piloto.
- [ ] Testes A/B de isolamento.

## Sprint 2 — storefront e design system
- [ ] Tokens e tema.
- [ ] Home pública.
- [ ] Catálogo e detalhe de produto.
- [ ] Categorias/coleções.
- [ ] Responsividade e acessibilidade.

## Sprint 3 — administração e catálogo
- [ ] Dashboard inicial.
- [ ] CRUD de produtos.
- [ ] Upload seguro.
- [ ] Buckets e políticas.
- [ ] Pipeline de thumbnail/marca d'água.
- [ ] Publicação e preview.

## Sprint 4 — pedido e checkout digital
- [ ] Carrinho.
- [ ] Snapshot de preço.
- [ ] Checkout convidado.
- [ ] Pedido pendente.
- [ ] Gateway sandbox após seleção.
- [ ] Webhook idempotente.
- [ ] Grants de download.

## Sprint 5 — encomendas
- [ ] Serviços fixos e por orçamento.
- [ ] Briefing/anexos.
- [ ] Orçamento versionado.
- [ ] Aceite e criação de pedido.
- [ ] Sinal/saldo.
- [ ] Produção, revisão e entrega.

## Sprint 6 — marketing e comunicação
- [ ] Cupons.
- [ ] Avaliações verificadas.
- [ ] E-mail transacional.
- [ ] WhatsApp após escolha de provedor e validação de consentimento.

## Sprint 7 — analytics e lançamento
- [ ] Eventos minimizados.
- [ ] Relatórios financeiros conciliados.
- [ ] Testes E2E.
- [ ] Revisão LGPD.
- [ ] Testes de segurança.
- [ ] Staging e homologação.
- [ ] Checklist de produção.

## Definition of Done
- Requisito rastreável a teste.
- Validação client-side e server-side conforme risco.
- RLS e autorização testadas.
- Sem segredos no repositório.
- Estados de loading/erro/vazio implementados.
- Responsividade e acessibilidade verificadas.
- Documentação atualizada.
- Revisão humana antes de migrations destrutivas ou deploy de produção.

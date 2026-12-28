# SRS — Especificação de Requisitos de Software

**Produto:** Plataforma de comércio de artes digitais  
**Versão:** 1.0.0  
**Idioma:** pt-BR

## 1. Visão do produto
Aplicação web responsiva para que proprietários administrem uma loja de artes digitais, vendam arquivos prontos e gerenciem encomendas personalizadas. A solução inicia com um tenant piloto e deve ser multi-tenant desde a fundação.

## 2. Perfis e atores
- **Superadministrador da plataforma:** operações globais estritamente necessárias; não acessa conteúdo privado de lojas sem autorização e trilha de auditoria.
- **Proprietário/administrador da loja:** administra somente lojas em que possui associação e permissão.
- **Colaborador:** acesso limitado por papel/permissão, preparado para fase posterior.
- **Cliente:** realiza compras, solicita encomendas, acompanha pedidos e acessa entregáveis próprios.
- **Visitante:** navega no catálogo público e inicia checkout como convidado.

## 3. Decisões de produto confirmadas
1. Vendas de produtos digitais prontos e encomendas personalizadas.
2. Serviços personalizados podem ter preço fixo ou exigir orçamento.
3. Pagamentos por gateway ainda não definido; arquitetura deve permitir provedores intercambiáveis.
4. Cada loja personaliza sua identidade, preservando componentes-base discretos da plataforma.
5. Checkout de produtos digitais como visitante; conta opcional e vinculável depois por fluxo seguro.
6. Notificações por e-mail e WhatsApp quando os canais estiverem configurados e houver consentimento/base legal aplicável. E-mail é o canal transacional padrão.
7. Idioma inicial pt-BR; arquitetura preparada para internacionalização posterior.
8. Carrinho de produtos digitais e fluxo de encomendas são separados. Não misturar os dois no mesmo carrinho/checkout.
9. Funcionalidades desejadas: cupons, avaliações verificadas, kits e analytics.

## 4. Requisitos funcionais

### Loja e personalização
- RF-001 Criar e configurar lojas.
- RF-002 Definir nome, descrição, logotipo, favicon e contatos.
- RF-003 Personalizar cores, fontes permitidas, banners, textos e seções.
- RF-004 Visualizar alterações em modo de prévia antes de publicar.
- RF-005 Salvar rascunho e publicar configuração.
- RF-006 Manter componentes-base e padrões de acessibilidade da plataforma.
- RF-007 Preparar suporte a domínio personalizado, sem exigir no MVP.

### Catálogo e produtos digitais
- RF-010 Criar, editar, arquivar e publicar produtos.
- RF-011 Definir título, descrição, preço, preço promocional, categoria, tags e licença de uso.
- RF-012 Associar imagens públicas de apresentação.
- RF-013 Fazer upload do arquivo original para armazenamento privado.
- RF-014 Gerar thumbnail e prévia com marca d'água por processamento confiável no backend.
- RF-015 Definir formatos e metadados do arquivo entregue.
- RF-016 Criar kits/pacotes com composição explícita de produtos.
- RF-017 Exibir apenas produtos publicados e ativos na loja pública.
- RF-018 Preservar snapshot de nome, preço, descrição/licença relevante no item do pedido.

### Carrinho e checkout de produtos
- RF-020 Adicionar/remover itens e recalcular valores no servidor.
- RF-021 Aplicar cupom conforme regras e limites.
- RF-022 Permitir checkout como visitante, coletando dados mínimos necessários.
- RF-023 Criar pedido pendente e iniciar cobrança no provedor configurado.
- RF-024 Exibir Pix QR Code e código Copia e Cola quando suportado pelo provedor.
- RF-025 Confirmar pagamento somente por consulta confiável/API ou webhook autenticado.
- RF-026 Permitir acesso posterior ao pedido por link seguro enviado ao e-mail ou conta vinculada.
- RF-027 Não exigir cadastro antes da compra.

### Encomendas personalizadas
- RF-030 Cadastrar tipos de serviço/encomenda.
- RF-031 Configurar serviço com preço fixo ou orçamento manual.
- RF-032 Configurar campos de briefing, prazo pretendido e anexos de referência.
- RF-033 Criar solicitação e permitir análise pelo proprietário.
- RF-034 Emitir orçamento versionado com preço, escopo, prazo, revisões incluídas, validade e condições.
- RF-035 Permitir aceite/recusa do orçamento pelo cliente.
- RF-036 Gerar pedido específico de encomenda após aceite ou contratação de serviço fixo.
- RF-037 Suportar pagamento integral ou sinal + saldo, conforme política da loja.
- RF-038 Controlar produção, envio de prévia, aprovação, revisões e conclusão.
- RF-039 Registrar mensagens, alterações de status e histórico.
- RF-040 Entregar arquivo final por área do cliente/link temporário e notificar por e-mail/WhatsApp quando configurado.
- RF-041 Separar estado financeiro do estado de produção.
- RF-042 Congelar escopo, valor, prazo e revisões aceitos; mudanças posteriores exigem aditivo/novo orçamento.

### Pagamentos e pedidos
- RF-050 Criar adaptador de gateway independente do domínio de pedidos.
- RF-051 Armazenar credenciais do provedor apenas em segredo de backend.
- RF-052 Registrar transações, taxas, valores bruto/líquido, moeda e estado.
- RF-053 Processar webhooks com validação de autenticidade e idempotência.
- RF-054 Registrar eventos do gateway sem permitir que o frontend altere estado financeiro.
- RF-055 Suportar reembolso quando disponível no provedor e autorizado.
- RF-056 Permitir mais de uma transação por pedido (ex.: sinal e saldo).
- RF-057 Não presumir que todos os gateways suportam contas conectadas, split ou recebimento direto por tenant. Validar capacidade e contrato do provedor escolhido.

### Entrega e downloads
- RF-060 Manter originais em bucket privado.
- RF-061 Autorizar downloads no backend após validar pagamento, pedido, item e cliente.
- RF-062 Gerar URL assinada de curta duração ou proxy autenticado.
- RF-063 Registrar logs de emissão e uso de download, evitando armazenar dados excessivos.
- RF-064 Permitir limite de downloads configurável e reemissão controlada.
- RF-065 Não prometer proteção absoluta contra captura de tela, gravação ou reprodução visual.

### Clientes, comunicação e avaliações
- RF-070 Registrar cliente por loja com e-mail e dados estritamente necessários.
- RF-071 Permitir compra como convidado e posterior vinculação segura a conta.
- RF-072 Disponibilizar consulta de pedidos e entregáveis via autenticação ou link de acesso seguro.
- RF-073 Enviar e-mails transacionais.
- RF-074 Integrar WhatsApp somente após escolha de provedor, configuração e observância de consentimento/regras aplicáveis.
- RF-075 Permitir preferências de comunicação e descadastro de marketing.
- RF-076 Permitir avaliação vinculada a item de pedido pago/entregue.
- RF-077 Permitir resposta e moderação pelo proprietário, com trilha de auditoria.

### Marketing e analytics
- RF-080 Criar cupons percentuais ou fixos, com validade, limites e escopo.
- RF-081 Validar e reservar/aplicar cupom no servidor para evitar concorrência e abuso.
- RF-082 Registrar eventos analíticos minimizados e vinculados ao tenant.
- RF-083 Exibir vendas, pedidos, produtos mais vendidos, ticket médio e evolução temporal.
- RF-084 Separar faturamento bruto, taxas, reembolsos e líquido recebido.
- RF-085 Calcular conversão somente quando eventos e denominadores forem confiáveis; indicar limitações.

### Administração e auditoria
- RF-090 Gerenciar membros e permissões da loja.
- RF-091 Registrar alterações críticas, especialmente preço, pagamento, permissões, publicação e entrega.
- RF-092 Exportar relatórios autorizados.
- RF-093 Configurar termos, política de privacidade, entrega, licenças e reembolso.
- RF-094 Permitir suspensão/arquivamento de loja conforme papel de plataforma.

## 5. Regras de negócio
- RN-001 Toda entidade comercial pertence a um `store_id`.
- RN-002 A autorização é aplicada no backend e no banco; esconder elementos no frontend não é controle de segurança.
- RN-003 Somente produtos publicados podem ser comprados.
- RN-004 Original nunca é público.
- RN-005 Download pago só é liberado após confirmação confiável.
- RN-006 Webhooks repetidos não duplicam efeitos.
- RN-007 Pedido mantém snapshot comercial no momento da compra.
- RN-008 Orçamento possui versão, validade e aceite registrado.
- RN-009 Financeiro e produção têm estados independentes.
- RN-010 Avaliação exige compra verificável do produto/serviço.
- RN-011 Cupom é validado no servidor.
- RN-012 Um tenant não lê nem altera dados de outro tenant.
- RN-013 Carrinho de produtos e solicitação/checkout de encomendas são fluxos separados.
- RN-014 A conta de recebimento é da loja/proprietário conforme capacidade do gateway; a plataforma não deve reter ou dividir valores por padrão.
- RN-015 Mudanças de escopo de encomenda após aceite exigem registro e concordância.

## 6. Requisitos não funcionais
- RNF-001 Layout responsivo e acessível.
- RNF-002 HTTPS em todos os ambientes publicados.
- RNF-003 TypeScript com verificação estrita.
- RNF-004 Componentes e módulos desacoplados por domínio.
- RNF-005 RLS e testes de isolamento multi-tenant.
- RNF-006 Segredos nunca enviados ao bundle do frontend.
- RNF-007 Testes automatizados para pagamentos, autorização e downloads.
- RNF-008 Logs estruturados sem dados pessoais desnecessários.
- RNF-009 Backup e procedimento de restauração documentados.
- RNF-010 Metas de Core Web Vitals: LCP <= 2,5s e CLS <= 0,1 no p75 em condições de medição definidas; metas sujeitas a validação.
- RNF-011 Compatibilidade com navegadores modernos e dispositivos móveis.
- RNF-012 Observância à LGPD e minimização de dados.

## 7. Fora do escopo do MVP
Marketplace self-service, split automático, assinaturas, app nativo, editor de arte no navegador e proteção absoluta contra cópia.

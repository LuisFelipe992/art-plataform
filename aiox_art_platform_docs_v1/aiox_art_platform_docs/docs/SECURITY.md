# Segurança, isolamento multi-tenant e LGPD

## 1. Princípios
- Negar por padrão.
- Menor privilégio.
- Autorização no backend e no PostgreSQL via RLS.
- Separar segredos de dados públicos.
- Registrar operações críticas.
- Minimizar dados pessoais.

## 2. RLS
Ativar RLS em todas as tabelas expostas pela API. Criar helpers SQL seguros para verificar membership/role sem recursão de políticas. Políticas devem validar `store_id` e associação ativa em `store_members`.

Matriz inicial:
- Visitante: SELECT apenas de lojas públicas e produtos publicados; criar checkout por Edge Function/API controlada, nunca inserir livremente em tabelas internas.
- Cliente: SELECT dos próprios pedidos/solicitações/entregáveis, com verificação por user_id ou mecanismo de guest access seguro.
- Proprietário: CRUD apenas em lojas em que é membro com papel/permissão compatível.
- Colaborador: permissões explícitas por módulo.
- Service role: somente backend; nunca frontend.

Testar casos positivos e negativos com dois tenants A e B.

## 3. Storage
Buckets:
- `store-assets`: público somente para logos/banners aprovados.
- `product-previews`: público para imagens derivadas e com marca d'água.
- `product-originals`: privado.
- `commission-references`: privado.
- `commission-deliverables`: privado.

Path recomendado: `{store_id}/{entity_id}/{file_id}`. O path não é autorização; sempre verificar ownership e relação com pedido.

## 4. Downloads
1. Cliente solicita download.
2. Backend valida grant, pedido, item, pagamento, tenant, expiração, limite e revogação.
3. Backend emite signed URL de curta duração ou transmite o arquivo por endpoint autenticado.
4. Registrar resultado.
5. Não expor path privado nem service role.

Não existe proteção absoluta contra captura de tela ou cópia de conteúdo já exibido. A estratégia é não expor originais, reduzir resolução das prévias, aplicar marca d'água e limitar acesso aos arquivos finais.

## 5. Uploads
- Validar extensão, MIME real e tamanho no servidor.
- Gerar nome interno aleatório; não confiar no nome fornecido.
- Considerar antivírus/malware scanning para anexos.
- Rejeitar formatos executáveis e arquivos não suportados.
- Limitar dimensões e tamanho.
- Processar imagens fora do request principal.
- Nunca permitir SVG arbitrário sem sanitização; pode conter conteúdo ativo.
- Não executar arquivos enviados.

## 6. Pagamentos e webhooks
- Segredos em Supabase Vault/secret manager ou configuração de secrets de Edge Functions.
- Verificar assinatura/autenticidade conforme documentação do provedor.
- Idempotência por evento e por operação.
- Não confiar em redirect de sucesso do navegador.
- Validar valor, moeda, referência do pedido e conta/tenant.
- Redigir payloads para não guardar dados sensíveis.
- Proteger contra replay e transições inválidas.

## 7. Guest checkout
- Token de acesso aleatório, forte, armazenado somente como hash.
- Expiração e escopo restrito ao pedido.
- Não usar número sequencial de pedido como segredo.
- Não revelar existência de e-mail/cliente em respostas públicas.
- Permitir vinculação posterior a conta autenticada por prova de posse do e-mail.

## 8. LGPD
- Definir controlador/operador e responsabilidades contratuais.
- Coletar apenas dados necessários.
- Registrar consentimento quando necessário, separado de comunicações transacionais.
- Disponibilizar canal para direitos dos titulares.
- Definir retenção e descarte, respeitando obrigações legais.
- Não usar analytics para rastreamento excessivo.
- Política de privacidade e termos revisados antes de produção.

## 9. Testes obrigatórios
- Tenant A não acessa registros/arquivos do tenant B.
- Cliente não acessa pedido de outro cliente.
- Download expirado/revogado/sem pagamento é negado.
- Repetição de webhook não duplica pagamento/entrega.
- Frontend não consegue alterar preço ou estado financeiro.
- Usuário sem papel não altera integração ou credenciais.

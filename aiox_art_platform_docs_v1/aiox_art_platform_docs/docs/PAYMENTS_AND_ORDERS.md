# Pedidos, pagamentos e recebimentos

## 1. Decisão de domínio
Carrinho de produtos digitais e fluxo de encomendas são separados. A camada de pedidos/pagamentos pode ser compartilhada, mas cada pedido deve indicar seu tipo e obedecer às regras correspondentes.

## 2. Pedido de produto digital
1. Frontend envia IDs de produtos e cupom, não preços confiáveis.
2. Backend valida disponibilidade, preço atual, tenant, cupom e moeda.
3. Backend calcula subtotal/desconto/total.
4. Cria order `digital_product` e snapshots de itens.
5. Cria cobrança no provedor.
6. Cliente paga.
7. Webhook autenticado ou consulta server-to-server confirma.
8. Atualiza pagamento e pedido em transação idempotente.
9. Cria grants de download.
10. Dispara notificações.

## 3. Encomenda
- Serviço de preço fixo: cliente envia briefing, sistema apresenta preço e condições; pedido é criado após confirmação de contratação.
- Serviço por orçamento: solicitação → orçamento versionado → aceite → pedido.
- Pagamento integral ou sinal/saldo conforme configuração.
- Pagamentos podem ser múltiplos, cada um associado ao pedido.
- Estado de produção não é inferido apenas pelo estado financeiro.

## 4. Estados sugeridos
Order:
`draft`, `pending_payment`, `partially_paid`, `paid`, `processing`, `completed`, `cancelled`, `expired`, `partially_refunded`, `refunded`.

Payment:
`created`, `pending`, `authorized`, `paid`, `failed`, `expired`, `cancelled`, `partially_refunded`, `refunded`, `unknown`.

Commission production:
`requested`, `quoted`, `awaiting_acceptance`, `awaiting_payment`, `in_production`, `review`, `revision_requested`, `approved`, `delivered`, `completed`, `rejected`, `cancelled`, `expired`.

Validar transições em backend; não aceitar qualquer mudança arbitrária enviada pelo cliente.

## 5. Gateway adapter
Interface conceitual:
```ts
interface PaymentProvider {
  createPixPayment(input: CreatePaymentInput): Promise<PixPayment>;
  getPaymentStatus(providerPaymentId: string): Promise<PaymentStatus>;
  refundPayment?(input: RefundInput): Promise<RefundResult>;
  verifyWebhook(request: Request): Promise<VerifiedWebhookEvent>;
}
```
A interface final deve refletir capacidades reais de cada provedor. Não exigir refund se o provedor não suportar via API.

## 6. Seleção do gateway
Ainda pendente. Avaliar pelo menos Asaas, Mercado Pago e Efí considerando:
- Sandbox e documentação.
- Conta individual por loja ou fluxo de connected accounts.
- Pix dinâmico e confirmação.
- Webhooks e segurança.
- Reembolsos.
- Taxas e prazos de liquidação.
- Requisitos de onboarding/KYC.
- Limites e suporte.
- Compatibilidade com o modelo multi-tenant.

Não afirmar que o dinheiro irá diretamente para cada proprietário até validar o modelo contratual e técnico do gateway.

## 7. Webhooks
- Validar assinatura/autenticidade.
- Persistir evento recebido com chave idempotente.
- Responder rapidamente e processar com segurança.
- Tratar eventos fora de ordem consultando estado atual quando necessário.
- Não permitir regressão de `paid` para `pending` por evento antigo.
- Conciliar periodicamente pagamentos pendentes.
- Criar grants somente após estado financeiro confiável.

## 8. Cupons
Validar no servidor; controlar concorrência. Definir se cupom é reservado durante checkout ou consumido após pagamento. Expiração de pagamento deve liberar reserva se houver política de reserva.

## 9. Reembolsos
Registrar solicitação, autorização, evento do gateway, valor reembolsado e efeito nos grants. Política de revogação de downloads após reembolso deve ser explícita e compatível com termos/legislação; não presumir que arquivo já baixado possa ser recuperado.

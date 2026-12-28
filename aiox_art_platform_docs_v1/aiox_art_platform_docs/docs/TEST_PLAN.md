# Plano de testes

## 1. Pirâmide
- Unitários: regras de preço, cupom, estados, orçamento, permissões.
- Integração: Supabase, RLS, Storage, gateway sandbox, notificações.
- E2E: jornadas completas de comprador e proprietário.
- Segurança: isolamento tenant, IDOR, abuso de download, replay de webhook.

## 2. Cenários críticos
### Multi-tenant
- Tenant A não lê/edita produto, pedido, cliente ou arquivo de B.
- Membro removido perde acesso.
- Papel sem permissão não altera configuração de pagamento.

### Catálogo e mídia
- Produto rascunho não aparece publicamente.
- Original não pode ser obtido sem grant.
- Upload com MIME divergente ou tamanho excessivo é rejeitado.
- Falha no processamento não publica prévia incompleta.

### Checkout e pagamento
- Preço enviado pelo cliente é ignorado; backend recalcula.
- Pedido não pago não libera download.
- Webhook duplicado não duplica pagamento nem grant.
- Webhook inválido é rejeitado.
- Evento antigo não regride pagamento confirmado.
- Valor/moeda/referência divergentes não confirmam pedido.
- Pagamento expirado não libera arquivo.

### Guest checkout
- Link de pedido tem entropia, hash no banco, expiração e escopo.
- Token não permite consultar outros pedidos.
- E-mail não revela se existe cliente cadastrado.
- Vinculação a conta exige prova de posse.

### Encomendas
- Orçamento expirado não pode ser aceito.
- Aceite registra versão e snapshot.
- Sinal pago não marca saldo como quitado.
- Revisão adicional respeita contrato/escopo.
- Entregável só é acessível ao cliente autorizado.

### Cupons, reviews e analytics
- Limites de cupom resistem a requisições concorrentes.
- Review exige item elegível pago/entregue.
- Eventos não contêm PII desnecessária.
- Analytics diferencia bruto, taxa, reembolso e líquido.

## 3. Testes manuais de UX
- Celular pequeno, tablet e desktop.
- Navegação por teclado.
- Leitor de tela nos fluxos críticos.
- Estados vazios, erros de rede e falhas de pagamento.
- Formulários longos e upload interrompido.

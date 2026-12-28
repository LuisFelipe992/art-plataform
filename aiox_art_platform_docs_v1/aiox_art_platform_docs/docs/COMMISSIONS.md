# Módulo de encomendas personalizadas

## 1. Tipos comerciais
- **Preço fixo:** serviço com valor e condições definidos.
- **Orçamento manual:** cliente envia briefing e o proprietário responde com proposta.

## 2. Briefing
Campos configuráveis por serviço:
- Tipo de arte/estilo.
- Descrição e objetivo.
- Dimensões/formato.
- Referências anexadas.
- Prazo desejado (não necessariamente garantido).
- Uso pretendido/licença.
- Campo livre.

Validar tamanho, MIME e quantidade de anexos. Anexos são privados.

## 3. Orçamento
Cada versão deve registrar:
- Valor total e moeda.
- Sinal/entrada e saldo, se aplicável.
- Escopo e entregáveis.
- Prazo estimado e marco inicial do prazo.
- Número de revisões incluídas.
- Itens não incluídos.
- Validade.
- Termos/licença.
- Data e identidade do aceite.

Orçamento aceito é imutável. Alterações geram nova versão/aditivo.

## 4. Produção
Fluxo recomendado:
`requested → quoted/accepted → awaiting_payment → in_production → review → revision_requested → review → approved → delivered → completed`.

Estados de pagamento ficam em `orders/payments`, não duplicados na solicitação.

## 5. Revisões
- Registrar pedido de revisão e descrição.
- Contar revisões conforme escopo aceito.
- Revisão adicional pode exigir orçamento complementar.
- Não apagar versões anteriores de prévias/entregáveis quando houver necessidade de histórico.

## 6. Entrega
- Arquivos finais em bucket privado.
- Grant de download associado ao cliente e à encomenda.
- Notificação por e-mail; WhatsApp apenas quando canal estiver configurado e permitido.
- Registrar data de entrega e versão.
- Cliente pode confirmar recebimento/aprovação.

## 7. Critérios de aceitação
- Não é possível iniciar produção antes dos requisitos comerciais configurados serem satisfeitos.
- Orçamento expirado não pode ser aceito.
- Duplo clique/dupla submissão não cria dois pedidos.
- Cliente só acessa a própria encomenda.
- Proprietário só acessa encomendas da própria loja.
- Saldo pendente permanece visível mesmo após pagamento do sinal.

# ADR-002: Separação de Fluxos (Digital vs. Encomenda) e Estados (Financeiro vs. Produção)

**Status:** Proposta (Sprint 0)  
**Data:** 28/12/2026  

## Contexto
Produtos digitais têm entrega imediata após pagamento integral, enquanto encomendas personalizadas podem exigir orçamento manual, pagamento em duas etapas (sinal + saldo), revisões e aprovação antes da entrega final.

## Decisão
1. Manter **carrinhos e fluxos de contratação separados** (`digital_product` vs. `commission`), diferenciados explicitamente por `orders.order_type` e restringidos por constraint em `order_items`.
2. Manter **múltiplos pagamentos por pedido** (`orders` 1:N `payments`) para suportar sinal + saldo.
3. Separar **estado financeiro** (`orders.status` / `payments.status`) do **estado de produção** (`commission_requests.status`), sem inferir um diretamente do outro.

## Alternativas Consideradas
- Carrinho único misturando produtos prontos e encomendas: rejeitado por gerar ambiguidade tributária, de entrega e de pagamento parcial.

## Consequências
- **Positivas:** auditoria financeira limpa, suporte nativo a sinal + saldo e orçamentos versionados imutáveis.
- **Negativas:** exige validação explícita na transição para `in_production` para checar se a regra financeira da loja (integral ou sinal) foi satisfeita.

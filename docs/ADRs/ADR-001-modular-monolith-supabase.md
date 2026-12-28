# ADR-001: Monólito Modular com Supabase e Multi-tenancy por RLS

**Status:** Proposta (Sprint 0)  
**Data:** 28/12/2026  

## Contexto
A plataforma inicia com uma loja piloto, mas exige isolamento multi-tenant desde a fundação, baixa complexidade operacional no MVP e segurança estrita no acesso a dados comerciais e arquivos privados.

## Decisão
Adotar **Monólito Modular** no frontend (React + TypeScript + Vite) com fronteiras de domínio claras (`modules/*`), apoiado por **Supabase** (PostgreSQL + RLS + Auth + Storage + Edge Functions), tendo `stores` como raiz de tenant (`store_id`) e `store_members` como fonte de autorização.

## Alternativas Consideradas
1. **Microsserviços separados (Catálogo, Pagamentos, Encomendas):** rejeitado pelo overhead operacional, latência e custo desnecessários no MVP.
2. **Banco separado por loja (database-per-tenant):** rejeitado pela complexidade de migrations, custo por tenant e dificuldade de operação inicial.

## Consequências
- **Positivas:** entrega rápida, transacionalidade ACID entre pedidos/cupons/pagamentos, isolamento garantido no banco via RLS.
- **Negativas / Cuidados:** exige disciplina para não vazar lógica financeira para componentes React e obriga testes automatizados de RLS entre Tenant A e Tenant B em toda alteração de schema.

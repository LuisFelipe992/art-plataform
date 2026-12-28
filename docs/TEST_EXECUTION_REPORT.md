# Relatório de Execução de Testes — Sprint 0 (Revisão Técnica 3)

**Data:** 28/12/2026  
**Ambiente:** Local (`node v24.13.0`, sem `supabase` CLI / `psql` instalados; migrations **não** executadas conforme restrição da Sprint 0).

---

## 1. Comando Executado

```powershell
node --test tests/sprint0-domain-contracts.test.mjs tests/sprint0-rls-integration.test.mjs
```

---

## 2. Resultado Real Observado

| Métrica | Valor |
|---|---|
| **Total de testes** | 36 |
| **Passaram (`pass`)** | **6** (Suíte de contratos de domínio sem banco: `tests/sprint0-domain-contracts.test.mjs`) |
| **Falharam (`fail`)** | **0** |
| **Ignorados (`skipped`)** | **30** (`T-01` a `T-30` em `tests/sprint0-rls-integration.test.mjs`) |
| **Duração** | `217.67 ms` |

### Detalhamento dos 6 Testes Executados e Aprovados
1. `T-27`: estado `unknown` bloqueia `download_grants` e permite conciliação posterior para `paid`.
2. `T-28`: pedido `completed` não regride com eventos atrasados (`pending_payment`, `expired`, `cancelled`), aceitando apenas `partially_refunded`/`refunded`.
3. `T-21`: estados `disputed` e `chargeback` bloqueiam emissão de `download_grants`.
4. `T-23`: claim atômico de webhook permite apenas 1 worker concorrente por `(payment_connection_id, provider_event_id)`.
5. `T-29`: snapshot de kit (`bundle_items_snapshot`) preserva `version = 1` e `checksum` original após substituição do arquivo no catálogo por `v2`.
6. `T-19 & T-30`: detecção de magic bytes rejeita SVG disfarçado de PNG e bloqueia ZIP em `commission-references`.

### Motivo dos 30 Testes `SKIPPED` (`T-01` a `T-30`)
Os 30 testes de integração contra PostgreSQL/RLS/Storage estão **escritos e executáveis**, mas foram marcados como **`SKIPPED`** porque:
1. As restrições explícitas da Sprint 0 proíbem executar migrations e alterar Supabase remoto antes da aprovação humana.
2. Não há instância local de Supabase/PostgreSQL com as migrations aplicadas neste ambiente.

> **Declaração de Transparência:** Nenhum teste de banco/RLS/Storage ao vivo foi declarado como aprovado. A aprovação definitiva de `T-01` a `T-30` ocorrerá na **Sprint 1** imediatamente após aprovação humana e aplicação das migrations `0001` a `0010` + `seed.sql` em ambiente local/dev com dois tenants (`store_a` e `store_b`).

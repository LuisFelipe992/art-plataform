# Relatório da Sprint 1 — Fundação, Identidade e Multi-tenancy

**Versão:** 1.0.0  
**Data:** 28/12/2026  
**Status:** Concluída — Todos os testes de build, unidade/UI e os **9 cenários reais de isolamento RLS** executados e aprovados no Supabase local.

---

## 1. Entregáveis Implementados

### Ambiente & Build
- Repositório Git inicializado (`git init`), [`.gitignore`](file:///c:/xampp/htdocs/art-plataform/.gitignore), [`.env.example`](file:///c:/xampp/htdocs/art-plataform/.env.example) (sem segredos) e [`README.md`](file:///c:/xampp/htdocs/art-plataform/README.md).
- Projeto **React 19 + TypeScript (strict) + Vite 6** configurado em [`package.json`](file:///c:/xampp/htdocs/art-plataform/package.json), [`tsconfig.json`](file:///c:/xampp/htdocs/art-plataform/tsconfig.json) e [`vite.config.ts`](file:///c:/xampp/htdocs/art-plataform/vite.config.ts).
- Supabase CLI (`supabase` devDependency) e [`supabase/config.toml`](file:///c:/xampp/htdocs/art-plataform/supabase/config.toml).

### Banco de Dados (Migrations `0001` a `0003` — sem tabelas comerciais)
- [`0001_extensions_and_helpers.sql`](file:///c:/xampp/htdocs/art-plataform/supabase/migrations/0001_extensions_and_helpers.sql): `pgcrypto`, `set_updated_at()`, `prevent_store_id_update()`.
- [`0002_identity_and_tenancy.sql`](file:///c:/xampp/htdocs/art-plataform/supabase/migrations/0002_identity_and_tenancy.sql): `profiles`, `platform_admins`, `stores`, `store_members`, `store_settings`, `store_themes`, helpers `is_platform_admin()` e `is_store_member()` (`STABLE SECURITY DEFINER`, `search_path` fixo), trigger `prevent_last_owner_removal()`, trigger `handle_new_user()`, views públicas `public_storefront_settings` e `public_storefront_themes` (`OWNER TO storefront_view_owner`, `security_invoker = false`) e políticas RLS restritas a `owner` no MVP.
- [`0003_audit_and_jobs.sql`](file:///c:/xampp/htdocs/art-plataform/supabase/migrations/0003_audit_and_jobs.sql): `audit_logs`, `background_jobs` e RPC `create_store_with_owner(p_name, p_slug, p_description)`.

### Autenticação, Multi-tenancy & Interface Inicial (`DESIGN_SYSTEM.md`)
- [`src/styles/tokens.css`](file:///c:/xampp/htdocs/art-plataform/src/styles/tokens.css): tokens visuais e layout responsivo/acessível.
- [`src/lib/supabase.ts`](file:///c:/xampp/htdocs/art-plataform/src/lib/supabase.ts): cliente Supabase usando apenas variáveis públicas `VITE_SUPABASE_*`.
- [`src/modules/auth/AuthContext.tsx`](file:///c:/xampp/htdocs/art-plataform/src/modules/auth/AuthContext.tsx) e [`ProtectedRoute.tsx`](file:///c:/xampp/htdocs/art-plataform/src/modules/auth/ProtectedRoute.tsx).
- Telas: [`LoginPage.tsx`](file:///c:/xampp/htdocs/art-plataform/src/modules/auth/LoginPage.tsx), [`RegisterPage.tsx`](file:///c:/xampp/htdocs/art-plataform/src/modules/auth/RegisterPage.tsx), [`ForgotPasswordPage.tsx`](file:///c:/xampp/htdocs/art-plataform/src/modules/auth/ForgotPasswordPage.tsx) e [`DashboardPage.tsx`](file:///c:/xampp/htdocs/art-plataform/src/modules/stores/DashboardPage.tsx) (seleção de loja ativa, criação de loja via RPC e logout).

---

## 2. Evidências Reais de Execução

| Verificação | Comando | Resultado Real |
|---|---|---|
| **TypeScript (`strict`)** | `npm.cmd run typecheck` | **Passou** (`0` erros) |
| **Build de produção** | `npm.cmd run build` | **Passou** (`dist/` gerado em `8.75s`) |
| **Testes Vitest (UI + Zod)** | `npm.cmd test` | **Passou** (`3 passed (3)` em `tests/sprint1-ui-and-schema.test.tsx`) |
| **Contratos de Domínio** | `node --test tests/sprint0-domain-contracts.test.mjs` | **Passou** (`6 passed (6)`) |
| **Supabase Local** | `npx.cmd supabase start` / `supabase db reset` | **Passou** (`0001`, `0002`, `0003` aplicadas em PostgreSQL 15 local) |
| **9 Cenários RLS Ao Vivo** | `node --test tests/sprint1-rls-live.test.mjs` | **Passou (`10 passed, 0 failed, 0 skipped` em `2.03s`)** |

### Detalhamento dos 9 Cenários Executados no Supabase Local (`store_a` vs `store_b`)
1. `anon` bloqueado em `store_settings`, `store_themes`, `store_members` e `audit_logs`. ✔
2. `owner_a` acessa `store_settings` da própria loja (`store_a`). ✔
3. `owner_a` bloqueado ao ler `store_settings` ou atualizar `stores` da `store_b`. ✔
4. Tentativa de alterar `store_id` rejeitada pelo trigger `prevent_store_id_update()`. ✔
5. Tentativa de escalada em `platform_admins` e inserção cross-tenant em `store_members` rejeitadas por RLS. ✔
6. Remoção e rebaixamento do último `owner` ativo bloqueados pelo trigger `prevent_last_owner_removal()`. ✔
7. `anon` bloqueado ao chamar `create_store_with_owner` (`REVOKE ALL FROM PUBLIC`). ✔
8. `anon` lê `stores` ativas e a view pública `public_storefront_settings`, sem acessar tabelas base privadas. ✔
9. Slug duplicado (`UNIQUE`) e slug fora do regex (`CHECK`) rejeitados no PostgreSQL. ✔

---

## 3. Decisão / Ajuste Técnico Registrado na Sprint 1
- **Views Públicas (`0002_identity_and_tenancy.sql`):** Ao executar os testes ao vivo, identificou-se que a role `storefront_view_owner` (`NOLOGIN`, não-superusuário) precisa de política `FOR SELECT TO storefront_view_owner` em `stores`, `store_settings` e `store_themes`, além de `GRANT CREATE ON SCHEMA public` temporário (revogado logo após `ALTER VIEW ... OWNER TO`). Isso garante que `anon` leia apenas as views filtradas (`public_storefront_settings` / `public_storefront_themes`) sem ter acesso direto às tabelas base.

## 4. Pendências e Riscos para Sprint 2
1. **Aviso de chunk size no Vite:** Bundle principal gerou `566.92 kB` (otimizar com `React.lazy` por rota na Sprint 2).
2. **Execução de scripts `.ps1`:** PowerShell local bloqueia `npm.ps1`/`npx.ps1`; documentado uso de `npm.cmd`/`npx.cmd` no `README.md`.

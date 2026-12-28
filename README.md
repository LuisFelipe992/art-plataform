# Ateliê Digital — Plataforma Multi-Tenant de Artes Digitais

Plataforma web em **React + TypeScript + Vite** com backend **Supabase** (PostgreSQL + RLS + Auth + Storage) para comercialização de artes digitais e encomendas personalizadas.

## Pré-requisitos
- Node.js 20+ (`npm.cmd` no Windows PowerShell caso `ExecutionPolicy` restrinja `.ps1`)
- Docker Desktop (para Supabase local via CLI)

## Inicialização Local

1. **Instalar dependências:**
   ```bash
   npm install
   ```

2. **Subir Supabase local e aplicar migrations:**
   ```bash
   npx supabase start
   ```
   Copie `API URL` e `anon key` exibidos pelo comando para `.env` (baseado em `.env.example`):
   ```bash
   cp .env.example .env
   ```

3. **Rodar aplicação web:**
   ```bash
   npm run dev
   ```

4. **Verificação de tipos, build e testes:**
   ```bash
   npm run typecheck
   npm run build
   npm test
   ```

5. **Testes de isolamento multi-tenant (Supabase local):**
   Defina `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` (valores locais gerados pelo `supabase start`) e execute:
   ```bash
   node --test tests/sprint1-rls-live.test.mjs
   ```

## Documentação Arquitetural
Toda a especificação técnica e decisões estão versionadas em [`docs/`](docs/ERD.md).

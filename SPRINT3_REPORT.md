# Relatório da Sprint 3 — Administração, Catálogo e Upload Seguro

**Versão:** 1.0.0  
**Data:** 28/12/2026  
**Status:** Concluída e validada localmente.

---

## 1. Entregáveis Implementados
- **Migration `0005` ([0005_storage_buckets_and_policies.sql](file:///c:/xampp/htdocs/art-plataform/supabase/migrations/0005_storage_buckets_and_policies.sql)):** Criação dos 5 buckets (`store-assets`, `product-previews`, `product-originals`, `commission-references`, `commission-deliverables`) e políticas RLS de `storage.objects`:
  - `product-originals`, `commission-references`, `commission-deliverables` privados.
  - `store-assets` bloqueia `.svg` (anti-XSS).
  - `product-previews` escrita restrita exclusivamente ao `service_role`.
- **Validação & Serviços Admin:**
  - [`fileValidation.ts`](file:///c:/xampp/htdocs/art-plataform/src/modules/admin/fileValidation.ts): validação por magic bytes e cálculo de `SHA-256`.
  - [`catalogAdminService.ts`](file:///c:/xampp/htdocs/art-plataform/src/modules/admin/catalogAdminService.ts): CRUD de categorias, produtos (`draft`/`published`/`archived`), upload versionado (`version + 1`, preservando histórico `archived`) e edição/publicação de tema (`draft_config` -> `published_config`).
- **Interface Admin:** [`StoreAdminPanel.tsx`](file:///c:/xampp/htdocs/art-plataform/src/modules/admin/StoreAdminPanel.tsx) integrado ao [`DashboardPage.tsx`](file:///c:/xampp/htdocs/art-plataform/src/modules/stores/DashboardPage.tsx) com prévia ao vivo do tema.

## 2. Evidências Reais dos Testes
- **`npm.cmd run typecheck` + `npm.cmd run build`:** Passou (`0` erros).
- **`npm.cmd test` (`vitest run`):** **7 passed (7)** (`sprint1-ui-and-schema.test.tsx`, `sprint2-theme-and-storefront.test.tsx`, `sprint3-file-validation.test.ts`).
- **`node --test tests/sprint1-rls-live.test.mjs tests/sprint2-catalog-rls-live.test.mjs tests/sprint3-storage-rls-live.test.mjs`:** **18 passed, 0 failed, 0 skipped** no Supabase local.

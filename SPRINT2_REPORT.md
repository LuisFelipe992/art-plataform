# Relatório da Sprint 2 — Storefront e Design System

**Versão:** 1.0.0  
**Data:** 28/12/2026  
**Status:** Concluída e validada localmente.

---

## 1. Entregáveis Implementados
- **Banco de Dados (`0004_catalog_and_bundles.sql`):** [`0004_catalog_and_bundles.sql`](file:///c:/xampp/htdocs/art-plataform/supabase/migrations/0004_catalog_and_bundles.sql) criando `categories`, `products`, `product_media`, `product_files` (privado, apenas `owner`), `bundle_items`, FKs compostas cross-tenant, trigger `validate_bundle_item_types()` (anti-ciclo/anti-bundle-em-bundle) e políticas RLS públicas apenas para produtos `published` de lojas `active`.
- **Tema Dinâmico Seguro:** [`themeSchema.ts`](file:///c:/xampp/htdocs/art-plataform/src/modules/storefront/themeSchema.ts) validando tokens por Zod (cores hex, fontes permitidas, escala de raio, URLs `https://` ou `/`), sem CSS/HTML arbitrário.
- **Storefront Público (`React.lazy`):** [`StorefrontLayout.tsx`](file:///c:/xampp/htdocs/art-plataform/src/modules/storefront/StorefrontLayout.tsx), [`StoreHomePage.tsx`](file:///c:/xampp/htdocs/art-plataform/src/modules/storefront/StoreHomePage.tsx), [`StoreCatalogPage.tsx`](file:///c:/xampp/htdocs/art-plataform/src/modules/storefront/StoreCatalogPage.tsx), [`StoreProductDetailPage.tsx`](file:///c:/xampp/htdocs/art-plataform/src/modules/storefront/StoreProductDetailPage.tsx), [`StoreLegalPage.tsx`](file:///c:/xampp/htdocs/art-plataform/src/modules/storefront/StoreLegalPage.tsx) e [`storefrontService.ts`](file:///c:/xampp/htdocs/art-plataform/src/modules/storefront/storefrontService.ts).

## 2. Evidências Reais de Execução
- **`npm.cmd run typecheck`:** Passou (`0` erros).
- **`npm.cmd run build`:** Passou (`dist/` gerado com code-splitting por rota em `9.18s`).
- **`npm.cmd test` (`vitest run`):** **5 passed (5)** (`sprint1-ui-and-schema.test.tsx` + `sprint2-theme-and-storefront.test.tsx`).
- **`node --test tests/sprint1-rls-live.test.mjs tests/sprint2-catalog-rls-live.test.mjs`:** **14 passed, 0 failed, 0 skipped** no Supabase local.

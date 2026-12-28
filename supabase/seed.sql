-- Seed local/dev apenas (nunca executar em produção)
-- Cria 2 usuários/lojas sintéticas via auth/seed quando executado em ambiente local,
-- ou serve como referência para a suíte automatizada de isolamento multi-tenant.

-- Nota: Em testes automatizados (tests/sprint1-rls-live.test.mjs), os usuários owner_a e owner_b
-- são criados via Supabase Auth Admin API para gerar JWTs reais e validar RLS de ponta a ponta.
SELECT 1;

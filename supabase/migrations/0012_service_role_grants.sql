-- Migration 0012: Explicit service_role Grants for Supabase Cloud Edge Functions
-- Garante que Edge Functions (service_role) tenham acesso total às tabelas, sequências e funções em public.

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

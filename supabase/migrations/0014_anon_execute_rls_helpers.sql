-- Migration 0014: Grant EXECUTE on RLS helper functions to anon
-- Necessário porque políticas RLS públicas (TO anon, authenticated) avaliam
-- is_store_member() e is_platform_admin(), que retornam FALSE para anon (auth.uid() IS NULL).

GRANT EXECUTE ON FUNCTION public.is_store_member(uuid, text[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO anon, authenticated;

-- Migration 0001: Extensions and Base Helper Functions
-- Sprint 1 — Fundação, Identidade e Multi-tenancy

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Atualiza automaticamente a coluna updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- Garante imutabilidade de store_id após INSERT
CREATE OR REPLACE FUNCTION public.prevent_store_id_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.store_id IS DISTINCT FROM OLD.store_id THEN
    RAISE EXCEPTION 'store_id is immutable and cannot be changed after creation';
  END IF;
  RETURN NEW;
END;
$$;

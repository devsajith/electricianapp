-- ====================================================================
-- SUPABASE MIGRATION: LABOUR LOGS NOTES, PAYMENT METHOD & NULLABLE PROJECT
-- Run this in your Supabase SQL Editor (Dashboard -> SQL Editor -> New Query)
-- ====================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'labour_logs') THEN
    -- 1. Make project_id optional (nullable) so direct wage payments can be recorded without requiring a project
    ALTER TABLE public.labour_logs 
    ALTER COLUMN project_id DROP NOT NULL;

    -- 2. Add notes column if not exists
    ALTER TABLE public.labour_logs 
    ADD COLUMN IF NOT EXISTS notes TEXT;

    -- 3. Add payment_method column if not exists
    ALTER TABLE public.labour_logs 
    ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'Cash';
  END IF;
END $$;

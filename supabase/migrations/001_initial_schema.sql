-- SD Consulting — Property Owner Dashboard Generator
-- 6-Table PostgreSQL Schema: customers, properties, dashboards, expenses, maintenance_requests, rent_record
-- Run this entire script in the Supabase SQL Editor (Project -> SQL Editor -> New Query).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Sequence & trigger for human-readable Customer IDs (SDC-0001, SDC-0002, ...)
CREATE SEQUENCE IF NOT EXISTS public.customer_code_seq START 1;

CREATE OR REPLACE FUNCTION public.assign_customer_code()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.customer_code IS NULL OR btrim(NEW.customer_code) = '' THEN
    NEW.customer_code := 'SDC-' || lpad(nextval('public.customer_code_seq')::text, 4, '0');
  END IF;
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. CUSTOMERS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) > 0),
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_customers_code ON public.customers;
CREATE TRIGGER trg_customers_code
  BEFORE INSERT ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_customer_code();

-- ============================================================================
-- 2. PROPERTIES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.properties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL DEFAULT '',
  property TEXT NOT NULL CHECK (char_length(btrim(property)) > 0),
  address TEXT NOT NULL DEFAULT '',
  property_type TEXT NOT NULL DEFAULT 'Apartment',
  monthly_rent NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (monthly_rent >= 0),
  security_deposit NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (security_deposit >= 0),
  status TEXT NOT NULL DEFAULT 'Occupied' CHECK (status IN ('Occupied', 'Vacant', 'Under Maintenance', 'Inactive')),
  notes TEXT NOT NULL DEFAULT '',
  current_tenancy JSONB,
  tenancy_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  file JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_properties_customer_id ON public.properties(customer_id);

-- ============================================================================
-- 3. DASHBOARDS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.dashboards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL DEFAULT '',
  report_month INTEGER NOT NULL CHECK (report_month BETWEEN 1 AND 12),
  report_year INTEGER NOT NULL CHECK (report_year BETWEEN 2000 AND 2100),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'finalized')),
  management_fee NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (management_fee >= 0),
  additional_notes TEXT NOT NULL DEFAULT '',
  rent_payments JSONB NOT NULL DEFAULT '[]'::jsonb,
  action_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  saved_reports JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (customer_id, report_month, report_year)
);

CREATE INDEX IF NOT EXISTS idx_dashboards_customer_period
  ON public.dashboards(customer_id, report_year DESC, report_month DESC);

-- ============================================================================
-- 4. EXPENSES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  statement_id UUID REFERENCES public.dashboards(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE CASCADE,
  property_id UUID REFERENCES public.properties(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL DEFAULT '',
  property_name TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL CHECK (char_length(btrim(description)) > 0),
  category TEXT NOT NULL DEFAULT 'Other',
  amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_status TEXT NOT NULL DEFAULT 'Paid' CHECK (payment_status IN ('Paid', 'Pending')),
  is_recurring BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_expenses_statement_id ON public.expenses(statement_id);
CREATE INDEX IF NOT EXISTS idx_expenses_customer_id ON public.expenses(customer_id);

-- ============================================================================
-- 5. MAINTENANCE REQUESTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.maintenance_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  statement_id UUID REFERENCES public.dashboards(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE CASCADE,
  property_id UUID REFERENCES public.properties(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL DEFAULT '',
  property_name TEXT NOT NULL DEFAULT '',
  issue_description TEXT NOT NULL CHECK (char_length(btrim(issue_description)) > 0),
  current_status TEXT NOT NULL DEFAULT 'Open',
  cost NUMERIC(12,2) CHECK (cost IS NULL OR cost >= 0),
  completion_date DATE,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_maintenance_requests_statement_id ON public.maintenance_requests(statement_id);
CREATE INDEX IF NOT EXISTS idx_maintenance_requests_customer_id ON public.maintenance_requests(customer_id);

-- ============================================================================
-- 6. RENT RECORD TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.rent_record (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  statement_id UUID REFERENCES public.dashboards(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE CASCADE,
  property_id UUID REFERENCES public.properties(id) ON DELETE CASCADE,
  tenancy_id UUID,
  owner_name TEXT NOT NULL DEFAULT '',
  property_name TEXT NOT NULL DEFAULT '',
  tenant_name TEXT NOT NULL DEFAULT '',
  tenant_name_snapshot TEXT NOT NULL DEFAULT '',
  rent_due NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (rent_due >= 0),
  amount_collected NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (amount_collected >= 0),
  advance_applied NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (advance_applied >= 0),
  outstanding_balance NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (outstanding_balance >= 0),
  payment_status TEXT NOT NULL DEFAULT 'Unpaid' CHECK (payment_status IN ('Paid', 'Partially Paid', 'Unpaid')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rent_record_statement_id ON public.rent_record(statement_id);
CREATE INDEX IF NOT EXISTS idx_rent_record_customer_id ON public.rent_record(customer_id);

-- ============================================================================
-- SAFE UPGRADE, COLUMN RESTORATION & MIGRATION FROM EARLIER JSONB COLUMNS
-- ============================================================================
ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS customer_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.dashboards ADD COLUMN IF NOT EXISTS customer_name TEXT NOT NULL DEFAULT '';

ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS customer_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS property_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS is_recurring BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.maintenance_requests ADD COLUMN IF NOT EXISTS customer_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.maintenance_requests ADD COLUMN IF NOT EXISTS property_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.maintenance_requests ADD COLUMN IF NOT EXISTS cost NUMERIC(12,2);

ALTER TABLE public.rent_record ADD COLUMN IF NOT EXISTS owner_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.rent_record ADD COLUMN IF NOT EXISTS property_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.rent_record ADD COLUMN IF NOT EXISTS tenant_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.rent_record ADD COLUMN IF NOT EXISTS tenant_name_snapshot TEXT NOT NULL DEFAULT '';
ALTER TABLE public.rent_record ADD COLUMN IF NOT EXISTS advance_applied NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.rent_record ADD COLUMN IF NOT EXISTS outstanding_balance NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.rent_record ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'Unpaid';
ALTER TABLE public.rent_record ADD COLUMN IF NOT EXISTS notes TEXT NOT NULL DEFAULT '';
ALTER TABLE public.rent_record ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

UPDATE public.properties p
SET customer_name = c.name
FROM public.customers c
WHERE p.customer_id = c.id AND btrim(p.customer_name) = '';

UPDATE public.dashboards d
SET customer_name = c.name
FROM public.customers c
WHERE d.customer_id = c.id AND btrim(d.customer_name) = '';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'dashboards' AND column_name = 'expenses'
  ) THEN
    INSERT INTO public.expenses (
      id, statement_id, customer_id, property_id, customer_name, property_name,
      description, category, amount, expense_date, payment_status, is_recurring, created_at
    )
    SELECT
      COALESCE(NULLIF(elem->>'id', '')::uuid, gen_random_uuid()),
      d.id,
      d.customer_id,
      NULLIF(elem->>'property_id', '')::uuid,
      COALESCE(NULLIF(d.customer_name, ''), c.name, ''),
      COALESCE(p.property, ''),
      COALESCE(NULLIF(btrim(elem->>'description'), ''), 'Expense'),
      COALESCE(NULLIF(elem->>'category', ''), 'Other'),
      COALESCE((elem->>'amount')::numeric, 0),
      COALESCE(NULLIF(elem->>'expense_date', '')::date, CURRENT_DATE),
      CASE WHEN elem->>'payment_status' = 'Pending' THEN 'Pending' ELSE 'Paid' END,
      COALESCE((elem->>'is_recurring')::boolean, false),
      COALESCE(NULLIF(elem->>'created_at', '')::timestamptz, d.created_at)
    FROM public.dashboards d
    CROSS JOIN LATERAL jsonb_array_elements(COALESCE(d.expenses, '[]'::jsonb)) AS elem
    LEFT JOIN public.customers c ON c.id = d.customer_id
    LEFT JOIN public.properties p ON p.id = NULLIF(elem->>'property_id', '')::uuid
    ON CONFLICT (id) DO NOTHING;

    ALTER TABLE public.dashboards DROP COLUMN IF EXISTS expenses;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'dashboards' AND column_name = 'maintenance_requests'
  ) THEN
    INSERT INTO public.maintenance_requests (
      id, statement_id, customer_id, property_id, customer_name, property_name,
      issue_description, current_status, cost, completion_date, notes, created_at
    )
    SELECT
      COALESCE(NULLIF(elem->>'id', '')::uuid, gen_random_uuid()),
      d.id,
      d.customer_id,
      NULLIF(elem->>'property_id', '')::uuid,
      COALESCE(NULLIF(d.customer_name, ''), c.name, ''),
      COALESCE(p.property, ''),
      COALESCE(NULLIF(btrim(elem->>'issue_description'), ''), 'Maintenance Request'),
      COALESCE(NULLIF(elem->>'current_status', ''), 'Open'),
      COALESCE(NULLIF(elem->>'actual_cost', '')::numeric, NULLIF(elem->>'estimated_cost', '')::numeric),
      NULLIF(elem->>'completion_date', '')::date,
      COALESCE(elem->>'notes', ''),
      COALESCE(NULLIF(elem->>'created_at', '')::timestamptz, d.created_at)
    FROM public.dashboards d
    CROSS JOIN LATERAL jsonb_array_elements(COALESCE(d.maintenance_requests, '[]'::jsonb)) AS elem
    LEFT JOIN public.customers c ON c.id = d.customer_id
    LEFT JOIN public.properties p ON p.id = NULLIF(elem->>'property_id', '')::uuid
    ON CONFLICT (id) DO NOTHING;

    ALTER TABLE public.dashboards DROP COLUMN IF EXISTS maintenance_requests;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'dashboards' AND column_name = 'rent_records'
  ) THEN
    INSERT INTO public.rent_record (
      id, statement_id, customer_id, property_id, tenancy_id,
      owner_name, property_name, tenant_name, tenant_name_snapshot,
      rent_due, amount_collected, advance_applied, outstanding_balance,
      payment_status, notes, created_at, updated_at
    )
    SELECT
      COALESCE(NULLIF(elem->>'id', '')::uuid, gen_random_uuid()),
      d.id,
      d.customer_id,
      NULLIF(elem->>'property_id', '')::uuid,
      NULLIF(elem->>'tenancy_id', '')::uuid,
      COALESCE(NULLIF(d.customer_name, ''), c.name, ''),
      COALESCE(p.property, ''),
      COALESCE(p.current_tenancy->>'full_name', elem->>'tenant_name_snapshot', ''),
      COALESCE(elem->>'tenant_name_snapshot', ''),
      COALESCE((elem->>'rent_due')::numeric, 0),
      COALESCE((elem->>'amount_collected')::numeric, 0),
      COALESCE((elem->>'advance_applied')::numeric, 0),
      COALESCE((elem->>'outstanding_balance')::numeric, 0),
      CASE
        WHEN elem->>'payment_status' IN ('Paid', 'Partially Paid', 'Unpaid') THEN elem->>'payment_status'
        ELSE 'Unpaid'
      END,
      COALESCE(elem->>'notes', ''),
      COALESCE(NULLIF(elem->>'created_at', '')::timestamptz, d.created_at),
      COALESCE(NULLIF(elem->>'updated_at', '')::timestamptz, d.created_at)
    FROM public.dashboards d
    CROSS JOIN LATERAL jsonb_array_elements(COALESCE(d.rent_records, '[]'::jsonb)) AS elem
    LEFT JOIN public.customers c ON c.id = d.customer_id
    LEFT JOIN public.properties p ON p.id = NULLIF(elem->>'property_id', '')::uuid
    ON CONFLICT (id) DO NOTHING;

    ALTER TABLE public.dashboards DROP COLUMN IF EXISTS rent_records;
  END IF;
END $$;

-- ============================================================================
-- TABLE & SEQUENCE GRANTS + ROW LEVEL SECURITY ON ALL 6 TABLES
-- ============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON TABLE public.customers TO anon, authenticated;
GRANT ALL ON TABLE public.properties TO anon, authenticated;
GRANT ALL ON TABLE public.dashboards TO anon, authenticated;
GRANT ALL ON TABLE public.expenses TO anon, authenticated;
GRANT ALL ON TABLE public.maintenance_requests TO anon, authenticated;
GRANT ALL ON TABLE public.rent_record TO anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.customer_code_seq TO anon, authenticated;

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dashboards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rent_record ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin full access on customers" ON public.customers;
CREATE POLICY "Admin full access on customers"
  ON public.customers FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Admin full access on properties" ON public.properties;
CREATE POLICY "Admin full access on properties"
  ON public.properties FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Admin full access on dashboards" ON public.dashboards;
CREATE POLICY "Admin full access on dashboards"
  ON public.dashboards FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Admin full access on expenses" ON public.expenses;
CREATE POLICY "Admin full access on expenses"
  ON public.expenses FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Admin full access on maintenance_requests" ON public.maintenance_requests;
CREATE POLICY "Admin full access on maintenance_requests"
  ON public.maintenance_requests FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Admin full access on rent_record" ON public.rent_record;
CREATE POLICY "Admin full access on rent_record"
  ON public.rent_record FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- ============================================================================
-- PRIVATE SUPABASE STORAGE BUCKETS & POLICIES
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('property-documents', 'property-documents', false),
  ('dashboard-reports', 'dashboard-reports', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Admin read property-documents" ON storage.objects;
CREATE POLICY "Admin read property-documents"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id IN ('property-documents', 'dashboard-reports'));

DROP POLICY IF EXISTS "Admin insert property-documents" ON storage.objects;
CREATE POLICY "Admin insert property-documents"
  ON storage.objects FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id IN ('property-documents', 'dashboard-reports'));

DROP POLICY IF EXISTS "Admin update property-documents" ON storage.objects;
CREATE POLICY "Admin update property-documents"
  ON storage.objects FOR UPDATE TO anon, authenticated
  USING (bucket_id IN ('property-documents', 'dashboard-reports'));

DROP POLICY IF EXISTS "Admin delete property-documents" ON storage.objects;
CREATE POLICY "Admin delete property-documents"
  ON storage.objects FOR DELETE TO anon, authenticated
  USING (bucket_id IN ('property-documents', 'dashboard-reports'));

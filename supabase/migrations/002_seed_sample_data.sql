-- Optional Sample Seed Data for the 6-Table Schema
-- (customers, properties, dashboards, expenses, maintenance_requests, rent_record)

DO $$
DECLARE
  v_ravi UUID := '10000000-0000-4000-8000-000000000001';
  v_meena UUID := '10000000-0000-4000-8000-000000000002';

  v_ravi_p1 UUID := '20000000-0000-4000-8000-000000000001';
  v_ravi_p2 UUID := '20000000-0000-4000-8000-000000000002';
  v_ravi_p3 UUID := '20000000-0000-4000-8000-000000000003';
  v_meena_p1 UUID := '20000000-0000-4000-8000-000000000004';
  v_meena_p2 UUID := '20000000-0000-4000-8000-000000000005';

  v_ravi_oct UUID := '50000000-0000-4000-8000-000000000001';
  v_ravi_nov UUID := '50000000-0000-4000-8000-000000000002';
  v_meena_oct UUID := '50000000-0000-4000-8000-000000000003';
  v_meena_nov UUID := '50000000-0000-4000-8000-000000000004';
BEGIN
  IF EXISTS (SELECT 1 FROM public.customers LIMIT 1) THEN
    RAISE NOTICE 'Customers table already has data, skipping sample seed.';
    RETURN;
  END IF;

  -- 1. Customers
  INSERT INTO public.customers (id, customer_code, name, email, phone, address, notes)
  VALUES
    (v_ravi, '', 'Ravi Kumar', 'ravi.kumar@example.com', '+971 50 482 1900', 'Dubai Marina, UAE', 'Owner based in Dubai'),
    (v_meena, '', 'Meena Reddy', 'meena.reddy@example.com', '+91 98490 55120', 'Jubilee Hills, Hyderabad', 'Owner based in Hyderabad');

  -- 2. Properties
  INSERT INTO public.properties (
    id, customer_id, customer_name, property, address, property_type, monthly_rent, security_deposit, status, notes, current_tenancy, tenancy_history, file
  )
  VALUES
    (
      v_ravi_p1, v_ravi, 'Ravi Kumar', 'Flat 402, KPHB, Kukatpally', 'Phase 3, KPHB Colony, Hyderabad 500072',
      'Apartment', 24000, 48000, 'Occupied', '2 BHK North-facing',
      jsonb_build_object(
        'id', '40000000-0000-4000-8000-000000000001',
        'tenant_id', '30000000-0000-4000-8000-000000000001',
        'full_name', 'Anil M.', 'phone', '+91 98480 11223', 'email', 'anil.m@example.com',
        'monthly_rent', 24000, 'lease_start_date', '2026-01-01', 'lease_end_date', '2026-12-31',
        'tenant_status', 'Active', 'status', 'Active', 'is_current', true, 'notes', ''
      ),
      '[]'::jsonb, '[]'::jsonb
    ),
    (
      v_ravi_p2, v_ravi, 'Ravi Kumar', 'Villa 12, Gachibowli', 'Financial District Road, Gachibowli, Hyderabad 500032',
      'Villa', 65000, 195000, 'Occupied', '4 BHK Gated Community',
      jsonb_build_object(
        'id', '40000000-0000-4000-8000-000000000002',
        'tenant_id', '30000000-0000-4000-8000-000000000002',
        'full_name', 'Priya S.', 'phone', '+91 98480 22334', 'email', 'priya.s@example.com',
        'monthly_rent', 65000, 'lease_start_date', '2026-03-01', 'lease_end_date', '2027-02-28',
        'tenant_status', 'Active', 'status', 'Active', 'is_current', true, 'notes', ''
      ),
      '[]'::jsonb, '[]'::jsonb
    ),
    (
      v_ravi_p3, v_ravi, 'Ravi Kumar', 'Flat 3B, Kondapur', 'Botanical Garden Rd, Kondapur, Hyderabad 500084',
      'Apartment', 32000, 64000, 'Occupied', '3 BHK Semi-furnished',
      jsonb_build_object(
        'id', '40000000-0000-4000-8000-000000000003',
        'tenant_id', '30000000-0000-4000-8000-000000000003',
        'full_name', 'Farhan K.', 'phone', '+91 98480 33445', 'email', 'farhan.k@example.com',
        'monthly_rent', 32000, 'lease_start_date', '2025-12-15', 'lease_end_date', '2026-12-14',
        'tenant_status', 'Active', 'status', 'Active', 'is_current', true, 'notes', 'Renewal due December 2026'
      ),
      '[]'::jsonb, '[]'::jsonb
    ),
    (
      v_meena_p1, v_meena, 'Meena Reddy', 'Apartment 1204, Miyapur', 'Allwyn X Road, Miyapur, Hyderabad 500049',
      'Apartment', 28000, 56000, 'Occupied', '3 BHK High-rise',
      jsonb_build_object(
        'id', '40000000-0000-4000-8000-000000000004',
        'tenant_id', '30000000-0000-4000-8000-000000000004',
        'full_name', 'Suresh B.', 'phone', '+91 98480 44556', 'email', 'suresh.b@example.com',
        'monthly_rent', 28000, 'lease_start_date', '2026-02-01', 'lease_end_date', '2027-01-31',
        'tenant_status', 'Active', 'status', 'Active', 'is_current', true, 'notes', ''
      ),
      '[]'::jsonb, '[]'::jsonb
    ),
    (
      v_meena_p2, v_meena, 'Meena Reddy', 'Independent house, Warangal', 'Hanamkonda Main Road, Warangal 506001',
      'Independent House', 18000, 36000, 'Occupied', 'Ground + 1 independent unit',
      jsonb_build_object(
        'id', '40000000-0000-4000-8000-000000000005',
        'tenant_id', '30000000-0000-4000-8000-000000000005',
        'full_name', 'Lakshmi D.', 'phone', '+91 98480 55667', 'email', 'lakshmi.d@example.com',
        'monthly_rent', 18000, 'lease_start_date', '2026-04-01', 'lease_end_date', '2027-03-31',
        'tenant_status', 'Active', 'status', 'Active', 'is_current', true, 'notes', ''
      ),
      '[]'::jsonb, '[]'::jsonb
    );

  -- 3. Dashboards
  INSERT INTO public.dashboards (
    id, customer_id, customer_name, report_month, report_year, status, management_fee, additional_notes,
    rent_payments, action_items, saved_reports
  )
  VALUES
    (
      v_ravi_oct, v_ravi, 'Ravi Kumar', 10, 2026, 'finalized', 9680,
      'All October rents collected on time. Society maintenance settled.',
      jsonb_build_array(
        jsonb_build_object('id', '70000000-0000-4000-8000-000000000001', 'rent_record_id', '60000000-0000-4000-8000-000000000001', 'statement_id', v_ravi_oct, 'customer_id', v_ravi, 'property_id', v_ravi_p1, 'amount', 24000, 'payment_date', '2026-10-05', 'payment_mode', 'UPI', 'reference_no', 'UPI-OCT-402', 'is_advance_adjustment', false, 'notes', ''),
        jsonb_build_object('id', '70000000-0000-4000-8000-000000000002', 'rent_record_id', '60000000-0000-4000-8000-000000000002', 'statement_id', v_ravi_oct, 'customer_id', v_ravi, 'property_id', v_ravi_p2, 'amount', 65000, 'payment_date', '2026-10-03', 'payment_mode', 'NEFT', 'reference_no', 'NEFT-OCT-V12', 'is_advance_adjustment', false, 'notes', ''),
        jsonb_build_object('id', '70000000-0000-4000-8000-000000000003', 'rent_record_id', '60000000-0000-4000-8000-000000000003', 'statement_id', v_ravi_oct, 'customer_id', v_ravi, 'property_id', v_ravi_p3, 'amount', 32000, 'payment_date', '2026-10-06', 'payment_mode', 'Bank Transfer', 'reference_no', 'IMPS-OCT-3B', 'is_advance_adjustment', false, 'notes', '')
      ),
      '[]'::jsonb, '[]'::jsonb
    ),
    (
      v_ravi_nov, v_ravi, 'Ravi Kumar', 11, 2026, 'draft', 8400,
      'Flat 3B tenant Farhan K. paid ₹16,000 partial rent; balance ₹16,000 scheduled for early December. Lease renewal ready for owner signature.',
      jsonb_build_array(
        jsonb_build_object('id', '70000000-0000-4000-8000-000000000004', 'rent_record_id', '60000000-0000-4000-8000-000000000004', 'statement_id', v_ravi_nov, 'customer_id', v_ravi, 'property_id', v_ravi_p1, 'amount', 24000, 'payment_date', '2026-11-04', 'payment_mode', 'UPI', 'reference_no', 'UPI-NOV-402', 'is_advance_adjustment', false, 'notes', ''),
        jsonb_build_object('id', '70000000-0000-4000-8000-000000000005', 'rent_record_id', '60000000-0000-4000-8000-000000000005', 'statement_id', v_ravi_nov, 'customer_id', v_ravi, 'property_id', v_ravi_p2, 'amount', 65000, 'payment_date', '2026-11-02', 'payment_mode', 'NEFT', 'reference_no', 'NEFT-NOV-V12', 'is_advance_adjustment', false, 'notes', ''),
        jsonb_build_object('id', '70000000-0000-4000-8000-000000000006', 'rent_record_id', '60000000-0000-4000-8000-000000000006', 'statement_id', v_ravi_nov, 'customer_id', v_ravi, 'property_id', v_ravi_p3, 'amount', 16000, 'payment_date', '2026-11-10', 'payment_mode', 'UPI', 'reference_no', 'UPI-NOV-3B-P1', 'is_advance_adjustment', false, 'notes', 'First installment received')
      ),
      jsonb_build_array(
        jsonb_build_object('id', 'a0000000-0000-4000-8000-000000000001', 'statement_id', v_ravi_nov, 'customer_id', v_ravi, 'property_id', v_ravi_p3, 'description', 'Sign lease renewal for Flat 3B', 'button_label', 'Sign lease', 'status', 'pending', 'due_date', '2026-12-10'),
        jsonb_build_object('id', 'a0000000-0000-4000-8000-000000000002', 'statement_id', v_ravi_nov, 'customer_id', v_ravi, 'property_id', v_ravi_p2, 'description', 'Approve AC servicing quote, Villa 12 (₹2,400)', 'button_label', 'Approve', 'status', 'pending', 'due_date', '2026-12-07')
      ),
      '[]'::jsonb
    ),
    (
      v_meena_oct, v_meena, 'Meena Reddy', 10, 2026, 'finalized', 3680,
      'Both properties 100% collected in October.',
      jsonb_build_array(
        jsonb_build_object('id', '70000000-0000-4000-8000-000000000007', 'rent_record_id', '60000000-0000-4000-8000-000000000007', 'statement_id', v_meena_oct, 'customer_id', v_meena, 'property_id', v_meena_p1, 'amount', 28000, 'payment_date', '2026-10-04', 'payment_mode', 'Bank Transfer', 'reference_no', 'IMPS-OCT-1204', 'is_advance_adjustment', false, 'notes', ''),
        jsonb_build_object('id', '70000000-0000-4000-8000-000000000008', 'rent_record_id', '60000000-0000-4000-8000-000000000008', 'statement_id', v_meena_oct, 'customer_id', v_meena, 'property_id', v_meena_p2, 'amount', 18000, 'payment_date', '2026-10-07', 'payment_mode', 'UPI', 'reference_no', 'UPI-OCT-WGL', 'is_advance_adjustment', false, 'notes', '')
      ),
      '[]'::jsonb, '[]'::jsonb
    ),
    (
      v_meena_nov, v_meena, 'Meena Reddy', 11, 2026, 'draft', 2240,
      'Warangal independent house rent pending from Lakshmi D.; follow-up reminder prepared.',
      jsonb_build_array(
        jsonb_build_object('id', '70000000-0000-4000-8000-000000000009', 'rent_record_id', '60000000-0000-4000-8000-000000000009', 'statement_id', v_meena_nov, 'customer_id', v_meena, 'property_id', v_meena_p1, 'amount', 28000, 'payment_date', '2026-11-05', 'payment_mode', 'Bank Transfer', 'reference_no', 'IMPS-NOV-1204', 'is_advance_adjustment', false, 'notes', '')
      ),
      jsonb_build_array(
        jsonb_build_object('id', 'a0000000-0000-4000-8000-000000000003', 'statement_id', v_meena_nov, 'customer_id', v_meena, 'property_id', v_meena_p2, 'description', 'Review rent reminder for Warangal house', 'button_label', 'Send reminder', 'status', 'pending', 'due_date', '2026-12-06')
      ),
      '[]'::jsonb
    );

  -- 4. Expenses
  INSERT INTO public.expenses (
    id, statement_id, customer_id, property_id, customer_name, property_name,
    description, category, amount, expense_date, payment_status, is_recurring
  )
  VALUES
    ('80000000-0000-4000-8000-000000000001', v_ravi_oct, v_ravi, v_ravi_p1, 'Ravi Kumar', 'Flat 402, KPHB, Kukatpally', 'Society maintenance', 'Society Charges', 6000, '2026-10-08', 'Paid', true),
    ('80000000-0000-4000-8000-000000000002', v_ravi_oct, v_ravi, v_ravi_p2, 'Ravi Kumar', 'Villa 12, Gachibowli', 'Electrical repair', 'Repairs', 2800, '2026-10-12', 'Paid', false),
    ('80000000-0000-4000-8000-000000000003', v_ravi_nov, v_ravi, v_ravi_p1, 'Ravi Kumar', 'Flat 402, KPHB, Kukatpally', 'Water heater repair', 'Plumbing & Appliances', 3800, '2026-11-09', 'Paid', false),
    ('80000000-0000-4000-8000-000000000004', v_ravi_nov, v_ravi, v_ravi_p2, 'Ravi Kumar', 'Villa 12, Gachibowli', 'Garden and pest control', 'Upkeep', 4500, '2026-11-15', 'Paid', true),
    ('80000000-0000-4000-8000-000000000005', v_ravi_nov, v_ravi, v_ravi_p3, 'Ravi Kumar', 'Flat 3B, Kondapur', 'Painting touch-up', 'Painting', 7200, '2026-11-21', 'Paid', false),
    ('80000000-0000-4000-8000-000000000006', v_meena_oct, v_meena, v_meena_p1, 'Meena Reddy', 'Apartment 1204, Miyapur', 'Lift AMC share', 'Society Charges', 3200, '2026-10-15', 'Paid', true),
    ('80000000-0000-4000-8000-000000000007', v_meena_nov, v_meena, v_meena_p1, 'Meena Reddy', 'Apartment 1204, Miyapur', 'Deep cleaning', 'Upkeep', 2500, '2026-11-11', 'Paid', false),
    ('80000000-0000-4000-8000-000000000008', v_meena_nov, v_meena, v_meena_p2, 'Meena Reddy', 'Independent house, Warangal', 'Roof leak repair', 'Repairs', 9800, '2026-11-26', 'Paid', false);

  -- 5. Maintenance Requests
  INSERT INTO public.maintenance_requests (
    id, statement_id, customer_id, property_id, customer_name, property_name,
    issue_description, current_status, cost, completion_date, notes
  )
  VALUES
    ('90000000-0000-4000-8000-000000000001', v_ravi_oct, v_ravi, v_ravi_p3, 'Ravi Kumar', 'Flat 3B, Kondapur', 'Ceiling fan noise, Flat 3B', 'Fixed on 14 Oct', 500, '2026-10-14', 'Capacitor replaced by building electrician.'),
    ('90000000-0000-4000-8000-000000000002', v_ravi_nov, v_ravi, v_ravi_p1, 'Ravi Kumar', 'Flat 402, KPHB, Kukatpally', 'Leaking tap, Flat 402', 'Fixed on 2 Dec', 750, '2026-12-02', 'Washer & cartridge replaced'),
    ('90000000-0000-4000-8000-000000000003', v_ravi_nov, v_ravi, v_ravi_p2, 'Ravi Kumar', 'Villa 12, Gachibowli', 'AC not cooling, Villa 12', 'Awaiting your approval', 2400, NULL, 'Gas refill + coil servicing quote shared'),
    ('90000000-0000-4000-8000-000000000004', v_ravi_nov, v_ravi, v_ravi_p3, 'Ravi Kumar', 'Flat 3B, Kondapur', 'Balcony door lock, Flat 3B', 'Technician booked for 8 Dec', 1200, NULL, 'Vendor confirmed morning slot'),
    ('90000000-0000-4000-8000-000000000005', v_meena_nov, v_meena, v_meena_p2, 'Meena Reddy', 'Independent house, Warangal', 'Roof leak, Warangal house', 'Repair completed 28 Nov', 9800, '2026-11-28', 'Waterproofing sealant applied across terrace parapet.');

  -- 6. Rent Records
  INSERT INTO public.rent_record (
    id, statement_id, customer_id, property_id, tenancy_id,
    owner_name, property_name, tenant_name, tenant_name_snapshot,
    rent_due, amount_collected, advance_applied, outstanding_balance, payment_status, notes
  )
  VALUES
    ('60000000-0000-4000-8000-000000000001', v_ravi_oct, v_ravi, v_ravi_p1, '40000000-0000-4000-8000-000000000001', 'Ravi Kumar', 'Flat 402, KPHB, Kukatpally', 'Anil M.', 'Anil M.', 24000, 24000, 0, 0, 'Paid', ''),
    ('60000000-0000-4000-8000-000000000002', v_ravi_oct, v_ravi, v_ravi_p2, '40000000-0000-4000-8000-000000000002', 'Ravi Kumar', 'Villa 12, Gachibowli', 'Priya S.', 'Priya S.', 65000, 65000, 0, 0, 'Paid', ''),
    ('60000000-0000-4000-8000-000000000003', v_ravi_oct, v_ravi, v_ravi_p3, '40000000-0000-4000-8000-000000000003', 'Ravi Kumar', 'Flat 3B, Kondapur', 'Farhan K.', 'Farhan K.', 32000, 32000, 0, 0, 'Paid', ''),
    ('60000000-0000-4000-8000-000000000004', v_ravi_nov, v_ravi, v_ravi_p1, '40000000-0000-4000-8000-000000000001', 'Ravi Kumar', 'Flat 402, KPHB, Kukatpally', 'Anil M.', 'Anil M.', 24000, 24000, 0, 0, 'Paid', ''),
    ('60000000-0000-4000-8000-000000000005', v_ravi_nov, v_ravi, v_ravi_p2, '40000000-0000-4000-8000-000000000002', 'Ravi Kumar', 'Villa 12, Gachibowli', 'Priya S.', 'Priya S.', 65000, 65000, 0, 0, 'Paid', ''),
    ('60000000-0000-4000-8000-000000000006', v_ravi_nov, v_ravi, v_ravi_p3, '40000000-0000-4000-8000-000000000003', 'Ravi Kumar', 'Flat 3B, Kondapur', 'Farhan K.', 'Farhan K.', 32000, 16000, 0, 16000, 'Partially Paid', 'Balance ₹16,000 expected Dec'),
    ('60000000-0000-4000-8000-000000000007', v_meena_oct, v_meena, v_meena_p1, '40000000-0000-4000-8000-000000000004', 'Meena Reddy', 'Apartment 1204, Miyapur', 'Suresh B.', 'Suresh B.', 28000, 28000, 0, 0, 'Paid', ''),
    ('60000000-0000-4000-8000-000000000008', v_meena_oct, v_meena, v_meena_p2, '40000000-0000-4000-8000-000000000005', 'Meena Reddy', 'Independent house, Warangal', 'Lakshmi D.', 'Lakshmi D.', 18000, 18000, 0, 0, 'Paid', ''),
    ('60000000-0000-4000-8000-000000000009', v_meena_nov, v_meena, v_meena_p1, '40000000-0000-4000-8000-000000000004', 'Meena Reddy', 'Apartment 1204, Miyapur', 'Suresh B.', 'Suresh B.', 28000, 28000, 0, 0, 'Paid', ''),
    ('60000000-0000-4000-8000-000000000010', v_meena_nov, v_meena, v_meena_p2, '40000000-0000-4000-8000-000000000005', 'Meena Reddy', 'Independent house, Warangal', 'Lakshmi D.', 'Lakshmi D.', 18000, 0, 0, 18000, 'Unpaid', 'Pending reminder');
END $$;

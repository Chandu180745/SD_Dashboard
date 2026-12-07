import { beforeEach, describe, expect, it } from 'vitest';
import { DashboardDataService, deriveAdminNotifications } from '../services/dataService';

function installMemoryStorage() {
  const store = new Map<string, string>();
  const memoryStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: memoryStorage,
    configurable: true,
    writable: true,
  });
}

describe('End-to-End QA Suite: Customer, Property, Tenancy, Monthly Ledger & Alerts', () => {
  let service: DashboardDataService;

  beforeEach(() => {
    installMemoryStorage();
    service = new DashboardDataService('local-preview');
    service.clearLocalData();
  });

  it('creates multiple sanitized customers and rejects invalid names/emails', async () => {
    const c1 = await service.createCustomer({
      name: '  <script>alert(1)</script> Ravi Kumar  ',
      email: ' RAVI@EXAMPLE.COM ',
      phone: '+91 98490 12345<script>',
      address: '  Dubai Marina  ',
      notes: 'Line 1\r\n\r\nLine 2',
    });
    const c2 = await service.createCustomer({
      name: 'Meena Reddy',
      email: 'meena@example.com',
      phone: '+91 98490 55120',
      address: 'Hyderabad',
      notes: '',
    });

    expect(c1.customer_code).toBe('SDC-0001');
    expect(c2.customer_code).toBe('SDC-0002');
    expect(c1.name).toBe('alert(1) Ravi Kumar');
    expect(c1.email).toBe('ravi@example.com');
    expect(c1.phone).toBe('+91 98490 12345');

    await expect(
      service.createCustomer({
        name: '<b></b>',
        email: 'ok@example.com',
        phone: '',
        address: '',
        notes: '',
      })
    ).rejects.toThrow('Customer name is required.');

    await expect(
      service.createCustomer({
        name: 'Valid Name',
        email: 'not-an-email',
        phone: '',
        address: '',
        notes: '',
      })
    ).rejects.toThrow('valid email');
  });

  it('manages multiple properties and preserves historical tenancies on tenant change', async () => {
    const owner = await service.createCustomer({
      name: 'Ravi Kumar',
      email: 'ravi@example.com',
      phone: '',
      address: '',
      notes: '',
    });
    const p1 = await service.createProperty({
      customer_id: owner.id,
      name: 'Flat 402, KPHB',
      address: 'KPHB',
      property_type: 'Apartment',
      monthly_rent: 24000,
      security_deposit: 48000,
      status: 'Occupied',
      notes: '',
    });
    const pInactive = await service.createProperty({
      customer_id: owner.id,
      name: 'Old Plot',
      address: 'Outskirts',
      property_type: 'Plot / Other',
      monthly_rent: 5000,
      security_deposit: 0,
      status: 'Inactive',
      notes: '',
    });

    await expect(
      service.assignOrUpdateTenant({
        property_id: p1.id,
        full_name: 'Tenant A',
        phone: '',
        email: '',
        monthly_rent: 24000,
        lease_start_date: '2026-06-01',
        lease_end_date: '2026-05-01',
        tenant_status: 'Active',
        replace_previous_tenancy: true,
      })
    ).rejects.toThrow('earlier than lease start date');

    const tn1 = await service.assignOrUpdateTenant({
      property_id: p1.id,
      full_name: 'Anil M.',
      phone: '+91 90000 11111',
      email: 'anil@example.com',
      monthly_rent: 24000,
      lease_start_date: '2026-01-01',
      lease_end_date: '2026-10-31',
      tenant_status: 'Active',
      replace_previous_tenancy: true,
    });

    const tn2 = await service.assignOrUpdateTenant({
      property_id: p1.id,
      existing_tenancy_id: tn1.id,
      existing_tenant_id: tn1.tenant_id,
      full_name: 'Priya S.',
      phone: '+91 90000 22222',
      email: 'priya@example.com',
      monthly_rent: 26000,
      lease_start_date: '2026-11-01',
      lease_end_date: '2027-10-31',
      tenant_status: 'Active',
      replace_previous_tenancy: true,
    });

    const portfolio = await service.loadPortfolio();
    const p1Tenancies = portfolio.tenancies.filter((t) => t.property_id === p1.id);
    expect(p1Tenancies).toHaveLength(2);
    expect(p1Tenancies.find((t) => t.id === tn1.id)?.is_current).toBe(false);
    expect(p1Tenancies.find((t) => t.id === tn1.id)?.status).toBe('Ended');
    expect(p1Tenancies.find((t) => t.id === tn2.id)?.is_current).toBe(true);

    // Inactive property must not auto-populate into new monthly statement
    const bundle = await service.getOrCreateStatementBundle(owner.id, 11, 2026);
    expect(bundle.rentRecords).toHaveLength(1);
    expect(bundle.rentRecords[0].property_id).toBe(p1.id);
    expect(bundle.rentRecords[0].tenant_name_snapshot).toBe('Priya S.');
    expect(bundle.rentRecords[0].rent_due).toBe(26000);
    expect(bundle.rentRecords.some((r) => r.property_id === pInactive.id)).toBe(false);
  });

  it('supports partial payments, advance adjustments, paid/pending expenses, and manual fee', async () => {
    const owner = await service.createCustomer({
      name: 'Meena Reddy',
      email: 'meena@example.com',
      phone: '',
      address: '',
      notes: '',
    });
    const prop = await service.createProperty({
      customer_id: owner.id,
      name: 'Apartment 1204, Miyapur',
      address: 'Miyapur',
      property_type: 'Apartment',
      monthly_rent: 30000,
      security_deposit: 60000,
      status: 'Occupied',
      notes: '',
    });
    await service.assignOrUpdateTenant({
      property_id: prop.id,
      full_name: 'Suresh B.',
      phone: '',
      email: '',
      monthly_rent: 30000,
      lease_start_date: '2026-01-01',
      lease_end_date: '2026-12-31',
      tenant_status: 'Active',
      replace_previous_tenancy: true,
    });

    const bundle = await service.getOrCreateStatementBundle(owner.id, 11, 2026);
    const rr = bundle.rentRecords[0];

    // Partial installment 1 (₹12,000)
    await service.addRentPayment({
      rent_record_id: rr.id,
      statement_id: bundle.statement.id,
      customer_id: owner.id,
      property_id: prop.id,
      amount: 12000,
      payment_date: '2026-11-05',
      payment_mode: 'UPI',
      reference_no: 'UTR-1',
      is_advance_adjustment: false,
      notes: '',
    });

    let updated = await service.fetchStatementBundleById(bundle.statement.id);
    expect(updated.rentRecords[0].payment_status).toBe('Partially Paid');
    expect(updated.rentRecords[0].outstanding_balance).toBe(18000);

    // Advance adjustment (₹18,000) settles remaining balance
    await service.addRentPayment({
      rent_record_id: rr.id,
      statement_id: bundle.statement.id,
      customer_id: owner.id,
      property_id: prop.id,
      amount: 18000,
      payment_date: '2026-11-10',
      payment_mode: 'Bank Transfer',
      reference_no: 'ADV-1',
      is_advance_adjustment: true,
      notes: '',
    });

    await service.addExpense({
      statement_id: bundle.statement.id,
      customer_id: owner.id,
      property_id: prop.id,
      description: 'Paid plumbing repair',
      amount: 2500,
      expense_date: '2026-11-12',
      category: 'Repairs',
      payment_status: 'Paid',
      is_recurring: false,
    });

    await service.addExpense({
      statement_id: bundle.statement.id,
      customer_id: owner.id,
      property_id: prop.id,
      description: 'Pending painting bill',
      amount: 9000,
      expense_date: '2026-11-14',
      category: 'Painting',
      payment_status: 'Pending',
      is_recurring: false,
    });

    const finalized = await service.updateStatementMeta(bundle.statement.id, {
      management_fee: 1500,
      additional_notes: 'Settled via UPI & advance.',
      status: 'finalized',
    });

    expect(finalized.total_rent_due).toBe(30000);
    expect(finalized.total_rent_collected).toBe(12000); // cash collected excluding advance adjustment
    expect(finalized.total_expenses).toBe(2500); // pending expense excluded
    expect(finalized.management_fee).toBe(1500);
    expect(finalized.owner_payout).toBe(12000 - 2500 - 1500);

    updated = await service.fetchStatementBundleById(bundle.statement.id);
    expect(updated.rentRecords[0].payment_status).toBe('Paid');
    expect(updated.rentRecords[0].outstanding_balance).toBe(0);
  });

  it('duplicates previous month respecting Section 12 rules and derives admin alerts', async () => {
    const owner = await service.createCustomer({
      name: 'Ravi Kumar',
      email: 'ravi@example.com',
      phone: '',
      address: '',
      notes: '',
    });
    const prop = await service.createProperty({
      customer_id: owner.id,
      name: 'Villa 12',
      address: 'Gachibowli',
      property_type: 'Villa',
      monthly_rent: 65000,
      security_deposit: 130000,
      status: 'Occupied',
      notes: '',
    });
    await service.assignOrUpdateTenant({
      property_id: prop.id,
      full_name: 'Priya S.',
      phone: '',
      email: '',
      monthly_rent: 65000,
      lease_start_date: '2026-01-01',
      lease_end_date: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10), // expiring in 10 days
      tenant_status: 'Active',
      replace_previous_tenancy: true,
    });

    const nov = await service.getOrCreateStatementBundle(owner.id, 11, 2026);
    await service.updateStatementMeta(nov.statement.id, { management_fee: 5000 });
    await service.addExpense({
      statement_id: nov.statement.id,
      customer_id: owner.id,
      property_id: prop.id,
      description: 'Society maintenance',
      amount: 4500,
      expense_date: '2026-11-05',
      category: 'Society Charges',
      payment_status: 'Paid',
      is_recurring: true,
    });
    await service.addExpense({
      statement_id: nov.statement.id,
      customer_id: owner.id,
      property_id: prop.id,
      description: 'One-time lock replacement',
      amount: 1800,
      expense_date: '2026-11-12',
      category: 'Repairs',
      payment_status: 'Paid',
      is_recurring: false,
    });
    const doneAct = await service.addActionItem({
      statement_id: nov.statement.id,
      customer_id: owner.id,
      property_id: prop.id,
      description: 'Completed inspection',
      button_label: 'Confirm',
      due_date: null,
    });
    await service.toggleActionItemStatus(doneAct.id, 'completed');
    await service.addActionItem({
      statement_id: nov.statement.id,
      customer_id: owner.id,
      property_id: prop.id,
      description: 'Sign renewal',
      button_label: 'Sign',
      due_date: '2026-12-10',
    });

    const dup = await service.duplicateFromPreviousMonth(owner.id, 12, 2026);
    expect(dup).toEqual({ copiedRecurringExpenses: 1, carriedPendingActions: 1 });

    const dec = await service.getOrCreateStatementBundle(owner.id, 12, 2026);
    expect(dec.statement.management_fee).toBe(0); // never copies management fee
    expect(dec.rentPayments).toHaveLength(0); // never copies rent payments
    expect(dec.expenses).toHaveLength(1);
    expect(dec.expenses[0].description).toBe('Society maintenance');
    expect(dec.expenses[0].payment_status).toBe('Pending'); // reset to Pending
    expect(dec.actionItems).toHaveLength(1);
    expect(dec.actionItems[0].description).toBe('Sign renewal');

    const portfolio = await service.loadPortfolio();
    const alerts = deriveAdminNotifications(portfolio);
    const types = new Set(alerts.map((a) => a.notification_type));
    expect(types.has('pending_rent')).toBe(true);
    expect(types.has('lease_expiry')).toBe(true);
    expect(types.has('incomplete_report')).toBe(true);
    expect(types.has('missing_management_fee')).toBe(true);
  });

  it('sanitizes imported JSON backups', async () => {
    const payload = JSON.stringify({
      customers: [
        {
          id: 'c-1',
          customer_code: 'SDC-0001',
          name: '<script>xss</script>Test Owner',
          email: ' TEST@EXAMPLE.COM ',
          phone: 'abc+91 99999 88888',
          address: '<b>City</b>',
          notes: 'Note\u0007',
          created_at: '2026-11-01T00:00:00Z',
          updated_at: '2026-11-01T00:00:00Z',
        },
      ],
      properties: [],
    });
    await service.importLocalBackupJson(payload);
    const portfolio = await service.loadPortfolio();
    expect(portfolio.customers[0].name).toBe('xssTest Owner');
    expect(portfolio.customers[0].email).toBe('test@example.com');
    expect(portfolio.customers[0].phone).toBe('+91 99999 88888');
    expect(portfolio.customers[0].address).toBe('City');
  });
});

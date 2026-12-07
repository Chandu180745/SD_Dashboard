import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { SAMPLE_SEED_DATA, type LocalStoreState } from '../lib/demoSeed';
import {
  buildReportFilename,
  calculateFinancialSummary,
  computeRentLine,
  formatPeriodLabel,
  getPreviousMonthYear,
} from '../utils/financials';
import {
  ALLOWED_DOCUMENT_TYPES,
  ALLOWED_EXPENSE_CATEGORIES,
  ALLOWED_EXPENSE_STATUSES,
  ALLOWED_PAYMENT_MODES,
  ALLOWED_PROPERTY_STATUSES,
  ALLOWED_PROPERTY_TYPES,
  ALLOWED_TENANT_STATUSES,
  isValidEmail,
  sanitizeAllowedValue,
  sanitizeAmount,
  sanitizeDateInput,
  sanitizeEmail,
  sanitizeFilename,
  sanitizeMultilineText,
  sanitizePhone,
  sanitizeText,
} from '../utils/sanitize';
import type {
  ActionItem,
  AdminNotification,
  Customer,
  DocumentType,
  Expense,
  GeneratedReport,
  MaintenanceRequest,
  MonthlyRentRecord,
  MonthlyStatement,
  Property,
  PropertyDocument,
  RentPayment,
  ReportSnapshot,
  StatementBundle,
  Tenancy,
  Tenant,
} from '../types/domain';

const LOCAL_STORE_KEY = 'sd_consulting_preview_v1';
const LOCAL_PDF_BLOBS_KEY = 'sd_consulting_preview_pdfs_v1';

export type DataMode = 'supabase' | 'local-preview';

interface EmbeddedTenancyRecord {
  id: string;
  tenant_id: string;
  full_name: string;
  phone: string;
  email: string;
  monthly_rent: number;
  lease_start_date: string | null;
  lease_end_date: string | null;
  tenant_status: Tenant['status'];
  status: Tenancy['status'];
  is_current: boolean;
  notes: string;
  created_at?: string;
  updated_at?: string;
}

interface SupabaseCustomerRow {
  id: string;
  customer_code: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  notes: string;
  created_at: string;
}

interface SupabasePropertyRow {
  id: string;
  customer_id: string;
  customer_name: string;
  property: string;
  address: string;
  property_type: string;
  monthly_rent: number;
  security_deposit: number;
  status: Property['status'];
  notes: string;
  current_tenancy?: EmbeddedTenancyRecord | null;
  tenancy_history?: EmbeddedTenancyRecord[];
  file?: PropertyDocument[];
  created_at: string;
}

interface SupabaseDashboardRow {
  id: string;
  customer_id: string;
  customer_name: string;
  report_month: number;
  report_year: number;
  status: 'draft' | 'finalized';
  management_fee: number;
  additional_notes: string;
  rent_payments?: RentPayment[];
  action_items?: ActionItem[];
  saved_reports?: GeneratedReport[];
  created_at: string;
}

interface SupabaseRentRecordRow {
  id: string;
  statement_id: string;
  customer_id: string;
  property_id: string;
  tenancy_id: string | null;
  owner_name: string;
  property_name: string;
  tenant_name: string;
  tenant_name_snapshot: string;
  rent_due: number;
  amount_collected: number;
  advance_applied: number;
  outstanding_balance: number;
  payment_status: MonthlyRentRecord['payment_status'];
  notes: string;
  created_at: string;
  updated_at: string;
}

interface SupabaseExpenseRow {
  id: string;
  statement_id: string;
  customer_id: string;
  property_id: string;
  customer_name: string;
  property_name: string;
  description: string;
  category: string;
  amount: number;
  expense_date: string;
  payment_status: Expense['payment_status'];
  is_recurring: boolean;
  created_at: string;
}

interface SupabaseMaintenanceRow {
  id: string;
  statement_id: string;
  customer_id: string;
  property_id: string;
  customer_name: string;
  property_name: string;
  issue_description: string;
  current_status: string;
  cost: number | null;
  completion_date: string | null;
  notes: string;
  created_at: string;
}

function uuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

let diskSyncEnabled = true;

function syncToDiskAsync(state: LocalStoreState): void {
  if (!diskSyncEnabled || typeof fetch !== 'function') return;
  void fetch('/api/data', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state),
  }).catch(() => {
    // Graceful fallback: localStorage remains updated even if local server is offline.
  });
}

async function loadDiskOrLocalStore(): Promise<{ state: LocalStoreState; diskBacked: boolean }> {
  try {
    const res = await fetch('/api/data');
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const json = (await res.json()) as { exists?: boolean; data?: LocalStoreState | null };
      if (json.exists && json.data && Array.isArray(json.data.customers)) {
        localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(json.data));
        return { state: json.data, diskBacked: true };
      }
      const local = loadLocalStore();
      syncToDiskAsync(local);
      return { state: local, diskBacked: true };
    }
    diskSyncEnabled = false;
  } catch {
    diskSyncEnabled = false;
  }
  return { state: loadLocalStore(), diskBacked: false };
}

function loadLocalStore(): LocalStoreState {
  const raw = localStorage.getItem(LOCAL_STORE_KEY);
  if (!raw) {
    const initial = structuredClone(SAMPLE_SEED_DATA);
    localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(initial));
    return initial;
  }
  return JSON.parse(raw) as LocalStoreState;
}

function saveLocalStore(state: LocalStoreState): void {
  localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(state));
  syncToDiskAsync(state);
}

function loadLocalPdfMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(LOCAL_PDF_BLOBS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveLocalPdfBase64(key: string, base64: string): void {
  try {
    const map = loadLocalPdfMap();
    map[key] = base64;
    localStorage.setItem(LOCAL_PDF_BLOBS_KEY, JSON.stringify(map));
  } catch {
    // Ignore localStorage quota overflow in preview mode.
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64: string, mime = 'application/pdf'): Blob {
  const byteChars = atob(base64);
  const bytes = new Uint8Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    bytes[i] = byteChars.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function mapCustomerRow(c: SupabaseCustomerRow): Customer {
  return {
    id: c.id,
    customer_code: c.customer_code,
    name: c.name,
    email: c.email ?? '',
    phone: c.phone ?? '',
    address: c.address ?? '',
    notes: c.notes ?? '',
    created_at: c.created_at,
    updated_at: c.created_at,
  };
}

function mapPropertyRow(p: SupabasePropertyRow): Property {
  return {
    id: p.id,
    customer_id: p.customer_id,
    name: p.property,
    address: p.address ?? '',
    property_type: p.property_type || 'Apartment',
    monthly_rent: Number(p.monthly_rent) || 0,
    security_deposit: Number(p.security_deposit) || 0,
    status: p.status,
    notes: p.notes ?? '',
    created_at: p.created_at,
    updated_at: p.created_at,
  };
}

function mapExpenseRow(e: SupabaseExpenseRow): Expense {
  return {
    id: e.id,
    statement_id: e.statement_id,
    customer_id: e.customer_id,
    property_id: e.property_id,
    description: e.description ?? '',
    amount: Number(e.amount) || 0,
    expense_date: e.expense_date,
    category: e.category || 'Other',
    payment_status: e.payment_status || 'Paid',
    is_recurring: Boolean(e.is_recurring),
    receipt_document_id: null,
    created_at: e.created_at,
    updated_at: e.created_at,
  };
}

function mapMaintenanceRow(m: SupabaseMaintenanceRow): MaintenanceRequest {
  const numericCost = m.cost !== null && m.cost !== undefined ? Number(m.cost) : null;
  const isCompleted = Boolean(m.completion_date);
  return {
    id: m.id,
    statement_id: m.statement_id,
    customer_id: m.customer_id,
    property_id: m.property_id,
    issue_description: m.issue_description ?? '',
    current_status: m.current_status || 'Open',
    estimated_cost: isCompleted ? null : numericCost,
    actual_cost: isCompleted ? numericCost : null,
    completion_date: m.completion_date ?? null,
    notes: m.notes ?? '',
    created_at: m.created_at,
    updated_at: m.created_at,
  };
}

function mapRentRecordRow(r: SupabaseRentRecordRow): MonthlyRentRecord {
  return {
    id: r.id,
    statement_id: r.statement_id,
    customer_id: r.customer_id,
    property_id: r.property_id,
    tenancy_id: r.tenancy_id ?? null,
    tenant_name_snapshot: r.tenant_name_snapshot || r.tenant_name || '',
    rent_due: Number(r.rent_due) || 0,
    amount_collected: Number(r.amount_collected) || 0,
    advance_applied: Number(r.advance_applied) || 0,
    outstanding_balance: Number(r.outstanding_balance) || 0,
    payment_status: r.payment_status || 'Unpaid',
    notes: r.notes ?? '',
    created_at: r.created_at,
    updated_at: r.updated_at || r.created_at,
  };
}

function mapDashboardToStatement(
  row: SupabaseDashboardRow,
  rentRecords: MonthlyRentRecord[] = [],
  expenses: Expense[] = []
): MonthlyStatement {
  const fee = Number(row.management_fee) || 0;
  const summary = calculateFinancialSummary(rentRecords, expenses, fee);
  const month = Number(row.report_month);
  const year = Number(row.report_year);

  return {
    id: row.id,
    customer_id: row.customer_id,
    report_month: month,
    report_year: year,
    period_label: formatPeriodLabel(month, year),
    management_fee: fee,
    additional_notes: row.additional_notes ?? '',
    status: row.status === 'finalized' ? 'finalized' : 'draft',
    total_rent_due: summary.totalRentDue,
    total_rent_collected: summary.totalRentCollected,
    total_expenses: summary.totalPaidExpenses,
    owner_payout: summary.ownerPayout,
    finalized_at: row.status === 'finalized' ? row.created_at : null,
    created_at: row.created_at,
    updated_at: row.created_at,
  };
}

function mapEmbeddedTenancy(
  propertyId: string,
  rec: EmbeddedTenancyRecord,
  fallbackCreatedAt: string
): { tenant: Tenant; tenancy: Tenancy } {
  const createdAt = rec.created_at || fallbackCreatedAt;
  const updatedAt = rec.updated_at || fallbackCreatedAt;
  const tenant: Tenant = {
    id: rec.tenant_id || uuid(),
    full_name: rec.full_name || '',
    phone: rec.phone || '',
    email: rec.email || '',
    status: rec.tenant_status || 'Active',
    notes: rec.notes || '',
    created_at: createdAt,
    updated_at: updatedAt,
  };
  const tenancy: Tenancy = {
    id: rec.id || uuid(),
    property_id: propertyId,
    tenant_id: tenant.id,
    monthly_rent: Number(rec.monthly_rent) || 0,
    lease_start_date: rec.lease_start_date || null,
    lease_end_date: rec.lease_end_date || null,
    status: rec.status || (rec.is_current ? 'Active' : 'Ended'),
    is_current: Boolean(rec.is_current),
    notes: rec.notes || '',
    created_at: createdAt,
    updated_at: updatedAt,
    tenant,
  };
  return { tenant, tenancy };
}

export interface OverviewStats {
  totalCustomers: number;
  totalProperties: number;
  totalReports: number;
  latestReports: Array<GeneratedReport & { customer_name?: string }>;
}

export interface PortfolioData {
  customers: Customer[];
  properties: Property[];
  tenants: Tenant[];
  tenancies: Tenancy[];
  statements: MonthlyStatement[];
  generatedReports: GeneratedReport[];
  documents: PropertyDocument[];
  notifications: AdminNotification[];
  rentRecords: MonthlyRentRecord[];
  maintenanceRequests: MaintenanceRequest[];
  expenses: Expense[];
  actionItems: ActionItem[];
}

export class DashboardDataService {
  private mode: DataMode;

  constructor(mode: DataMode) {
    this.mode = mode;
  }

  getMode(): DataMode {
    return this.mode;
  }

  clearLocalData(): void {
    const emptyState: LocalStoreState = {
      customers: [],
      properties: [],
      tenants: [],
      tenancies: [],
      statements: [],
      rentRecords: [],
      rentPayments: [],
      expenses: [],
      maintenanceRequests: [],
      actionItems: [],
      documents: [],
      generatedReports: [],
      notifications: [],
      seqCounter: 0,
    };
    saveLocalStore(emptyState);
    localStorage.removeItem(LOCAL_PDF_BLOBS_KEY);
  }

  exportLocalBackupJson(): string {
    const state = loadLocalStore();
    return JSON.stringify(state, null, 2);
  }

  async importLocalBackupJson(jsonText: string): Promise<void> {
    const parsed = JSON.parse(jsonText) as Partial<LocalStoreState>;
    if (!parsed || !Array.isArray(parsed.customers) || !Array.isArray(parsed.properties)) {
      throw new Error('Invalid backup file format. Expected SD Consulting JSON backup.');
    }
    const normalized: LocalStoreState = {
      customers: (parsed.customers ?? []).map((c) => ({
        ...c,
        name: sanitizeText(c.name, 150),
        email: sanitizeEmail(c.email),
        phone: sanitizePhone(c.phone),
        address: sanitizeText(c.address, 250),
        notes: sanitizeMultilineText(c.notes, 1000),
      })),
      properties: (parsed.properties ?? []).map((p) => ({
        ...p,
        name: sanitizeText(p.name, 160),
        address: sanitizeText(p.address, 250),
        property_type: sanitizeAllowedValue(p.property_type, ALLOWED_PROPERTY_TYPES, 'Apartment'),
        monthly_rent: sanitizeAmount(p.monthly_rent),
        security_deposit: sanitizeAmount(p.security_deposit),
        status: sanitizeAllowedValue(p.status, ALLOWED_PROPERTY_STATUSES, 'Occupied'),
        notes: sanitizeMultilineText(p.notes, 1000),
      })),
      tenants: parsed.tenants ?? [],
      tenancies: parsed.tenancies ?? [],
      statements: parsed.statements ?? [],
      rentRecords: parsed.rentRecords ?? [],
      rentPayments: parsed.rentPayments ?? [],
      expenses: parsed.expenses ?? [],
      maintenanceRequests: parsed.maintenanceRequests ?? [],
      actionItems: parsed.actionItems ?? [],
      documents: parsed.documents ?? [],
      generatedReports: parsed.generatedReports ?? [],
      notifications: parsed.notifications ?? [],
      seqCounter: typeof parsed.seqCounter === 'number' ? parsed.seqCounter : parsed.customers.length,
    };
    saveLocalStore(normalized);
  }

  private get db() {
    if (!supabase || !isSupabaseConfigured()) {
      throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.');
    }
    return supabase;
  }

  async loadPortfolio(): Promise<PortfolioData> {
    if (this.mode === 'local-preview') {
      const { state: s } = await loadDiskOrLocalStore();
      const tenantById = new Map(s.tenants.map((t) => [t.id, t]));
      return {
        customers: [...s.customers].sort((a, b) => a.name.localeCompare(b.name)),
        properties: s.properties,
        tenants: s.tenants,
        tenancies: s.tenancies.map((tn) => ({ ...tn, tenant: tenantById.get(tn.tenant_id) })),
        statements: [...s.statements].sort(
          (a, b) => b.report_year - a.report_year || b.report_month - a.report_month
        ),
        generatedReports: [...s.generatedReports].sort(
          (a, b) => b.created_at.localeCompare(a.created_at)
        ),
        documents: [...s.documents].sort((a, b) => b.created_at.localeCompare(a.created_at)),
        notifications: s.notifications,
        rentRecords: s.rentRecords,
        maintenanceRequests: s.maintenanceRequests,
        expenses: s.expenses,
        actionItems: s.actionItems,
      };
    }

    // 6-Table Load: customers, properties, dashboards, expenses, maintenance_requests, rent_record
    const db = this.db;
    const [customersRes, propertiesRes, dashboardsRes, expensesRes, maintenanceRes, rentRes] =
      await Promise.all([
        db.from('customers').select('*').order('name', { ascending: true }),
        db.from('properties').select('*').order('property', { ascending: true }),
        db
          .from('dashboards')
          .select('*')
          .order('report_year', { ascending: false })
          .order('report_month', { ascending: false }),
        db.from('expenses').select('*').order('expense_date', { ascending: false }),
        db.from('maintenance_requests').select('*').order('created_at', { ascending: false }),
        db.from('rent_record').select('*').order('created_at', { ascending: true }),
      ]);

    for (const r of [
      customersRes,
      propertiesRes,
      dashboardsRes,
      expensesRes,
      maintenanceRes,
      rentRes,
    ]) {
      if (r.error) throw new Error(r.error.message);
    }

    const customerRows = (customersRes.data ?? []) as SupabaseCustomerRow[];
    const propertyRows = (propertiesRes.data ?? []) as SupabasePropertyRow[];
    const dashboardRows = (dashboardsRes.data ?? []) as SupabaseDashboardRow[];
    const expenseRows = (expensesRes.data ?? []) as SupabaseExpenseRow[];
    const maintenanceRows = (maintenanceRes.data ?? []) as SupabaseMaintenanceRow[];
    const rentRecordRows = (rentRes.data ?? []) as SupabaseRentRecordRow[];

    const customers: Customer[] = customerRows.map(mapCustomerRow);

    const tenants: Tenant[] = [];
    const tenancies: Tenancy[] = [];
    const documents: PropertyDocument[] = [];
    const properties: Property[] = propertyRows.map((p) => {
      if (p.current_tenancy) {
        const mapped = mapEmbeddedTenancy(p.id, p.current_tenancy, p.created_at);
        tenants.push(mapped.tenant);
        tenancies.push(mapped.tenancy);
      }
      if (Array.isArray(p.tenancy_history)) {
        for (const hist of p.tenancy_history) {
          const mapped = mapEmbeddedTenancy(p.id, hist, p.created_at);
          tenants.push(mapped.tenant);
          tenancies.push(mapped.tenancy);
        }
      }
      if (Array.isArray(p.file)) {
        for (const f of p.file) {
          documents.push({
            ...f,
            customer_id: f.customer_id || p.customer_id,
            property_id: f.property_id || p.id,
          });
        }
      }
      return mapPropertyRow(p);
    });
    documents.sort((a, b) => b.created_at.localeCompare(a.created_at));

    const expenses: Expense[] = expenseRows.map(mapExpenseRow);
    const maintenanceRequests: MaintenanceRequest[] = maintenanceRows.map(mapMaintenanceRow);
    const rentRecords: MonthlyRentRecord[] = rentRecordRows.map(mapRentRecordRow);

    const expensesByStatement = new Map<string, Expense[]>();
    for (const exp of expenses) {
      const list = expensesByStatement.get(exp.statement_id);
      if (list) list.push(exp);
      else expensesByStatement.set(exp.statement_id, [exp]);
    }

    const rentByStatement = new Map<string, MonthlyRentRecord[]>();
    for (const rec of rentRecords) {
      const list = rentByStatement.get(rec.statement_id);
      if (list) list.push(rec);
      else rentByStatement.set(rec.statement_id, [rec]);
    }

    const statements: MonthlyStatement[] = dashboardRows.map((d) =>
      mapDashboardToStatement(
        d,
        rentByStatement.get(d.id) ?? [],
        expensesByStatement.get(d.id) ?? []
      )
    );
    const actionItems: ActionItem[] = dashboardRows.flatMap((d) =>
      Array.isArray(d.action_items) ? d.action_items : []
    );
    const generatedReports: GeneratedReport[] = dashboardRows
      .flatMap((d) => (Array.isArray(d.saved_reports) ? d.saved_reports : []))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    return {
      customers,
      properties,
      tenants,
      tenancies,
      statements,
      generatedReports,
      documents,
      notifications: [],
      rentRecords,
      maintenanceRequests,
      expenses,
      actionItems,
    };
  }

  // --------------------------------------------------------------------------
  // 1. CUSTOMERS CRUD (customers table)
  // --------------------------------------------------------------------------
  async createCustomer(input: {
    name: string;
    email: string;
    phone: string;
    address: string;
    notes: string;
  }): Promise<Customer> {
    const cleanName = sanitizeText(input.name, 150);
    if (!cleanName) throw new Error('Customer name is required.');
    const cleanEmail = sanitizeEmail(input.email);
    if (!isValidEmail(cleanEmail)) throw new Error('Please enter a valid email address.');
    const cleanPhone = sanitizePhone(input.phone);
    const cleanAddress = sanitizeText(input.address, 250);
    const cleanNotes = sanitizeMultilineText(input.notes, 1000);

    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      s.seqCounter += 1;
      const now = new Date().toISOString();
      const customer: Customer = {
        id: uuid(),
        customer_code: `SDC-${String(s.seqCounter).padStart(4, '0')}`,
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        address: cleanAddress,
        notes: cleanNotes,
        created_at: now,
        updated_at: now,
      };
      s.customers.push(customer);
      saveLocalStore(s);
      return customer;
    }

    const { data, error } = await this.db
      .from('customers')
      .insert({
        customer_code: '',
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        address: cleanAddress,
        notes: cleanNotes,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return mapCustomerRow(data as SupabaseCustomerRow);
  }

  async updateCustomer(
    id: string,
    input: Partial<Pick<Customer, 'name' | 'email' | 'phone' | 'address' | 'notes'>>
  ): Promise<Customer> {
    const patch: Partial<Pick<Customer, 'name' | 'email' | 'phone' | 'address' | 'notes'>> = {};
    if (input.name !== undefined) {
      const cleanName = sanitizeText(input.name, 150);
      if (!cleanName) throw new Error('Customer name cannot be empty.');
      patch.name = cleanName;
    }
    if (input.email !== undefined) {
      const cleanEmail = sanitizeEmail(input.email);
      if (!isValidEmail(cleanEmail)) throw new Error('Please enter a valid email address.');
      patch.email = cleanEmail;
    }
    if (input.phone !== undefined) patch.phone = sanitizePhone(input.phone);
    if (input.address !== undefined) patch.address = sanitizeText(input.address, 250);
    if (input.notes !== undefined) patch.notes = sanitizeMultilineText(input.notes, 1000);

    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const idx = s.customers.findIndex((c) => c.id === id);
      if (idx < 0) throw new Error('Customer not found');
      s.customers[idx] = { ...s.customers[idx], ...patch, updated_at: new Date().toISOString() };
      saveLocalStore(s);
      return s.customers[idx];
    }

    const { data, error } = await this.db
      .from('customers')
      .update(patch)
      .eq('id', id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    if (patch.name) {
      await Promise.all([
        this.db.from('properties').update({ customer_name: patch.name }).eq('customer_id', id),
        this.db.from('dashboards').update({ customer_name: patch.name }).eq('customer_id', id),
        this.db.from('expenses').update({ customer_name: patch.name }).eq('customer_id', id),
        this.db.from('maintenance_requests').update({ customer_name: patch.name }).eq('customer_id', id),
        this.db.from('rent_record').update({ owner_name: patch.name }).eq('customer_id', id),
      ]);
    }
    return mapCustomerRow(data as SupabaseCustomerRow);
  }

  async deleteCustomer(id: string): Promise<void> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const propIds = new Set(s.properties.filter((p) => p.customer_id === id).map((p) => p.id));
      s.customers = s.customers.filter((c) => c.id !== id);
      s.properties = s.properties.filter((p) => p.customer_id !== id);
      s.tenancies = s.tenancies.filter((t) => !propIds.has(t.property_id));
      s.statements = s.statements.filter((st) => st.customer_id !== id);
      s.rentRecords = s.rentRecords.filter((r) => r.customer_id !== id);
      s.rentPayments = s.rentPayments.filter((p) => p.customer_id !== id);
      s.expenses = s.expenses.filter((e) => e.customer_id !== id);
      s.maintenanceRequests = s.maintenanceRequests.filter((m) => m.customer_id !== id);
      s.actionItems = s.actionItems.filter((a) => a.customer_id !== id);
      s.documents = s.documents.filter((d) => d.customer_id !== id);
      s.generatedReports = s.generatedReports.filter((g) => g.customer_id !== id);
      s.notifications = s.notifications.filter((n) => n.customer_id !== id);
      saveLocalStore(s);
      return;
    }

    const { error } = await this.db.from('customers').delete().eq('id', id);
    if (error) throw new Error(error.message);
  }

  // --------------------------------------------------------------------------
  // 2. PROPERTIES CRUD (properties table)
  // --------------------------------------------------------------------------
  async createProperty(input: {
    customer_id: string;
    name: string;
    address: string;
    property_type: string;
    monthly_rent: number;
    security_deposit: number;
    status: Property['status'];
    notes: string;
  }): Promise<Property> {
    const cleanName = sanitizeText(input.name, 160);
    if (!cleanName) throw new Error('Property name is required.');
    const clean = {
      customer_id: input.customer_id,
      name: cleanName,
      address: sanitizeText(input.address, 250),
      property_type: sanitizeAllowedValue(input.property_type, ALLOWED_PROPERTY_TYPES, 'Apartment'),
      monthly_rent: sanitizeAmount(input.monthly_rent),
      security_deposit: sanitizeAmount(input.security_deposit),
      status: sanitizeAllowedValue(input.status, ALLOWED_PROPERTY_STATUSES, 'Occupied'),
      notes: sanitizeMultilineText(input.notes, 1000),
    };

    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const now = new Date().toISOString();
      const prop: Property = {
        id: uuid(),
        ...clean,
        created_at: now,
        updated_at: now,
      };
      s.properties.push(prop);
      saveLocalStore(s);
      return prop;
    }

    const { data: custRow } = await this.db
      .from('customers')
      .select('name')
      .eq('id', clean.customer_id)
      .maybeSingle();

    const { data, error } = await this.db
      .from('properties')
      .insert({
        customer_id: clean.customer_id,
        customer_name: custRow?.name ?? '',
        property: clean.name,
        address: clean.address,
        property_type: clean.property_type,
        monthly_rent: clean.monthly_rent,
        security_deposit: clean.security_deposit,
        status: clean.status,
        notes: clean.notes,
        current_tenancy: null,
        tenancy_history: [],
        file: [],
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return mapPropertyRow(data as SupabasePropertyRow);
  }

  async updateProperty(
    id: string,
    input: Partial<
      Pick<Property, 'name' | 'address' | 'property_type' | 'monthly_rent' | 'security_deposit' | 'status' | 'notes'>
    >
  ): Promise<Property> {
    const patch: Partial<
      Pick<Property, 'name' | 'address' | 'property_type' | 'monthly_rent' | 'security_deposit' | 'status' | 'notes'>
    > = {};
    if (input.name !== undefined) {
      const cleanName = sanitizeText(input.name, 160);
      if (!cleanName) throw new Error('Property name cannot be empty.');
      patch.name = cleanName;
    }
    if (input.address !== undefined) patch.address = sanitizeText(input.address, 250);
    if (input.property_type !== undefined) {
      patch.property_type = sanitizeAllowedValue(input.property_type, ALLOWED_PROPERTY_TYPES, 'Apartment');
    }
    if (input.monthly_rent !== undefined) patch.monthly_rent = sanitizeAmount(input.monthly_rent);
    if (input.security_deposit !== undefined) patch.security_deposit = sanitizeAmount(input.security_deposit);
    if (input.status !== undefined) {
      patch.status = sanitizeAllowedValue(input.status, ALLOWED_PROPERTY_STATUSES, 'Occupied');
    }
    if (input.notes !== undefined) patch.notes = sanitizeMultilineText(input.notes, 1000);

    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const idx = s.properties.findIndex((p) => p.id === id);
      if (idx < 0) throw new Error('Property not found');
      s.properties[idx] = { ...s.properties[idx], ...patch, updated_at: new Date().toISOString() };
      saveLocalStore(s);
      return s.properties[idx];
    }

    const dbPatch: Record<string, unknown> = { ...patch };
    if (patch.name !== undefined) {
      dbPatch.property = patch.name;
      delete dbPatch.name;
    }
    const { data, error } = await this.db
      .from('properties')
      .update(dbPatch)
      .eq('id', id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    if (patch.name) {
      await Promise.all([
        this.db.from('expenses').update({ property_name: patch.name }).eq('property_id', id),
        this.db.from('maintenance_requests').update({ property_name: patch.name }).eq('property_id', id),
        this.db.from('rent_record').update({ property_name: patch.name }).eq('property_id', id),
      ]);
    }
    return mapPropertyRow(data as SupabasePropertyRow);
  }

  async deleteProperty(id: string): Promise<void> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      s.properties = s.properties.filter((p) => p.id !== id);
      s.tenancies = s.tenancies.filter((t) => t.property_id !== id);
      s.rentRecords = s.rentRecords.filter((r) => r.property_id !== id);
      s.rentPayments = s.rentPayments.filter((p) => p.property_id !== id);
      s.expenses = s.expenses.filter((e) => e.property_id !== id);
      s.maintenanceRequests = s.maintenanceRequests.filter((m) => m.property_id !== id);
      s.actionItems = s.actionItems.filter((a) => a.property_id !== id);
      saveLocalStore(s);
      return;
    }

    const { error } = await this.db.from('properties').delete().eq('id', id);
    if (error) throw new Error(error.message);
  }

  // --------------------------------------------------------------------------
  // TENANTS & TENANCY HISTORY (Embedded on properties table)
  // --------------------------------------------------------------------------
  async assignOrUpdateTenant(input: {
    property_id: string;
    existing_tenancy_id?: string | null;
    existing_tenant_id?: string | null;
    full_name: string;
    phone: string;
    email: string;
    monthly_rent: number;
    lease_start_date: string | null;
    lease_end_date: string | null;
    tenant_status: Tenant['status'];
    replace_previous_tenancy: boolean;
    notes?: string;
  }): Promise<Tenancy> {
    const cleanFullName = sanitizeText(input.full_name, 140);
    if (!cleanFullName) throw new Error('Tenant name is required.');
    const cleanPhone = sanitizePhone(input.phone);
    const cleanEmail = sanitizeEmail(input.email);
    if (!isValidEmail(cleanEmail)) throw new Error('Please enter a valid tenant email address.');
    const cleanRent = sanitizeAmount(input.monthly_rent);
    const cleanStart = sanitizeDateInput(input.lease_start_date);
    const cleanEnd = sanitizeDateInput(input.lease_end_date);
    if (cleanStart && cleanEnd && cleanEnd < cleanStart) {
      throw new Error('Lease end date cannot be earlier than lease start date.');
    }
    const cleanTenantStatus = sanitizeAllowedValue(input.tenant_status, ALLOWED_TENANT_STATUSES, 'Active');
    const cleanTenancyStatus: Tenancy['status'] =
      cleanTenantStatus === 'Past'
        ? 'Ended'
        : cleanTenantStatus === 'Notice Period'
          ? 'Notice Period'
          : 'Active';
    const cleanNotes = sanitizeMultilineText(input.notes ?? '', 800);

    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const now = new Date().toISOString();

      if (!input.replace_previous_tenancy && input.existing_tenancy_id && input.existing_tenant_id) {
        const tIdx = s.tenants.findIndex((t) => t.id === input.existing_tenant_id);
        if (tIdx >= 0) {
          s.tenants[tIdx] = {
            ...s.tenants[tIdx],
            full_name: cleanFullName,
            phone: cleanPhone,
            email: cleanEmail,
            status: cleanTenantStatus,
            updated_at: now,
          };
        }
        const tnIdx = s.tenancies.findIndex((tn) => tn.id === input.existing_tenancy_id);
        if (tnIdx >= 0) {
          s.tenancies[tnIdx] = {
            ...s.tenancies[tnIdx],
            monthly_rent: cleanRent,
            lease_start_date: cleanStart,
            lease_end_date: cleanEnd,
            status: cleanTenancyStatus,
            is_current: cleanTenantStatus !== 'Past',
            notes: cleanNotes,
            updated_at: now,
          };
          saveLocalStore(s);
          return { ...s.tenancies[tnIdx], tenant: s.tenants[tIdx] };
        }
      }

      for (let i = 0; i < s.tenancies.length; i++) {
        if (s.tenancies[i].property_id === input.property_id && s.tenancies[i].is_current) {
          s.tenancies[i] = {
            ...s.tenancies[i],
            is_current: false,
            status: 'Ended',
            updated_at: now,
          };
          const prevTenantIdx = s.tenants.findIndex((t) => t.id === s.tenancies[i].tenant_id);
          if (prevTenantIdx >= 0) {
            s.tenants[prevTenantIdx] = { ...s.tenants[prevTenantIdx], status: 'Past', updated_at: now };
          }
        }
      }

      const tenant: Tenant = {
        id: uuid(),
        full_name: cleanFullName,
        phone: cleanPhone,
        email: cleanEmail,
        status: cleanTenantStatus,
        notes: cleanNotes,
        created_at: now,
        updated_at: now,
      };
      s.tenants.push(tenant);

      const tenancy: Tenancy = {
        id: uuid(),
        property_id: input.property_id,
        tenant_id: tenant.id,
        monthly_rent: cleanRent,
        lease_start_date: cleanStart,
        lease_end_date: cleanEnd,
        status: cleanTenancyStatus,
        is_current: cleanTenantStatus !== 'Past',
        notes: cleanNotes,
        created_at: now,
        updated_at: now,
      };
      s.tenancies.push(tenancy);
      saveLocalStore(s);
      return { ...tenancy, tenant };
    }

    const db = this.db;
    const { data: propRow, error: propErr } = await db
      .from('properties')
      .select('*')
      .eq('id', input.property_id)
      .single();
    if (propErr || !propRow) throw new Error(propErr?.message || 'Property not found');

    const prop = propRow as SupabasePropertyRow;
    const now = new Date().toISOString();
    const existingCurrent = prop.current_tenancy ?? null;
    const history: EmbeddedTenancyRecord[] = Array.isArray(prop.tenancy_history)
      ? [...prop.tenancy_history]
      : [];

    let nextCurrent: EmbeddedTenancyRecord | null = null;
    if (!input.replace_previous_tenancy && existingCurrent) {
      const updatedRecord: EmbeddedTenancyRecord = {
        ...existingCurrent,
        full_name: cleanFullName,
        phone: cleanPhone,
        email: cleanEmail,
        monthly_rent: cleanRent,
        lease_start_date: cleanStart,
        lease_end_date: cleanEnd,
        tenant_status: cleanTenantStatus,
        status: cleanTenancyStatus,
        is_current: cleanTenantStatus !== 'Past',
        notes: cleanNotes,
        updated_at: now,
      };
      if (cleanTenantStatus === 'Past') {
        history.unshift(updatedRecord);
        nextCurrent = null;
      } else {
        nextCurrent = updatedRecord;
      }
      const { error: upErr } = await db
        .from('properties')
        .update({ current_tenancy: nextCurrent, tenancy_history: history })
        .eq('id', input.property_id);
      if (upErr) throw new Error(upErr.message);
      return mapEmbeddedTenancy(input.property_id, updatedRecord, now).tenancy;
    }

    if (existingCurrent) {
      history.unshift({
        ...existingCurrent,
        is_current: false,
        status: 'Ended',
        tenant_status: 'Past',
        updated_at: now,
      });
    }

    const createdRecord: EmbeddedTenancyRecord = {
      id: uuid(),
      tenant_id: uuid(),
      full_name: cleanFullName,
      phone: cleanPhone,
      email: cleanEmail,
      monthly_rent: cleanRent,
      lease_start_date: cleanStart,
      lease_end_date: cleanEnd,
      tenant_status: cleanTenantStatus,
      status: cleanTenancyStatus,
      is_current: cleanTenantStatus !== 'Past',
      notes: cleanNotes,
      created_at: now,
      updated_at: now,
    };

    if (cleanTenantStatus === 'Past') {
      history.unshift(createdRecord);
      nextCurrent = null;
    } else {
      nextCurrent = createdRecord;
    }

    const { error: upErr } = await db
      .from('properties')
      .update({ current_tenancy: nextCurrent, tenancy_history: history })
      .eq('id', input.property_id);
    if (upErr) throw new Error(upErr.message);
    return mapEmbeddedTenancy(input.property_id, createdRecord, now).tenancy;
  }

  // --------------------------------------------------------------------------
  // 3. DASHBOARDS CRUD (dashboards table)
  // --------------------------------------------------------------------------
  async getOrCreateStatementBundle(
    customerId: string,
    month: number,
    year: number
  ): Promise<StatementBundle> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      let stmt = s.statements.find(
        (st) => st.customer_id === customerId && st.report_month === month && st.report_year === year
      );
      const now = new Date().toISOString();

      if (!stmt) {
        const props = s.properties.filter((p) => p.customer_id === customerId && p.status !== 'Inactive');
        const tenantMap = new Map(s.tenants.map((t) => [t.id, t]));
        stmt = {
          id: uuid(),
          customer_id: customerId,
          report_month: month,
          report_year: year,
          period_label: formatPeriodLabel(month, year),
          management_fee: 0,
          additional_notes: '',
          status: 'draft',
          total_rent_due: 0,
          total_rent_collected: 0,
          total_expenses: 0,
          owner_payout: 0,
          finalized_at: null,
          created_at: now,
          updated_at: now,
        };
        s.statements.push(stmt);

        for (const prop of props) {
          const curTenancy = s.tenancies.find((t) => t.property_id === prop.id && t.is_current);
          const curTenant = curTenancy ? tenantMap.get(curTenancy.tenant_id) : undefined;
          const rentDue = curTenancy ? curTenancy.monthly_rent : prop.monthly_rent;
          s.rentRecords.push({
            id: uuid(),
            statement_id: stmt.id,
            customer_id: customerId,
            property_id: prop.id,
            tenancy_id: curTenancy?.id ?? null,
            tenant_name_snapshot: curTenant?.full_name ?? (prop.status === 'Vacant' ? 'Vacant' : 'Unassigned'),
            rent_due: rentDue,
            amount_collected: 0,
            advance_applied: 0,
            outstanding_balance: rentDue,
            payment_status: rentDue === 0 ? 'Paid' : 'Unpaid',
            notes: '',
            created_at: now,
            updated_at: now,
          });
        }
        const summary = calculateFinancialSummary(
          s.rentRecords.filter((r) => r.statement_id === stmt!.id),
          [],
          0
        );
        stmt.total_rent_due = summary.totalRentDue;
        stmt.total_rent_collected = summary.totalRentCollected;
        stmt.total_expenses = summary.totalPaidExpenses;
        stmt.owner_payout = summary.ownerPayout;
        saveLocalStore(s);
      } else {
        const existingPropIds = new Set(
          s.rentRecords.filter((r) => r.statement_id === stmt!.id).map((r) => r.property_id)
        );
        const props = s.properties.filter(
          (p) => p.customer_id === customerId && p.status !== 'Inactive' && !existingPropIds.has(p.id)
        );
        if (props.length > 0 && stmt.status === 'draft') {
          const tenantMap = new Map(s.tenants.map((t) => [t.id, t]));
          for (const prop of props) {
            const curTenancy = s.tenancies.find((t) => t.property_id === prop.id && t.is_current);
            const curTenant = curTenancy ? tenantMap.get(curTenancy.tenant_id) : undefined;
            const rentDue = curTenancy ? curTenancy.monthly_rent : prop.monthly_rent;
            s.rentRecords.push({
              id: uuid(),
              statement_id: stmt.id,
              customer_id: customerId,
              property_id: prop.id,
              tenancy_id: curTenancy?.id ?? null,
              tenant_name_snapshot: curTenant?.full_name ?? (prop.status === 'Vacant' ? 'Vacant' : 'Unassigned'),
              rent_due: rentDue,
              amount_collected: 0,
              advance_applied: 0,
              outstanding_balance: rentDue,
              payment_status: rentDue === 0 ? 'Paid' : 'Unpaid',
              notes: '',
              created_at: now,
              updated_at: now,
            });
          }
          saveLocalStore(s);
        }
      }

      return {
        statement: stmt,
        rentRecords: s.rentRecords.filter((r) => r.statement_id === stmt!.id),
        rentPayments: s.rentPayments.filter((p) => p.statement_id === stmt!.id),
        expenses: s.expenses.filter((e) => e.statement_id === stmt!.id),
        maintenanceRequests: s.maintenanceRequests.filter((m) => m.statement_id === stmt!.id),
        actionItems: s.actionItems.filter((a) => a.statement_id === stmt!.id),
      };
    }

    const db = this.db;
    const [{ data: existingDash, error: dashErr }, { data: propRows, error: propErr }] =
      await Promise.all([
        db
          .from('dashboards')
          .select('*')
          .eq('customer_id', customerId)
          .eq('report_month', month)
          .eq('report_year', year)
          .maybeSingle(),
        db
          .from('properties')
          .select('*')
          .eq('customer_id', customerId)
          .neq('status', 'Inactive'),
      ]);

    if (dashErr) throw new Error(dashErr.message);
    if (propErr) throw new Error(propErr.message);

    const activeProps = (propRows ?? []) as SupabasePropertyRow[];
    const now = new Date().toISOString();

    if (!existingDash) {
      const dashId = uuid();
      const { data: custRow } = await db
        .from('customers')
        .select('name')
        .eq('id', customerId)
        .maybeSingle();
      const ownerName = custRow?.name ?? '';

      const rentRecordRows: SupabaseRentRecordRow[] = activeProps.map((prop) => {
        const curTn = prop.current_tenancy;
        const rentDue = curTn ? Number(curTn.monthly_rent) || 0 : Number(prop.monthly_rent) || 0;
        const tenantName = curTn?.full_name || '';
        const tenantSnapshot = tenantName || (prop.status === 'Vacant' ? 'Vacant' : 'Unassigned');
        return {
          id: uuid(),
          statement_id: dashId,
          customer_id: customerId,
          property_id: prop.id,
          tenancy_id: curTn?.id ?? null,
          owner_name: ownerName,
          property_name: prop.property,
          tenant_name: tenantName,
          tenant_name_snapshot: tenantSnapshot,
          rent_due: rentDue,
          amount_collected: 0,
          advance_applied: 0,
          outstanding_balance: rentDue,
          payment_status: rentDue === 0 ? 'Paid' : 'Unpaid',
          notes: '',
          created_at: now,
          updated_at: now,
        };
      });

      const { data: createdDash, error: createErr } = await db
        .from('dashboards')
        .insert({
          id: dashId,
          customer_id: customerId,
          customer_name: ownerName,
          report_month: month,
          report_year: year,
          status: 'draft',
          management_fee: 0,
          additional_notes: '',
          rent_payments: [],
          action_items: [],
          saved_reports: [],
        })
        .select()
        .single();
      if (createErr) throw new Error(createErr.message);

      if (rentRecordRows.length > 0) {
        const { error: rentInsErr } = await db.from('rent_record').insert(rentRecordRows);
        if (rentInsErr) throw new Error(rentInsErr.message);
      }

      return this.mapDashboardRowToBundle(
        createdDash as SupabaseDashboardRow,
        rentRecordRows.map(mapRentRecordRow),
        [],
        []
      );
    }

    const dash = existingDash as SupabaseDashboardRow;
    const items = await this.fetchSupabaseStatementItems(dash.id);
    const existingPropIds = new Set(items.rentRecords.map((r) => r.property_id));
    const missingProps = activeProps.filter((p) => !existingPropIds.has(p.id));

    if (missingProps.length > 0 && dash.status === 'draft') {
      const ownerName = dash.customer_name || missingProps[0]?.customer_name || '';
      const newRentRows: SupabaseRentRecordRow[] = missingProps.map((prop) => {
        const curTn = prop.current_tenancy;
        const rentDue = curTn ? Number(curTn.monthly_rent) || 0 : Number(prop.monthly_rent) || 0;
        const tenantName = curTn?.full_name || '';
        const tenantSnapshot = tenantName || (prop.status === 'Vacant' ? 'Vacant' : 'Unassigned');
        return {
          id: uuid(),
          statement_id: dash.id,
          customer_id: customerId,
          property_id: prop.id,
          tenancy_id: curTn?.id ?? null,
          owner_name: ownerName,
          property_name: prop.property,
          tenant_name: tenantName,
          tenant_name_snapshot: tenantSnapshot,
          rent_due: rentDue,
          amount_collected: 0,
          advance_applied: 0,
          outstanding_balance: rentDue,
          payment_status: rentDue === 0 ? 'Paid' : 'Unpaid',
          notes: '',
          created_at: now,
          updated_at: now,
        };
      });
      const { error: insErr } = await db.from('rent_record').insert(newRentRows);
      if (insErr) throw new Error(insErr.message);
      const allRentRecords = [...items.rentRecords, ...newRentRows.map(mapRentRecordRow)];
      return this.mapDashboardRowToBundle(
        dash,
        allRentRecords,
        items.expenses,
        items.maintenanceRequests
      );
    }

    return this.mapDashboardRowToBundle(
      dash,
      items.rentRecords,
      items.expenses,
      items.maintenanceRequests
    );
  }

  private async fetchSupabaseStatementItems(statementId: string): Promise<{
    rentRecords: MonthlyRentRecord[];
    expenses: Expense[];
    maintenanceRequests: MaintenanceRequest[];
  }> {
    const [rentRes, expRes, maintRes] = await Promise.all([
      this.db
        .from('rent_record')
        .select('*')
        .eq('statement_id', statementId)
        .order('created_at', { ascending: true }),
      this.db
        .from('expenses')
        .select('*')
        .eq('statement_id', statementId)
        .order('expense_date', { ascending: false }),
      this.db
        .from('maintenance_requests')
        .select('*')
        .eq('statement_id', statementId)
        .order('created_at', { ascending: false }),
    ]);
    if (rentRes.error) throw new Error(rentRes.error.message);
    if (expRes.error) throw new Error(expRes.error.message);
    if (maintRes.error) throw new Error(maintRes.error.message);
    return {
      rentRecords: ((rentRes.data ?? []) as SupabaseRentRecordRow[]).map(mapRentRecordRow),
      expenses: ((expRes.data ?? []) as SupabaseExpenseRow[]).map(mapExpenseRow),
      maintenanceRequests: ((maintRes.data ?? []) as SupabaseMaintenanceRow[]).map(mapMaintenanceRow),
    };
  }

  private async fetchCustomerAndPropertyNames(
    customerId: string,
    propertyId: string
  ): Promise<{ customerName: string; propertyName: string }> {
    const [{ data: cust }, { data: prop }] = await Promise.all([
      this.db.from('customers').select('name').eq('id', customerId).maybeSingle(),
      this.db.from('properties').select('property').eq('id', propertyId).maybeSingle(),
    ]);
    return {
      customerName: (cust as { name?: string } | null)?.name ?? '',
      propertyName: (prop as { property?: string } | null)?.property ?? '',
    };
  }

  private mapDashboardRowToBundle(
    dash: SupabaseDashboardRow,
    rentRecords: MonthlyRentRecord[],
    expenses: Expense[],
    maintenanceRequests: MaintenanceRequest[]
  ): StatementBundle {
    return {
      statement: mapDashboardToStatement(dash, rentRecords, expenses),
      rentRecords,
      rentPayments: Array.isArray(dash.rent_payments) ? dash.rent_payments : [],
      expenses,
      maintenanceRequests,
      actionItems: Array.isArray(dash.action_items) ? dash.action_items : [],
    };
  }

  private async fetchSupabaseDashboard(statementId: string): Promise<SupabaseDashboardRow> {
    const { data, error } = await this.db
      .from('dashboards')
      .select('*')
      .eq('id', statementId)
      .single();
    if (error || !data) throw new Error(error?.message || 'Monthly dashboard not found');
    return data as SupabaseDashboardRow;
  }

  private async findSupabaseDashboardByItem(
    field: 'action_items',
    itemId: string
  ): Promise<SupabaseDashboardRow> {
    const { data, error } = await this.db.from('dashboards').select('*');
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as SupabaseDashboardRow[];
    const match = rows.find((d) =>
      (Array.isArray(d[field]) ? (d[field] as Array<{ id: string }>) : []).some(
        (item) => item.id === itemId
      )
    );
    if (!match) throw new Error('Dashboard record not found');
    return match;
  }

  async fetchStatementBundleById(statementId: string): Promise<StatementBundle> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const statement = s.statements.find((st) => st.id === statementId);
      if (!statement) throw new Error('Monthly statement not found');
      return {
        statement,
        rentRecords: s.rentRecords.filter((r) => r.statement_id === statementId),
        rentPayments: s.rentPayments.filter((p) => p.statement_id === statementId),
        expenses: s.expenses.filter((e) => e.statement_id === statementId),
        maintenanceRequests: s.maintenanceRequests.filter((m) => m.statement_id === statementId),
        actionItems: s.actionItems.filter((a) => a.statement_id === statementId),
      };
    }

    const [dash, items] = await Promise.all([
      this.fetchSupabaseDashboard(statementId),
      this.fetchSupabaseStatementItems(statementId),
    ]);
    return this.mapDashboardRowToBundle(
      dash,
      items.rentRecords,
      items.expenses,
      items.maintenanceRequests
    );
  }

  private async recalculateStatementTotals(statementId: string): Promise<MonthlyStatement> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const idx = s.statements.findIndex((st) => st.id === statementId);
      if (idx < 0) throw new Error('Statement not found');
      const recs = s.rentRecords.filter((r) => r.statement_id === statementId);
      const exps = s.expenses.filter((e) => e.statement_id === statementId);
      const summary = calculateFinancialSummary(recs, exps, s.statements[idx].management_fee);
      s.statements[idx] = {
        ...s.statements[idx],
        total_rent_due: summary.totalRentDue,
        total_rent_collected: summary.totalRentCollected,
        total_expenses: summary.totalPaidExpenses,
        owner_payout: summary.ownerPayout,
        updated_at: new Date().toISOString(),
      };
      saveLocalStore(s);
      return s.statements[idx];
    }

    const [dash, items] = await Promise.all([
      this.fetchSupabaseDashboard(statementId),
      this.fetchSupabaseStatementItems(statementId),
    ]);
    return mapDashboardToStatement(dash, items.rentRecords, items.expenses);
  }

  async updateStatementMeta(
    statementId: string,
    patch: Partial<Pick<MonthlyStatement, 'management_fee' | 'additional_notes' | 'status'>>
  ): Promise<MonthlyStatement> {
    const cleanPatch = {
      ...(patch.management_fee !== undefined
        ? { management_fee: sanitizeAmount(patch.management_fee) }
        : {}),
      ...(patch.additional_notes !== undefined
        ? { additional_notes: sanitizeMultilineText(patch.additional_notes, 3000) }
        : {}),
      ...(patch.status !== undefined
        ? { status: patch.status === 'finalized' ? ('finalized' as const) : ('draft' as const) }
        : {}),
    };

    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const idx = s.statements.findIndex((st) => st.id === statementId);
      if (idx < 0) throw new Error('Statement not found');
      s.statements[idx] = {
        ...s.statements[idx],
        ...cleanPatch,
        ...(cleanPatch.status === 'finalized' ? { finalized_at: new Date().toISOString() } : {}),
        updated_at: new Date().toISOString(),
      };
      saveLocalStore(s);
      return this.recalculateStatementTotals(statementId);
    }

    const [{ data, error }, items] = await Promise.all([
      this.db.from('dashboards').update(cleanPatch).eq('id', statementId).select().single(),
      this.fetchSupabaseStatementItems(statementId),
    ]);
    if (error) throw new Error(error.message);
    return mapDashboardToStatement(
      data as SupabaseDashboardRow,
      items.rentRecords,
      items.expenses
    );
  }

  // --------------------------------------------------------------------------
  // RENT RECORDS & PARTIAL / MULTIPLE PAYMENTS
  // --------------------------------------------------------------------------
  async updateRentRecordDirect(
    rentRecordId: string,
    patch: {
      rent_due?: number;
      amount_collected?: number;
      advance_applied?: number;
      tenant_name_snapshot?: string;
      notes?: string;
    }
  ): Promise<MonthlyRentRecord> {
    const cleanPatch: typeof patch = {
      ...(patch.rent_due !== undefined ? { rent_due: sanitizeAmount(patch.rent_due) } : {}),
      ...(patch.amount_collected !== undefined
        ? { amount_collected: sanitizeAmount(patch.amount_collected) }
        : {}),
      ...(patch.advance_applied !== undefined
        ? { advance_applied: sanitizeAmount(patch.advance_applied) }
        : {}),
      ...(patch.tenant_name_snapshot !== undefined
        ? { tenant_name_snapshot: sanitizeText(patch.tenant_name_snapshot, 140) || 'Unassigned' }
        : {}),
      ...(patch.notes !== undefined ? { notes: sanitizeMultilineText(patch.notes, 500) } : {}),
    };

    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const idx = s.rentRecords.findIndex((r) => r.id === rentRecordId);
      if (idx < 0) throw new Error('Rent record not found');
      const cur = s.rentRecords[idx];
      const nextDue = cleanPatch.rent_due !== undefined ? cleanPatch.rent_due : cur.rent_due;
      const nextCollected =
        cleanPatch.amount_collected !== undefined ? cleanPatch.amount_collected : cur.amount_collected;
      const nextAdv =
        cleanPatch.advance_applied !== undefined ? cleanPatch.advance_applied : cur.advance_applied;
      const computed = computeRentLine(nextDue, nextCollected, nextAdv);
      s.rentRecords[idx] = {
        ...cur,
        ...cleanPatch,
        rent_due: computed.rentDue,
        amount_collected: computed.amountCollected,
        advance_applied: computed.advanceApplied,
        outstanding_balance: computed.outstandingBalance,
        payment_status: computed.paymentStatus,
        updated_at: new Date().toISOString(),
      };
      saveLocalStore(s);
      await this.recalculateStatementTotals(cur.statement_id);
      return s.rentRecords[idx];
    }

    const { data: existingRow, error: fetchErr } = await this.db
      .from('rent_record')
      .select('*')
      .eq('id', rentRecordId)
      .single();
    if (fetchErr || !existingRow) throw new Error(fetchErr?.message || 'Rent record not found');

    const cur = mapRentRecordRow(existingRow as SupabaseRentRecordRow);
    const nextDue = cleanPatch.rent_due !== undefined ? cleanPatch.rent_due : cur.rent_due;
    const nextCollected =
      cleanPatch.amount_collected !== undefined ? cleanPatch.amount_collected : cur.amount_collected;
    const nextAdv =
      cleanPatch.advance_applied !== undefined ? cleanPatch.advance_applied : cur.advance_applied;
    const computed = computeRentLine(nextDue, nextCollected, nextAdv);
    const now = new Date().toISOString();

    const dbPatch: Record<string, unknown> = {
      ...(cleanPatch.tenant_name_snapshot !== undefined
        ? { tenant_name_snapshot: cleanPatch.tenant_name_snapshot }
        : {}),
      ...(cleanPatch.notes !== undefined ? { notes: cleanPatch.notes } : {}),
      rent_due: computed.rentDue,
      amount_collected: computed.amountCollected,
      advance_applied: computed.advanceApplied,
      outstanding_balance: computed.outstandingBalance,
      payment_status: computed.paymentStatus,
      updated_at: now,
    };

    const { data: updatedRow, error: upErr } = await this.db
      .from('rent_record')
      .update(dbPatch)
      .eq('id', rentRecordId)
      .select()
      .single();
    if (upErr) throw new Error(upErr.message);
    return mapRentRecordRow(updatedRow as SupabaseRentRecordRow);
  }

  async addRentPayment(input: {
    rent_record_id: string;
    statement_id: string;
    customer_id: string;
    property_id: string;
    amount: number;
    payment_date: string;
    payment_mode: string;
    reference_no: string;
    is_advance_adjustment: boolean;
    notes: string;
  }): Promise<void> {
    const cleanAmount = sanitizeAmount(input.amount);
    if (cleanAmount <= 0) throw new Error('Payment amount must be greater than ₹0.');
    const cleanPayment: Omit<RentPayment, 'id' | 'created_at'> = {
      rent_record_id: input.rent_record_id,
      statement_id: input.statement_id,
      customer_id: input.customer_id,
      property_id: input.property_id,
      amount: cleanAmount,
      payment_date: sanitizeDateInput(input.payment_date) ?? new Date().toISOString().slice(0, 10),
      payment_mode: sanitizeAllowedValue(input.payment_mode, ALLOWED_PAYMENT_MODES, 'UPI'),
      reference_no: sanitizeText(input.reference_no, 100),
      is_advance_adjustment: Boolean(input.is_advance_adjustment),
      notes: sanitizeMultilineText(input.notes, 500),
    };

    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const payment: RentPayment = {
        id: uuid(),
        ...cleanPayment,
        created_at: new Date().toISOString(),
      };
      s.rentPayments.push(payment);
      saveLocalStore(s);
      await this.syncRentRecordFromPayments(input.rent_record_id);
      return;
    }

    const [dash, { data: rentRow, error: rentErr }] = await Promise.all([
      this.fetchSupabaseDashboard(input.statement_id),
      this.db.from('rent_record').select('*').eq('id', input.rent_record_id).single(),
    ]);
    if (rentErr || !rentRow) throw new Error(rentErr?.message || 'Rent record not found');

    const payments = [
      ...(dash.rent_payments ?? []),
      { id: uuid(), ...cleanPayment, created_at: new Date().toISOString() },
    ];
    const [updatedRec] = this.applyPaymentsToRentRecords(
      [mapRentRecordRow(rentRow as SupabaseRentRecordRow)],
      payments,
      input.rent_record_id
    );

    const [{ error: dashUpErr }, { error: rentUpErr }] = await Promise.all([
      this.db.from('dashboards').update({ rent_payments: payments }).eq('id', dash.id),
      this.db
        .from('rent_record')
        .update({
          amount_collected: updatedRec.amount_collected,
          advance_applied: updatedRec.advance_applied,
          outstanding_balance: updatedRec.outstanding_balance,
          payment_status: updatedRec.payment_status,
          updated_at: updatedRec.updated_at,
        })
        .eq('id', input.rent_record_id),
    ]);
    if (dashUpErr) throw new Error(dashUpErr.message);
    if (rentUpErr) throw new Error(rentUpErr.message);
  }

  async deleteRentPayment(paymentId: string, rentRecordId: string): Promise<void> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      s.rentPayments = s.rentPayments.filter((p) => p.id !== paymentId);
      saveLocalStore(s);
      await this.syncRentRecordFromPayments(rentRecordId);
      return;
    }

    const { data: rentRow, error: rentErr } = await this.db
      .from('rent_record')
      .select('*')
      .eq('id', rentRecordId)
      .single();
    if (rentErr || !rentRow) throw new Error(rentErr?.message || 'Rent record not found');

    const mappedRent = mapRentRecordRow(rentRow as SupabaseRentRecordRow);
    const dash = await this.fetchSupabaseDashboard(mappedRent.statement_id);
    const payments = (dash.rent_payments ?? []).filter((p) => p.id !== paymentId);
    const [updatedRec] = this.applyPaymentsToRentRecords([mappedRent], payments, rentRecordId);

    const [{ error: dashUpErr }, { error: rentUpErr }] = await Promise.all([
      this.db.from('dashboards').update({ rent_payments: payments }).eq('id', dash.id),
      this.db
        .from('rent_record')
        .update({
          amount_collected: updatedRec.amount_collected,
          advance_applied: updatedRec.advance_applied,
          outstanding_balance: updatedRec.outstanding_balance,
          payment_status: updatedRec.payment_status,
          updated_at: updatedRec.updated_at,
        })
        .eq('id', rentRecordId),
    ]);
    if (dashUpErr) throw new Error(dashUpErr.message);
    if (rentUpErr) throw new Error(rentUpErr.message);
  }

  private applyPaymentsToRentRecords(
    rentRecords: MonthlyRentRecord[],
    payments: RentPayment[],
    rentRecordId: string
  ): MonthlyRentRecord[] {
    const recs = [...rentRecords];
    const idx = recs.findIndex((r) => r.id === rentRecordId);
    if (idx < 0) return recs;
    const relevant = payments.filter((p) => p.rent_record_id === rentRecordId);
    const collected = relevant
      .filter((p) => !p.is_advance_adjustment)
      .reduce((sum, p) => sum + Number(p.amount), 0);
    const advance = relevant
      .filter((p) => p.is_advance_adjustment)
      .reduce((sum, p) => sum + Number(p.amount), 0);
    const computed = computeRentLine(Number(recs[idx].rent_due), collected, advance);
    recs[idx] = {
      ...recs[idx],
      amount_collected: computed.amountCollected,
      advance_applied: computed.advanceApplied,
      outstanding_balance: computed.outstandingBalance,
      payment_status: computed.paymentStatus,
      updated_at: new Date().toISOString(),
    };
    return recs;
  }

  private async syncRentRecordFromPayments(rentRecordId: string): Promise<void> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const idx = s.rentRecords.findIndex((r) => r.id === rentRecordId);
      if (idx < 0) return;
      s.rentRecords = this.applyPaymentsToRentRecords(s.rentRecords, s.rentPayments, rentRecordId);
      saveLocalStore(s);
      await this.recalculateStatementTotals(s.rentRecords[idx].statement_id);
    }
  }

  // --------------------------------------------------------------------------
  // EXPENSES
  // --------------------------------------------------------------------------
  async addExpense(input: {
    statement_id: string;
    customer_id: string;
    property_id: string;
    description: string;
    amount: number;
    expense_date: string;
    category: string;
    payment_status: Expense['payment_status'];
    is_recurring: boolean;
    receipt_document_id?: string | null;
  }): Promise<Expense> {
    const cleanDesc = sanitizeText(input.description, 220);
    if (!cleanDesc) throw new Error('Expense description is required.');
    const now = new Date().toISOString();
    const exp: Expense = {
      id: uuid(),
      statement_id: input.statement_id,
      customer_id: input.customer_id,
      property_id: input.property_id,
      description: cleanDesc,
      amount: sanitizeAmount(input.amount),
      expense_date: sanitizeDateInput(input.expense_date) ?? now.slice(0, 10),
      category: sanitizeAllowedValue(input.category, ALLOWED_EXPENSE_CATEGORIES, 'Other'),
      payment_status: sanitizeAllowedValue(input.payment_status, ALLOWED_EXPENSE_STATUSES, 'Paid'),
      is_recurring: Boolean(input.is_recurring),
      receipt_document_id: input.receipt_document_id ?? null,
      created_at: now,
      updated_at: now,
    };

    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      s.expenses.push(exp);
      saveLocalStore(s);
      await this.recalculateStatementTotals(input.statement_id);
      return exp;
    }

    const { customerName, propertyName } = await this.fetchCustomerAndPropertyNames(
      exp.customer_id,
      exp.property_id
    );
    const { data, error } = await this.db
      .from('expenses')
      .insert({
        id: exp.id,
        statement_id: exp.statement_id,
        customer_id: exp.customer_id,
        property_id: exp.property_id,
        customer_name: customerName,
        property_name: propertyName,
        description: exp.description,
        category: exp.category,
        amount: exp.amount,
        expense_date: exp.expense_date,
        payment_status: exp.payment_status,
        is_recurring: exp.is_recurring,
        created_at: exp.created_at,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return mapExpenseRow(data as SupabaseExpenseRow);
  }

  async updateExpense(
    expenseId: string,
    statementId: string,
    patch: Partial<
      Pick<
        Expense,
        'property_id' | 'description' | 'amount' | 'expense_date' | 'category' | 'payment_status' | 'is_recurring'
      >
    >
  ): Promise<void> {
    const cleanPatch: typeof patch = {
      ...(patch.property_id !== undefined ? { property_id: patch.property_id } : {}),
      ...(patch.description !== undefined
        ? { description: sanitizeText(patch.description, 220) }
        : {}),
      ...(patch.amount !== undefined ? { amount: sanitizeAmount(patch.amount) } : {}),
      ...(patch.expense_date !== undefined
        ? { expense_date: sanitizeDateInput(patch.expense_date) ?? new Date().toISOString().slice(0, 10) }
        : {}),
      ...(patch.category !== undefined
        ? { category: sanitizeAllowedValue(patch.category, ALLOWED_EXPENSE_CATEGORIES, 'Other') }
        : {}),
      ...(patch.payment_status !== undefined
        ? { payment_status: sanitizeAllowedValue(patch.payment_status, ALLOWED_EXPENSE_STATUSES, 'Paid') }
        : {}),
      ...(patch.is_recurring !== undefined ? { is_recurring: Boolean(patch.is_recurring) } : {}),
    };

    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const idx = s.expenses.findIndex((e) => e.id === expenseId);
      if (idx < 0) return;
      s.expenses[idx] = {
        ...s.expenses[idx],
        ...cleanPatch,
        updated_at: new Date().toISOString(),
      };
      saveLocalStore(s);
      await this.recalculateStatementTotals(statementId);
      return;
    }

    const dbPatch: Record<string, unknown> = { ...cleanPatch };
    if (cleanPatch.property_id !== undefined) {
      const { data: prop } = await this.db
        .from('properties')
        .select('property')
        .eq('id', cleanPatch.property_id)
        .maybeSingle();
      dbPatch.property_name = (prop as { property?: string } | null)?.property ?? '';
    }
    const { error } = await this.db
      .from('expenses')
      .update(dbPatch)
      .eq('id', expenseId)
      .eq('statement_id', statementId);
    if (error) throw new Error(error.message);
  }

  async deleteExpense(expenseId: string, statementId: string): Promise<void> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      s.expenses = s.expenses.filter((e) => e.id !== expenseId);
      saveLocalStore(s);
      await this.recalculateStatementTotals(statementId);
      return;
    }

    const { error } = await this.db
      .from('expenses')
      .delete()
      .eq('id', expenseId)
      .eq('statement_id', statementId);
    if (error) throw new Error(error.message);
  }

  // --------------------------------------------------------------------------
  // MAINTENANCE REQUESTS
  // --------------------------------------------------------------------------
  async addMaintenanceRequest(input: {
    statement_id: string;
    customer_id: string;
    property_id: string;
    issue_description: string;
    current_status: string;
    estimated_cost: number | null;
    actual_cost: number | null;
    completion_date: string | null;
    notes: string;
  }): Promise<MaintenanceRequest> {
    const cleanIssue = sanitizeText(input.issue_description, 240);
    if (!cleanIssue) throw new Error('Issue description is required.');
    const now = new Date().toISOString();
    const item: MaintenanceRequest = {
      id: uuid(),
      statement_id: input.statement_id,
      customer_id: input.customer_id,
      property_id: input.property_id,
      issue_description: cleanIssue,
      current_status: sanitizeText(input.current_status, 120) || 'Open',
      estimated_cost: input.estimated_cost !== null ? sanitizeAmount(input.estimated_cost) : null,
      actual_cost: input.actual_cost !== null ? sanitizeAmount(input.actual_cost) : null,
      completion_date: sanitizeDateInput(input.completion_date),
      notes: sanitizeMultilineText(input.notes, 800),
      created_at: now,
      updated_at: now,
    };

    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      s.maintenanceRequests.push(item);
      saveLocalStore(s);
      return item;
    }

    const { customerName, propertyName } = await this.fetchCustomerAndPropertyNames(
      item.customer_id,
      item.property_id
    );
    const cost = item.actual_cost ?? item.estimated_cost ?? null;
    const { data, error } = await this.db
      .from('maintenance_requests')
      .insert({
        id: item.id,
        statement_id: item.statement_id,
        customer_id: item.customer_id,
        property_id: item.property_id,
        customer_name: customerName,
        property_name: propertyName,
        issue_description: item.issue_description,
        current_status: item.current_status,
        cost,
        completion_date: item.completion_date,
        notes: item.notes,
        created_at: item.created_at,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return mapMaintenanceRow(data as SupabaseMaintenanceRow);
  }

  async updateMaintenanceRequest(
    id: string,
    patch: Partial<
      Pick<
        MaintenanceRequest,
        'property_id' | 'issue_description' | 'current_status' | 'estimated_cost' | 'actual_cost' | 'completion_date' | 'notes'
      >
    >
  ): Promise<void> {
    const cleanPatch: typeof patch = {
      ...(patch.property_id !== undefined ? { property_id: patch.property_id } : {}),
      ...(patch.issue_description !== undefined
        ? { issue_description: sanitizeText(patch.issue_description, 240) }
        : {}),
      ...(patch.current_status !== undefined
        ? { current_status: sanitizeText(patch.current_status, 120) || 'Open' }
        : {}),
      ...(patch.estimated_cost !== undefined
        ? { estimated_cost: patch.estimated_cost !== null ? sanitizeAmount(patch.estimated_cost) : null }
        : {}),
      ...(patch.actual_cost !== undefined
        ? { actual_cost: patch.actual_cost !== null ? sanitizeAmount(patch.actual_cost) : null }
        : {}),
      ...(patch.completion_date !== undefined
        ? { completion_date: sanitizeDateInput(patch.completion_date) }
        : {}),
      ...(patch.notes !== undefined ? { notes: sanitizeMultilineText(patch.notes, 800) } : {}),
    };

    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const idx = s.maintenanceRequests.findIndex((m) => m.id === id);
      if (idx < 0) return;
      s.maintenanceRequests[idx] = {
        ...s.maintenanceRequests[idx],
        ...cleanPatch,
        updated_at: new Date().toISOString(),
      };
      saveLocalStore(s);
      return;
    }

    const dbPatch: Record<string, unknown> = {};
    if (cleanPatch.property_id !== undefined) {
      dbPatch.property_id = cleanPatch.property_id;
      const { data: prop } = await this.db
        .from('properties')
        .select('property')
        .eq('id', cleanPatch.property_id)
        .maybeSingle();
      dbPatch.property_name = (prop as { property?: string } | null)?.property ?? '';
    }
    if (cleanPatch.issue_description !== undefined) dbPatch.issue_description = cleanPatch.issue_description;
    if (cleanPatch.current_status !== undefined) dbPatch.current_status = cleanPatch.current_status;
    if (cleanPatch.completion_date !== undefined) dbPatch.completion_date = cleanPatch.completion_date;
    if (cleanPatch.notes !== undefined) dbPatch.notes = cleanPatch.notes;
    if ('actual_cost' in cleanPatch && cleanPatch.actual_cost !== null) {
      dbPatch.cost = cleanPatch.actual_cost;
    } else if ('estimated_cost' in cleanPatch && cleanPatch.estimated_cost !== null) {
      dbPatch.cost = cleanPatch.estimated_cost;
    } else if ('actual_cost' in cleanPatch || 'estimated_cost' in cleanPatch) {
      dbPatch.cost = null;
    }

    const { error } = await this.db
      .from('maintenance_requests')
      .update(dbPatch)
      .eq('id', id);
    if (error) throw new Error(error.message);
  }

  async deleteMaintenanceRequest(id: string): Promise<void> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      s.maintenanceRequests = s.maintenanceRequests.filter((m) => m.id !== id);
      saveLocalStore(s);
      return;
    }

    const { error } = await this.db
      .from('maintenance_requests')
      .delete()
      .eq('id', id);
    if (error) throw new Error(error.message);
  }

  // --------------------------------------------------------------------------
  // ACTION ITEMS (Needs Your Action)
  // --------------------------------------------------------------------------
  async addActionItem(input: {
    statement_id: string;
    customer_id: string;
    property_id: string | null;
    description: string;
    button_label: string;
    due_date: string | null;
  }): Promise<ActionItem> {
    const cleanDesc = sanitizeText(input.description, 240);
    if (!cleanDesc) throw new Error('Action item description is required.');
    const now = new Date().toISOString();
    const item: ActionItem = {
      id: uuid(),
      statement_id: input.statement_id,
      customer_id: input.customer_id,
      property_id: input.property_id || null,
      description: cleanDesc,
      button_label: sanitizeText(input.button_label, 40) || 'Approve',
      status: 'pending',
      due_date: sanitizeDateInput(input.due_date),
      completed_at: null,
      created_at: now,
      updated_at: now,
    };

    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      s.actionItems.push(item);
      saveLocalStore(s);
      return item;
    }

    const dash = await this.fetchSupabaseDashboard(input.statement_id);
    const action_items = [...(dash.action_items ?? []), item];
    const { error } = await this.db
      .from('dashboards')
      .update({ action_items })
      .eq('id', dash.id);
    if (error) throw new Error(error.message);
    return item;
  }

  async toggleActionItemStatus(id: string, nextStatus: 'pending' | 'completed'): Promise<void> {
    const completed_at = nextStatus === 'completed' ? new Date().toISOString() : null;
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const idx = s.actionItems.findIndex((a) => a.id === id);
      if (idx < 0) return;
      s.actionItems[idx] = {
        ...s.actionItems[idx],
        status: nextStatus,
        completed_at,
        updated_at: new Date().toISOString(),
      };
      saveLocalStore(s);
      return;
    }

    const dash = await this.findSupabaseDashboardByItem('action_items', id);
    const action_items = [...(dash.action_items ?? [])];
    const idx = action_items.findIndex((a) => a.id === id);
    if (idx < 0) return;
    action_items[idx] = {
      ...action_items[idx],
      status: nextStatus,
      completed_at,
      updated_at: new Date().toISOString(),
    };
    const { error } = await this.db.from('dashboards').update({ action_items }).eq('id', dash.id);
    if (error) throw new Error(error.message);
  }

  async deleteActionItem(id: string): Promise<void> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      s.actionItems = s.actionItems.filter((a) => a.id !== id);
      saveLocalStore(s);
      return;
    }

    const dash = await this.findSupabaseDashboardByItem('action_items', id);
    const action_items = (dash.action_items ?? []).filter((a) => a.id !== id);
    const { error } = await this.db.from('dashboards').update({ action_items }).eq('id', dash.id);
    if (error) throw new Error(error.message);
  }

  // --------------------------------------------------------------------------
  // DUPLICATE PREVIOUS MONTH
  // --------------------------------------------------------------------------
  async duplicateFromPreviousMonth(
    customerId: string,
    targetMonth: number,
    targetYear: number
  ): Promise<{ copiedRecurringExpenses: number; carriedPendingActions: number }> {
    const prev = getPreviousMonthYear(targetMonth, targetYear);
    const targetBundle = await this.getOrCreateStatementBundle(customerId, targetMonth, targetYear);

    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      const prevStmt = s.statements.find(
        (st) => st.customer_id === customerId && st.report_month === prev.month && st.report_year === prev.year
      );
      if (!prevStmt) {
        throw new Error(`No statement found for ${formatPeriodLabel(prev.month, prev.year)}.`);
      }

      const prevRecurring = s.expenses.filter(
        (e) => e.statement_id === prevStmt.id && e.is_recurring
      );
      const existingDescSet = new Set(
        s.expenses
          .filter((e) => e.statement_id === targetBundle.statement.id)
          .map((e) => `${e.property_id}:${e.description.toLowerCase()}`)
      );

      let copiedRecurringExpenses = 0;
      const now = new Date().toISOString();
      const defaultDate = `${targetYear}-${String(targetMonth).padStart(2, '0')}-05`;

      for (const exp of prevRecurring) {
        const key = `${exp.property_id}:${exp.description.toLowerCase()}`;
        if (!existingDescSet.has(key)) {
          s.expenses.push({
            id: uuid(),
            statement_id: targetBundle.statement.id,
            customer_id: customerId,
            property_id: exp.property_id,
            description: exp.description,
            amount: exp.amount,
            expense_date: defaultDate,
            category: exp.category,
            payment_status: 'Pending',
            is_recurring: true,
            receipt_document_id: null,
            created_at: now,
            updated_at: now,
          });
          copiedRecurringExpenses += 1;
        }
      }

      const prevPendingActions = s.actionItems.filter(
        (a) => a.statement_id === prevStmt.id && a.status === 'pending'
      );
      const existingActionSet = new Set(
        s.actionItems
          .filter((a) => a.statement_id === targetBundle.statement.id)
          .map((a) => a.description.toLowerCase())
      );
      let carriedPendingActions = 0;
      for (const act of prevPendingActions) {
        if (!existingActionSet.has(act.description.toLowerCase())) {
          s.actionItems.push({
            id: uuid(),
            statement_id: targetBundle.statement.id,
            customer_id: customerId,
            property_id: act.property_id,
            description: act.description,
            button_label: act.button_label,
            status: 'pending',
            due_date: act.due_date,
            completed_at: null,
            created_at: now,
            updated_at: now,
          });
          carriedPendingActions += 1;
        }
      }

      saveLocalStore(s);
      await this.recalculateStatementTotals(targetBundle.statement.id);
      return { copiedRecurringExpenses, carriedPendingActions };
    }

    const db = this.db;
    const { data: prevDashData, error: prevErr } = await db
      .from('dashboards')
      .select('*')
      .eq('customer_id', customerId)
      .eq('report_month', prev.month)
      .eq('report_year', prev.year)
      .maybeSingle();

    if (prevErr) throw new Error(prevErr.message);
    if (!prevDashData) {
      throw new Error(`No statement found for ${formatPeriodLabel(prev.month, prev.year)}.`);
    }

    const prevDash = prevDashData as SupabaseDashboardRow;
    const [targetDash, prevExpRes, curExpRes] = await Promise.all([
      this.fetchSupabaseDashboard(targetBundle.statement.id),
      db
        .from('expenses')
        .select('*')
        .eq('statement_id', prevDash.id)
        .eq('is_recurring', true),
      db
        .from('expenses')
        .select('property_id, description')
        .eq('statement_id', targetBundle.statement.id),
    ]);
    if (prevExpRes.error) throw new Error(prevExpRes.error.message);
    if (curExpRes.error) throw new Error(curExpRes.error.message);

    const prevRecurring = (prevExpRes.data ?? []) as SupabaseExpenseRow[];
    const curExpenses = (curExpRes.data ?? []) as Array<{ property_id: string; description: string }>;
    const existingExpKeys = new Set(
      curExpenses.map((e) => `${e.property_id}:${e.description.toLowerCase()}`)
    );
    const now = new Date().toISOString();
    const defaultDate = `${targetYear}-${String(targetMonth).padStart(2, '0')}-05`;

    const newExpenseRows: Array<Omit<SupabaseExpenseRow, 'created_at'> & { created_at: string }> = [];
    for (const exp of prevRecurring) {
      const key = `${exp.property_id}:${exp.description.toLowerCase()}`;
      if (!existingExpKeys.has(key)) {
        newExpenseRows.push({
          id: uuid(),
          statement_id: targetDash.id,
          customer_id: customerId,
          property_id: exp.property_id,
          customer_name: targetDash.customer_name || exp.customer_name || '',
          property_name: exp.property_name || '',
          description: exp.description,
          category: exp.category,
          amount: Number(exp.amount) || 0,
          expense_date: defaultDate,
          payment_status: 'Pending',
          is_recurring: true,
          created_at: now,
        });
      }
    }
    const copiedRecurringExpenses = newExpenseRows.length;

    const prevPendingActs = (prevDash.action_items ?? []).filter((a) => a.status === 'pending');
    const curActions = [...(targetDash.action_items ?? [])];
    const existingActKeys = new Set(curActions.map((a) => a.description.toLowerCase()));
    let carriedPendingActions = 0;
    for (const act of prevPendingActs) {
      if (!existingActKeys.has(act.description.toLowerCase())) {
        curActions.push({
          id: uuid(),
          statement_id: targetDash.id,
          customer_id: customerId,
          property_id: act.property_id,
          description: act.description,
          button_label: act.button_label,
          status: 'pending',
          due_date: act.due_date,
          completed_at: null,
          created_at: now,
          updated_at: now,
        });
        carriedPendingActions += 1;
      }
    }

    if (newExpenseRows.length > 0) {
      const { error: expInsErr } = await db.from('expenses').insert(newExpenseRows);
      if (expInsErr) throw new Error(expInsErr.message);
    }

    if (carriedPendingActions > 0) {
      const { error: upErr } = await db
        .from('dashboards')
        .update({ action_items: curActions })
        .eq('id', targetDash.id);
      if (upErr) throw new Error(upErr.message);
    }

    return { copiedRecurringExpenses, carriedPendingActions };
  }

  // --------------------------------------------------------------------------
  // BUILD SNAPSHOT & SAVE GENERATED REPORT PDF (dashboards.saved_reports + Storage)
  // --------------------------------------------------------------------------
  buildSnapshot(
    customer: Customer,
    properties: Property[],
    bundle: StatementBundle
  ): ReportSnapshot {
    const propById = new Map(properties.map((p) => [p.id, p]));
    const financials = calculateFinancialSummary(
      bundle.rentRecords,
      bundle.expenses,
      bundle.statement.management_fee
    );

    return {
      customer: {
        id: customer.id,
        customer_code: customer.customer_code,
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        address: customer.address,
        notes: customer.notes,
      },
      statement: bundle.statement,
      properties: bundle.rentRecords.map((rec) => {
        const prop = propById.get(rec.property_id);
        const computed = computeRentLine(rec.rent_due, rec.amount_collected, rec.advance_applied);
        return {
          property_id: rec.property_id,
          property_name: prop?.name ?? 'Property',
          property_address: prop?.address ?? '',
          tenant_name: rec.tenant_name_snapshot || '—',
          rent_due: computed.rentDue,
          amount_collected: computed.amountCollected,
          advance_applied: computed.advanceApplied,
          outstanding_balance: computed.outstandingBalance,
          overpayment_amount: computed.overpaymentAmount,
          collection_pct: computed.collectionPct,
          payment_status: computed.paymentStatus,
        };
      }),
      expenses: bundle.expenses.map((exp) => ({
        id: exp.id,
        property_id: exp.property_id,
        property_name: propById.get(exp.property_id)?.name ?? 'Property',
        description: exp.description,
        amount: exp.amount,
        expense_date: exp.expense_date,
        category: exp.category,
        payment_status: exp.payment_status,
      })),
      maintenance_requests: bundle.maintenanceRequests.map((m) => ({
        id: m.id,
        property_id: m.property_id,
        property_name: propById.get(m.property_id)?.name ?? 'Property',
        issue_description: m.issue_description,
        current_status: m.current_status,
        estimated_cost: m.estimated_cost,
        actual_cost: m.actual_cost,
        completion_date: m.completion_date,
        notes: m.notes,
      })),
      action_items: bundle.actionItems.map((a) => ({
        id: a.id,
        property_id: a.property_id,
        property_name: a.property_id ? propById.get(a.property_id)?.name ?? null : null,
        description: a.description,
        button_label: a.button_label,
        status: a.status,
        due_date: a.due_date,
      })),
      financials,
      generated_at: new Date().toISOString(),
    };
  }

  async saveGeneratedReport(
    snapshot: ReportSnapshot,
    pdfBlob: Blob | null
  ): Promise<GeneratedReport> {
    const { customer, statement } = snapshot;
    const filename = buildReportFilename(customer.name, statement.report_month, statement.report_year);
    const storagePath = `${customer.id}/${statement.report_year}-${String(statement.report_month).padStart(2, '0')}/${Date.now()}_${filename}`;

    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      if (pdfBlob) {
        const b64 = await blobToBase64(pdfBlob);
        saveLocalPdfBase64(storagePath, b64);
      }
      const report: GeneratedReport = {
        id: uuid(),
        statement_id: statement.id,
        customer_id: customer.id,
        report_month: statement.report_month,
        report_year: statement.report_year,
        period_label: statement.period_label,
        filename,
        storage_bucket: 'dashboard-reports',
        storage_path: pdfBlob ? storagePath : '',
        snapshot_json: snapshot,
        created_at: new Date().toISOString(),
      };
      s.generatedReports.unshift(report);
      saveLocalStore(s);
      return report;
    }

    const db = this.db;
    let uploadedPath = '';
    if (pdfBlob) {
      const { error: uploadErr } = await db.storage
        .from('dashboard-reports')
        .upload(storagePath, pdfBlob, {
          contentType: 'application/pdf',
          upsert: true,
        });
      if (uploadErr) throw new Error(`Storage upload failed: ${uploadErr.message}`);
      uploadedPath = storagePath;
    }

    const report: GeneratedReport = {
      id: uuid(),
      statement_id: statement.id,
      customer_id: customer.id,
      report_month: statement.report_month,
      report_year: statement.report_year,
      period_label: statement.period_label,
      filename,
      storage_bucket: 'dashboard-reports',
      storage_path: uploadedPath,
      snapshot_json: snapshot,
      created_at: new Date().toISOString(),
    };

    const dash = await this.fetchSupabaseDashboard(statement.id);
    const saved_reports = [report, ...(dash.saved_reports ?? [])];
    const { error } = await db
      .from('dashboards')
      .update({ saved_reports })
      .eq('id', dash.id);
    if (error) throw new Error(error.message);
    return report;
  }

  async downloadSavedReportPdf(report: GeneratedReport): Promise<Blob | null> {
    if (this.mode === 'local-preview') {
      if (diskSyncEnabled) {
        try {
          const res = await fetch(`/api/reports/file/${encodeURIComponent(report.filename)}`);
          const ct = res.headers.get('content-type') || '';
          if (res.ok && ct.includes('application/pdf')) {
            return await res.blob();
          }
        } catch {
          // Fallback to localStorage cache
        }
      }
      if (!report.storage_path) return null;
      const map = loadLocalPdfMap();
      const b64 = map[report.storage_path];
      return b64 ? base64ToBlob(b64, 'application/pdf') : null;
    }

    if (!report.storage_path) return null;
    const { data, error } = await this.db.storage
      .from(report.storage_bucket || 'dashboard-reports')
      .download(report.storage_path);
    if (error) return null;
    return data;
  }

  // --------------------------------------------------------------------------
  // DOCUMENTS (Private Supabase Storage + properties.file JSONB)
  // --------------------------------------------------------------------------
  async uploadDocument(input: {
    customer_id: string;
    property_id: string | null;
    statement_id: string | null;
    expense_id: string | null;
    document_type: DocumentType;
    file: File;
    notes: string;
  }): Promise<PropertyDocument> {
    const safeName = sanitizeFilename(input.file.name);
    const cleanDocType = sanitizeAllowedValue(input.document_type, ALLOWED_DOCUMENT_TYPES, 'Other');
    const cleanNotes = sanitizeMultilineText(input.notes, 500);
    const storagePath = `${input.customer_id}/${Date.now()}_${safeName}`;
    const doc: PropertyDocument = {
      id: uuid(),
      customer_id: input.customer_id,
      property_id: input.property_id || null,
      statement_id: input.statement_id || null,
      expense_id: input.expense_id || null,
      document_type: cleanDocType,
      file_name: safeName,
      storage_bucket: 'property-documents',
      storage_path: storagePath,
      mime_type: input.file.type || 'application/octet-stream',
      file_size_bytes: input.file.size,
      notes: cleanNotes,
      created_at: new Date().toISOString(),
    };

    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      s.documents.unshift(doc);
      saveLocalStore(s);
      return doc;
    }

    const db = this.db;
    let targetPropertyId = input.property_id;
    if (!targetPropertyId) {
      const { data: firstProp } = await db
        .from('properties')
        .select('id')
        .eq('customer_id', input.customer_id)
        .limit(1)
        .maybeSingle();
      targetPropertyId = firstProp?.id ?? null;
    }
    if (!targetPropertyId) {
      throw new Error('Add a property for this customer first so the file can be attached to the property.');
    }

    const { error: upErr } = await db.storage
      .from('property-documents')
      .upload(storagePath, input.file, { contentType: input.file.type || 'application/octet-stream' });
    if (upErr) throw new Error(upErr.message);

    const { data: propData, error: propErr } = await db
      .from('properties')
      .select('file')
      .eq('id', targetPropertyId)
      .single();
    if (propErr) throw new Error(propErr.message);

    const existingFiles = Array.isArray((propData as SupabasePropertyRow).file)
      ? ((propData as SupabasePropertyRow).file as PropertyDocument[])
      : [];
    const nextDoc = { ...doc, property_id: targetPropertyId };
    const { error: savePropErr } = await db
      .from('properties')
      .update({ file: [nextDoc, ...existingFiles] })
      .eq('id', targetPropertyId);
    if (savePropErr) throw new Error(savePropErr.message);
    return nextDoc;
  }

  async getDocumentSignedUrl(doc: PropertyDocument): Promise<string | null> {
    if (this.mode === 'local-preview') return null;
    const { data, error } = await this.db.storage
      .from(doc.storage_bucket || 'property-documents')
      .createSignedUrl(doc.storage_path, 300);
    if (error) throw new Error(error.message);
    return data.signedUrl;
  }

  async deleteDocument(doc: PropertyDocument): Promise<void> {
    if (this.mode === 'local-preview') {
      const s = loadLocalStore();
      s.documents = s.documents.filter((d) => d.id !== doc.id);
      saveLocalStore(s);
      return;
    }
    const db = this.db;
    if (doc.storage_path) {
      await db.storage.from(doc.storage_bucket || 'property-documents').remove([doc.storage_path]);
    }
    if (doc.property_id) {
      const { data: propData, error: propErr } = await db
        .from('properties')
        .select('file')
        .eq('id', doc.property_id)
        .maybeSingle();
      if (propErr) throw new Error(propErr.message);
      if (propData) {
        const existingFiles = Array.isArray((propData as SupabasePropertyRow).file)
          ? ((propData as SupabasePropertyRow).file as PropertyDocument[])
          : [];
        const nextFiles = existingFiles.filter((f) => f.id !== doc.id);
        const { error: upPropErr } = await db
          .from('properties')
          .update({ file: nextFiles })
          .eq('id', doc.property_id);
        if (upPropErr) throw new Error(upPropErr.message);
      }
    }
  }

  // --------------------------------------------------------------------------
  // SEED DEMO DATA INTO OPTION B 3-TABLE SUPABASE DATABASE
  // --------------------------------------------------------------------------
  async loadSampleDataIntoDatabase(): Promise<void> {
    if (this.mode === 'local-preview') {
      localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(structuredClone(SAMPLE_SEED_DATA)));
      return;
    }

    const db = this.db;
    const { data: existing } = await db.from('customers').select('id').limit(1);
    if (existing && existing.length > 0) {
      throw new Error('Database already contains customers. Sample seed only runs on an empty database.');
    }

    const seed = SAMPLE_SEED_DATA;
    const tenantMap = new Map(seed.tenants.map((t) => [t.id, t]));
    const custNameMap = new Map(seed.customers.map((c) => [c.id, c.name]));

    const { error: custErr } = await db.from('customers').insert(
      seed.customers.map(({ id, customer_code, name, email, phone, address, notes }) => ({
        id,
        customer_code,
        name,
        email,
        phone,
        address,
        notes,
      }))
    );
    if (custErr) throw new Error(custErr.message);

    const { error: propErr } = await db.from('properties').insert(
      seed.properties.map((p) => {
        const curTn = seed.tenancies.find((tn) => tn.property_id === p.id && tn.is_current);
        const curTenant = curTn ? tenantMap.get(curTn.tenant_id) : undefined;
        const current_tenancy: EmbeddedTenancyRecord | null = curTn
          ? {
              id: curTn.id,
              tenant_id: curTn.tenant_id,
              full_name: curTenant?.full_name ?? '',
              phone: curTenant?.phone ?? '',
              email: curTenant?.email ?? '',
              monthly_rent: curTn.monthly_rent,
              lease_start_date: curTn.lease_start_date,
              lease_end_date: curTn.lease_end_date,
              tenant_status: curTenant?.status ?? 'Active',
              status: curTn.status,
              is_current: true,
              notes: curTn.notes,
              created_at: curTn.created_at,
              updated_at: curTn.updated_at,
            }
          : null;

        return {
          id: p.id,
          customer_id: p.customer_id,
          customer_name: custNameMap.get(p.customer_id) ?? '',
          property: p.name,
          address: p.address,
          property_type: p.property_type,
          monthly_rent: p.monthly_rent,
          security_deposit: p.security_deposit,
          status: p.status,
          notes: p.notes,
          current_tenancy,
          tenancy_history: [],
          file: [],
        };
      })
    );
    if (propErr) throw new Error(propErr.message);

    const propNameMap = new Map(seed.properties.map((p) => [p.id, p.name]));

    const { error: dashErr } = await db.from('dashboards').insert(
      seed.statements.map((st) => ({
        id: st.id,
        customer_id: st.customer_id,
        customer_name: custNameMap.get(st.customer_id) ?? '',
        report_month: st.report_month,
        report_year: st.report_year,
        status: st.status,
        management_fee: st.management_fee,
        additional_notes: st.additional_notes,
        rent_payments: seed.rentPayments.filter((p) => p.statement_id === st.id),
        action_items: seed.actionItems.filter((a) => a.statement_id === st.id),
        saved_reports: [],
      }))
    );
    if (dashErr) throw new Error(dashErr.message);

    if (seed.rentRecords.length > 0) {
      const curTenancyByProp = new Map(
        seed.tenancies.filter((tn) => tn.is_current).map((tn) => [tn.property_id, tn])
      );
      const { error: rentErr } = await db.from('rent_record').insert(
        seed.rentRecords.map((r) => {
          const curTn = curTenancyByProp.get(r.property_id);
          const curTenant = curTn ? tenantMap.get(curTn.tenant_id) : undefined;
          return {
            id: r.id,
            statement_id: r.statement_id,
            customer_id: r.customer_id,
            property_id: r.property_id,
            tenancy_id: r.tenancy_id,
            owner_name: custNameMap.get(r.customer_id) ?? '',
            property_name: propNameMap.get(r.property_id) ?? '',
            tenant_name: curTenant?.full_name ?? '',
            tenant_name_snapshot: r.tenant_name_snapshot,
            rent_due: r.rent_due,
            amount_collected: r.amount_collected,
            advance_applied: r.advance_applied,
            outstanding_balance: r.outstanding_balance,
            payment_status: r.payment_status,
            notes: r.notes,
            created_at: r.created_at,
            updated_at: r.updated_at,
          };
        })
      );
      if (rentErr) throw new Error(rentErr.message);
    }

    if (seed.expenses.length > 0) {
      const { error: expErr } = await db.from('expenses').insert(
        seed.expenses.map((e) => ({
          id: e.id,
          statement_id: e.statement_id,
          customer_id: e.customer_id,
          property_id: e.property_id,
          customer_name: custNameMap.get(e.customer_id) ?? '',
          property_name: propNameMap.get(e.property_id) ?? '',
          description: e.description,
          category: e.category,
          amount: e.amount,
          expense_date: e.expense_date,
          payment_status: e.payment_status,
          is_recurring: e.is_recurring,
          created_at: e.created_at,
        }))
      );
      if (expErr) throw new Error(expErr.message);
    }

    if (seed.maintenanceRequests.length > 0) {
      const { error: maintErr } = await db.from('maintenance_requests').insert(
        seed.maintenanceRequests.map((m) => ({
          id: m.id,
          statement_id: m.statement_id,
          customer_id: m.customer_id,
          property_id: m.property_id,
          customer_name: custNameMap.get(m.customer_id) ?? '',
          property_name: propNameMap.get(m.property_id) ?? '',
          issue_description: m.issue_description,
          current_status: m.current_status,
          cost: m.actual_cost ?? m.estimated_cost ?? null,
          completion_date: m.completion_date,
          notes: m.notes,
          created_at: m.created_at,
        }))
      );
      if (maintErr) throw new Error(maintErr.message);
    }
  }
}

export function deriveAdminNotifications(portfolio: PortfolioData): AdminNotification[] {
  const customerMap = new Map(portfolio.customers.map((c) => [c.id, c]));
  const propMap = new Map(portfolio.properties.map((p) => [p.id, p]));
  const stmtMap = new Map(portfolio.statements.map((s) => [s.id, s]));
  const alerts: AdminNotification[] = [];
  const nowIso = new Date().toISOString();
  const today = new Date();

  for (const r of portfolio.rentRecords) {
    if (r.outstanding_balance > 0) {
      const c = customerMap.get(r.customer_id);
      const p = propMap.get(r.property_id);
      const st = stmtMap.get(r.statement_id);
      alerts.push({
        id: `pending-rent-${r.id}`,
        customer_id: r.customer_id,
        property_id: r.property_id,
        statement_id: r.statement_id,
        notification_type: 'pending_rent',
        title: `Pending Rent · ${p?.name ?? 'Property'}`,
        message: `${c?.name ?? 'Owner'} (${st?.period_label ?? ''}): ₹${Math.round(r.outstanding_balance).toLocaleString('en-IN')} outstanding from ${r.tenant_name_snapshot || 'tenant'}.`,
        severity: r.amount_collected === 0 ? 'urgent' : 'warning',
        is_read: false,
        is_resolved: false,
        email_sent_at: null,
        created_at: nowIso,
      });
    }
  }

  for (const tn of portfolio.tenancies) {
    if (!tn.is_current || !tn.lease_end_date) continue;
    const end = new Date(tn.lease_end_date);
    const diffDays = Math.ceil((end.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays <= 45) {
      const p = propMap.get(tn.property_id);
      const c = p ? customerMap.get(p.customer_id) : undefined;
      alerts.push({
        id: `lease-expiry-${tn.id}`,
        customer_id: p?.customer_id ?? null,
        property_id: tn.property_id,
        statement_id: null,
        notification_type: 'lease_expiry',
        title: `Lease ${diffDays < 0 ? 'Expired' : 'Expiring Soon'} · ${p?.name ?? 'Property'}`,
        message: `${c?.name ?? 'Owner'}: Tenant ${tn.tenant?.full_name ?? ''} lease ends ${tn.lease_end_date} (${diffDays < 0 ? `${Math.abs(diffDays)} days overdue` : `${diffDays} days remaining`}).`,
        severity: diffDays <= 14 ? 'urgent' : 'warning',
        is_read: false,
        is_resolved: false,
        email_sent_at: null,
        created_at: nowIso,
      });
    }
  }

  for (const st of portfolio.statements) {
    const c = customerMap.get(st.customer_id);
    if (st.status === 'draft') {
      alerts.push({
        id: `incomplete-report-${st.id}`,
        customer_id: st.customer_id,
        property_id: null,
        statement_id: st.id,
        notification_type: 'incomplete_report',
        title: `Draft Report · ${c?.name ?? 'Customer'}`,
        message: `${st.period_label} statement is still in draft status and not yet finalized/exported.`,
        severity: 'info',
        is_read: false,
        is_resolved: false,
        email_sent_at: null,
        created_at: nowIso,
      });
    }
    if ((Number(st.management_fee) || 0) === 0 && (st.total_rent_due > 0 || st.total_rent_collected > 0)) {
      alerts.push({
        id: `missing-fee-${st.id}`,
        customer_id: st.customer_id,
        property_id: null,
        statement_id: st.id,
        notification_type: 'missing_management_fee',
        title: `Missing Management Fee · ${c?.name ?? 'Customer'}`,
        message: `${st.period_label} has ₹0 management fee entered. Confirm or enter the manual fee before generating PDF.`,
        severity: 'warning',
        is_read: false,
        is_resolved: false,
        email_sent_at: null,
        created_at: nowIso,
      });
    }
  }

  for (const m of portfolio.maintenanceRequests) {
    const lower = m.current_status.toLowerCase();
    const isClosed =
      lower.includes('fixed') ||
      lower.includes('completed') ||
      lower.includes('closed') ||
      lower.includes('resolved') ||
      Boolean(m.completion_date);
    if (!isClosed) {
      const p = propMap.get(m.property_id);
      const c = customerMap.get(m.customer_id);
      alerts.push({
        id: `pending-maint-${m.id}`,
        customer_id: m.customer_id,
        property_id: m.property_id,
        statement_id: m.statement_id,
        notification_type: 'pending_maintenance',
        title: `Pending Maintenance · ${p?.name ?? 'Property'}`,
        message: `${c?.name ?? 'Owner'}: ${m.issue_description} — Status: ${m.current_status}.`,
        severity: 'warning',
        is_read: false,
        is_resolved: false,
        email_sent_at: null,
        created_at: nowIso,
      });
    }
  }

  return alerts;
}

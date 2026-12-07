import { useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  Edit3,
  Eye,
  FileText,
  History,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { formatINR } from '../utils/financials';
import {
  ALLOWED_PROPERTY_STATUSES,
  ALLOWED_PROPERTY_TYPES,
  ALLOWED_TENANT_STATUSES,
  isValidEmail,
  isValidPhone,
  sanitizeAllowedValue,
  sanitizeAmount,
  sanitizeDateInput,
  sanitizeEmail,
  sanitizeEmailInput,
  sanitizeLineTextInput,
  sanitizeMultilineInput,
  sanitizeMultilineText,
  sanitizeNumericInput,
  sanitizePersonNameInput,
  sanitizePhone,
  sanitizePhoneInput,
  sanitizeSearchQuery,
  sanitizeText,
} from '../utils/sanitize';
import type {
  Customer,
  GeneratedReport,
  MonthlyStatement,
  Property,
  PropertyStatus,
  Tenancy,
  TenantStatus,
} from '../types/domain';
import { ConfirmDialog } from './ConfirmDialog';

interface CustomersPageProps {
  customers: Customer[];
  properties: Property[];
  tenancies: Tenancy[];
  statements: MonthlyStatement[];
  generatedReports: GeneratedReport[];
  service: import('../services/dataService').DashboardDataService;
  onRefresh: () => Promise<void>;
  onToast: (type: 'success' | 'error', text: string) => void;
  onOpenStatement: (customerId: string, month: number, year: number, target: 'create' | 'preview') => void;
  onDownloadReport: (report: GeneratedReport) => void;
  onPreviewReport: (report: GeneratedReport) => void;
}

export function CustomersPage({
  customers,
  properties,
  tenancies,
  statements,
  generatedReports,
  service,
  onRefresh,
  onToast,
  onOpenStatement,
  onDownloadReport,
  onPreviewReport,
}: CustomersPageProps) {
  const [selectedId, setSelectedId] = useState<string>(customers[0]?.id ?? '');
  const [searchTerm, setSearchTerm] = useState('');
  const [showCustomerForm, setShowCustomerForm] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);

  // Customer form state
  const [cName, setCName] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cAddress, setCAddress] = useState('');
  const [cNotes, setCNotes] = useState('');
  const [savingCustomer, setSavingCustomer] = useState(false);

  // Property form state
  const [showPropForm, setShowPropForm] = useState(false);
  const [editingProp, setEditingProp] = useState<Property | null>(null);
  const [pName, setPName] = useState('');
  const [pAddress, setPAddress] = useState('');
  const [pType, setPType] = useState('Apartment');
  const [pRent, setPRent] = useState('0');
  const [pDeposit, setPDeposit] = useState('0');
  const [pStatus, setPStatus] = useState<PropertyStatus>('Occupied');
  const [pNotes, setPNotes] = useState('');
  const [savingProp, setSavingProp] = useState(false);

  // Tenant form state
  const [tenantProp, setTenantProp] = useState<Property | null>(null);
  const [tFullName, setTFullName] = useState('');
  const [tPhone, setTPhone] = useState('');
  const [tEmail, setTEmail] = useState('');
  const [tRent, setTRent] = useState('0');
  const [tStart, setTStart] = useState('');
  const [tEnd, setTEnd] = useState('');
  const [tStatus, setTStatus] = useState<TenantStatus>('Active');
  const [tReplace, setTReplace] = useState(false);
  const [tNotes, setTNotes] = useState('');
  const [savingTenant, setSavingTenant] = useState(false);

  // History modal
  const [historyProp, setHistoryProp] = useState<Property | null>(null);

  // Confirm delete
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'customer' | 'property';
    id: string;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filteredCustomers = useMemo(() => {
    const q = sanitizeSearchQuery(searchTerm).toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.customer_code.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
    );
  }, [customers, searchTerm]);

  const activeCustomer =
    customers.find((c) => c.id === selectedId) ?? filteredCustomers[0] ?? customers[0] ?? null;

  const customerProps = useMemo(
    () => (activeCustomer ? properties.filter((p) => p.customer_id === activeCustomer.id) : []),
    [activeCustomer, properties]
  );

  const customerStatements = useMemo(
    () =>
      activeCustomer
        ? statements.filter((s) => s.customer_id === activeCustomer.id)
        : [],
    [activeCustomer, statements]
  );

  const customerReports = useMemo(
    () =>
      activeCustomer
        ? generatedReports.filter((r) => r.customer_id === activeCustomer.id)
        : [],
    [activeCustomer, generatedReports]
  );

  function openNewCustomer() {
    setEditingCustomer(null);
    setCName('');
    setCEmail('');
    setCPhone('');
    setCAddress('');
    setCNotes('');
    setShowCustomerForm(true);
  }

  function openEditCustomer(c: Customer) {
    setEditingCustomer(c);
    setCName(c.name);
    setCEmail(c.email);
    setCPhone(c.phone);
    setCAddress(c.address);
    setCNotes(c.notes);
    setShowCustomerForm(true);
  }

  async function handleSaveCustomer(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = sanitizeText(cName, 150);
    const cleanEmail = sanitizeEmail(cEmail);
    const cleanPhone = sanitizePhone(cPhone);
    const cleanAddress = sanitizeText(cAddress, 250);
    const cleanNotes = sanitizeMultilineText(cNotes, 1000);

    if (!cleanName) {
      onToast('error', 'Please enter a valid customer name.');
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      onToast('error', 'Please enter a valid customer email address.');
      return;
    }
    if (!isValidPhone(cleanPhone)) {
      onToast('error', 'Please enter a valid phone number (7 to 15 digits).');
      return;
    }

    setSavingCustomer(true);
    try {
      if (editingCustomer) {
        await service.updateCustomer(editingCustomer.id, {
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          address: cleanAddress,
          notes: cleanNotes,
        });
        onToast('success', `Updated customer profile for ${cleanName}.`);
      } else {
        const created = await service.createCustomer({
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          address: cleanAddress,
          notes: cleanNotes,
        });
        setSelectedId(created.id);
        onToast('success', `Created customer ${created.name} (${created.customer_code}).`);
      }
      setShowCustomerForm(false);
      await onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save customer');
    } finally {
      setSavingCustomer(false);
    }
  }

  function openNewProperty() {
    if (!activeCustomer) return;
    setEditingProp(null);
    setPName('');
    setPAddress('');
    setPType('Apartment');
    setPRent('0');
    setPDeposit('0');
    setPStatus('Occupied');
    setPNotes('');
    setShowPropForm(true);
  }

  function openEditProperty(p: Property) {
    setEditingProp(p);
    setPName(p.name);
    setPAddress(p.address);
    setPType(p.property_type);
    setPRent(String(p.monthly_rent));
    setPDeposit(String(p.security_deposit));
    setPStatus(p.status);
    setPNotes(p.notes);
    setShowPropForm(true);
  }

  async function handleSaveProperty(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCustomer) return;
    const cleanName = sanitizeText(pName, 160);
    if (!cleanName) {
      onToast('error', 'Please enter a valid property name.');
      return;
    }
    const cleanAddress = sanitizeText(pAddress, 250);
    const cleanType = sanitizeAllowedValue(pType, ALLOWED_PROPERTY_TYPES, 'Apartment');
    const cleanStatus = sanitizeAllowedValue(pStatus, ALLOWED_PROPERTY_STATUSES, 'Occupied');
    const cleanNotes = sanitizeMultilineText(pNotes, 1000);
    const rent = sanitizeAmount(pRent);
    const deposit = sanitizeAmount(pDeposit);

    setSavingProp(true);
    try {
      if (editingProp) {
        await service.updateProperty(editingProp.id, {
          name: cleanName,
          address: cleanAddress,
          property_type: cleanType,
          monthly_rent: rent,
          security_deposit: deposit,
          status: cleanStatus,
          notes: cleanNotes,
        });
        onToast('success', `Updated property "${cleanName}".`);
      } else {
        await service.createProperty({
          customer_id: activeCustomer.id,
          name: cleanName,
          address: cleanAddress,
          property_type: cleanType,
          monthly_rent: rent,
          security_deposit: deposit,
          status: cleanStatus,
          notes: cleanNotes,
        });
        onToast('success', `Added property "${cleanName}" to ${activeCustomer.name}.`);
      }
      setShowPropForm(false);
      await onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save property');
    } finally {
      setSavingProp(false);
    }
  }

  function openTenantEditor(prop: Property, replaceMode: boolean) {
    const curTn = tenancies.find((t) => t.property_id === prop.id && t.is_current);
    setTenantProp(prop);
    setTReplace(replaceMode);
    if (!replaceMode && curTn) {
      setTFullName(curTn.tenant?.full_name ?? '');
      setTPhone(curTn.tenant?.phone ?? '');
      setTEmail(curTn.tenant?.email ?? '');
      setTRent(String(curTn.monthly_rent));
      setTStart(curTn.lease_start_date ?? '');
      setTEnd(curTn.lease_end_date ?? '');
      setTStatus(curTn.tenant?.status ?? 'Active');
      setTNotes(curTn.notes ?? '');
    } else {
      setTFullName('');
      setTPhone('');
      setTEmail('');
      setTRent(String(prop.monthly_rent));
      setTStart('');
      setTEnd('');
      setTStatus('Active');
      setTNotes('');
    }
  }

  async function handleSaveTenant(e: React.FormEvent) {
    e.preventDefault();
    if (!tenantProp) return;
    const cleanFullName = sanitizeText(tFullName, 140);
    const cleanPhone = sanitizePhone(tPhone);
    const cleanEmail = sanitizeEmail(tEmail);
    const cleanStart = sanitizeDateInput(tStart);
    const cleanEnd = sanitizeDateInput(tEnd);
    const cleanStatus = sanitizeAllowedValue(tStatus, ALLOWED_TENANT_STATUSES, 'Active');
    const cleanNotes = sanitizeMultilineText(tNotes, 800);

    if (!cleanFullName) {
      onToast('error', 'Please enter a valid tenant name.');
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      onToast('error', 'Please enter a valid tenant email address.');
      return;
    }
    if (!isValidPhone(cleanPhone)) {
      onToast('error', 'Please enter a valid tenant phone number (7 to 15 digits).');
      return;
    }
    if (cleanStart && cleanEnd && cleanEnd < cleanStart) {
      onToast('error', 'Lease end date cannot be earlier than lease start date.');
      return;
    }

    setSavingTenant(true);
    try {
      const curTn = tenancies.find((t) => t.property_id === tenantProp.id && t.is_current);
      await service.assignOrUpdateTenant({
        property_id: tenantProp.id,
        existing_tenancy_id: curTn?.id ?? null,
        existing_tenant_id: curTn?.tenant_id ?? null,
        full_name: cleanFullName,
        phone: cleanPhone,
        email: cleanEmail,
        monthly_rent: sanitizeAmount(tRent),
        lease_start_date: cleanStart,
        lease_end_date: cleanEnd,
        tenant_status: cleanStatus,
        replace_previous_tenancy: tReplace || !curTn,
        notes: cleanNotes,
      });
      onToast(
        'success',
        tReplace && curTn
          ? `Assigned new tenant ${cleanFullName} (previous tenancy archived).`
          : `Saved tenant information for ${tenantProp.name}.`
      );
      setTenantProp(null);
      await onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save tenant');
    } finally {
      setSavingTenant(false);
    }
  }

  async function executeDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      if (confirmDelete.kind === 'customer') {
        await service.deleteCustomer(confirmDelete.id);
        setSelectedId('');
        onToast('success', `Deleted customer "${confirmDelete.label}".`);
      } else {
        await service.deleteProperty(confirmDelete.id);
        onToast('success', `Deleted property "${confirmDelete.label}".`);
      }
      setConfirmDelete(null);
      await onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-sd-forest">Customers &amp; Properties</h1>
          <p className="mt-0.5 text-sm text-sd-muted">
            Store permanent owner profiles, properties, and tenant lease history reused every month.
          </p>
        </div>
        <button type="button" onClick={openNewCustomer} className="sd-btn-primary text-sm">
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          Add Customer
        </button>
      </div>

      {/* Add/Edit Customer Form Card */}
      {showCustomerForm && (
        <form onSubmit={handleSaveCustomer} className="sd-card-accent sd-page-enter bg-sd-ivory-soft p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-sd-forest">
              {editingCustomer
                ? `Edit Customer (${editingCustomer.customer_code})`
                : 'New Customer Registration'}
            </h2>
            <button
              type="button"
              onClick={() => setShowCustomerForm(false)}
              className="text-xs font-medium text-sd-muted hover:text-sd-forest"
            >
              Cancel
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cust-name" className="mb-1 block text-xs font-semibold text-sd-forest">
                Customer Name *
              </label>
              <input
                id="cust-name"
                required
                maxLength={150}
                className="sd-input"
                value={cName}
                onChange={(e) => setCName(sanitizePersonNameInput(e.target.value, 150))}
                onBlur={(e) => setCName(sanitizeText(e.target.value, 150))}
                placeholder="e.g. Ravi Kumar"
              />
            </div>
            <div>
              <label htmlFor="cust-email" className="mb-1 block text-xs font-semibold text-sd-forest">
                Email Address
              </label>
              <input
                id="cust-email"
                type="email"
                inputMode="email"
                spellCheck={false}
                maxLength={254}
                className="sd-input"
                value={cEmail}
                onChange={(e) => setCEmail(sanitizeEmailInput(e.target.value))}
                onBlur={(e) => setCEmail(sanitizeEmail(e.target.value))}
                placeholder="owner@example.com"
              />
            </div>
            <div>
              <label htmlFor="cust-phone" className="mb-1 block text-xs font-semibold text-sd-forest">
                Phone Number
              </label>
              <input
                id="cust-phone"
                type="tel"
                inputMode="tel"
                pattern="[0-9+\-()\s]*"
                maxLength={30}
                className="sd-input"
                value={cPhone}
                onChange={(e) => setCPhone(sanitizePhoneInput(e.target.value))}
                onBlur={(e) => setCPhone(sanitizePhone(e.target.value))}
                placeholder="+91 98490 00000"
              />
            </div>
            <div>
              <label htmlFor="cust-address" className="mb-1 block text-xs font-semibold text-sd-forest">
                Address
              </label>
              <input
                id="cust-address"
                maxLength={250}
                className="sd-input"
                value={cAddress}
                onChange={(e) => setCAddress(sanitizeLineTextInput(e.target.value, 250))}
                onBlur={(e) => setCAddress(sanitizeText(e.target.value, 250))}
                placeholder="City / Country"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="cust-notes" className="mb-1 block text-xs font-semibold text-sd-forest">
                Additional Notes
              </label>
              <textarea
                id="cust-notes"
                rows={2}
                maxLength={1000}
                className="sd-input"
                value={cNotes}
                onChange={(e) => setCNotes(sanitizeMultilineInput(e.target.value, 1000))}
                onBlur={(e) => setCNotes(sanitizeMultilineText(e.target.value, 1000))}
                placeholder="e.g. Owner based in Dubai"
              />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCustomerForm(false)}
              className="sd-btn-secondary text-sm"
            >
              Cancel
            </button>
            <button type="submit" disabled={savingCustomer} className="sd-btn-primary text-sm">
              {savingCustomer ? 'Saving…' : editingCustomer ? 'Save Changes' : 'Create Customer'}
            </button>
          </div>
        </form>
      )}

      {/* Main Split: Left Customer List, Right Profile Workspace */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Customer Directory */}
        <div className="sd-card p-4 lg:col-span-4">
          <search>
            <div className="relative mb-3">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sd-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search customers"
                maxLength={120}
                placeholder="Search customer or ID…"
                className="sd-input pl-9 text-sm"
                value={searchTerm}
                onChange={(e) => setSearchTerm(sanitizeLineTextInput(e.target.value, 120))}
                onBlur={(e) => setSearchTerm(sanitizeSearchQuery(e.target.value))}
              />
            </div>
          </search>

          {filteredCustomers.length === 0 ? (
            <div className="py-8 text-center text-sm text-sd-muted">
              <Users className="mx-auto mb-2 h-6 w-6 text-sd-bronze" aria-hidden="true" />
              No customers found. Click <strong>Add Customer</strong> to create one.
            </div>
          ) : (
            <ul className="space-y-2">
              {filteredCustomers.map((c) => {
                const count = properties.filter((p) => p.customer_id === c.id).length;
                const isSelected = activeCustomer?.id === c.id;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(c.id)}
                      className={`w-full rounded-xl border p-3 text-left transition ${
                        isSelected
                          ? 'border-sd-forest bg-sd-forest text-sd-ivory'
                          : 'border-sd-border bg-white text-sd-ink hover:bg-sd-ivory-soft'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-bold">{c.name}</span>
                        <span
                          className={`border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                            isSelected
                              ? 'border-sd-bronze bg-sd-forest-dark text-sd-bronze-light'
                              : 'border-sd-border bg-sd-ivory text-sd-forest'
                          }`}
                        >
                          {c.customer_code}
                        </span>
                      </div>
                      <div
                        className={`mt-1 text-xs ${
                          isSelected ? 'text-[#D9CEBC]' : 'text-sd-muted'
                        }`}
                      >
                        {count} {count === 1 ? 'property' : 'properties'}
                        {c.notes ? ` · ${c.notes}` : ''}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Selected Customer Profile */}
        <div className="space-y-6 lg:col-span-8">
          {!activeCustomer ? (
            <div className="sd-card p-8 text-center text-sm text-sd-muted">
              Select a customer from the left or create a new customer profile.
            </div>
          ) : (
            <>
              {/* Profile Header Card */}
              <section className="sd-card sd-corner-brackets sd-page-enter p-5">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-sd-ivory pb-4">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <h2 className="font-display text-xl font-bold text-sd-forest">
                        {activeCustomer.name}
                      </h2>
                      <span className="sd-stamp border-sd-forest bg-sd-ivory-soft text-sd-forest">
                        {activeCustomer.customer_code}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-sd-muted">
                      {activeCustomer.email && <span>Email: {activeCustomer.email}</span>}
                      {activeCustomer.phone && <span>Phone: {activeCustomer.phone}</span>}
                      {activeCustomer.address && <span>Address: {activeCustomer.address}</span>}
                    </div>
                    {activeCustomer.notes && (
                      <p className="mt-2 text-xs text-sd-ink">Notes: {activeCustomer.notes}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openEditCustomer(activeCustomer)}
                      className="sd-btn-secondary px-3 py-1.5 text-xs"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit Profile
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({
                          kind: 'customer',
                          id: activeCustomer.id,
                          label: activeCustomer.name,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D9A7A7] bg-white px-3 py-1.5 text-xs font-medium text-[#8E2A2B] hover:bg-[#FDF2F2]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Delete
                    </button>
                  </div>
                </div>

                {/* Properties Section */}
                <div className="mt-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="font-display text-base font-bold text-sd-forest">
                      Properties &amp; Current Tenants ({customerProps.length})
                    </h3>
                    <button
                      type="button"
                      onClick={openNewProperty}
                      className="sd-btn-primary px-3 py-1.5 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add Property
                    </button>
                  </div>

                  {/* Add / Edit Property Form */}
                  {showPropForm && (
                    <form
                      onSubmit={handleSaveProperty}
                      className="mb-4 rounded-xl border border-sd-bronze bg-sd-ivory-soft p-4"
                    >
                      <h4 className="mb-3 font-display text-sm font-bold text-sd-forest">
                        {editingProp ? `Edit Property: ${editingProp.name}` : 'Add Property'}
                      </h4>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="prop-name" className="mb-1 block text-xs font-semibold text-sd-forest">
                            Property Name *
                          </label>
                          <input
                            id="prop-name"
                            required
                            maxLength={160}
                            className="sd-input"
                            value={pName}
                            onChange={(e) => setPName(sanitizeLineTextInput(e.target.value, 160))}
                            onBlur={(e) => setPName(sanitizeText(e.target.value, 160))}
                            placeholder="e.g. Flat 402, KPHB, Kukatpally"
                          />
                        </div>
                        <div>
                          <label htmlFor="prop-type" className="mb-1 block text-xs font-semibold text-sd-forest">
                            Property Type
                          </label>
                          <select
                            id="prop-type"
                            className="sd-input"
                            value={pType}
                            onChange={(e) => setPType(e.target.value)}
                          >
                            <option>Apartment</option>
                            <option>Villa</option>
                            <option>Independent House</option>
                            <option>Commercial</option>
                            <option>Plot / Other</option>
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <label htmlFor="prop-addr" className="mb-1 block text-xs font-semibold text-sd-forest">
                            Property Address
                          </label>
                          <input
                            id="prop-addr"
                            maxLength={250}
                            className="sd-input"
                            value={pAddress}
                            onChange={(e) => setPAddress(sanitizeLineTextInput(e.target.value, 250))}
                            onBlur={(e) => setPAddress(sanitizeText(e.target.value, 250))}
                          />
                        </div>
                        <div>
                          <label htmlFor="prop-rent" className="mb-1 block text-xs font-semibold text-sd-forest">
                            Monthly Rent (₹) *
                          </label>
                          <input
                            id="prop-rent"
                            type="text"
                            inputMode="decimal"
                            maxLength={12}
                            required
                            placeholder="0"
                            className="sd-input"
                            value={pRent}
                            onChange={(e) => setPRent(sanitizeNumericInput(e.target.value))}
                            onBlur={(e) => setPRent(sanitizeNumericInput(e.target.value) || '0')}
                          />
                        </div>
                        <div>
                          <label htmlFor="prop-dep" className="mb-1 block text-xs font-semibold text-sd-forest">
                            Security Deposit (₹)
                          </label>
                          <input
                            id="prop-dep"
                            type="text"
                            inputMode="decimal"
                            maxLength={12}
                            placeholder="0"
                            className="sd-input"
                            value={pDeposit}
                            onChange={(e) => setPDeposit(sanitizeNumericInput(e.target.value))}
                            onBlur={(e) => setPDeposit(sanitizeNumericInput(e.target.value) || '0')}
                          />
                        </div>
                        <div>
                          <label htmlFor="prop-status" className="mb-1 block text-xs font-semibold text-sd-forest">
                            Property Status
                          </label>
                          <select
                            id="prop-status"
                            className="sd-input"
                            value={pStatus}
                            onChange={(e) => setPStatus(e.target.value as PropertyStatus)}
                          >
                            <option value="Occupied">Occupied</option>
                            <option value="Vacant">Vacant</option>
                            <option value="Under Maintenance">Under Maintenance</option>
                            <option value="Inactive">Inactive</option>
                          </select>
                        </div>
                        <div>
                          <label htmlFor="prop-notes" className="mb-1 block text-xs font-semibold text-sd-forest">
                            Additional Notes
                          </label>
                          <input
                            id="prop-notes"
                            maxLength={1000}
                            className="sd-input"
                            value={pNotes}
                            onChange={(e) => setPNotes(sanitizeMultilineInput(e.target.value, 1000))}
                            onBlur={(e) => setPNotes(sanitizeMultilineText(e.target.value, 1000))}
                          />
                        </div>
                      </div>
                      <div className="mt-3 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowPropForm(false)}
                          className="sd-btn-secondary px-3 py-1.5 text-xs"
                        >
                          Cancel
                        </button>
                        <button type="submit" disabled={savingProp} className="sd-btn-primary px-3 py-1.5 text-xs">
                          {savingProp ? 'Saving…' : editingProp ? 'Update Property' : 'Save Property'}
                        </button>
                      </div>
                    </form>
                  )}

                  {customerProps.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-sd-border bg-sd-ivory-soft p-6 text-center text-sm text-sd-muted">
                      <Building2 className="mx-auto mb-2 h-6 w-6 text-sd-bronze" aria-hidden="true" />
                      No properties added for {activeCustomer.name} yet.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {customerProps.map((prop) => {
                        const propTenancies = tenancies.filter((t) => t.property_id === prop.id);
                        const curTn = propTenancies.find((t) => t.is_current);
                        const pastCount = propTenancies.filter((t) => !t.is_current).length;

                        return (
                          <div
                            key={prop.id}
                            className="sd-scroll-reveal border border-sd-border bg-white p-4 transition-colors hover:border-sd-forest"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <h4 className="font-display text-base font-bold text-sd-forest">
                                    {prop.name}
                                  </h4>
                                  <span className="sd-stamp border-sd-border bg-sd-ivory text-sd-forest">
                                    {prop.property_type} · {prop.status}
                                  </span>
                                </div>
                                {prop.address && (
                                  <p className="mt-0.5 text-xs text-sd-muted">{prop.address}</p>
                                )}
                                <p className="mt-1 text-xs font-medium text-sd-ink">
                                  Monthly Rent: {formatINR(prop.monthly_rent)} · Deposit:{' '}
                                  {formatINR(prop.security_deposit)}
                                </p>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditProperty(prop)}
                                  className="sd-btn-secondary px-2.5 py-1 text-xs"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmDelete({
                                      kind: 'property',
                                      id: prop.id,
                                      label: prop.name,
                                    })
                                  }
                                  className="rounded-lg border border-[#D9A7A7] px-2.5 py-1 text-xs font-medium text-[#8E2A2B] hover:bg-[#FDF2F2]"
                                >
                                  Delete
                                </button>
                              </div>
                            </div>

                            {/* Tenant Sub-card */}
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sd-ivory bg-sd-ivory-soft px-3.5 py-2.5">
                              {curTn ? (
                                <div className="text-xs">
                                  <span className="font-semibold text-sd-forest">
                                    Tenant: {curTn.tenant?.full_name}
                                  </span>{' '}
                                  <span className="text-sd-muted">
                                    ({curTn.tenant?.status}) · Lease Rent: {formatINR(curTn.monthly_rent)}
                                    {curTn.lease_start_date ? ` · ${curTn.lease_start_date}` : ''}
                                    {curTn.lease_end_date ? ` to ${curTn.lease_end_date}` : ''}
                                  </span>
                                  {(curTn.tenant?.phone || curTn.tenant?.email) && (
                                    <div className="mt-0.5 text-sd-muted">
                                      {curTn.tenant?.phone} {curTn.tenant?.email ? `· ${curTn.tenant.email}` : ''}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-xs text-sd-muted">
                                  No active tenant assigned to this property.
                                </span>
                              )}

                              <div className="flex flex-wrap items-center gap-1.5">
                                {curTn ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openTenantEditor(prop, false)}
                                      className="sd-btn-secondary px-2.5 py-1 text-xs"
                                    >
                                      Edit Tenant
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openTenantEditor(prop, true)}
                                      className="sd-btn-primary px-2.5 py-1 text-xs"
                                    >
                                      Change Tenant
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => openTenantEditor(prop, true)}
                                    className="sd-btn-primary px-2.5 py-1 text-xs"
                                  >
                                    Assign Tenant
                                  </button>
                                )}
                                {pastCount > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setHistoryProp(prop)}
                                    className="sd-btn-secondary px-2.5 py-1 text-xs"
                                  >
                                    <History className="h-3.5 w-3.5" aria-hidden="true" />
                                    History ({pastCount})
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>

              {/* Inline Tenant Modal / Editor */}
              {tenantProp && (
                <form onSubmit={handleSaveTenant} className="sd-card border-sd-bronze bg-sd-ivory-soft p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="font-display text-base font-bold text-sd-forest">
                      {tReplace ? 'Assign New Tenant' : 'Edit Current Tenant'} · {tenantProp.name}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setTenantProp(null)}
                      className="text-xs text-sd-muted hover:text-sd-forest"
                    >
                      Close
                    </button>
                  </div>
                  {tReplace && (
                    <p className="mb-3 text-xs text-sd-muted">
                      Previous tenancy records will be preserved in history as ended/past.
                    </p>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="t-name" className="mb-1 block text-xs font-semibold text-sd-forest">
                        Tenant Name *
                      </label>
                      <input
                        id="t-name"
                        required
                        maxLength={140}
                        className="sd-input"
                        value={tFullName}
                        onChange={(e) => setTFullName(sanitizePersonNameInput(e.target.value, 140))}
                        onBlur={(e) => setTFullName(sanitizeText(e.target.value, 140))}
                      />
                    </div>
                    <div>
                      <label htmlFor="t-phone" className="mb-1 block text-xs font-semibold text-sd-forest">
                        Phone Number
                      </label>
                      <input
                        id="t-phone"
                        type="tel"
                        inputMode="tel"
                        pattern="[0-9+\-()\s]*"
                        maxLength={30}
                        className="sd-input"
                        value={tPhone}
                        onChange={(e) => setTPhone(sanitizePhoneInput(e.target.value))}
                        onBlur={(e) => setTPhone(sanitizePhone(e.target.value))}
                        placeholder="+91 98490 00000"
                      />
                    </div>
                    <div>
                      <label htmlFor="t-email" className="mb-1 block text-xs font-semibold text-sd-forest">
                        Email Address
                      </label>
                      <input
                        id="t-email"
                        type="email"
                        inputMode="email"
                        spellCheck={false}
                        maxLength={254}
                        className="sd-input"
                        value={tEmail}
                        onChange={(e) => setTEmail(sanitizeEmailInput(e.target.value))}
                        onBlur={(e) => setTEmail(sanitizeEmail(e.target.value))}
                        placeholder="tenant@example.com"
                      />
                    </div>
                    <div>
                      <label htmlFor="t-rent" className="mb-1 block text-xs font-semibold text-sd-forest">
                        Monthly Rent (₹) *
                      </label>
                      <input
                        id="t-rent"
                        type="text"
                        inputMode="decimal"
                        maxLength={12}
                        required
                        placeholder="0"
                        className="sd-input"
                        value={tRent}
                        onChange={(e) => setTRent(sanitizeNumericInput(e.target.value))}
                        onBlur={(e) => setTRent(sanitizeNumericInput(e.target.value) || '0')}
                      />
                    </div>
                    <div>
                      <label htmlFor="t-start" className="mb-1 block text-xs font-semibold text-sd-forest">
                        Lease Start Date
                      </label>
                      <input
                        id="t-start"
                        type="date"
                        min="1950-01-01"
                        max={tEnd || '2099-12-31'}
                        className="sd-input"
                        value={tStart}
                        onChange={(e) => setTStart(e.target.value)}
                      />
                    </div>
                    <div>
                      <label htmlFor="t-end" className="mb-1 block text-xs font-semibold text-sd-forest">
                        Lease End Date
                      </label>
                      <input
                        id="t-end"
                        type="date"
                        min={tStart || '1950-01-01'}
                        max="2099-12-31"
                        className="sd-input"
                        value={tEnd}
                        onChange={(e) => setTEnd(e.target.value)}
                      />
                    </div>
                    <div>
                      <label htmlFor="t-status" className="mb-1 block text-xs font-semibold text-sd-forest">
                        Tenant Status
                      </label>
                      <select
                        id="t-status"
                        className="sd-input"
                        value={tStatus}
                        onChange={(e) => setTStatus(e.target.value as TenantStatus)}
                      >
                        <option value="Active">Active</option>
                        <option value="Notice Period">Notice Period</option>
                        <option value="Past">Past</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="t-notes" className="mb-1 block text-xs font-semibold text-sd-forest">
                        Tenancy Notes
                      </label>
                      <input
                        id="t-notes"
                        maxLength={800}
                        className="sd-input"
                        value={tNotes}
                        onChange={(e) => setTNotes(sanitizeMultilineInput(e.target.value, 800))}
                        onBlur={(e) => setTNotes(sanitizeMultilineText(e.target.value, 800))}
                      />
                    </div>
                  </div>
                  <div className="mt-4 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setTenantProp(null)}
                      className="sd-btn-secondary px-3 py-1.5 text-xs"
                    >
                      Cancel
                    </button>
                    <button type="submit" disabled={savingTenant} className="sd-btn-primary px-3 py-1.5 text-xs">
                      {savingTenant ? 'Saving…' : 'Save Tenant'}
                    </button>
                  </div>
                </form>
              )}

              {/* Past Tenancy History Viewer */}
              {historyProp && (
                <div className="sd-card p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="font-display text-base font-bold text-sd-forest">
                      Tenancy History · {historyProp.name}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setHistoryProp(null)}
                      className="text-xs font-medium text-sd-muted hover:text-sd-forest"
                    >
                      Close
                    </button>
                  </div>
                  <ul className="divide-y divide-sd-ivory text-xs">
                    {tenancies
                      .filter((t) => t.property_id === historyProp.id)
                      .map((tn) => (
                        <li key={tn.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                          <div>
                            <span className="font-semibold text-sd-forest">
                              {tn.tenant?.full_name ?? 'Tenant'}
                            </span>{' '}
                            · {formatINR(tn.monthly_rent)}/mo
                            <div className="text-sd-muted">
                              {tn.lease_start_date || 'N/A'} → {tn.lease_end_date || 'Ongoing'}
                            </div>
                          </div>
                          <span className="sd-stamp border-sd-border bg-sd-ivory text-sd-forest">
                            {tn.is_current ? 'Current' : tn.status}
                          </span>
                        </li>
                      ))}
                  </ul>
                </div>
              )}

              {/* Previous Monthly Records & Generated Reports */}
              <div className="grid gap-6 md:grid-cols-2">
                <section className="sd-card p-5">
                  <h3 className="mb-3 flex items-center gap-2 font-display text-base font-bold text-sd-forest">
                    <Calendar className="h-4 w-4 text-sd-bronze" aria-hidden="true" />
                    Monthly Records ({customerStatements.length})
                  </h3>
                  {customerStatements.length === 0 ? (
                    <p className="text-xs text-sd-muted">No monthly statements yet.</p>
                  ) : (
                    <ul className="divide-y divide-sd-ivory text-xs">
                      {customerStatements.map((st) => (
                        <li key={st.id} className="flex items-center justify-between gap-2 py-2.5">
                          <div>
                            <div className="font-semibold text-sd-forest">{st.period_label}</div>
                            <div className="text-sd-muted">
                              Collected: {formatINR(st.total_rent_collected)} · Payout:{' '}
                              {formatINR(st.owner_payout)}
                            </div>
                          </div>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                onOpenStatement(st.customer_id, st.report_month, st.report_year, 'create')
                              }
                              className="sd-btn-secondary px-2 py-1 text-[11px]"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onOpenStatement(st.customer_id, st.report_month, st.report_year, 'preview')
                              }
                              className="sd-btn-primary px-2 py-1 text-[11px]"
                            >
                              Preview
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="sd-card p-5">
                  <h3 className="mb-3 flex items-center gap-2 font-display text-base font-bold text-sd-forest">
                    <FileText className="h-4 w-4 text-sd-bronze" aria-hidden="true" />
                    Generated Reports ({customerReports.length})
                  </h3>
                  {customerReports.length === 0 ? (
                    <p className="text-xs text-sd-muted">No PDFs generated for this customer yet.</p>
                  ) : (
                    <ul className="divide-y divide-sd-ivory text-xs">
                      {customerReports.map((rep) => (
                        <li key={rep.id} className="flex items-center justify-between gap-2 py-2.5">
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-sd-forest">{rep.period_label}</div>
                            <div className="truncate text-sd-muted">{rep.filename}</div>
                          </div>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => onPreviewReport(rep)}
                              className="sd-btn-secondary px-2 py-1 text-[11px]"
                            >
                              <Eye className="h-3 w-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDownloadReport(rep)}
                              className="sd-btn-primary px-2 py-1 text-[11px]"
                            >
                              PDF
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={`Delete ${confirmDelete?.kind === 'customer' ? 'Customer' : 'Property'}?`}
        description={`Are you sure you want to permanently delete "${confirmDelete?.label}" and all linked records? This action cannot be undone.`}
        confirmLabel="Yes, Delete"
        busy={deleting}
        onConfirm={executeDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}

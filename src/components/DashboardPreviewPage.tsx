import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, ClipboardCopy, Printer, Server } from 'lucide-react';
import { buildReportFilename, formatINR, MONTH_NAMES } from '../utils/financials';
import { sanitizePersonNameInput, sanitizeText } from '../utils/sanitize';
import {
  checkPdfServerHealth,
  generateBrowserPdfBlob,
  generatePdfBlob,
  triggerBlobDownload,
} from '../services/pdfClient';
import type { Customer, MonthlyStatement, Property, ReportSnapshot } from '../types/domain';
import { SlideToDownloadButton } from './SlideToDownloadButton';

const ADVISOR_STORAGE_KEY = 'sd_consulting_advisor_name';

function SheetSectionHeading({ title }: { title: string }) {
  return (
    <h2 className="mb-3 border-b border-[#EFEAE0] border-l-[4px] border-l-[var(--pdf-accent)] pb-1.5 pl-2.5 font-display text-sm font-bold uppercase tracking-wider leading-snug text-[var(--pdf-accent)]">
      {title}
    </h2>
  );
}

interface DashboardPreviewPageProps {
  customers: Customer[];
  properties: Property[];
  statements: MonthlyStatement[];
  selectedCustomerId: string;
  selectedMonth: number;
  selectedYear: number;
  frozenSnapshot: ReportSnapshot | null;
  onSelectTarget: (customerId: string, month: number, year: number) => void;
  onClearFrozenSnapshot: () => void;
  onBackToEditor: () => void;
  service: import('../services/dataService').DashboardDataService;
  onRefreshPortfolio: () => Promise<void>;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function DashboardPreviewPage({
  customers,
  properties,
  statements,
  selectedCustomerId,
  selectedMonth,
  selectedYear,
  frozenSnapshot,
  onSelectTarget,
  onClearFrozenSnapshot,
  onBackToEditor,
  service,
  onRefreshPortfolio,
  onToast,
}: DashboardPreviewPageProps) {
  const [liveSnapshot, setLiveSnapshot] = useState<ReportSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [pdfOnline, setPdfOnline] = useState<boolean | null>(null);
  const [advisorName, setAdvisorName] = useState(
    () => localStorage.getItem(ADVISOR_STORAGE_KEY) || 'SD Consulting Advisory Desk'
  );
  const sheetRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    void checkPdfServerHealth().then(setPdfOnline);
  }, []);

  function handleAdvisorChange(val: string) {
    const filtered = sanitizePersonNameInput(val, 120);
    setAdvisorName(filtered);
    localStorage.setItem(ADVISOR_STORAGE_KEY, sanitizeText(filtered, 120) || 'SD Consulting Advisory Desk');
  }

  async function loadLiveSnapshot() {
    if (!selectedCustomerId) {
      setLiveSnapshot(null);
      return;
    }
    const customer = customers.find((c) => c.id === selectedCustomerId);
    if (!customer) return;
    setLoading(true);
    try {
      const bundle = await service.getOrCreateStatementBundle(
        selectedCustomerId,
        selectedMonth,
        selectedYear
      );
      setLiveSnapshot(service.buildSnapshot(customer, properties, bundle));
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load preview data');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!frozenSnapshot) {
      void loadLiveSnapshot();
    }
  }, [selectedCustomerId, selectedMonth, selectedYear, frozenSnapshot, customers, properties]);

  const snapshot = frozenSnapshot ?? liveSnapshot;

  async function handleToggleActionInPreview(actionId: string, currentStatus: 'pending' | 'completed') {
    if (frozenSnapshot) return;
    try {
      await service.toggleActionItemStatus(
        actionId,
        currentStatus === 'pending' ? 'completed' : 'pending'
      );
      await loadLiveSnapshot();
      await onRefreshPortfolio();
      onToast('success', 'Action status updated and saved.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update action item');
    }
  }

  async function handleGenerateAndDownloadPdf() {
    if (!snapshot) return;
    const filename = buildReportFilename(
      snapshot.customer.name,
      snapshot.statement.report_month,
      snapshot.statement.report_year
    );
    const enrichedSnapshot: ReportSnapshot = {
      ...snapshot,
      advisor_name: sanitizeText(advisorName, 120) || 'SD Consulting Advisory Desk',
      brand_theme:
        (document.documentElement.dataset.brandTheme as ReportSnapshot['brand_theme']) || 'green',
    };
    setExporting(true);
    try {
      let blob: Blob;
      if (pdfOnline) {
        blob = await generatePdfBlob(enrichedSnapshot, filename);
      } else if (sheetRef.current) {
        blob = await generateBrowserPdfBlob(sheetRef.current);
      } else {
        throw new Error('Preview sheet not ready');
      }
      await service.saveGeneratedReport(snapshot, blob);
      await onRefreshPortfolio();
      triggerBlobDownload(blob, filename);
      onToast('success', `Generated & saved official PDF: ${filename}`);
    } catch {
      try {
        if (sheetRef.current) {
          const fallbackBlob = await generateBrowserPdfBlob(sheetRef.current);
          await service.saveGeneratedReport(snapshot, fallbackBlob);
          await onRefreshPortfolio();
          triggerBlobDownload(fallbackBlob, filename);
          onToast('success', `Generated & saved official PDF: ${filename}`);
          return;
        }
      } catch {
        // Fallback to print dialog if canvas capture fails
      }
      onToast('success', 'Opening A4 print dialog — choose "Save as PDF" to export.');
      window.print();
    } finally {
      setExporting(false);
    }
  }

  async function handleCopyOwnerSummary() {
    if (!snapshot) return;
    const text = [
      `SD Consulting · ${snapshot.statement.period_label} Owner Statement`,
      `Owner: ${snapshot.customer.name} (${snapshot.customer.customer_code})`,
      `Rent Collected: ${formatINR(snapshot.financials.totalRentCollected)} (${snapshot.financials.collectionPercentage}% of ${formatINR(snapshot.financials.totalRentDue)} due)`,
      `Paid Expenses: ${formatINR(snapshot.financials.totalPaidExpenses)}`,
      `Management Fee: ${formatINR(snapshot.financials.managementFee)}`,
      `Net Owner Payout: ${formatINR(snapshot.financials.ownerPayout)}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      onToast('success', 'Copied crisp owner summary to clipboard for WhatsApp/Email.');
    } catch {
      onToast('error', 'Could not access clipboard.');
    }
  }

  const availableYears = Array.from(
    new Set([2025, 2026, 2027, ...statements.map((s) => s.report_year)])
  ).sort();

  const stmtRef = snapshot
    ? `SDC-${snapshot.statement.report_year}${String(snapshot.statement.report_month).padStart(
        2,
        '0'
      )}-${snapshot.customer.customer_code.replace(/[^A-Z0-9]/gi, '')}`
    : '';

  return (
    <div className="space-y-5">
      {/* Studio Action & Slide-to-Download Deck (hidden in print) */}
      <div className="no-print sd-card-accent space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button type="button" onClick={onBackToEditor} className="sd-btn-secondary text-xs">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Ledger
            </button>

            {!frozenSnapshot ? (
              <>
                <select
                  aria-label="Choose owner for preview"
                  className="sd-input w-auto py-1.5 text-xs"
                  value={selectedCustomerId}
                  onChange={(e) => onSelectTarget(e.target.value, selectedMonth, selectedYear)}
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.customer_code})
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Choose month for preview"
                  className="sd-input w-auto py-1.5 text-xs"
                  value={selectedMonth}
                  onChange={(e) =>
                    onSelectTarget(selectedCustomerId, Number(e.target.value), selectedYear)
                  }
                >
                  {MONTH_NAMES.map((m, idx) => (
                    <option key={m} value={idx + 1}>
                      {m}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Choose year for preview"
                  className="sd-input w-auto py-1.5 text-xs"
                  value={selectedYear}
                  onChange={(e) =>
                    onSelectTarget(selectedCustomerId, selectedMonth, Number(e.target.value))
                  }
                >
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <div className="flex items-center gap-2 border border-sd-forest bg-sd-ivory-soft px-3 py-1.5 text-xs text-sd-forest">
                <span>Viewing Archived Snapshot</span>
                <button
                  type="button"
                  onClick={onClearFrozenSnapshot}
                  className="font-bold underline"
                >
                  Switch to Live
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`sd-stamp ${
                pdfOnline
                  ? 'sd-badge-ok'
                  : 'border-sd-border bg-sd-ivory-soft text-sd-muted'
              }`}
            >
              <Server className="h-3 w-3" aria-hidden="true" />
              {pdfOnline ? 'Playwright A4 Engine' : 'Browser A4 PDF Ready'}
            </span>

            <button
              type="button"
              disabled={!snapshot}
              onClick={handleCopyOwnerSummary}
              className="sd-btn-secondary text-xs"
            >
              <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
              Copy Summary
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="sd-btn-secondary text-xs"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Print
            </button>
          </div>
        </div>

        {/* Signatory & Tactile Slide-to-Download Row */}
        <div className="grid items-center gap-4 border-t border-sd-ivory pt-3.5 lg:grid-cols-12">
          <div className="flex items-center gap-2.5 text-xs lg:col-span-5">
            <label
              htmlFor="advisor-signatory"
              className="shrink-0 font-bold uppercase tracking-wider text-sd-muted"
            >
              Signatory:
            </label>
            <input
              id="advisor-signatory"
              type="text"
              maxLength={120}
              className="sd-input py-1.5 text-xs"
              value={advisorName}
              onChange={(e) => handleAdvisorChange(e.target.value)}
              onBlur={(e) => setAdvisorName(sanitizeText(e.target.value, 120) || 'SD Consulting Advisory Desk')}
              placeholder="e.g. Sanija Dasari · Principal Advisor"
            />
          </div>

          <div className="lg:col-span-7">
            <SlideToDownloadButton
              disabled={!snapshot}
              busy={exporting}
              label="Slide Right to Download Official A4 PDF"
              onTrigger={handleGenerateAndDownloadPdf}
            />
          </div>
        </div>
      </div>

      {/* Sharp Editorial Forest & Ivory Broadsheet */}
      {loading || !snapshot ? (
        <div className="sd-card p-10 text-center text-sm text-sd-muted">
          {loading ? 'Rendering official dashboard statement…' : 'Select a customer to preview.'}
        </div>
      ) : (
        <article
          ref={sheetRef}
          className="print-sheet mx-auto max-w-[960px] border border-[#C9C0AE] border-t-4 border-t-[var(--pdf-accent)] bg-white p-5 shadow-[6px_6px_0px_rgba(23,63,53,0.1)] sm:p-6"
        >
          {/* Header Block: Official Letterhead + Owner Summary */}
          <div data-pdf-block="header">
            <div className="print-break-inside-avoid mb-3.5 border-b-[3px] border-[#A77B4F] bg-[var(--pdf-accent)] px-5 py-4 text-[#F4F0E6]">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-[#A77B4F] bg-[var(--pdf-accent-dark)] font-display text-lg font-bold tracking-widest leading-none text-[#F4F0E6]">
                    SD
                  </div>
                  <div>
                    <div className="font-display text-lg font-bold uppercase tracking-[0.16em] leading-tight text-white">
                      SD Consulting
                    </div>
                    <div className="mt-0.5 text-[11px] font-medium uppercase tracking-[0.12em] leading-snug text-[#EAE3D5]">
                      Property Management/Advisory
                    </div>
                  </div>
                </div>
                <div className="text-right text-xs leading-snug text-[#F4F0E6]">
                  <span
                    data-pdf-badge=""
                    className="mb-1 inline-block border border-[#A77B4F] bg-[var(--pdf-accent-dark)] px-2.5 pt-[5px] pb-[4px] text-[10px] font-bold uppercase tracking-[0.14em] leading-[1.15] text-[#F4F0E6]"
                  >
                    Official Monthly Owner Statement
                  </span>
                  <div className="mt-0.5">
                    Ref: <strong className="text-white">{stmtRef}</strong> · Client:{' '}
                    <strong className="text-white">{snapshot.customer.customer_code}</strong>
                  </div>
                  <div>
                    Statement Period: <strong className="text-white">{snapshot.statement.period_label}</strong>
                  </div>
                </div>
              </div>
            </div>

            {/* 1. Owner Dashboard Header */}
            <header className="print-break-inside-avoid mb-4 flex flex-wrap items-center justify-between gap-4 border border-[#D5CCB9] border-l-4 border-l-[var(--pdf-accent)] bg-[#FAF8F3] px-5 py-3.5">
              <div>
                <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--pdf-accent)]">
                  Hello, {(snapshot.customer.name || 'Owner').trim().split(/\s+/)[0]}
                </h1>
                <p className="mt-1 text-sm font-medium text-[#4A5853]">
                  {snapshot.statement.period_label} · {snapshot.properties.length}{' '}
                  {snapshot.properties.length === 1 ? 'property' : 'properties'} under management
                </p>
              </div>
              <div className="text-right text-xs leading-relaxed text-[#4A5853]">
                <div className="text-sm font-bold text-[var(--pdf-accent)]">{snapshot.customer.name}</div>
                {snapshot.customer.address && <div>{snapshot.customer.address}</div>}
                {(snapshot.customer.email || snapshot.customer.phone) && (
                  <div>
                    {[snapshot.customer.email, snapshot.customer.phone].filter(Boolean).join(' · ')}
                  </div>
                )}
                {snapshot.customer.notes && <div className="italic">{snapshot.customer.notes}</div>}
              </div>
            </header>
          </div>

          {/* 2. Four Sharp Financial Summary Cards */}
          <div
            data-pdf-block="kpis"
            className="print-break-inside-avoid mb-4 grid grid-cols-1 divide-y divide-[#D5CCB9] border border-[#D5CCB9] border-t-[3px] border-t-[var(--pdf-accent)] bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4"
          >
            <div className="px-4 py-3.5">
              <small className="block text-[11px] font-bold uppercase tracking-wider text-[#4A5853]">
                Rent collected
              </small>
              <b className="tabular-nums mt-1.5 block font-sans text-2xl font-bold text-[#131D1A]">
                {formatINR(snapshot.financials.totalRentCollected)}
              </b>
              <span className="mt-1 block text-xs text-[#4A5853]">
                {snapshot.financials.collectionPercentage}% of{' '}
                {formatINR(snapshot.financials.totalRentDue)} due
              </span>
            </div>

            <div className="px-4 py-3.5">
              <small className="block text-[11px] font-bold uppercase tracking-wider text-[#4A5853]">
                Expenses
              </small>
              <b className="tabular-nums mt-1.5 block font-sans text-2xl font-bold text-[#131D1A]">
                {formatINR(snapshot.financials.totalPaidExpenses)}
              </b>
              <span className="mt-1 block text-xs text-[#4A5853]">
                {snapshot.financials.paidExpenseCount} paid item
                {snapshot.financials.paidExpenseCount === 1 ? '' : 's'}
                {snapshot.financials.totalPendingExpenses > 0
                  ? ` (${formatINR(snapshot.financials.totalPendingExpenses)} pending)`
                  : ''}
              </span>
            </div>

            <div className="px-4 py-3.5">
              <small className="block text-[11px] font-bold uppercase tracking-wider text-[#4A5853]">
                Management fee
              </small>
              <b className="tabular-nums mt-1.5 block font-sans text-2xl font-bold text-[#131D1A]">
                {formatINR(snapshot.financials.managementFee)}
              </b>
              <span className="mt-1 block text-xs text-[#4A5853]">Configured monthly fee</span>
            </div>

            <div className="bg-[var(--pdf-accent)] px-4 py-3.5 text-[#F4F0E6]">
              <small className="block text-[11px] font-bold uppercase tracking-wider text-[#DCE6E1]">
                Payout to you
              </small>
              <b className="tabular-nums mt-1.5 block font-sans text-2xl font-bold text-white">
                {formatINR(snapshot.financials.ownerPayout)}
              </b>
              <span className="mt-1 block text-xs text-[#DCE6E1]">
                Collected − fee − expenses
              </span>
            </div>
          </div>

          {/* 3. Needs Your Action & 4. Maintenance Requests */}
          <div className="space-y-4">
            <div
              data-pdf-block="actions-maint"
              className="grid gap-4 md:grid-cols-2"
            >
              <section className="print-break-inside-avoid border border-[#D5CCB9] bg-white p-4">
                <SheetSectionHeading title="Needs your action" />
                {snapshot.action_items.filter((a) => a.status === 'pending').length === 0 ? (
                  <p className="text-sm text-[#4A5853]">Nothing needs your action right now.</p>
                ) : (
                  <div className="divide-y divide-[#EFEAE0]">
                    {snapshot.action_items
                      .filter((a) => a.status === 'pending')
                      .map((a) => (
                        <div key={a.id} className="flex items-center justify-between gap-3 py-2">
                          <div>
                            <p className="text-sm font-medium text-[#131D1A]">{a.description}</p>
                            {a.due_date && (
                              <span className="text-xs text-[#4A5853]">Due: {a.due_date}</span>
                            )}
                          </div>
                          <button
                            type="button"
                            data-pdf-action-btn=""
                            disabled={Boolean(frozenSnapshot)}
                            onClick={() => handleToggleActionInPreview(a.id, a.status)}
                            className="inline-block shrink-0 border border-[var(--pdf-accent)] bg-[#FAF8F3] px-2.5 pt-[6px] pb-[5px] text-[11px] font-bold uppercase tracking-wider leading-[1.15] text-[var(--pdf-accent)] transition-colors hover:bg-[var(--pdf-accent)] hover:text-[#F4F0E6] disabled:cursor-default disabled:hover:bg-[#FAF8F3] disabled:hover:text-[var(--pdf-accent)]"
                          >
                            {a.button_label || 'Action'}
                          </button>
                        </div>
                      ))}
                  </div>
                )}

                {snapshot.action_items.some((a) => a.status === 'completed') && (
                  <div className="mt-4 border-t border-dashed border-[#D5CCB9] pt-3">
                    <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#4A5853]">
                      Completed
                    </div>
                    {snapshot.action_items
                      .filter((a) => a.status === 'completed')
                      .map((a) => (
                        <div
                          key={a.id}
                          className="flex items-center justify-between gap-2 py-1 text-xs text-[#4A5853]"
                        >
                          <span className="flex items-center gap-1.5">
                            <CheckCircle2 className="h-3.5 w-3.5 text-[var(--pdf-accent)]" aria-hidden="true" />
                            {a.description}
                          </span>
                          {!frozenSnapshot && (
                            <button
                              type="button"
                              onClick={() => handleToggleActionInPreview(a.id, a.status)}
                              className="text-[11px] font-semibold underline hover:text-[var(--pdf-accent)]"
                            >
                              Undo
                            </button>
                          )}
                        </div>
                      ))}
                  </div>
                )}
              </section>

              <section className="print-break-inside-avoid border border-[#D5CCB9] bg-white p-4">
                <SheetSectionHeading title="Maintenance requests" />
                {snapshot.maintenance_requests.length === 0 ? (
                  <p className="text-sm text-[#4A5853]">No open requests for this month.</p>
                ) : (
                  <div className="divide-y divide-[#EFEAE0]">
                    {snapshot.maintenance_requests.map((m) => {
                      const costBits: string[] = [];
                      if (m.estimated_cost != null && m.estimated_cost > 0) {
                        costBits.push(`Est: ${formatINR(m.estimated_cost)}`);
                      }
                      if (m.actual_cost != null && m.actual_cost > 0) {
                        costBits.push(`Actual: ${formatINR(m.actual_cost)}`);
                      }
                      if (m.completion_date) {
                        costBits.push(`Date: ${m.completion_date}`);
                      }
                      return (
                        <div key={m.id} className="py-2">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-medium text-[#131D1A]">{m.issue_description}</p>
                            <span className="shrink-0 text-[11px] font-bold text-[var(--pdf-accent)]">
                              {m.current_status}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs leading-snug text-[#4A5853]">
                            {m.property_name}
                            {costBits.length > 0 ? ` · ${costBits.join(' · ')}` : ''}
                          </p>
                          {m.notes && (
                            <p className="mt-0.5 text-xs leading-snug text-[#4A5853]">{m.notes}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* 5. Rent by Property */}
            <section className="border border-[#D5CCB9] bg-white p-4">
              {snapshot.properties.length === 0 ? (
                <div data-pdf-block="rent-empty">
                  <SheetSectionHeading title="Rent by property" />
                  <p className="text-sm text-[#4A5853]">No properties recorded for this period.</p>
                </div>
              ) : (
                <div className="divide-y divide-[#EFEAE0]">
                  {snapshot.properties.map((p, idx) => {
                    const cls =
                      p.payment_status === 'Paid'
                        ? 'border-[var(--pdf-accent)] bg-[var(--pdf-accent-tint)] text-[var(--pdf-accent)]'
                        : p.payment_status === 'Partially Paid'
                          ? 'border-[#8B5E2B] bg-[#FBF4EA] text-[#7A4F1D]'
                          : 'border-[#8E2A2B] bg-[#FDF0F0] text-[#8E2A2B]';
                    const lbl =
                      p.payment_status === 'Paid'
                        ? 'Paid'
                        : p.payment_status === 'Partially Paid'
                          ? 'Part paid'
                          : 'Unpaid';

                    const rowNode = (
                      <div className="print-break-inside-avoid py-3 first:pt-1 last:pb-1">
                        <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="font-semibold text-[#131D1A]">{p.property_name}</div>
                            <div className="tabular-nums text-xs text-[#4A5853]">
                              Tenant: <strong className="text-[#131D1A]">{p.tenant_name}</strong> ·{' '}
                              {formatINR(p.amount_collected)} of {formatINR(p.rent_due)} ({p.collection_pct}%)
                              {p.advance_applied > 0
                                ? ` · Advance applied: ${formatINR(p.advance_applied)}`
                                : ''}
                              {p.outstanding_balance > 0
                                ? ` · Outstanding: ${formatINR(p.outstanding_balance)}`
                                : ''}
                              {p.overpayment_amount > 0
                                ? ` · Overpaid: ${formatINR(p.overpayment_amount)}`
                                : ''}
                            </div>
                          </div>
                          <span className={`sd-stamp ${cls}`}>{lbl}</span>
                        </div>
                        <div
                          className="h-2.5 overflow-hidden border border-[#C9C0AE] bg-[#F4F0E6]"
                          role="img"
                          aria-label={`${p.collection_pct}% collected`}
                        >
                          <div
                            className="h-full bg-[var(--pdf-accent)] transition-all duration-500"
                            style={{ width: `${Math.min(100, Math.max(0, p.collection_pct))}%` }}
                          />
                        </div>
                      </div>
                    );

                    if (idx === 0) {
                      return (
                        <div key={p.property_id} data-pdf-block="rent-head-first">
                          <SheetSectionHeading title="Rent by property" />
                          {rowNode}
                        </div>
                      );
                    }

                    return (
                      <div key={p.property_id} data-pdf-block={`rent-row-${idx}`}>
                        {rowNode}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 6. Expenses This Month */}
            <section className="border border-[#D5CCB9] bg-white p-4">
              <div data-pdf-block="exp-header">
                <SheetSectionHeading title="Expenses this month" />
              </div>
              <div className="table-wrapper" tabIndex={0} role="region" aria-label="Expenses this month">
                <table className="w-full min-w-[440px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b-2 border-[var(--pdf-accent)] bg-[#FAF8F3] text-left text-[11px] font-bold uppercase tracking-wider text-[var(--pdf-accent)]">
                      <th className="px-3 py-2.5">Property</th>
                      <th className="px-3 py-2.5">Description</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5 text-right">Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFEAE0]">
                    {snapshot.expenses.length === 0 ? (
                      <tr data-pdf-block="exp-empty">
                        <td colSpan={4} className="px-3 py-4 text-center text-xs text-[#4A5853]">
                          No expenses recorded for this month.
                        </td>
                      </tr>
                    ) : (
                      snapshot.expenses.map((e, idx) => (
                        <tr
                          key={e.id}
                          data-pdf-block={`exp-row-${idx}`}
                          className="even:bg-[#FCFBF8]"
                        >
                          <td className="px-3 py-2.5 font-semibold text-[#131D1A]">{e.property_name}</td>
                          <td className="px-3 py-2.5 text-[#131D1A]">
                            <div>{e.description}</div>
                            <div className="text-xs text-[#4A5853]">
                              {e.category}
                              {e.expense_date ? ` · ${e.expense_date}` : ''}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`sd-stamp ${
                                e.payment_status === 'Paid'
                                  ? 'border-[var(--pdf-accent)] bg-[var(--pdf-accent-tint)] text-[var(--pdf-accent)]'
                                  : 'border-[#8B5E2B] bg-[#FBF4EA] text-[#7A4F1D]'
                              }`}
                            >
                              {e.payment_status}
                            </span>
                          </td>
                          <td className="tabular-nums px-3 py-2.5 text-right font-semibold text-[#131D1A]">
                            {formatINR(e.amount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot>
                    <tr
                      data-pdf-block="exp-total"
                      className="border-t-2 border-[var(--pdf-accent)] bg-[#FAF8F3] font-bold text-[var(--pdf-accent)]"
                    >
                      <td colSpan={3} className="px-3 py-2.5">
                        Total paid expenses
                      </td>
                      <td className="tabular-nums px-3 py-2.5 text-right">
                        {formatINR(snapshot.financials.totalPaidExpenses)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <div
                data-pdf-block="exp-reconcile"
                className="mt-3 flex flex-wrap items-center justify-between gap-2 border border-[#D5CCB9] border-l-4 border-l-[var(--pdf-accent)] bg-[#FAF8F3] px-3.5 py-2.5 text-xs text-[var(--pdf-accent)]"
              >
                <span>
                  <strong>Net Payout Reconciliation:</strong>{' '}
                  {formatINR(snapshot.financials.totalRentCollected)} (Collected) −{' '}
                  {formatINR(snapshot.financials.totalPaidExpenses)} (Expenses) −{' '}
                  {formatINR(snapshot.financials.managementFee)} (Fee)
                </span>
                <strong className="tabular-nums text-sm">{formatINR(snapshot.financials.ownerPayout)}</strong>
              </div>
            </section>

            {/* 7. Additional Notes */}
            {snapshot.statement.additional_notes?.trim() && (
              <section
                data-pdf-block="notes"
                className="print-break-inside-avoid border border-[#D5CCB9] bg-white p-4"
              >
                <SheetSectionHeading title="Additional Notes & Advisory Remarks" />
                <p className="whitespace-pre-line text-sm leading-relaxed text-[#131D1A]">
                  {snapshot.statement.additional_notes}
                </p>
              </section>
            )}
          </div>

          {/* Official SD Consulting Footer & Signatory Seal */}
          <footer
            data-pdf-block="footer"
            className="print-break-inside-avoid mt-5 flex flex-wrap items-end justify-between gap-4 border-t-2 border-[var(--pdf-accent)] pt-3.5 pb-1.5 text-xs text-[#4A5853]"
          >
            <div>
              <strong className="uppercase tracking-wider text-[var(--pdf-accent)]">
                SD Consulting · Private &amp; Confidential
              </strong>
              <div className="mt-0.5">
                Prepared exclusively for {snapshot.customer.name} ({snapshot.customer.customer_code}) for{' '}
                {snapshot.statement.period_label}.
              </div>
            </div>
            <div className="border border-[var(--pdf-accent)] bg-[#FAF8F3] px-4 py-2 text-right">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] leading-snug text-[#4A5853]">
                Certified Statement
              </div>
              <strong className="mt-0.5 block text-[var(--pdf-accent)]">{advisorName}</strong>
              <span className="text-[11px]">
                Issued{' '}
                {new Date(snapshot.generated_at).toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })}
              </span>
            </div>
          </footer>
        </article>
      )}
    </div>
  );
}

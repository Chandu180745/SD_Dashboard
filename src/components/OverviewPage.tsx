import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Building2,
  Check,
  CheckCircle2,
  Download,
  Eye,
  FilePlus2,
  FileSpreadsheet,
  IndianRupee,
  Mail,
  RotateCcw,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import { formatINR } from '../utils/financials';
import type {
  ActionItem,
  AdminNotification,
  Customer,
  Expense,
  GeneratedReport,
  MonthlyRentRecord,
  MonthlyStatement,
  Property,
} from '../types/domain';
import { ConfirmDialog } from './ConfirmDialog';

interface OverviewPageProps {
  customers: Customer[];
  properties: Property[];
  statements: MonthlyStatement[];
  generatedReports: GeneratedReport[];
  rentRecords: MonthlyRentRecord[];
  expenses: Expense[];
  actionItems: ActionItem[];
  notifications: AdminNotification[];
  busySeed: boolean;
  busyEmail: boolean;
  isLocalMode?: boolean;
  onCreateNewReport: () => void;
  onOpenStatement: (customerId: string, month: number, year: number, target: 'create' | 'preview') => void;
  onDownloadReport: (report: GeneratedReport) => void;
  onPreviewReport: (report: GeneratedReport) => void;
  onLoadSampleData: () => void;
  onClearAllLocalData?: () => void;
  onSendEmailDigest: () => void;
}

export function OverviewPage({
  customers,
  properties,
  statements,
  generatedReports,
  rentRecords,
  expenses,
  actionItems,
  notifications,
  busySeed,
  busyEmail,
  isLocalMode = false,
  onCreateNewReport,
  onOpenStatement,
  onDownloadReport,
  onPreviewReport,
  onLoadSampleData,
  onClearAllLocalData,
  onSendEmailDigest,
}: OverviewPageProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [matrixFilter, setMatrixFilter] = useState<'all' | 'attention' | 'ready'>('all');
  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const latestReports = generatedReports.slice(0, 5);

  const portfolioHealth = useMemo(() => {
    const due = statements.reduce((s, st) => s + (Number(st.total_rent_due) || 0), 0);
    const got = statements.reduce((s, st) => s + (Number(st.total_rent_collected) || 0), 0);
    const payout = statements.reduce((s, st) => s + (Number(st.owner_payout) || 0), 0);
    const paidExp = statements.reduce((s, st) => s + (Number(st.total_expenses) || 0), 0);
    const pct = due > 0 ? Math.min(100, Math.round((got / due) * 100)) : 0;
    const occupied = properties.filter((p) => p.status === 'Occupied').length;
    const vacant = properties.filter((p) => p.status === 'Vacant').length;
    const maintenance = properties.filter((p) => p.status === 'Under Maintenance').length;
    const monthlyRentRoll = properties
      .filter((p) => p.status !== 'Inactive')
      .reduce((sum, p) => sum + (Number(p.monthly_rent) || 0), 0);
    return { due, got, payout, paidExp, pct, occupied, vacant, maintenance, monthlyRentRoll };
  }, [statements, properties]);

  const readinessRows = useMemo(() => {
    return customers.map((c) => {
      const custProps = properties.filter((p) => p.customer_id === c.id);
      const custStmts = statements
        .filter((s) => s.customer_id === c.id)
        .sort((a, b) => b.report_year - a.report_year || b.report_month - a.report_month);
      const latest = custStmts[0] ?? null;

      if (!latest) {
        return {
          customer: c,
          propCount: custProps.length,
          statement: null,
          rentDone: false,
          feeDone: false,
          actionsClear: true,
          pdfExported: false,
          expCount: 0,
          needsAttention: true,
        };
      }

      const stmtRents = rentRecords.filter((r) => r.statement_id === latest.id);
      const stmtExps = expenses.filter((e) => e.statement_id === latest.id);
      const stmtOpenActions = actionItems.filter(
        (a) => a.statement_id === latest.id && a.status === 'pending'
      );
      const hasPdf = generatedReports.some((r) => r.statement_id === latest.id);
      const rentDone = stmtRents.length > 0 && stmtRents.every((r) => r.payment_status === 'Paid');
      const feeDone = (Number(latest.management_fee) || 0) > 0;
      const actionsClear = stmtOpenActions.length === 0;

      return {
        customer: c,
        propCount: custProps.length,
        statement: latest,
        rentDone,
        feeDone,
        actionsClear,
        pdfExported: hasPdf,
        expCount: stmtExps.length,
        needsAttention: !rentDone || !feeDone || !actionsClear || !hasPdf,
      };
    });
  }, [customers, properties, statements, rentRecords, expenses, actionItems, generatedReports]);

  const filteredReadinessRows = useMemo(() => {
    if (matrixFilter === 'attention') return readinessRows.filter((r) => r.needsAttention);
    if (matrixFilter === 'ready') return readinessRows.filter((r) => !r.needsAttention);
    return readinessRows;
  }, [readinessRows, matrixFilter]);

  const attentionQueue = useMemo(
    () => readinessRows.filter((r) => r.needsAttention).slice(0, 4),
    [readinessRows]
  );

  const urgentCount = notifications.filter((n) => n.severity === 'urgent').length;
  const ringCircumference = 2 * Math.PI * 38;
  const ringOffset = ringCircumference * (1 - portfolioHealth.pct / 100);
  const totalProps = properties.length;

  const occupancyBreakdown = [
    {
      label: 'Occupied Properties',
      display: `${portfolioHealth.occupied}/${totalProps}`,
      count: portfolioHealth.occupied,
      barClass: 'bg-sd-forest',
      textClass: 'text-sd-forest',
    },
    {
      label: 'Vacant Units',
      display: String(portfolioHealth.vacant),
      count: portfolioHealth.vacant,
      barClass: 'bg-sd-bronze',
      textClass: 'text-sd-bronze',
    },
    {
      label: 'Under Maintenance',
      display: String(portfolioHealth.maintenance),
      count: portfolioHealth.maintenance,
      barClass: 'bg-sd-muted',
      textClass: 'text-sd-ink',
    },
  ];

  function openLatestStatement(
    row: (typeof readinessRows)[number],
    target: 'create' | 'preview'
  ) {
    onOpenStatement(
      row.customer.id,
      row.statement?.report_month ?? 11,
      row.statement?.report_year ?? 2026,
      target
    );
  }

  return (
    <div className="space-y-6">
      {/* Redesigned Home Action Header (no small eyebrow heading above main heading) */}
      <section className="sd-card-accent flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-sd-forest">
            Portfolio Overview
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-sd-muted">
            Monitor rent collections, owner statement readiness, and export crisp A4 advisory PDFs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onCreateNewReport}
            className="sd-btn-primary text-xs uppercase tracking-wider"
          >
            <FilePlus2 className="h-4 w-4" aria-hidden="true" />
            Create New Report
          </button>

          {customers.length === 0 ? (
            <button
              type="button"
              disabled={busySeed}
              onClick={onLoadSampleData}
              className="sd-btn-secondary text-xs uppercase tracking-wider"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {busySeed ? 'Loading…' : 'Load Sample Data'}
            </button>
          ) : (
            isLocalMode &&
            onClearAllLocalData && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="sd-btn-secondary text-xs uppercase tracking-wider"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Start Blank
              </button>
            )
          )}
        </div>
      </section>

      {/* 4-Card Executive Metric Strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="sd-card sd-card-hover sd-corner-brackets p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-sd-muted">
              Rent Collected
            </span>
            <TrendingUp className="h-4 w-4 text-sd-forest" aria-hidden="true" />
          </div>
          <div className="tabular-nums mt-2 font-display text-3xl font-bold text-sd-forest">
            {formatINR(portfolioHealth.got)}
          </div>
          <div className="mt-2 h-1.5 w-full bg-sd-ivory">
            <div
              className="h-full bg-sd-forest transition-all duration-500"
              style={{ width: `${portfolioHealth.pct}%` }}
            />
          </div>
          <p className="tabular-nums mt-1.5 text-xs text-sd-muted">
            {portfolioHealth.pct}% of {formatINR(portfolioHealth.due)} due
          </p>
        </div>

        <div className="sd-brand-panel border p-5 shadow-[3px_3px_0px_rgba(167,123,79,0.28)]">
          <div className="flex items-center justify-between">
            <span
              className="text-xs font-bold uppercase tracking-wider"
              style={{ color: 'var(--sd-brand-panel-muted)' }}
            >
              Net Owner Payouts
            </span>
            <IndianRupee className="h-4 w-4 text-sd-bronze-light" aria-hidden="true" />
          </div>
          <div className="tabular-nums mt-2 font-display text-3xl font-bold">
            {formatINR(portfolioHealth.payout)}
          </div>
          <p
            className="tabular-nums mt-3 text-xs"
            style={{ color: 'var(--sd-brand-panel-muted)' }}
          >
            {statements.length} statement{statements.length === 1 ? '' : 's'} · Expenses{' '}
            {formatINR(portfolioHealth.paidExp)}
          </p>
        </div>

        <div className="sd-card sd-card-hover sd-corner-brackets p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-sd-muted">
              Owners &amp; Assets
            </span>
            <Building2 className="h-4 w-4 text-sd-forest" aria-hidden="true" />
          </div>
          <div className="tabular-nums mt-2 flex items-baseline gap-2 font-display text-3xl font-bold text-sd-forest">
            <span>{customers.length}</span>
            <span className="text-sm font-semibold text-sd-muted">
              owners · {properties.length} properties
            </span>
          </div>
          <p className="mt-3 text-xs text-sd-muted">
            {portfolioHealth.occupied} occupied · {portfolioHealth.vacant} vacant
          </p>
        </div>

        <div className="sd-card sd-card-hover sd-corner-brackets p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-sd-muted">
              Reports &amp; Alerts
            </span>
            <FileSpreadsheet className="h-4 w-4 text-sd-forest" aria-hidden="true" />
          </div>
          <div className="tabular-nums mt-2 flex items-baseline gap-2 font-display text-3xl font-bold text-sd-forest">
            <span>{generatedReports.length}</span>
            <span className="text-sm font-semibold text-sd-muted">PDFs archived</span>
          </div>
          <p className="mt-3 text-xs text-sd-muted">
            {notifications.length === 0
              ? 'All accounts clear'
              : `${notifications.length} alert${notifications.length === 1 ? '' : 's'}${
                  urgentCount > 0 ? ` (${urgentCount} urgent)` : ''
                }`}
          </p>
        </div>
      </div>

      {/* Portfolio Pulse Gauge & Action Spotlight */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Collection & Occupancy Visualizer */}
        <section className="sd-card p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between border-b border-sd-border/60 pb-3">
            <h2 className="font-display text-lg font-bold text-sd-forest">
              Collection &amp; Occupancy Health
            </h2>
            <span className="tabular-nums sd-badge-ok border px-2 py-0.5 text-[11px] font-bold">
              {formatINR(portfolioHealth.monthlyRentRoll)}/mo roll
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            {/* SVG Radial Collection Ring */}
            <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
              <svg className="h-28 w-28 -rotate-90" viewBox="0 0 96 96" aria-hidden="true">
                <circle
                  cx="48"
                  cy="48"
                  r="38"
                  fill="none"
                  stroke="rgb(var(--sd-border-rgb))"
                  strokeWidth="9"
                />
                <circle
                  cx="48"
                  cy="48"
                  r="38"
                  fill="none"
                  stroke="rgb(var(--sd-forest-rgb))"
                  strokeWidth="9"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  strokeLinecap="butt"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="tabular-nums font-display text-xl font-bold text-sd-forest">
                  {portfolioHealth.pct}%
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-sd-muted">
                  Collected
                </span>
              </div>
            </div>

            {/* Breakdown Bars */}
            <div className="min-w-[180px] flex-1 space-y-3 text-xs">
              {occupancyBreakdown.map((item) => {
                const widthPct = totalProps > 0 ? Math.round((item.count / totalProps) * 100) : 0;
                return (
                  <div key={item.label}>
                    <div className="mb-1 flex justify-between font-medium">
                      <span className="text-sd-muted">{item.label}</span>
                      <span className={`tabular-nums font-bold ${item.textClass}`}>{item.display}</span>
                    </div>
                    <div className="h-2 w-full bg-sd-ivory">
                      <div className={`h-full ${item.barClass}`} style={{ width: `${widthPct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Quick Attention Spotlight */}
        <section className="sd-card p-5 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-sd-border/60 pb-3">
            <h2 className="font-display text-lg font-bold text-sd-forest">Needs Attention Next</h2>
            <span className="sd-stamp border-sd-border bg-sd-ivory-soft text-sd-muted">
              {attentionQueue.length === 0 ? 'All Ready' : `${attentionQueue.length} Owner(s)`}
            </span>
          </div>

          {customers.length === 0 ? (
            <div className="border border-dashed border-sd-border bg-sd-ivory-soft p-5 text-center text-sm text-sd-muted">
              No clients yet. Click <strong>Load Sample Data</strong> above or add your first client
              in <strong>Customers</strong>.
            </div>
          ) : attentionQueue.length === 0 ? (
            <div className="sd-badge-ok flex items-center gap-3 border p-4 text-sm">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>
                Every active client&apos;s latest statement has rent settled, fee configured,
                actions cleared, and PDF exported.
              </span>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {attentionQueue.map((row) => {
                const reasons: string[] = [];
                if (!row.statement) reasons.push('No statement created');
                else {
                  if (!row.rentDone) reasons.push('Pending rent');
                  if (!row.feeDone) reasons.push('Fee ₹0');
                  if (!row.actionsClear) reasons.push('Open actions');
                  if (!row.pdfExported) reasons.push('PDF not exported');
                }
                return (
                  <div
                    key={row.customer.id}
                    className="flex flex-col justify-between border border-sd-border bg-sd-ivory-soft p-3.5 transition-colors hover:border-sd-forest"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-sd-forest">
                          {row.customer.name}
                        </span>
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-sd-bronze" aria-hidden="true" />
                      </div>
                      <p className="mt-1 text-xs text-sd-muted">{reasons.join(' · ')}</p>
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openLatestStatement(row, 'create')}
                        className="sd-btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        Open Ledger
                      </button>
                      <button
                        type="button"
                        onClick={() => openLatestStatement(row, 'preview')}
                        className="sd-btn-primary px-2.5 py-1 text-[11px]"
                      >
                        Preview PDF
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Client Statement Readiness Matrix */}
      <section className="sd-card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-sd-border/60 pb-3">
          <div>
            <h2 className="font-display text-lg font-bold text-sd-forest">
              Monthly Statement Readiness Matrix
            </h2>
            <p className="text-xs text-sd-muted">
              Checkpoint status for every client&apos;s most recent monthly statement.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex border border-sd-border bg-sd-ivory-soft p-0.5 text-[11px]">
              {(
                [
                  ['all', `All (${readinessRows.length})`],
                  ['attention', `Needs Work (${readinessRows.filter((r) => r.needsAttention).length})`],
                  ['ready', `Ready (${readinessRows.filter((r) => !r.needsAttention).length})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMatrixFilter(key)}
                  className={`px-2.5 py-1 font-semibold transition-colors ${
                    matrixFilter === key
                      ? 'sd-brand-panel'
                      : 'text-sd-muted hover:text-sd-forest'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredReadinessRows.length === 0 ? (
          <div className="border border-dashed border-sd-border bg-sd-ivory-soft p-6 text-center text-sm text-sd-muted">
            {customers.length === 0 ? (
              <>
                No owners yet. Click <strong>Load Sample Data</strong> above or add your first
                customer under <strong>Customers</strong>.
              </>
            ) : (
              'No client statements match this filter.'
            )}
          </div>
        ) : (
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Client statement readiness matrix">
            <table className="w-full min-w-[740px] border-collapse text-xs">
              <thead>
                <tr className="border-b-2 border-sd-forest bg-sd-ivory-soft text-left text-[11px] font-bold uppercase tracking-wider text-sd-forest">
                  <th className="px-3 py-2.5">Owner &amp; Latest Period</th>
                  <th className="px-3 py-2.5">Rent Status</th>
                  <th className="px-3 py-2.5">Mgmt Fee</th>
                  <th className="px-3 py-2.5">Open Actions</th>
                  <th className="px-3 py-2.5">PDF Export</th>
                  <th className="px-3 py-2.5 text-right">Net Payout</th>
                  <th className="px-3 py-2.5 text-right">Quick Launch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sd-border/50">
                {filteredReadinessRows.map((row) => (
                  <tr key={row.customer.id} className="transition-colors hover:bg-sd-ivory-soft">
                    <th scope="row" className="px-3 py-3 text-left">
                      <div className="flex items-center gap-2 font-display text-sm font-bold text-sd-forest">
                        <Users className="h-3.5 w-3.5 text-sd-bronze" aria-hidden="true" />
                        {row.customer.name}
                      </div>
                      <div className="text-[11px] font-normal text-sd-muted">
                        {row.customer.customer_code} · {row.propCount} propert
                        {row.propCount === 1 ? 'y' : 'ies'}
                        {row.statement ? ` · ${row.statement.period_label}` : ' · No statement yet'}
                      </div>
                    </th>
                    <td className="px-3 py-3">
                      {row.statement ? (
                        row.rentDone ? (
                          <span className="sd-stamp sd-badge-ok">
                            <Check className="h-3 w-3" /> 100% Paid
                          </span>
                        ) : (
                          <span className="sd-stamp sd-badge-warn">Pending Rent</span>
                        )
                      ) : (
                        <span className="text-sd-muted">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {row.statement ? (
                        row.feeDone ? (
                          <span className="sd-stamp sd-badge-ok">
                            {formatINR(row.statement.management_fee)}
                          </span>
                        ) : (
                          <span className="sd-stamp sd-badge-bad">Fee ₹0</span>
                        )
                      ) : (
                        <span className="text-sd-muted">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {row.statement ? (
                        row.actionsClear ? (
                          <span className="sd-stamp sd-badge-ok">Clear</span>
                        ) : (
                          <span className="sd-stamp sd-badge-warn">Action Needed</span>
                        )
                      ) : (
                        <span className="text-sd-muted">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {row.pdfExported ? (
                        <span className="sd-stamp sd-brand-panel border-sd-forest">Exported</span>
                      ) : (
                        <span className="sd-stamp border-sd-border bg-sd-surface text-sd-muted">
                          Not Exported
                        </span>
                      )}
                    </td>
                    <td className="tabular-nums px-3 py-3 text-right font-bold text-sd-forest">
                      {row.statement ? formatINR(row.statement.owner_payout) : '—'}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => openLatestStatement(row, 'create')}
                          className="sd-btn-secondary px-2.5 py-1 text-[11px]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => openLatestStatement(row, 'preview')}
                          className="sd-btn-primary px-2.5 py-1 text-[11px]"
                        >
                          PDF <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Two-Column Bottom Workspace: Latest Reports + Portfolio Alerts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="sd-card p-5">
          <div className="mb-4 flex items-center justify-between border-b border-sd-border/60 pb-3">
            <h2 className="font-display text-lg font-bold text-sd-forest">Latest Generated PDFs</h2>
            <span className="sd-stamp border-sd-forest bg-sd-ivory-soft text-sd-forest">
              {generatedReports.length} Archived
            </span>
          </div>

          {latestReports.length === 0 ? (
            <div className="border border-dashed border-sd-border bg-sd-ivory-soft p-6 text-center">
              <p className="text-sm font-semibold text-sd-forest">No PDFs generated yet</p>
              <p className="mt-1 text-xs text-sd-muted">
                Click <strong>PDF</strong> in the Readiness Matrix above to preview and download
                your official SD Consulting statement.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-sd-border/50">
              {latestReports.map((rep) => {
                const cust = customerMap.get(rep.customer_id);
                return (
                  <li
                    key={rep.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 transition-colors hover:bg-sd-ivory-soft/50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-sd-forest">
                        {cust?.name ?? rep.snapshot_json.customer.name} · {rep.period_label}
                      </p>
                      <p className="truncate text-xs text-sd-muted">
                        {rep.filename} · {new Date(rep.created_at).toLocaleDateString('en-IN')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onPreviewReport(rep)}
                        className="sd-btn-secondary px-2.5 py-1 text-xs"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => onDownloadReport(rep)}
                        className="sd-btn-primary px-2.5 py-1 text-xs"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        PDF
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="sd-card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-sd-border/60 pb-3">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-sd-forest" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-sd-forest">Portfolio Alerts</h2>
              <span className="sd-stamp border-sd-forest bg-sd-ivory-soft text-sd-forest">
                {notifications.length}
              </span>
            </div>
            <button
              type="button"
              disabled={busyEmail || notifications.length === 0}
              onClick={onSendEmailDigest}
              className="sd-btn-secondary px-2.5 py-1 text-xs"
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              {busyEmail ? 'Sending…' : 'Email Reminder'}
            </button>
          </div>

          {notifications.length === 0 ? (
            <p className="text-sm text-sd-muted">
              All portfolios are clear — no pending rent, lease expiry, missing fee, or open
              maintenance alerts.
            </p>
          ) : (
            <ul className="max-h-80 space-y-2.5 overflow-y-auto pr-1">
              {notifications.map((n) => {
                const badgeClass =
                  n.severity === 'urgent'
                    ? 'sd-badge-bad'
                    : n.severity === 'warning'
                      ? 'sd-badge-warn'
                      : 'bg-sd-surface text-sd-muted border-sd-border';
                return (
                  <li
                    key={n.id}
                    className="border border-sd-border border-l-4 border-l-sd-forest bg-sd-ivory-soft p-3 transition-transform duration-200 hover:translate-x-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-bold text-sd-forest">{n.title}</span>
                      <span className={`sd-stamp ${badgeClass}`}>{n.severity}</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-sd-muted">{n.message}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {onClearAllLocalData && (
        <ConfirmDialog
          open={confirmClear}
          title="Start with a Blank Workspace?"
          description="This will remove the sample customers, properties, and statements from disk and browser storage so you can enter your own clients from scratch."
          confirmLabel="Clear & Start Blank"
          onConfirm={() => {
            onClearAllLocalData();
            setConfirmClear(false);
          }}
          onCancel={() => setConfirmClear(false)}
        />
      )}
    </div>
  );
}

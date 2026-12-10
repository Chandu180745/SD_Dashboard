import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Database,
  Download,
  FileSpreadsheet,
  FolderOpen,
  HardDrive,
  LayoutDashboard,
  Menu,
  Monitor,
  Moon,
  PenSquare,
  Sun,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import {
  DashboardDataService,
  deriveAdminNotifications,
  type DataMode,
  type PortfolioData,
} from './services/dataService';
import { formatINR } from './utils/financials';
import { useColorScheme } from './utils/theme';
import { generatePdfBlob, triggerBlobDownload } from './services/pdfClient';
import { OverviewPage } from './components/OverviewPage';
import { ToastBanner, type ToastMessage } from './components/ToastBanner';
import type { GeneratedReport, NavSection, ReportSnapshot } from './types/domain';

const AuthAndSetupScreen = lazy(() =>
  import('./components/AuthAndSetupScreen').then((m) => ({ default: m.AuthAndSetupScreen }))
);
const CustomersPage = lazy(() =>
  import('./components/CustomersPage').then((m) => ({ default: m.CustomersPage }))
);
const CreateDashboardPage = lazy(() =>
  import('./components/CreateDashboardPage').then((m) => ({ default: m.CreateDashboardPage }))
);
const DashboardPreviewPage = lazy(() =>
  import('./components/DashboardPreviewPage').then((m) => ({ default: m.DashboardPreviewPage }))
);
const SavedReportsPage = lazy(() =>
  import('./components/SavedReportsPage').then((m) => ({ default: m.SavedReportsPage }))
);
const DocumentsPage = lazy(() =>
  import('./components/DocumentsPage').then((m) => ({ default: m.DocumentsPage }))
);

const EMPTY_PORTFOLIO: PortfolioData = {
  customers: [],
  properties: [],
  tenants: [],
  tenancies: [],
  statements: [],
  generatedReports: [],
  documents: [],
  notifications: [],
  rentRecords: [],
  maintenanceRequests: [],
  expenses: [],
  actionItems: [],
};

export function App() {
  const supabaseReady = isSupabaseConfigured();
  const [showSupabaseSetup, setShowSupabaseSetup] = useState(false);
  const { preference, resolvedScheme, toggleScheme } = useColorScheme();

  const activeMode: DataMode | null = useMemo(() => {
    if (showSupabaseSetup) return null;
    return supabaseReady ? 'supabase' : 'local-preview';
  }, [supabaseReady, showSupabaseSetup]);

  const service = useMemo(
    () => (activeMode ? new DashboardDataService(activeMode) : null),
    [activeMode]
  );

  const [nav, setNav] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolledHeader, setScrolledHeader] = useState(false);
  const [portfolio, setPortfolio] = useState<PortfolioData>(EMPTY_PORTFOLIO);
  const [loadingPortfolio, setLoadingPortfolio] = useState(false);

  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedMonth, setSelectedMonth] = useState(11);
  const [selectedYear, setSelectedYear] = useState(2026);
  const [frozenSnapshot, setFrozenSnapshot] = useState<ReportSnapshot | null>(null);

  const [busySeed, setBusySeed] = useState(false);
  const [busyEmail, setBusyEmail] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const navigateWithTransition = useCallback((nextNav: NavSection) => {
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => void;
    };
    if (
      typeof doc.startViewTransition === 'function' &&
      window.matchMedia('(prefers-reduced-motion: no-preference)').matches
    ) {
      doc.startViewTransition(() => {
        setNav(nextNav);
      });
    } else {
      setNav(nextNav);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onScroll = () => {
      setScrolledHeader(window.scrollY > 12);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    const id = String(Date.now());
    setToast({ id, type, text });
    setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur));
    }, 5000);
  }, []);

  const refreshPortfolio = useCallback(async () => {
    if (!service) return;
    setLoadingPortfolio(true);
    try {
      const data = await service.loadPortfolio();
      setPortfolio(data);
      setSelectedCustomerId((prev) => {
        if (prev && data.customers.some((c) => c.id === prev)) return prev;
        return data.customers[0]?.id ?? '';
      });
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to load workspace data');
    } finally {
      setLoadingPortfolio(false);
    }
  }, [service, showToast]);

  useEffect(() => {
    if (service) {
      void refreshPortfolio();
    }
  }, [service, refreshPortfolio]);

  const notifications = useMemo(() => deriveAdminNotifications(portfolio), [portfolio]);

  const totalMonthlyRentRoll = useMemo(
    () =>
      portfolio.properties
        .filter((p) => p.status !== 'Inactive')
        .reduce((sum, p) => sum + (Number(p.monthly_rent) || 0), 0),
    [portfolio.properties]
  );

  async function handleLoadSampleData() {
    if (!service) return;
    setBusySeed(true);
    try {
      await service.loadSampleDataIntoDatabase();
      await refreshPortfolio();
      showToast('success', 'Loaded sample data for Ravi Kumar & Meena Reddy (Oct & Nov 2026).');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to load sample data');
    } finally {
      setBusySeed(false);
    }
  }

  async function handleClearAllLocalData() {
    if (!service || activeMode !== 'local-preview') return;
    service.clearLocalData();
    await refreshPortfolio();
    setSelectedCustomerId('');
    showToast('success', 'Cleared all sample data. Workspace is ready for your own clients.');
  }

  function handleExportBackup() {
    if (!service || activeMode !== 'local-preview') return;
    const json = service.exportLocalBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const stamp = new Date().toISOString().slice(0, 10);
    triggerBlobDownload(blob, `SD_Consulting_Backup_${stamp}.json`);
    showToast('success', `Exported backup file SD_Consulting_Backup_${stamp}.json`);
  }

  async function handleImportBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !service || activeMode !== 'local-preview') return;
    try {
      const text = await file.text();
      await service.importLocalBackupJson(text);
      await refreshPortfolio();
      showToast('success', `Restored workspace data from "${file.name}".`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to import backup file');
    }
  }

  async function handleSendEmailDigest() {
    if (notifications.length === 0) return;
    if (activeMode !== 'supabase' || !supabase) {
      showToast(
        'error',
        'Email reminders require connecting Supabase (optional) with the Edge Function deployed.'
      );
      return;
    }
    setBusyEmail(true);
    try {
      const { data, error } = await supabase.functions.invoke('send-admin-reminder', {
        body: {
          subject: `SD Consulting — ${notifications.length} Portfolio Alert(s)`,
          items: notifications.slice(0, 15).map((n) => ({
            title: n.title,
            message: n.message,
            severity: n.severity,
          })),
        },
      });
      if (error) throw error;
      if (data?.sent) {
        showToast('success', `Email alert summary sent to ${data.targetEmail}.`);
      } else {
        showToast('error', data?.message || 'RESEND_API_KEY not configured in Supabase Secrets.');
      }
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Could not invoke send-admin-reminder Edge Function.'
      );
    } finally {
      setBusyEmail(false);
    }
  }

  async function handleDownloadReport(report: GeneratedReport) {
    if (!service) return;
    try {
      const storedBlob = await service.downloadSavedReportPdf(report);
      if (storedBlob) {
        triggerBlobDownload(storedBlob, report.filename);
        showToast('success', `Downloaded ${report.filename}`);
        return;
      }
      const regeneratedBlob = await generatePdfBlob(report.snapshot_json, report.filename);
      triggerBlobDownload(regeneratedBlob, report.filename);
      showToast('success', `Generated & downloaded ${report.filename}`);
    } catch {
      handlePreviewReport(report);
      showToast('success', 'Opened report preview — slide to download A4 PDF.');
    }
  }

  function handlePreviewReport(report: GeneratedReport) {
    setFrozenSnapshot(report.snapshot_json);
    setSelectedCustomerId(report.customer_id);
    setSelectedMonth(report.report_month);
    setSelectedYear(report.report_year);
    navigateWithTransition('preview');
  }

  function handleOpenStatement(
    customerId: string,
    month: number,
    year: number,
    target: 'create' | 'preview'
  ) {
    setFrozenSnapshot(null);
    setSelectedCustomerId(customerId);
    setSelectedMonth(month);
    setSelectedYear(year);
    navigateWithTransition(target);
  }

  if (!activeMode || !service) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-sd-ivory text-sm text-sd-muted">
            Loading workspace configuration…
          </div>
        }
      >
        <AuthAndSetupScreen
          onAuthenticated={() => setShowSupabaseSetup(false)}
          onEnterLocalPreview={() => setShowSupabaseSetup(false)}
        />
      </Suspense>
    );
  }

  const navItems: Array<{
    id: NavSection;
    label: string;
    icon: typeof LayoutDashboard;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'create', label: 'Create Dashboard', icon: PenSquare },
    { id: 'reports', label: 'Saved Reports', icon: FileSpreadsheet },
    { id: 'documents', label: 'Documents', icon: FolderOpen },
  ];

  const isNavActive = (id: NavSection) =>
    nav === id || (id === 'create' && nav === 'preview' && !frozenSnapshot);

  function handleNavClick(id: NavSection, closeMobile = false) {
    if (id !== 'preview') setFrozenSnapshot(null);
    navigateWithTransition(id);
    if (closeMobile) setMobileMenuOpen(false);
  }

  return (
    <div className="sd-editorial-grid flex min-h-screen flex-col bg-sd-ivory text-sd-ink">
      {/* Redesigned Top Executive Navigation Bar */}
      <header
        style={{ backgroundColor: 'var(--sd-header-bg)' }}
        className={`no-print sticky top-0 z-30 border-b border-sd-border backdrop-blur-md transition-shadow duration-300 ${
          scrolledHeader ? 'shadow-[0_6px_22px_rgba(0,0,0,0.12)]' : ''
        }`}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:px-8">
          {/* Brand Logo + Storage Status */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigateWithTransition('overview')}
              className="group flex items-center gap-2.5 text-left"
            >
              <span className="sd-brand-panel flex h-9 w-9 shrink-0 items-center justify-center border border-sd-bronze font-display text-sm font-bold tracking-widest transition-transform duration-200 group-hover:scale-105">
                SD
              </span>
              <span className="hidden font-display text-base font-bold tracking-tight text-sd-forest sm:inline">
                SD Consulting
              </span>
            </button>

            <span
              title={activeMode === 'supabase' ? 'Connected to Supabase Live' : 'Saved locally on disk'}
              className="hidden items-center gap-1.5 border border-sd-border bg-sd-ivory-soft px-2 py-1 text-[11px] font-semibold text-sd-muted md:inline-flex"
            >
              <span className="h-1.5 w-1.5 bg-emerald-500" aria-hidden="true" />
              {activeMode === 'supabase' ? (
                <>
                  <Database className="h-3 w-3 text-sd-forest" aria-hidden="true" />
                  <span>Supabase</span>
                </>
              ) : (
                <>
                  <HardDrive className="h-3 w-3 text-sd-forest" aria-hidden="true" />
                  <span>Local</span>
                </>
              )}
            </span>
          </div>

          {/* Desktop Center Navigation Links */}
          <nav aria-label="Primary navigation" className="hidden lg:block">
            <ul className="flex items-center gap-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(item.id);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => handleNavClick(item.id)}
                      className={`group relative flex items-center gap-2 px-3.5 py-2 text-xs font-semibold transition-all duration-150 ${
                        active
                          ? 'sd-brand-panel border border-sd-forest shadow-[2px_2px_0px_rgba(167,123,79,0.35)]'
                          : 'border border-transparent text-sd-ink/80 hover:border-sd-border hover:bg-sd-ivory-soft hover:text-sd-forest'
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 transition-transform duration-150 group-hover:scale-110 ${
                          active ? '' : 'text-sd-muted group-hover:text-sd-forest'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          {/* Right Utility Controls: Telemetry + Local Backup + Dynamic Theme Toggle + Mobile Menu */}
          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-3 border border-sd-border bg-sd-ivory-soft px-3 py-1.5 text-[11px] xl:flex">
              <span className="text-sd-muted">
                <strong className="tabular-nums text-sd-forest">{portfolio.customers.length}</strong>{' '}
                Owners
              </span>
              <span className="text-sd-border">/</span>
              <span className="text-sd-muted">
                <strong className="tabular-nums text-sd-forest">{portfolio.properties.length}</strong>{' '}
                Props
              </span>
              <span className="text-sd-border">/</span>
              <span className="tabular-nums font-bold text-sd-forest">
                {formatINR(totalMonthlyRentRoll)}
              </span>
            </div>

            {activeMode === 'local-preview' && (
              <div className="hidden items-center gap-1 sm:flex">
                <button
                  type="button"
                  title="Export JSON Backup"
                  aria-label="Export JSON Backup"
                  onClick={handleExportBackup}
                  className="border border-sd-border bg-sd-surface p-2 text-sd-forest transition-colors hover:border-sd-forest hover:bg-sd-ivory-soft"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  title="Restore JSON Backup"
                  aria-label="Restore JSON Backup"
                  onClick={() => importInputRef.current?.click()}
                  className="border border-sd-border bg-sd-surface p-2 text-sd-forest transition-colors hover:border-sd-forest hover:bg-sd-ivory-soft"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  title="Connect Supabase"
                  onClick={() => setShowSupabaseSetup(true)}
                  className="border border-sd-border bg-sd-surface px-2.5 py-1.5 text-[11px] font-semibold text-sd-forest transition-colors hover:border-sd-forest hover:bg-sd-ivory-soft"
                >
                  Connect DB
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={handleImportBackup}
                />
              </div>
            )}

            {/* Dynamic Theme Toggle */}
            <button
              type="button"
              onClick={toggleScheme}
              aria-label={`Switch to ${resolvedScheme === 'dark' ? 'light' : 'dark'} theme (currently ${
                preference === 'system' ? `System ${resolvedScheme}` : resolvedScheme
              })`}
              title={
                preference === 'system'
                  ? `Theme: Auto (${resolvedScheme === 'dark' ? 'Dark' : 'Light'}) · Click to switch`
                  : `Theme: ${resolvedScheme === 'dark' ? 'Dark' : 'Light'} · Click to switch`
              }
              className="flex items-center gap-1.5 border border-sd-border bg-sd-surface px-2.5 py-1.5 text-xs font-semibold text-sd-forest transition-colors hover:border-sd-forest hover:bg-sd-ivory-soft"
            >
              {resolvedScheme === 'dark' ? (
                <Moon className="h-3.5 w-3.5 text-sd-bronze" aria-hidden="true" />
              ) : (
                <Sun className="h-3.5 w-3.5 text-sd-bronze" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {resolvedScheme === 'dark' ? 'Dark' : 'Light'}
              </span>
              {preference === 'system' && (
                <Monitor
                  className="hidden h-3 w-3 text-sd-muted sm:inline"
                  aria-label="Following system theme"
                />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="border border-sd-forest bg-sd-surface p-2 text-sd-forest lg:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Responsive Mobile/Tablet Menu Drawer */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-sd-border bg-sd-surface px-4 py-3 lg:hidden"
          >
            <ul className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(item.id);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => handleNavClick(item.id, true)}
                      className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-sm font-semibold ${
                        active
                          ? 'sd-brand-panel border border-sd-forest'
                          : 'border border-transparent text-sd-ink hover:bg-sd-ivory-soft'
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {activeMode === 'local-preview' && (
              <div className="mt-3 flex flex-wrap gap-2 border-t border-sd-border pt-3 sm:hidden">
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="sd-btn-secondary px-2.5 py-1.5 text-xs"
                >
                  <Download className="h-3.5 w-3.5" /> Backup
                </button>
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="sd-btn-secondary px-2.5 py-1.5 text-xs"
                >
                  <Upload className="h-3.5 w-3.5" /> Restore
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setShowSupabaseSetup(true);
                  }}
                  className="sd-btn-primary px-2.5 py-1.5 text-xs"
                >
                  Connect DB
                </button>
              </div>
            )}
          </nav>
        )}

        {/* Native Scroll-Driven Progress Indicator */}
        <div className="h-[2px] w-full bg-sd-border/40">
          <div className="sd-scroll-progress-bar h-full w-full bg-sd-forest" />
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
        {loadingPortfolio && portfolio.customers.length === 0 ? (
          <div className="sd-card p-10 text-center text-sm text-sd-muted">
            Loading portfolio workspace…
          </div>
        ) : (
          <Suspense
            fallback={
              <div className="sd-card p-10 text-center text-sm text-sd-muted">Loading view…</div>
            }
          >
            <div key={nav} className="sd-page-enter">
              {nav === 'overview' && (
              <OverviewPage
                customers={portfolio.customers}
                properties={portfolio.properties}
                statements={portfolio.statements}
                generatedReports={portfolio.generatedReports}
                rentRecords={portfolio.rentRecords}
                expenses={portfolio.expenses}
                actionItems={portfolio.actionItems}
                notifications={notifications}
                busySeed={busySeed}
                busyEmail={busyEmail}
                isLocalMode={activeMode === 'local-preview'}
                onCreateNewReport={() => {
                  setFrozenSnapshot(null);
                  navigateWithTransition('create');
                }}
                onOpenStatement={handleOpenStatement}
                onDownloadReport={handleDownloadReport}
                onPreviewReport={handlePreviewReport}
                onLoadSampleData={handleLoadSampleData}
                onClearAllLocalData={handleClearAllLocalData}
                onSendEmailDigest={handleSendEmailDigest}
              />
            )}

            {nav === 'customers' && (
              <CustomersPage
                customers={portfolio.customers}
                properties={portfolio.properties}
                tenancies={portfolio.tenancies}
                statements={portfolio.statements}
                generatedReports={portfolio.generatedReports}
                service={service}
                onRefresh={refreshPortfolio}
                onToast={showToast}
                onOpenStatement={handleOpenStatement}
                onDownloadReport={handleDownloadReport}
                onPreviewReport={handlePreviewReport}
              />
            )}

            {nav === 'create' && (
              <CreateDashboardPage
                customers={portfolio.customers}
                properties={portfolio.properties}
                selectedCustomerId={selectedCustomerId}
                selectedMonth={selectedMonth}
                selectedYear={selectedYear}
                onSelectTarget={(cid, m, y) => {
                  setFrozenSnapshot(null);
                  setSelectedCustomerId(cid);
                  setSelectedMonth(m);
                  setSelectedYear(y);
                }}
                service={service}
                onRefreshPortfolio={refreshPortfolio}
                onOpenPreview={() => {
                  setFrozenSnapshot(null);
                  navigateWithTransition('preview');
                }}
                onToast={showToast}
              />
            )}

            {nav === 'preview' && (
              <DashboardPreviewPage
                customers={portfolio.customers}
                properties={portfolio.properties}
                statements={portfolio.statements}
                selectedCustomerId={selectedCustomerId}
                selectedMonth={selectedMonth}
                selectedYear={selectedYear}
                frozenSnapshot={frozenSnapshot}
                onSelectTarget={(cid, m, y) => {
                  setFrozenSnapshot(null);
                  setSelectedCustomerId(cid);
                  setSelectedMonth(m);
                  setSelectedYear(y);
                }}
                onClearFrozenSnapshot={() => setFrozenSnapshot(null)}
                onBackToEditor={() => {
                  setFrozenSnapshot(null);
                  navigateWithTransition('create');
                }}
                service={service}
                onRefreshPortfolio={refreshPortfolio}
                onToast={showToast}
              />
            )}

            {nav === 'reports' && (
              <SavedReportsPage
                customers={portfolio.customers}
                properties={portfolio.properties}
                generatedReports={portfolio.generatedReports}
                service={service}
                onRefreshPortfolio={refreshPortfolio}
                onPreviewReport={handlePreviewReport}
                onDownloadReport={handleDownloadReport}
                onToast={showToast}
              />
            )}

              {nav === 'documents' && (
                <DocumentsPage
                  customers={portfolio.customers}
                  properties={portfolio.properties}
                  documents={portfolio.documents}
                  service={service}
                  onRefreshPortfolio={refreshPortfolio}
                  onToast={showToast}
                />
              )}
            </div>
          </Suspense>
        )}
      </main>

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default App;

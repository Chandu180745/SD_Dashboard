import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Database,
  Download,
  FileSpreadsheet,
  FolderOpen,
  HardDrive,
  LayoutDashboard,
  Menu,
  Moon,
  Palette,
  PenSquare,
  Pin,
  PinOff,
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
import { BRAND_THEMES, useColorScheme } from './utils/theme';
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
  const { resolvedScheme, toggleScheme, brandTheme, setBrandTheme } = useColorScheme();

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
  const [railPinned, setRailPinned] = useState(false);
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
      setScrolledHeader(window.scrollY > 20);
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
    code: string;
    label: string;
    icon: typeof LayoutDashboard;
  }> = [
    { id: 'overview', code: '01', label: 'Overview', icon: LayoutDashboard },
    { id: 'customers', code: '02', label: 'Customers', icon: Users },
    { id: 'create', code: '03', label: 'Create Dashboard', icon: PenSquare },
    { id: 'reports', code: '04', label: 'Saved Reports', icon: FileSpreadsheet },
    { id: 'documents', code: '05', label: 'Documents Vault', icon: FolderOpen },
  ];

  const isNavActive = (id: NavSection) =>
    nav === id || (id === 'create' && nav === 'preview' && !frozenSnapshot);

  function handleNavSelect(id: NavSection) {
    if (id !== 'preview') setFrozenSnapshot(null);
    navigateWithTransition(id);
    setMobileMenuOpen(false);
  }

  const revealWhenExpanded = railPinned
    ? 'opacity-100 translate-x-0'
    : 'lg:opacity-0 lg:-translate-x-2 lg:group-hover/rail:opacity-100 lg:group-hover/rail:translate-x-0 lg:group-focus-within/rail:opacity-100 lg:group-focus-within/rail:translate-x-0';

  return (
    <div className="flex min-h-screen bg-sd-ivory text-sd-ink">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-30 bg-black/60 backdrop-blur-[2px] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Redesigned Hover-Expanding Sidebar Navigation */}
      <aside
        aria-label="Primary sidebar"
        style={{
          backgroundColor: 'var(--sd-brand-panel-bg)',
          color: 'var(--sd-brand-panel-fg)',
          borderColor: 'var(--sd-brand-panel-border)',
        }}
        className={`group/rail no-print fixed inset-y-0 left-0 z-40 flex w-72 shrink-0 flex-col justify-between overflow-x-hidden overflow-y-auto border-r transition-[width,transform,background-color,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          railPinned ? 'lg:w-72' : 'lg:w-[74px] lg:hover:w-72 lg:focus-within:w-72'
        } ${mobileMenuOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'}`}
      >
        <div>
          {/* Brand Crest Header */}
          <div
            style={{ borderColor: 'var(--sd-brand-panel-border)' }}
            className="border-b px-3 py-4"
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleNavSelect('overview')}
                className="flex items-center gap-3 text-left"
              >
                <div
                  style={{
                    backgroundColor: 'var(--sd-brand-panel-dark)',
                    borderColor: 'var(--sd-bronze)',
                  }}
                  className="flex h-11 w-11 shrink-0 items-center justify-center border font-display text-base font-bold tracking-widest"
                >
                  SD
                </div>
                <div className={`whitespace-nowrap transition-all duration-300 ${revealWhenExpanded}`}>
                  <div className="font-display text-base font-bold tracking-tight">
                    SD Consulting
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setRailPinned((p) => !p)}
                aria-label={railPinned ? 'Unpin sidebar' : 'Pin sidebar open'}
                title={railPinned ? 'Collapse on mouse leave' : 'Pin sidebar open'}
                style={{
                  borderColor: 'var(--sd-brand-panel-border)',
                  color: 'var(--sd-brand-panel-muted)',
                }}
                className={`hidden shrink-0 border p-1.5 transition-all duration-200 hover:bg-white/10 hover:text-white lg:inline-flex ${
                  railPinned
                    ? 'opacity-100'
                    : 'opacity-0 group-hover/rail:opacity-100 group-focus-within/rail:opacity-100'
                }`}
              >
                {railPinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation"
                style={{ borderColor: 'var(--sd-brand-panel-border)' }}
                className="border p-1 lg:hidden"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Main Navigation Links */}
          <nav aria-label="Main navigation" className="mt-3 space-y-1 px-2">
            {navItems.map((item, idx) => {
              const Icon = item.icon;
              const active = isNavActive(item.id);
              return (
                <div key={item.id}>
                  {idx === 4 && (
                    <div
                      style={{ borderColor: 'var(--sd-brand-panel-border)' }}
                      className="my-2.5 border-t"
                    />
                  )}
                  <button
                    type="button"
                    title={item.label}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => handleNavSelect(item.id)}
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--sd-brand-panel-dark)',
                            borderLeftColor: 'var(--sd-bronze-light)',
                            boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.1)',
                          }
                        : undefined
                    }
                    className={`group flex w-full items-center border-l-4 py-2.5 text-left transition-all duration-150 ${
                      active
                        ? 'font-semibold'
                        : 'border-transparent opacity-85 hover:border-white/40 hover:bg-white/10 hover:opacity-100'
                    }`}
                  >
                    <div className="flex w-[50px] shrink-0 flex-col items-center justify-center gap-0.5">
                      <Icon
                        className="h-[18px] w-[18px] transition-transform duration-150 group-hover:scale-110"
                        aria-hidden="true"
                      />
                      <span
                        style={{ color: 'var(--sd-brand-panel-muted)' }}
                        className="font-mono text-[9px] font-bold"
                      >
                        {item.code}
                      </span>
                    </div>

                    <div
                      className={`flex flex-1 items-center justify-between pr-3.5 whitespace-nowrap transition-all duration-300 ${revealWhenExpanded}`}
                    >
                      <span className="text-sm font-medium">{item.label}</span>
                      {active && (
                        <span className="h-1.5 w-1.5 bg-sd-bronze-light" aria-hidden="true" />
                      )}
                    </div>
                  </button>
                </div>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Controls Footer: Appearance Mode + Brand Theme + Storage */}
        <div
          style={{ borderColor: 'var(--sd-brand-panel-border)' }}
          className="space-y-2.5 border-t p-2.5"
        >
          {/* Color Theme Swatches (Forest Green / Navy Blue / Maroon) */}
          <div
            style={{
              backgroundColor: 'var(--sd-brand-panel-dark)',
              borderColor: 'var(--sd-brand-panel-border)',
            }}
            className="border p-2"
          >
            <div className="flex items-center gap-2.5">
              <div className="flex w-[32px] shrink-0 items-center justify-center">
                <Palette className="h-4 w-4 text-sd-bronze-light" aria-hidden="true" />
              </div>
              <div
                className={`flex-1 whitespace-nowrap text-[11px] font-semibold transition-opacity duration-200 ${
                  railPinned
                    ? 'opacity-100'
                    : 'lg:opacity-0 lg:group-hover/rail:opacity-100 lg:group-focus-within/rail:opacity-100'
                }`}
              >
                Theme Color
              </div>
            </div>

            <div
              className={`mt-2 grid gap-1.5 ${
                railPinned
                  ? 'grid-cols-3'
                  : 'grid-cols-3 lg:grid-cols-1 lg:group-hover/rail:grid-cols-3 lg:group-focus-within/rail:grid-cols-3'
              }`}
            >
              {BRAND_THEMES.map((t) => {
                const selected = brandTheme === t.id;
                const dotColor = resolvedScheme === 'dark' ? t.darkSwatch : t.swatch;
                return (
                  <button
                    key={t.id}
                    type="button"
                    title={t.label}
                    aria-pressed={selected}
                    aria-label={`${t.label} theme`}
                    onClick={() => setBrandTheme(t.id)}
                    className={`flex items-center justify-center gap-1.5 border px-1.5 py-1.5 text-[10px] font-semibold transition-all ${
                      selected
                        ? 'border-white/75 bg-white/15 text-white'
                        : 'border-white/15 bg-black/15 text-white/75 hover:border-white/40 hover:text-white'
                    }`}
                  >
                    <span
                      className="flex h-3.5 w-3.5 shrink-0 items-center justify-center border border-white/60"
                      style={{ backgroundColor: dotColor }}
                    >
                      {selected && <Check className="h-2.5 w-2.5 text-white drop-shadow" />}
                    </span>
                    <span
                      className={`truncate ${
                        railPinned
                          ? 'inline'
                          : 'lg:hidden lg:group-hover/rail:inline lg:group-focus-within/rail:inline'
                      }`}
                    >
                      {t.id === 'green' ? 'Green' : t.id === 'navy' ? 'Navy' : 'Maroon'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Light / Dark Mode Switch */}
          <button
            type="button"
            onClick={toggleScheme}
            aria-label={`Switch to ${resolvedScheme === 'dark' ? 'Light' : 'Dark'} mode`}
            title={`Current: ${resolvedScheme === 'dark' ? 'Dark' : 'Light'} mode (click to switch)`}
            style={{
              backgroundColor: 'var(--sd-brand-panel-dark)',
              borderColor: 'var(--sd-brand-panel-border)',
            }}
            className="flex w-full items-center justify-between border px-2.5 py-2 text-xs font-semibold transition-colors hover:bg-white/10"
          >
            <span className="flex items-center gap-2.5 overflow-hidden">
              <span className="flex w-[28px] shrink-0 items-center justify-center">
                {resolvedScheme === 'dark' ? (
                  <Moon className="h-4 w-4 text-sd-bronze-light" aria-hidden="true" />
                ) : (
                  <Sun className="h-4 w-4 text-sd-bronze-light" aria-hidden="true" />
                )}
              </span>
              <span
                className={`whitespace-nowrap transition-opacity duration-200 ${
                  railPinned
                    ? 'opacity-100'
                    : 'lg:opacity-0 lg:group-hover/rail:opacity-100 lg:group-focus-within/rail:opacity-100'
                }`}
              >
                {resolvedScheme === 'dark' ? 'Dark Mode' : 'Light Mode'}
              </span>
            </span>
            <span
              className={`shrink-0 border border-white/30 px-1.5 py-0.5 text-[9px] uppercase tracking-wider ${
                railPinned
                  ? 'inline-block'
                  : 'lg:hidden lg:group-hover/rail:inline-block lg:group-focus-within/rail:inline-block'
              }`}
            >
              {resolvedScheme === 'dark' ? 'ON' : 'OFF'}
            </span>
          </button>

          {/* Storage Connection Pill */}
          <div
            title={activeMode === 'supabase' ? 'Supabase Live' : 'Saved on PC Disk'}
            style={{
              backgroundColor: 'var(--sd-brand-panel-dark)',
              borderColor: 'var(--sd-brand-panel-border)',
            }}
            className="flex items-center justify-between border px-2.5 py-2 text-[11px]"
          >
            <span className="flex items-center gap-2.5 overflow-hidden">
              <span className="flex w-[28px] shrink-0 items-center justify-center">
                {activeMode === 'supabase' ? (
                  <Database className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <HardDrive className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
              </span>
              <span
                className={`whitespace-nowrap font-medium transition-opacity duration-200 ${
                  railPinned
                    ? 'opacity-100'
                    : 'lg:opacity-0 lg:group-hover/rail:opacity-100 lg:group-focus-within/rail:opacity-100'
                }`}
              >
                {activeMode === 'supabase' ? 'Supabase Live' : 'Saved on PC Disk'}
              </span>
            </span>
            <span className="h-2 w-2 shrink-0 bg-emerald-400" />
          </div>

          {activeMode === 'local-preview' && (
            <div
              className={`grid gap-1.5 ${
                railPinned
                  ? 'grid-cols-2'
                  : 'grid-cols-2 lg:grid-cols-1 lg:group-hover/rail:grid-cols-2 lg:group-focus-within/rail:grid-cols-2'
              }`}
            >
              <button
                type="button"
                title="Export Backup JSON"
                onClick={handleExportBackup}
                style={{
                  backgroundColor: 'var(--sd-brand-panel-dark)',
                  borderColor: 'var(--sd-brand-panel-border)',
                }}
                className="flex items-center justify-center gap-1.5 border px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider transition-colors hover:bg-white/10"
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span
                  className={`whitespace-nowrap ${
                    railPinned
                      ? 'inline'
                      : 'lg:hidden lg:group-hover/rail:inline lg:group-focus-within/rail:inline'
                  }`}
                >
                  Backup
                </span>
              </button>
              <button
                type="button"
                title="Restore Backup JSON"
                onClick={() => importInputRef.current?.click()}
                style={{
                  backgroundColor: 'var(--sd-brand-panel-dark)',
                  borderColor: 'var(--sd-brand-panel-border)',
                }}
                className="flex items-center justify-center gap-1.5 border px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider transition-colors hover:bg-white/10"
              >
                <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span
                  className={`whitespace-nowrap ${
                    railPinned
                      ? 'inline'
                      : 'lg:hidden lg:group-hover/rail:inline lg:group-focus-within/rail:inline'
                  }`}
                >
                  Restore
                </span>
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

          {activeMode === 'local-preview' && (
            <button
              type="button"
              title="Connect Supabase (Optional)"
              onClick={() => setShowSupabaseSetup(true)}
              className="flex w-full items-center justify-center gap-2 border border-white/30 px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wider transition-colors hover:bg-white/10"
            >
              <Database className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span
                className={`whitespace-nowrap ${
                  railPinned
                    ? 'inline'
                    : 'lg:hidden lg:group-hover/rail:inline lg:group-focus-within/rail:inline'
                }`}
              >
                Connect Supabase
              </span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="sd-editorial-grid flex min-w-0 flex-1 flex-col">
        {/* Top Mobile Bar */}
        <header
          style={{ backgroundColor: 'var(--sd-header-bg)' }}
          className="no-print sticky top-0 z-20 flex items-center justify-between border-b border-sd-border px-4 py-3 backdrop-blur-md lg:hidden"
        >
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="border border-sd-forest bg-sd-surface p-2 text-sd-forest"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-display text-sm font-bold uppercase tracking-widest text-sd-forest">
            SD Consulting
          </span>
          <button
            type="button"
            onClick={toggleScheme}
            aria-label={`Switch to ${resolvedScheme === 'dark' ? 'Light' : 'Dark'} mode`}
            className="border border-sd-border bg-sd-surface p-2 text-sd-forest"
          >
            {resolvedScheme === 'dark' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </header>

        {/* Sticky Desktop Telemetry Bar + Scroll Progress Ribbon */}
        <div
          style={{ backgroundColor: 'var(--sd-header-bg)' }}
          className={`no-print sticky top-0 z-20 hidden border-b border-sd-border backdrop-blur-md transition-all duration-300 lg:block ${
            scrolledHeader ? 'shadow-[0_6px_20px_rgba(0,0,0,0.1)]' : ''
          }`}
        >
          <div className="h-[3px] w-full bg-sd-ivory">
            <div className="sd-scroll-progress-bar h-full w-full bg-sd-forest" />
          </div>

          <div
            className={`flex items-center justify-between px-6 transition-all duration-300 ${
              scrolledHeader ? 'py-2' : 'py-2.5'
            }`}
          >
            <div className="flex items-center gap-6 text-[11px]">
              <div className="flex items-center gap-2">
                <span className="font-semibold uppercase tracking-widest text-sd-muted">
                  Clients
                </span>
                <span className="tabular-nums font-bold text-sd-forest">
                  {portfolio.customers.length}
                </span>
              </div>
              <span className="text-sd-border">|</span>
              <div className="flex items-center gap-2">
                <span className="font-semibold uppercase tracking-widest text-sd-muted">
                  Properties
                </span>
                <span className="tabular-nums font-bold text-sd-forest">
                  {portfolio.properties.length}
                </span>
              </div>
              <span className="text-sd-border">|</span>
              <div className="flex items-center gap-2">
                <span className="font-semibold uppercase tracking-widest text-sd-muted">
                  Monthly Rent Roll
                </span>
                <span className="tabular-nums font-bold text-sd-forest">
                  {formatINR(totalMonthlyRentRoll)}
                </span>
              </div>
              <span className="text-sd-border">|</span>
              <div className="flex items-center gap-2">
                <span className="font-semibold uppercase tracking-widest text-sd-muted">
                  PDFs Archived
                </span>
                <span className="tabular-nums font-bold text-sd-forest">
                  {portfolio.generatedReports.length}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-sd-forest">
              <span className="inline-block h-1.5 w-1.5 bg-sd-bronze" aria-hidden="true" />
              SD Consulting
            </div>
          </div>
        </div>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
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
      </div>

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default App;

import {useCallback, useEffect, useRef, useState} from 'react';
import {
  BarChart3,
  FileCode2,
  FlaskConical,
  Link2,
  Menu,
  Network,
  Plus,
  X,
} from 'lucide-react';
import {AnalyticsView} from './components/AnalyticsView.tsx';
import {ArchitectureView} from './components/ArchitectureView.tsx';
import {CloudFormationView} from './components/CloudFormationView.tsx';
import {OverviewView} from './components/OverviewView.tsx';
import {SandboxView} from './components/SandboxView.tsx';
import {
  createLink,
  deleteLink,
  fetchLinks,
  inspectRedirect,
  runCleanup,
  simulateClicks,
} from './lib/api.ts';
import type {CleanupResult, DashboardSummary, LinkMeta} from './types.ts';

type NavId = 'overview' | 'analytics' | 'sandbox' | 'architecture' | 'cloudformation';

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error' | 'info';
}

const NAV_ITEMS: Array<{id: NavId; label: string; icon: typeof Link2}> = [
  {id: 'overview', label: 'Overview', icon: Link2},
  {id: 'analytics', label: 'Analytics', icon: BarChart3},
  {id: 'sandbox', label: 'Test Sandbox', icon: FlaskConical},
  {id: 'architecture', label: 'Architecture', icon: Network},
  {id: 'cloudformation', label: 'CloudFormation', icon: FileCode2},
];

const VIEW_LABELS: Record<NavId, string> = {
  overview: 'Overview',
  analytics: 'Click Analytics',
  sandbox: 'Test Sandbox',
  architecture: 'Architecture',
  cloudformation: 'AWS CloudFormation',
};

const EMPTY_SUMMARY: DashboardSummary = {
  totalLinks: 0,
  activeLinks: 0,
  expiredLinks: 0,
  totalClicks: 0,
  alertsTriggered: 0,
  todayClicks: 0,
};

export default function App() {
  const [activeNav, setActiveNav] = useState<NavId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [links, setLinks] = useState<LinkMeta[]>([]);
  const [summary, setSummary] = useState<DashboardSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [toast, setToast] = useState<ToastState | null>(null);

  const urlInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const originUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const notify = useCallback((message: string, tone: ToastState['tone'] = 'info') => {
    const id = Date.now();
    setToast({id, message, tone});
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3400);
  }, []);

  const loadLinks = useCallback(async () => {
    try {
      const data = await fetchLinks();
      setLinks(data.links);
      setSummary(data.summary);
      setRefreshToken((n) => n + 1);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load links.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadLinks();
  }, [loadLinks]);

  async function handleCreateLink(payload: {
    destination: string;
    alias?: string;
    expiresAt?: string;
    alertThreshold?: number | null;
  }): Promise<LinkMeta> {
    const res = await createLink(payload);
    setLinks((prev) => [res.link, ...prev]);
    setSummary(res.summary);
    setSelectedCode(res.link.code);
    setRefreshToken((n) => n + 1);
    return res.link;
  }

  async function handleDeleteLink(code: string) {
    try {
      const res = await deleteLink(code);
      setLinks((prev) => prev.filter((l) => l.code !== code));
      setSummary(res.summary);
      setRefreshToken((n) => n + 1);
      notify(`Deleted /r/${code} (${res.removedItems} DynamoDB items).`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to delete link.', 'error');
    }
  }

  async function handleInspectRedirect(code: string) {
    try {
      const res = await inspectRedirect(code);
      await loadLinks();
      if (res.statusCode === 302) {
        notify(
          res.alertTriggered
            ? `302 → ${res.totalClicks} total clicks. SNS alert published!`
            : `302 redirect verified (${res.totalClicks} total clicks).`,
          'success',
        );
      } else {
        notify(`404: ${res.reason ?? 'Link unavailable.'}`, 'info');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Redirect test failed.', 'error');
    }
  }

  async function handleSimulateClicks(code: string, count: number, dayOffset = 0) {
    try {
      const res = await simulateClicks(code, count, dayOffset);
      setSummary(res.summary);
      await loadLinks();
      notify(
        res.alertTriggered
          ? `Added +${count} clicks to /r/${code}. SNS threshold alert triggered!`
          : `Added +${count} atomic click${count === 1 ? '' : 's'} to /r/${code}.`,
        'success',
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Simulation failed.', 'error');
    }
  }

  async function handleRunCleanup(): Promise<CleanupResult> {
    const res = await runCleanup();
    setLinks(res.links);
    setSummary(res.summary);
    setRefreshToken((n) => n + 1);
    notify(res.message, 'info');
    return res;
  }

  function handleNavigate(id: NavId) {
    setActiveNav(id);
    setMobileMenuOpen(false);
  }

  function handleNewShortLinkClick() {
    setActiveNav('overview');
    setMobileMenuOpen(false);
    window.setTimeout(() => urlInputRef.current?.focus(), 60);
  }

  function handleOpenAnalytics(code: string) {
    setSelectedCode(code);
    setActiveNav('analytics');
  }

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200">
        <button
          type="button"
          onClick={() => handleNavigate('overview')}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap cursor-pointer"
        >
          LinkPulse
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1" aria-label="Primary navigation">
        {NAV_ITEMS.map(({id, label, icon: Icon}) => {
          const isActive = activeNav === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleNavigate(id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-amber-50 text-amber-900'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-amber-700' : 'text-slate-400'}`} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      <div className="px-5 py-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
        <div className="font-medium text-slate-700">AWS Serverless Stack</div>
        <p className="leading-relaxed">
          Cognito is wired in the backend for architecture setup; direct UI access is enabled for testing.
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[85vw] bg-white h-full border-r border-slate-200 z-50">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">URL Shortener</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">{VIEW_LABELS[activeNav]}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleNewShortLinkClick}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-amber-700 hover:bg-amber-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New short link
          </button>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-8 max-w-6xl w-full mx-auto">
          {activeNav === 'overview' && (
            <OverviewView
              links={links}
              summary={summary}
              loading={loading}
              originUrl={originUrl}
              onCreate={handleCreateLink}
              onDelete={handleDeleteLink}
              onInspect={handleInspectRedirect}
              onOpenAnalytics={handleOpenAnalytics}
              onNotify={notify}
              urlInputRef={urlInputRef}
            />
          )}

          {activeNav === 'analytics' && (
            <AnalyticsView
              links={links}
              selectedCode={selectedCode}
              onSelectCode={setSelectedCode}
              onSimulateClicks={handleSimulateClicks}
              refreshToken={refreshToken}
            />
          )}

          {activeNav === 'sandbox' && (
            <SandboxView
              links={links}
              onRefreshLinks={loadLinks}
              onSimulateClicks={handleSimulateClicks}
              onRunCleanup={handleRunCleanup}
              refreshToken={refreshToken}
              onNotify={notify}
            />
          )}

          {activeNav === 'architecture' && <ArchitectureView />}

          {activeNav === 'cloudformation' && <CloudFormationView onNotify={notify} />}
        </main>
      </div>

      {/* Transient Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-lg border text-xs font-medium shadow-md flex items-center gap-3 ${
            toast.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : toast.tone === 'success'
              ? 'bg-slate-900 border-slate-800 text-white'
              : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

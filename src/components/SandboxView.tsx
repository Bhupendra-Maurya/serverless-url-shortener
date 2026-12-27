import React, {useEffect, useState} from 'react';
import {
  Bell,
  Clock,
  Play,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
  Zap,
} from 'lucide-react';
import {createLink, fetchEvents, inspectRedirect} from '../lib/api.ts';
import type {
  CleanupResult,
  EventsResponse,
  LinkMeta,
  RedirectInspectResult,
} from '../types.ts';

interface SandboxViewProps {
  links: LinkMeta[];
  onRefreshLinks: () => Promise<void>;
  onSimulateClicks: (code: string, count: number) => Promise<void>;
  onRunCleanup: () => Promise<CleanupResult>;
  refreshToken: number;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export const SandboxView: React.FC<SandboxViewProps> = ({
  links,
  onRefreshLinks,
  onSimulateClicks,
  onRunCleanup,
  refreshToken,
  onNotify,
}) => {
  const [inspectCode, setInspectCode] = useState(links[0]?.code ?? 'aws-cfn');
  const [inspectResult, setInspectResult] = useState<RedirectInspectResult | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);

  const [validationUrl, setValidationUrl] = useState('javascript:alert(1)');
  const [validationResult, setValidationResult] = useState<{
    testedUrl: string;
    allowed: boolean;
    status: number;
    message: string;
  } | null>(null);
  const [validationLoading, setValidationLoading] = useState(false);

  const [burstCode, setBurstCode] = useState(links[0]?.code ?? 'aws-cfn');
  const [burstCount, setBurstCount] = useState(5);
  const [burstLoading, setBurstLoading] = useState(false);

  const [cleanupLoading, setCleanupLoading] = useState(false);
  const [cleanupResult, setCleanupResult] = useState<CleanupResult | null>(null);

  const [events, setEvents] = useState<EventsResponse>({alerts: [], logs: []});
  const [logFilter, setLogFilter] = useState<'all' | 'management' | 'redirect' | 'cleanup'>('all');

  useEffect(() => {
    if (links.length > 0 && !links.some((l) => l.code === burstCode)) {
      setBurstCode(links[0].code);
    }
  }, [links, burstCode]);

  useEffect(() => {
    fetchEvents()
      .then(setEvents)
      .catch(() => {});
  }, [refreshToken]);

  async function refreshEvents() {
    const data = await fetchEvents();
    setEvents(data);
  }

  async function runRedirectTest(code: string) {
    setInspectCode(code);
    setInspectLoading(true);
    try {
      const result = await inspectRedirect(code);
      setInspectResult(result);
      await onRefreshLinks();
      await refreshEvents();
    } finally {
      setInspectLoading(false);
    }
  }

  async function runValidationTest(candidate: string) {
    setValidationUrl(candidate);
    setValidationLoading(true);
    try {
      const created = await createLink({destination: candidate});
      setValidationResult({
        testedUrl: candidate,
        allowed: true,
        status: 201,
        message: `Accepted and stored as /r/${created.link.code}.`,
      });
      await onRefreshLinks();
      await refreshEvents();
      onNotify(`Validation test passed: created /r/${created.link.code}.`, 'info');
    } catch (err) {
      setValidationResult({
        testedUrl: candidate,
        allowed: false,
        status: 400,
        message: err instanceof Error ? err.message : 'Rejected by server validation.',
      });
      await refreshEvents();
    } finally {
      setValidationLoading(false);
    }
  }

  async function handleBurstSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!burstCode) return;
    setBurstLoading(true);
    try {
      await onSimulateClicks(burstCode, burstCount);
      await refreshEvents();
    } finally {
      setBurstLoading(false);
    }
  }

  async function handleCleanupClick() {
    setCleanupLoading(true);
    try {
      const res = await onRunCleanup();
      setCleanupResult(res);
      await refreshEvents();
    } finally {
      setCleanupLoading(false);
    }
  }

  const visibleLogs = events.logs.filter((entry) =>
    logFilter === 'all' ? true : entry.fn === logFilter,
  );

  const expiredLink = links.find((l) => l.isExpired);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Redirect Lambda Inspector */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Test Redirect Lambda</h2>
              <p className="text-xs text-slate-500 mt-1">
                Inspect the 302 redirect response, expiry check, atomic count increment, and SNS alert trigger inline.
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 shrink-0">GET /r/:code</span>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={inspectCode}
              onChange={(e) => setInspectCode(e.target.value)}
              placeholder="short-code"
              className="flex-1 min-w-0 h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600"
            />
            <button
              type="button"
              disabled={inspectLoading || !inspectCode.trim()}
              onClick={() => runRedirectTest(inspectCode.trim())}
              className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-medium text-white bg-amber-700 hover:bg-amber-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {inspectLoading ? 'Testing…' : 'Send request'}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {links.filter((l) => !l.isExpired).slice(0, 2).map((link) => (
              <button
                key={link.code}
                type="button"
                onClick={() => runRedirectTest(link.code)}
                className="px-2.5 py-1.5 text-xs font-mono text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
              >
                Active: {link.code}
              </button>
            ))}
            {expiredLink && (
              <button
                type="button"
                onClick={() => runRedirectTest(expiredLink.code)}
                className="px-2.5 py-1.5 text-xs font-mono text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md transition-colors cursor-pointer"
              >
                Expired: {expiredLink.code}
              </button>
            )}
            <button
              type="button"
              onClick={() => runRedirectTest('missing-code-404')}
              className="px-2.5 py-1.5 text-xs font-mono text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
            >
              Unknown: 404
            </button>
          </div>

          {inspectResult && (
            <div className="bg-slate-950 text-slate-100 rounded-lg p-4 font-mono text-xs space-y-2 overflow-x-auto">
              <div className="flex items-center justify-between gap-2">
                <span className={inspectResult.statusCode === 302 ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'}>
                  HTTP {inspectResult.statusCode} {inspectResult.statusCode === 302 ? 'Found' : 'Not Found'}
                </span>
                <span className="text-slate-400 tabular-nums">{inspectResult.durationMs} ms</span>
              </div>
              {inspectResult.location && (
                <div className="text-slate-300 break-all">
                  Location: {inspectResult.location}
                </div>
              )}
              {inspectResult.reason && (
                <div className="text-slate-300">{inspectResult.reason}</div>
              )}
              <div className="text-slate-400">
                Cache-Control: {inspectResult.headers['Cache-Control']}
              </div>
              {typeof inspectResult.totalClicks === 'number' && (
                <div className="pt-2 border-t border-slate-800 text-amber-300 tabular-nums">
                  TotalClicks: {inspectResult.totalClicks} · Today: {inspectResult.todayClicks}
                  {inspectResult.alertTriggered ? ' · SNS threshold alert published!' : ''}
                </div>
              )}
            </div>
          )}
        </section>

        {/* 2. URL Scheme Validation Tester */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Test URL validation</h2>
              <p className="text-xs text-slate-500 mt-1">
                Verify the Management Lambda rejects unsafe schemes and allows only HTTP and HTTPS destinations.
              </p>
            </div>
            <ShieldCheck className="w-5 h-5 text-slate-400 shrink-0" />
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={validationUrl}
              onChange={(e) => setValidationUrl(e.target.value)}
              placeholder="javascript:alert(1)"
              className="flex-1 min-w-0 h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600"
            />
            <button
              type="button"
              disabled={validationLoading}
              onClick={() => runValidationTest(validationUrl)}
              className="h-10 px-4 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {validationLoading ? 'Checking…' : 'Test URL'}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => runValidationTest('javascript:alert(1)')}
              className="px-2.5 py-1.5 text-xs font-mono text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md cursor-pointer"
            >
              javascript:alert(1)
            </button>
            <button
              type="button"
              onClick={() => runValidationTest('data:text/html,<h1>test</h1>')}
              className="px-2.5 py-1.5 text-xs font-mono text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md cursor-pointer"
            >
              data:text/html,...
            </button>
            <button
              type="button"
              onClick={() => runValidationTest('https://aws.amazon.com/cloudfront/')}
              className="px-2.5 py-1.5 text-xs font-mono text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md cursor-pointer"
            >
              Valid HTTPS URL
            </button>
          </div>

          {validationResult && (
            <div
              className={`rounded-lg p-3.5 border text-xs ${
                validationResult.allowed
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-slate-50 border-slate-200 text-slate-800'
              }`}
            >
              <div className="font-mono font-semibold mb-1">
                HTTP {validationResult.status} · {validationResult.allowed ? 'Allowed' : 'Blocked as expected'}
              </div>
              <div>{validationResult.message}</div>
            </div>
          )}
        </section>

        {/* 3. Concurrent Click Burst Simulator */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Simulate click burst</h2>
              <p className="text-xs text-slate-500 mt-1">
                Fire multiple atomic increments at once to verify zero lost clicks and trigger SNS threshold alerts.
              </p>
            </div>
            <Zap className="w-5 h-5 text-amber-600 shrink-0" />
          </div>

          <form onSubmit={handleBurstSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={burstCode}
              onChange={(e) => setBurstCode(e.target.value)}
              className="sm:col-span-2 h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600"
            >
              {links.map((link) => (
                <option key={link.code} value={link.code}>
                  /r/{link.code} ({link.totalClicks}{link.alertThreshold ? ` / ${link.alertThreshold}` : ''} clicks)
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              max={25}
              value={burstCount}
              onChange={(e) => setBurstCount(Number(e.target.value))}
              className="h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600"
            />
            <button
              type="submit"
              disabled={burstLoading || links.length === 0}
              className="sm:col-span-3 h-10 px-4 text-xs font-medium text-white bg-amber-700 hover:bg-amber-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              {burstLoading ? 'Sending atomic updates…' : `Simulate +${burstCount} clicks`}
            </button>
          </form>
        </section>

        {/* 4. EventBridge Scheduler Daily Cleanup */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Run EventBridge cleanup</h2>
              <p className="text-xs text-slate-500 mt-1">
                Manually invoke the daily Cleanup Lambda to delete expired links and their associated DAY# statistic items.
              </p>
            </div>
            <Clock className="w-5 h-5 text-slate-400 shrink-0" />
          </div>

          <div className="flex items-center justify-between gap-4 pt-1">
            <div className="text-xs text-slate-600 tabular-nums">
              Schedule: <span className="font-mono text-slate-800">cron(0 2 * * ? *)</span> UTC
              <div className="mt-0.5">
                {links.filter((l) => l.isExpired).length} expired link(s) ready to remove.
              </div>
            </div>
            <button
              type="button"
              disabled={cleanupLoading}
              onClick={handleCleanupClick}
              className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {cleanupLoading ? 'Running…' : 'Run cleanup now'}
            </button>
          </div>

          {cleanupResult && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs space-y-1">
              <div className="font-medium text-slate-900">{cleanupResult.message}</div>
              <div className="text-slate-500 font-mono tabular-nums">
                Scanned: {cleanupResult.scannedLinks} · Links removed: {cleanupResult.deletedLinks} · Stat items removed: {cleanupResult.deletedStatRecords}
              </div>
              {cleanupResult.deletedCodes.length > 0 && (
                <div className="text-slate-600 font-mono">
                  Codes: {cleanupResult.deletedCodes.join(', ')}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* SNS Alerts History */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-amber-700" />
            <h3 className="text-sm font-semibold text-slate-900">Amazon SNS alert feed</h3>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">{events.alerts.length} published</span>
        </div>
        {events.alerts.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No threshold alerts have fired yet. Simulate clicks past a link&apos;s threshold to trigger one.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {events.alerts.map((alert) => (
              <div key={alert.id} className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-medium text-slate-900">{alert.message}</div>
                  <div className="font-mono text-slate-500 mt-0.5 break-all">{alert.destination}</div>
                </div>
                <div className="text-slate-500 font-mono whitespace-nowrap tabular-nums">
                  {new Date(alert.timestamp).toLocaleTimeString()} · Email topic
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* CloudWatch Structured Logs */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-slate-500" />
            <h3 className="text-sm font-semibold text-slate-900">CloudWatch structured logs</h3>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['all', 'management', 'redirect', 'cleanup'] as const).map((fn) => (
                <button
                  key={fn}
                  type="button"
                  onClick={() => setLogFilter(fn)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize cursor-pointer ${
                    logFilter === fn ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {fn}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={refreshEvents}
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
              title="Refresh logs"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="bg-slate-950 text-slate-200 font-mono text-xs divide-y divide-slate-800/80 max-h-80 overflow-y-auto">
          {visibleLogs.map((log) => (
            <div key={log.id} className="px-5 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2">
              <span className="text-slate-500 whitespace-nowrap tabular-nums">
                {new Date(log.timestamp).toISOString().slice(11, 23)}
              </span>
              <span className={`w-12 shrink-0 ${log.level === 'WARN' ? 'text-amber-400' : log.level === 'ERROR' ? 'text-red-400' : 'text-emerald-400'}`}>
                {log.level}
              </span>
              <span className="text-sky-300 w-24 shrink-0">{log.fn}</span>
              <span className="flex-1 text-slate-200 break-words">{log.message}</span>
              <span className="text-slate-500 whitespace-nowrap tabular-nums">{log.durationMs}ms</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

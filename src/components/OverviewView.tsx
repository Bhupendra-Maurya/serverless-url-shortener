import React, {useMemo, useState} from 'react';
import {
  BarChart3,
  Check,
  Copy,
  ExternalLink,
  Link2,
  Play,
  Search,
  Trash2,
} from 'lucide-react';
import type {DashboardSummary, LinkMeta} from '../types.ts';

interface OverviewViewProps {
  links: LinkMeta[];
  summary: DashboardSummary;
  loading: boolean;
  originUrl: string;
  onCreate: (payload: {
    destination: string;
    alias?: string;
    expiresAt?: string;
    alertThreshold?: number | null;
  }) => Promise<LinkMeta>;
  onDelete: (code: string) => Promise<void>;
  onInspect: (code: string) => Promise<void>;
  onOpenAnalytics: (code: string) => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
  urlInputRef: React.RefObject<HTMLInputElement | null>;
}

function formatDate(iso: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'});
}

function shortenDisplayUrl(url: string, max = 48): string {
  if (url.length <= max) return url;
  return `${url.slice(0, max - 1)}…`;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  links,
  summary,
  loading,
  originUrl,
  onCreate,
  onDelete,
  onInspect,
  onOpenAnalytics,
  onNotify,
  urlInputRef,
}) => {
  const [destination, setDestination] = useState('');
  const [alias, setAlias] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [alertThreshold, setAlertThreshold] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastCreated, setLastCreated] = useState<LinkMeta | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'expired'>('all');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [deletingCode, setDeletingCode] = useState<string | null>(null);

  const filteredLinks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return links.filter((link) => {
      if (statusFilter === 'active' && link.isExpired) return false;
      if (statusFilter === 'expired' && !link.isExpired) return false;
      if (!q) return true;
      return (
        link.code.toLowerCase().includes(q) ||
        link.destination.toLowerCase().includes(q)
      );
    });
  }, [links, searchQuery, statusFilter]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const trimmed = destination.trim();
    if (!trimmed) {
      setFormError('Enter a destination URL starting with http:// or https://.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await onCreate({
        destination: trimmed,
        alias: alias.trim() || undefined,
        expiresAt: expiresAt ? new Date(`${expiresAt}T23:59:59.000Z`).toISOString() : undefined,
        alertThreshold: alertThreshold.trim() ? Number(alertThreshold) : null,
      });
      setLastCreated(created);
      setDestination('');
      setAlias('');
      setExpiresAt('');
      setAlertThreshold('');
      onNotify(`Short link /r/${created.code} created.`, 'success');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create short link.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopy(code: string) {
    const fullUrl = `${originUrl}/r/${code}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedCode(code);
      onNotify('Short URL copied to clipboard.', 'success');
      window.setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 1800);
    } catch {
      onNotify(`Copy manually: ${fullUrl}`, 'info');
    }
  }

  async function handleDelete(code: string) {
    setDeletingCode(code);
    try {
      await onDelete(code);
      if (lastCreated?.code === code) setLastCreated(null);
    } finally {
      setDeletingCode(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* Primary Create Short Link Panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              Shorten a URL
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Create an HTTP/HTTPS redirect with optional custom alias, expiry date, and SNS click alert threshold.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 whitespace-nowrap">
            POST /api/links
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="destination-url" className="block text-xs font-medium text-slate-700 mb-1.5">
              Destination URL
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                ref={urlInputRef}
                id="destination-url"
                type="text"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="https://docs.aws.amazon.com/lambda/latest/dg/welcome.html"
                className="flex-1 min-w-0 h-11 px-3.5 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600 transition-colors"
              />
              <button
                type="submit"
                disabled={submitting}
                className="h-11 px-6 text-sm font-medium text-white bg-amber-700 hover:bg-amber-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-amber-700"
              >
                {submitting ? 'Creating…' : 'Create short link'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="custom-alias" className="block text-xs font-medium text-slate-700 mb-1.5">
                Custom alias (optional)
              </label>
              <input
                id="custom-alias"
                type="text"
                value={alias}
                onChange={(e) => setAlias(e.target.value)}
                placeholder="e.g. launch-2026"
                className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600"
              />
            </div>
            <div>
              <label htmlFor="expiry-date" className="block text-xs font-medium text-slate-700 mb-1.5">
                Expiry date (optional)
              </label>
              <input
                id="expiry-date"
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600"
              />
            </div>
            <div>
              <label htmlFor="alert-threshold" className="block text-xs font-medium text-slate-700 mb-1.5">
                Click alert threshold (optional)
              </label>
              <input
                id="alert-threshold"
                type="number"
                min={1}
                step={1}
                value={alertThreshold}
                onChange={(e) => setAlertThreshold(e.target.value)}
                placeholder="e.g. 50"
                className="w-full h-10 px-3 text-sm tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600"
              />
            </div>
          </div>

          {formError && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5" role="alert">
              {formError}
            </p>
          )}
        </form>

        {lastCreated && (
          <div className="mt-5 pt-5 border-t border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-xs text-slate-500 mb-1">Latest short link created</div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-sm font-semibold text-slate-900">
                  {originUrl}/r/{lastCreated.code}
                </span>
                <span className="text-slate-300" aria-hidden="true">→</span>
                <span className="text-xs text-slate-600 font-mono truncate max-w-md">
                  {lastCreated.destination}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => handleCopy(lastCreated.code)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {copiedCode === lastCreated.code ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCode === lastCreated.code ? 'Copied' : 'Copy URL'}
              </button>
              <button
                type="button"
                onClick={() => onInspect(lastCreated.code)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                Test redirect (+1)
              </button>
              <button
                type="button"
                onClick={() => onOpenAnalytics(lastCreated.code)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                View stats
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Full-width 4-Column Metric Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Link metrics">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Active links</div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">{summary.activeLinks}</div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {summary.expiredLinks} expired pending cleanup
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total clicks</div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">{summary.totalClicks}</div>
          <div className="mt-1 text-xs text-slate-500">Atomic DynamoDB counters</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Clicks today</div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">{summary.todayClicks}</div>
          <div className="mt-1 text-xs text-slate-500">DAY# UTC partition bucket</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">SNS alerts sent</div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">{summary.alertsTriggered}</div>
          <div className="mt-1 text-xs text-slate-500">Threshold email notifications</div>
        </div>
      </section>

      {/* Short Links Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Your links</h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {filteredLinks.length} of {links.length} records · DynamoDB OwnerIndex query
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search code or URL"
                className="h-9 pl-9 pr-3 w-full sm:w-56 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="group" aria-label="Filter links">
              {(['all', 'active', 'expired'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors capitalize cursor-pointer whitespace-nowrap ${
                    statusFilter === tab
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 px-6 whitespace-nowrap">Short link</th>
                <th className="py-3 px-4">Destination</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Clicks</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Alert</th>
                <th className="py-3 px-4 whitespace-nowrap">Expires</th>
                <th className="py-3 px-6 whitespace-nowrap text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading && (
                <>
                  {[1, 2, 3].map((row) => (
                    <tr key={row} className="animate-pulse">
                      <td className="py-4 px-6"><div className="h-4 w-24 bg-slate-200 rounded" /></td>
                      <td className="py-4 px-4"><div className="h-4 w-64 bg-slate-200 rounded" /></td>
                      <td className="py-4 px-4"><div className="h-4 w-10 bg-slate-200 rounded ml-auto" /></td>
                      <td className="py-4 px-4"><div className="h-4 w-12 bg-slate-200 rounded ml-auto" /></td>
                      <td className="py-4 px-4"><div className="h-4 w-20 bg-slate-200 rounded" /></td>
                      <td className="py-4 px-6"><div className="h-4 w-28 bg-slate-200 rounded ml-auto" /></td>
                    </tr>
                  ))}
                </>
              )}

              {!loading && filteredLinks.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-14 px-6 text-center">
                    <Link2 className="w-8 h-8 text-slate-300 mx-auto mb-3" />
                    <div className="text-sm font-medium text-slate-900">No matching short links</div>
                    <p className="text-xs text-slate-500 mt-1">
                      {links.length === 0
                        ? 'Enter a destination URL above to create your first short link.'
                        : 'Try clearing your search or switching the status filter.'}
                    </p>
                  </td>
                </tr>
              )}

              {!loading &&
                filteredLinks.map((link) => (
                  <tr key={link.code} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-6 whitespace-nowrap">
                      <div className="font-mono text-sm font-medium text-slate-900">
                        /r/{link.code}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {link.isExpired ? 'Expired' : 'Active'} · {formatDate(link.createdAt)}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 max-w-xs">
                      <span className="font-mono text-xs text-slate-700 block truncate" title={link.destination}>
                        {shortenDisplayUrl(link.destination, 56)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900 font-medium whitespace-nowrap">
                      {link.totalClicks}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {link.alertThreshold === null ? (
                        <span className="text-xs text-slate-400">Off</span>
                      ) : (
                        <span className={`text-xs font-mono tabular-nums ${link.alertSent ? 'text-amber-700 font-medium' : 'text-slate-600'}`}>
                          {link.alertThreshold}{link.alertSent ? ' · Sent' : ''}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-xs text-slate-600 tabular-nums">
                      {link.isExpired ? (
                        <span className="text-red-700 font-medium">{formatDate(link.expiresAt)}</span>
                      ) : (
                        formatDate(link.expiresAt)
                      )}
                    </td>
                    <td className="py-3.5 px-6 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleCopy(link.code)}
                          title="Copy short URL"
                          className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                        >
                          {copiedCode === link.code ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => onInspect(link.code)}
                          title="Test redirect (+1 click)"
                          className="p-2 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded-md transition-colors cursor-pointer"
                        >
                          <Play className="w-4 h-4" />
                        </button>
                        <a
                          href={`/r/${encodeURIComponent(link.code)}`}
                          target="_blank"
                          rel="noreferrer"
                          title="Open real HTTP 302 redirect"
                          className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                        <button
                          type="button"
                          onClick={() => onOpenAnalytics(link.code)}
                          title="View daily analytics"
                          className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                        >
                          <BarChart3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(link.code)}
                          disabled={deletingCode === link.code}
                          title="Delete link and statistics"
                          className="p-2 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors disabled:opacity-40 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

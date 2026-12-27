import React, {useEffect, useState} from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {Bell, Database, MousePointerClick, Zap} from 'lucide-react';
import {fetchLinkStats} from '../lib/api.ts';
import type {LinkMeta, LinkStatsResponse} from '../types.ts';

interface AnalyticsViewProps {
  links: LinkMeta[];
  selectedCode: string | null;
  onSelectCode: (code: string) => void;
  onSimulateClicks: (code: string, count: number, dayOffset?: number) => Promise<void>;
  refreshToken: number;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  links,
  selectedCode,
  onSelectCode,
  onSimulateClicks,
  refreshToken,
}) => {
  const [stats, setStats] = useState<LinkStatsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [simulating, setSimulating] = useState(false);

  const activeCode = selectedCode && links.some((l) => l.code === selectedCode)
    ? selectedCode
    : links[0]?.code ?? null;

  useEffect(() => {
    if (!activeCode) {
      setStats(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchLinkStats(activeCode)
      .then((res) => {
        if (!cancelled) setStats(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load stats.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeCode, refreshToken]);

  async function handleBurst(count: number, dayOffset = 0) {
    if (!activeCode) return;
    setSimulating(true);
    try {
      await onSimulateClicks(activeCode, count, dayOffset);
      const updated = await fetchLinkStats(activeCode);
      setStats(updated);
    } finally {
      setSimulating(false);
    }
  }

  if (links.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
        <MousePointerClick className="w-8 h-8 text-slate-300 mx-auto mb-3" />
        <h2 className="text-base font-semibold text-slate-900">No links to analyze yet</h2>
        <p className="text-sm text-slate-500 mt-1">
          Create a short link in the Overview tab to inspect daily click charts and DynamoDB records.
        </p>
      </div>
    );
  }

  const thresholdPct =
    stats?.link.alertThreshold && stats.link.alertThreshold > 0
      ? Math.min(100, Math.round((stats.link.totalClicks / stats.link.alertThreshold) * 100))
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-5">
        <div className="min-w-0">
          <label htmlFor="analytics-link-select" className="block text-xs font-medium text-slate-500 mb-1">
            Inspect short link
          </label>
          <select
            id="analytics-link-select"
            value={activeCode ?? ''}
            onChange={(e) => onSelectCode(e.target.value)}
            className="h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600 max-w-full"
          >
            {links.map((link) => (
              <option key={link.code} value={link.code}>
                /r/{link.code} ({link.totalClicks} clicks{link.isExpired ? ' · expired' : ''})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <button
            type="button"
            disabled={simulating || stats?.link.isExpired}
            onClick={() => handleBurst(1, 0)}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <MousePointerClick className="w-3.5 h-3.5" />
            +1 click today
          </button>
          <button
            type="button"
            disabled={simulating || stats?.link.isExpired}
            onClick={() => handleBurst(5, 0)}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white bg-amber-700 hover:bg-amber-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Zap className="w-3.5 h-3.5" />
            Simulate +5 burst
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl p-4">
          {error}
        </div>
      )}

      {loading && !stats && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 animate-pulse space-y-4">
          <div className="h-5 w-48 bg-slate-200 rounded" />
          <div className="h-64 bg-slate-100 rounded-lg" />
        </div>
      )}

      {stats && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-start justify-between gap-4 mb-5">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Daily click counts</h2>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono">
                    GET /api/links/{stats.link.code}/stats · DAY#YYYY-MM-DD partitions
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs text-slate-500">Total clicks</div>
                  <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                    {stats.link.totalClicks}
                  </div>
                </div>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.daily} margin={{top: 8, right: 12, left: -12, bottom: 0}}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(val: string) => val.slice(5)}
                      tick={{fontSize: 12, fill: '#64748B', fontFamily: 'JetBrains Mono'}}
                      axisLine={{stroke: '#E2E8F0'}}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{fontSize: 12, fill: '#64748B', fontFamily: 'JetBrains Mono'}}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{fill: 'rgba(217, 119, 6, 0.08)'}}
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        border: 'none',
                        borderRadius: '8px',
                        color: '#F8FAFC',
                        fontSize: '12px',
                        fontFamily: 'JetBrains Mono',
                      }}
                    />
                    <Bar dataKey="clicks" name="Clicks" fill="#B45309" radius={[4, 4, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div>
                  <div className="text-xs font-medium text-slate-500">Destination</div>
                  <div className="mt-1 font-mono text-xs text-slate-800 break-all leading-relaxed">
                    {stats.link.destination}
                  </div>
                </div>
                <div className="pt-4 border-t border-slate-100 grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <div className="text-slate-500">Status</div>
                    <div className={`mt-1 font-medium ${stats.link.isExpired ? 'text-red-700' : 'text-emerald-700'}`}>
                      {stats.link.isExpired ? 'Expired' : 'Active'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Expires</div>
                    <div className="mt-1 font-medium text-slate-900 tabular-nums">
                      {stats.link.expiresAt ? new Date(stats.link.expiresAt).toLocaleDateString() : 'Never'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-700 mb-2">
                  <Bell className="w-3.5 h-3.5 text-amber-700" />
                  SNS alert threshold
                </div>
                {stats.link.alertThreshold === null ? (
                  <p className="text-xs text-slate-500">
                    No alert threshold configured for this link.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-slate-700">
                        {stats.link.totalClicks} / {stats.link.alertThreshold} clicks
                      </span>
                      <span className={stats.link.alertSent ? 'text-amber-700 font-semibold' : 'text-slate-500'}>
                        {stats.link.alertSent ? 'Alert sent' : `${thresholdPct}%`}
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-amber-700 transition-all duration-200"
                        style={{width: `${thresholdPct ?? 0}%`}}
                      />
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      {stats.link.alertSent
                        ? 'AlertSent flag is set in DynamoDB so only one email is published.'
                        : 'Redirect Lambda publishes one message to Amazon SNS when this threshold is reached.'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Single-table DynamoDB record preview */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-slate-500" />
                <h3 className="text-sm font-semibold text-slate-900">DynamoDB single-table records</h3>
              </div>
              <span className="text-xs font-mono text-slate-500">PK = LINK#{stats.link.code}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2.5 px-6 whitespace-nowrap">Partition key (PK)</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Sort key (SK)</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Type</th>
                    <th className="py-2.5 px-6">Attributes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {stats.dynamoRecords.map((rec) => (
                    <tr key={`${rec.PK}-${rec.SK}`} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-6 text-slate-900 whitespace-nowrap">{rec.PK}</td>
                      <td className="py-2.5 px-4 text-amber-800 whitespace-nowrap">{rec.SK}</td>
                      <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">{rec.EntityType}</td>
                      <td className="py-2.5 px-6 text-slate-600">
                        {rec.EntityType === 'LINK_META'
                          ? `TotalClicks=${rec.TotalClicks}, AlertThreshold=${rec.AlertThreshold ?? 'null'}, AlertSent=${rec.AlertSent}, ExpiresAt=${rec.ExpiresAt ?? 'null'}`
                          : `Date=${rec.Date}, ClickCount=${rec.ClickCount}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
};

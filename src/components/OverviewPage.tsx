import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileWarning,
  ShieldAlert,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Claim, UserRole } from '../types';
import { formatDateTime, formatINR, getStatusTextClass } from '../utils/format';

interface OverviewPageProps {
  claims: Claim[];
  activeRole: UserRole;
  onSelectClaim: (claimId: string, initialTab?: string) => void;
  onFilterClaims: (statusFilter: string) => void;
  onOpenCreateClaim: () => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  claims,
  activeRole,
  onSelectClaim,
  onFilterClaims,
  onOpenCreateClaim,
}) => {
  const stats = useMemo(() => {
    const total = claims.length;
    const underReview = claims.filter(
      (c) => c.currentStatusLabel === 'Under Review' || c.currentStatusLabel === 'Ready for Review'
    ).length;
    const awaitingDocs = claims.filter((c) => c.currentStatusLabel === 'Awaiting Documents').length;
    const approved = claims.filter((c) => c.currentStatusLabel === 'Approved').length;
    const humanIntervention = claims.filter(
      (c) =>
        c.preFlight.humanInterventionItems.length > 0 ||
        c.currentStatusLabel === 'Manual Investigation' ||
        c.billingAnomalies.some((a) => a.severity === 'High' || a.severity === 'Critical')
    ).length;

    // Derive elapsed hours between first and last recorded events (simulated or live)
    const durationsHrs = claims
      .map((c) => {
        if (c.events.length < 2) return null;
        const first = new Date(c.events[0].timestamp).getTime();
        const last = new Date(c.events[c.events.length - 1].timestamp).getTime();
        if (Number.isNaN(first) || Number.isNaN(last)) return null;
        return Math.max(0.1, (last - first) / (1000 * 60 * 60));
      })
      .filter((v): v is number => v !== null);

    const avgHours =
      durationsHrs.length > 0
        ? Math.round((durationsHrs.reduce((a, b) => a + b, 0) / durationsHrs.length) * 10) / 10
        : 0;

    return { total, underReview, awaitingDocs, approved, humanIntervention, avgHours };
  }, [claims]);

  const statusChartData = useMemo(() => {
    const counts: Record<string, number> = {
      'Ready for Review': 0,
      'Under Review': 0,
      'Awaiting Documents': 0,
      'Manual Investigation': 0,
      Approved: 0,
      Rejected: 0,
    };
    for (const c of claims) {
      counts[c.currentStatusLabel] = (counts[c.currentStatusLabel] ?? 0) + 1;
    }
    const colors: Record<string, string> = {
      'Ready for Review': '#0D9488',
      'Under Review': '#2563EB',
      'Awaiting Documents': '#D97706',
      'Manual Investigation': '#DC2626',
      Approved: '#16A34A',
      Rejected: '#64748B',
    };
    return Object.entries(counts)
      .filter(([, count]) => count > 0)
      .map(([name, count]) => ({ name, count, color: colors[name] || '#334155' }));
  }, [claims]);

  const timelineChartData = useMemo(() => {
    const byDay = new Map<string, { day: string; claims: number; amountLakhs: number }>();
    for (const c of claims) {
      const day = c.submittedAt.slice(0, 10);
      const prev = byDay.get(day) ?? { day, claims: 0, amountLakhs: 0 };
      prev.claims += 1;
      prev.amountLakhs = Number((prev.amountLakhs + c.financials.declaredTotalBill / 100000).toFixed(2));
      byDay.set(day, prev);
    }
    return Array.from(byDay.values()).sort((a, b) => a.day.localeCompare(b.day));
  }, [claims]);

  const missingDocStats = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of claims) {
      for (const doc of c.preFlight.documentsMissing) {
        map.set(doc, (map.get(doc) ?? 0) + 1);
      }
    }
    return Array.from(map.entries()).map(([doc, count]) => ({ doc, count }));
  }, [claims]);

  const anomalyStats = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of claims) {
      for (const a of c.billingAnomalies) {
        map.set(a.category, (map.get(a.category) ?? 0) + 1);
      }
    }
    return Array.from(map.entries()).map(([category, count]) => ({ category, count }));
  }, [claims]);

  const immediateActionClaims = useMemo(() => {
    return [...claims].sort((a, b) => {
      const weight = (c: Claim) =>
        c.priority === 'Critical' ? 3 : c.priority === 'High' ? 2 : 1;
      return weight(b) - weight(a);
    });
  }, [claims]);

  const recentEvents = useMemo(() => {
    return claims
      .flatMap((c) => c.events.map((ev) => ({ ...ev, patientName: c.patientName })))
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 6);
  }, [claims]);

  const kpis = [
    {
      label: 'Total Claims',
      value: String(stats.total),
      sub: 'Active synthetic & user claims',
      filter: 'ALL',
      tone: 'text-slate-900',
    },
    {
      label: 'Under / Ready for Review',
      value: String(stats.underReview),
      sub: 'Queued for adjudication',
      filter: 'Ready for Review',
      tone: 'text-blue-700',
    },
    {
      label: 'Awaiting Documents',
      value: String(stats.awaitingDocs),
      sub: 'Pending hospital upload',
      filter: 'Awaiting Documents',
      tone: 'text-amber-700',
    },
    {
      label: 'Claims Approved',
      value: String(stats.approved),
      sub: 'Authorized by reviewer',
      filter: 'Approved',
      tone: 'text-teal-700',
    },
    {
      label: 'Human Intervention Needed',
      value: String(stats.humanIntervention),
      sub: 'Anomalies or missing items',
      filter: 'Manual Investigation',
      tone: 'text-red-700',
    },
    {
      label: 'Avg Recorded Elapsed Time',
      value: `${stats.avgHours} hrs`,
      sub: 'From recorded/simulated events',
      filter: 'ALL',
      tone: 'text-slate-900',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900">
            Claims Operations Overview
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Intelligent Claims. Faster Decisions. Complete Transparency. · Active view: {activeRole}
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={() => onFilterClaims('ALL')}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            View All Claims
          </button>
          {activeRole === 'Hospital Administrator' && (
            <button
              onClick={onOpenCreateClaim}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F253E] rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              + New Cashless Claim
            </button>
          )}
        </div>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpis.map((kpi) => (
          <button
            key={kpi.label}
            onClick={() => onFilterClaims(kpi.filter)}
            className="bg-white border border-slate-200 rounded-xl p-4 text-left hover:border-blue-400 transition-colors group"
          >
            <div className="text-xs font-medium text-slate-500 truncate">{kpi.label}</div>
            <div className={`text-2xl font-display font-bold mt-2 tabular-nums ${kpi.tone}`}>
              {kpi.value}
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
              <span className="truncate">{kpi.sub}</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-blue-600 shrink-0" />
            </div>
          </button>
        ))}
      </div>

      {/* Charts & Breakdown Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Status Distribution Chart */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-display font-semibold text-slate-900">
                Claims Status Distribution
              </h2>
              <p className="text-xs text-slate-500">Current workflow queue across all claims</p>
            </div>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusChartData} margin={{ top: 8, right: 12, left: -16, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={44}>
                  {statusChartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Claims Submitted Over Time */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
          <div className="mb-4">
            <h2 className="text-sm font-display font-semibold text-slate-900">
              Claims Volume Over Time
            </h2>
            <p className="text-xs text-slate-500">Submitted count & total billed (₹ Lakhs)</p>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timelineChartData} margin={{ top: 8, right: 8, left: -16, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="day"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="amountLakhs" name="Billed (₹ Lakhs)" fill="#1E3A5F" radius={[6, 6, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Missing Docs & Anomaly Stats */}
        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900">
              Missing Document Alerts
            </h2>
            <p className="text-xs text-slate-500 mb-3">Open submission gaps</p>
            {missingDocStats.length === 0 ? (
              <div className="text-xs text-teal-700 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>All claim packets complete</span>
              </div>
            ) : (
              <div className="space-y-2">
                {missingDocStats.map((m) => (
                  <div
                    key={m.doc}
                    className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 last:border-0"
                  >
                    <span className="text-slate-700 truncate">{m.doc}</span>
                    <span className="font-mono font-semibold text-amber-700 shrink-0">
                      {m.count}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100">
            <h2 className="text-sm font-display font-semibold text-slate-900">
              Billing Anomaly Breakdown
            </h2>
            <p className="text-xs text-slate-500 mb-2">Automated audit flags</p>
            {anomalyStats.length === 0 ? (
              <div className="text-xs text-slate-500">No active anomalies</div>
            ) : (
              <div className="space-y-1.5">
                {anomalyStats.map((a) => (
                  <div
                    key={a.category}
                    className="flex items-center justify-between text-xs py-1 border-b border-slate-100 last:border-0"
                  >
                    <span className="text-slate-700 truncate">{a.category}</span>
                    <span className="font-mono font-semibold text-red-700 shrink-0">
                      {a.count}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Claims Requiring Immediate Action Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-display font-semibold text-slate-900">
              Claims Requiring Immediate Action
            </h2>
            <p className="text-xs text-slate-500">
              Click any row to inspect Pre-Flight Readiness, Policy Citations, and Billing Audit
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {immediateActionClaims.length} active records
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4 whitespace-nowrap">Claim ID</th>
                <th className="py-3 px-4 whitespace-nowrap">Patient</th>
                <th className="py-3 px-4 whitespace-nowrap">Hospital</th>
                <th className="py-3 px-4 whitespace-nowrap">Procedure</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Claim Amount</th>
                <th className="py-3 px-4 whitespace-nowrap">Current Status</th>
                <th className="py-3 px-4 whitespace-nowrap">Current Owner</th>
                <th className="py-3 px-4 whitespace-nowrap">Pending Action</th>
                <th className="py-3 px-4 whitespace-nowrap">Risk Indicators</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {immediateActionClaims.map((claim) => {
                const riskSummary =
                  claim.billingAnomalies.length > 0
                    ? `${claim.billingAnomalies.length} audit flag(s)`
                    : claim.preFlight.documentsMissing.length > 0
                      ? `${claim.preFlight.documentsMissing.length} doc missing`
                      : 'Clear · Ready';

                const isCritical =
                  claim.billingAnomalies.some((a) => a.severity === 'Critical') ||
                  claim.priority === 'Critical';
                const isWarn =
                  !isCritical &&
                  (claim.preFlight.documentsMissing.length > 0 ||
                    claim.billingAnomalies.length > 0);

                return (
                  <tr
                    key={claim.id}
                    onClick={() => onSelectClaim(claim.id, 'preflight')}
                    className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                  >
                    <td className="py-3.5 px-4 font-mono font-semibold text-blue-700 whitespace-nowrap">
                      {claim.id}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {claim.patientName}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 max-w-[180px] truncate">
                      {claim.hospitalName}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 whitespace-nowrap">
                      {claim.procedure}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatINR(claim.financials.declaredTotalBill)}
                    </td>
                    <td className={`py-3.5 px-4 font-medium whitespace-nowrap ${getStatusTextClass(claim.currentStatusLabel)}`}>
                      {claim.currentStatusLabel}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">
                      {claim.currentOwner}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 max-w-[240px] truncate" title={claim.pendingAction}>
                      {claim.pendingAction}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 font-medium ${
                          isCritical
                            ? 'text-red-700'
                            : isWarn
                              ? 'text-amber-700'
                              : 'text-teal-700'
                        }`}
                      >
                        {isCritical ? (
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                        ) : isWarn ? (
                          <FileWarning className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        )}
                        {riskSummary}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Priority Claims & Recent Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-display font-semibold text-slate-900">
              Priority Claims Requiring Attention
            </h2>
            <span className="text-xs text-slate-400">Sorted by urgency</span>
          </div>
          <div className="divide-y divide-slate-100">
            {immediateActionClaims.slice(0, 4).map((c) => (
              <button
                key={c.id}
                onClick={() => onSelectClaim(c.id, 'preflight')}
                className="w-full py-3 flex items-start justify-between gap-4 text-left hover:bg-slate-50 px-2 rounded-lg transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-blue-700">{c.id}</span>
                    <span className="text-slate-300">·</span>
                    <span className="font-semibold text-slate-900">{c.patientName}</span>
                    <span className="text-slate-300">·</span>
                    <span className="text-slate-500">{c.procedure}</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1 line-clamp-1">{c.reasonForDelay}</p>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-mono font-semibold text-slate-900 tabular-nums">
                    Readiness {c.preFlight.readinessScore}/100
                  </div>
                  <div className={`text-[11px] font-medium mt-0.5 ${getStatusTextClass(c.currentStatusLabel)}`}>
                    {c.currentStatusLabel}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-display font-semibold text-slate-900">
              Recent Claim Activities
            </h2>
            <span className="text-xs text-slate-400">Event-driven audit stream</span>
          </div>
          <div className="divide-y divide-slate-100">
            {recentEvents.map((ev) => (
              <button
                key={ev.id}
                onClick={() => onSelectClaim(ev.claimId, 'journey')}
                className="w-full py-3 flex items-start justify-between gap-3 text-left hover:bg-slate-50 px-2 rounded-lg transition-colors"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Clock className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs text-slate-900 font-medium">
                      <span className="font-mono text-blue-700">{ev.claimId}</span>
                      <span className="text-slate-300 mx-1.5">·</span>
                      <span>{ev.stage}</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5 line-clamp-1">{ev.summary}</p>
                  </div>
                </div>
                <div className="text-[11px] font-mono text-slate-400 shrink-0 text-right">
                  <div>{formatDateTime(ev.timestamp)}</div>
                  {ev.isSimulatedDemoTimestamp && (
                    <div className="text-[10px] text-slate-400">Demo timestamp</div>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Synthetic Demo Notice */}
      <div className="text-xs text-slate-500 flex items-center gap-2 pt-1">
        <AlertTriangle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        <span>
          Pre-seeded claims (Ananya Sharma, Rahul Mehta, Priya Nair) and policy sub-limits are entirely synthetic demonstration records.
        </span>
      </div>
    </div>
  );
};

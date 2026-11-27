import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RotateCcw } from 'lucide-react';
import type {
  AuditLogEntry,
  Claim,
  ClinicalGuidelineLOS,
  ReferenceProcedurePrice,
  UserAccount,
  UserRole,
} from '../types';
import { formatDateTime, formatINR } from '../utils/format';

interface AnalyticsPageProps {
  claims: Claim[];
}

export const AnalyticsPage: React.FC<AnalyticsPageProps> = ({ claims }) => {
  const liabilityData = useMemo(
    () =>
      claims.map((c) => ({
        name: c.id,
        insurer: c.settlementEstimate.estimatedInsurerPayment,
        patient: c.settlementEstimate.estimatedPatientPayment,
      })),
    [claims]
  );

  const readinessData = useMemo(
    () =>
      claims.map((c) => ({
        name: `${c.id} (${c.patientName.split(' ')[0]})`,
        score: c.preFlight.readinessScore,
      })),
    [claims]
  );

  const totalBilled = claims.reduce((a, c) => a + c.financials.declaredTotalBill, 0);
  const totalInsurerEst = claims.reduce(
    (a, c) => a + c.settlementEstimate.estimatedInsurerPayment,
    0
  );
  const totalAnomalies = claims.reduce((a, c) => a + c.billingAnomalies.length, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900">
          Claims & Audit Analytics
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Portfolio liability distribution, submission readiness, and anomaly density across active claims
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Total Billed Claim Value</div>
          <div className="text-2xl font-display font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatINR(totalBilled)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Estimated Insurer Liability</div>
          <div className="text-2xl font-display font-bold font-mono tabular-nums text-teal-700 mt-1">
            {formatINR(totalInsurerEst)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Total Audit Flags Detected</div>
          <div className="text-2xl font-display font-bold font-mono tabular-nums text-red-700 mt-1">
            {totalAnomalies}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-display font-semibold text-slate-900 mb-1">
            Estimated Insurer vs. Patient Liability (₹)
          </h2>
          <p className="text-xs text-slate-500 mb-4">Deterministic settlement estimator output per claim</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={liabilityData} margin={{ top: 8, right: 12, left: 8, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="insurer" name="Est. Insurer Payment" stackId="a" fill="#0D9488" />
                <Bar dataKey="patient" name="Est. Patient Liability" stackId="a" fill="#D97706" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-display font-semibold text-slate-900 mb-1">
            Pre-Flight Submission Completeness Score
          </h2>
          <p className="text-xs text-slate-500 mb-4">Transparent completeness criteria (0–100)</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={readinessData} margin={{ top: 8, right: 12, left: -12, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} />
                <Tooltip />
                <Bar dataKey="score" name="Completeness Score" radius={[6, 6, 0, 0]} maxBarSize={48}>
                  {readinessData.map((entry) => (
                    <Cell
                      key={entry.name}
                      fill={entry.score >= 85 ? '#0D9488' : entry.score >= 65 ? '#D97706' : '#DC2626'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};

interface SettingsPageProps {
  users: UserAccount[];
  activeRole: UserRole;
  onSwitchAccount: () => void;
  referencePrices: ReferenceProcedurePrice[];
  clinicalGuidelines: ClinicalGuidelineLOS[];
  auditLogs: AuditLogEntry[];
  geminiConfigured: boolean;
  onResetDemo: () => Promise<void>;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  users,
  activeRole,
  onSwitchAccount,
  referencePrices,
  clinicalGuidelines,
  auditLogs,
  geminiConfigured,
  onResetDemo,
}) => {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900">
            Platform Settings, Reference Tables & Audit Trail
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Authenticated role accounts, synthetic reference benchmarks, and immutable system action log
          </p>
        </div>
        {activeRole !== 'Patient' && (
          <button
            onClick={onResetDemo}
            className="px-4 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-800 rounded-lg hover:bg-slate-50 flex items-center gap-2 self-start"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Synthetic Demo Data
          </button>
        )}
      </div>

      {/* Environment & Role Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-display font-semibold text-slate-900">
            Server AI & Persistence Configuration
          </h2>
          <div className="text-xs space-y-2 pt-1">
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-500">Gemini Server Integration</span>
              <span className="font-mono font-semibold text-slate-900">
                {geminiConfigured ? 'Active (Server-Side)' : 'Fallback Mode (No Key)'}
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-500">Persistence Store</span>
              <span className="font-mono text-slate-800">JSON-Backed Server DB</span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-slate-500">Decision Architecture</span>
              <span className="text-slate-800">Deterministic Rules + Human Sign-Off</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-display font-semibold text-slate-900">
              Registered Role Accounts
            </h2>
            <button
              onClick={onSwitchAccount}
              className="text-xs font-medium text-blue-700 hover:underline"
            >
              Switch Role / Sign Out →
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {users.map((u) => {
              const active = u.role === activeRole;
              return (
                <div
                  key={u.id}
                  className={`p-3 rounded-lg border text-left text-xs ${
                    active
                      ? 'border-blue-600 bg-blue-50/50'
                      : 'border-slate-200 bg-slate-50/40'
                  }`}
                >
                  <div className="font-semibold text-slate-900">{u.name}</div>
                  <div className="text-blue-700 font-medium mt-0.5">{u.role}</div>
                  <div className="text-[11px] text-slate-500 mt-1 truncate">{u.email}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Synthetic Reference Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-display font-semibold text-slate-900">
              Synthetic Reference Price Table (Billing Audit)
            </h2>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">Procedure</th>
                <th className="py-2.5 px-4 text-right">Typical Range</th>
                <th className="py-2.5 px-4 text-right">Room Max/Day</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {referencePrices.map((rp) => (
                <tr key={rp.procedure}>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{rp.procedure}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatINR(rp.typicalTotalMin)} – {formatINR(rp.typicalTotalMax)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatINR(rp.typicalRoomRateMax)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-display font-semibold text-slate-900">
              Synthetic Clinical Length-of-Stay Guidelines
            </h2>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">Procedure</th>
                <th className="py-2.5 px-4">Reference Stay</th>
                <th className="py-2.5 px-4">Clinical Markers</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {clinicalGuidelines.map((cg) => (
                <tr key={cg.procedure}>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{cg.procedure}</td>
                  <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                    {cg.minDays}–{cg.maxDays} days
                  </td>
                  <td className="py-2.5 px-4 text-slate-600">{cg.clinicalConditions[0]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit Trail */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-display font-semibold text-slate-900">
            System Audit Trail ({auditLogs.length} entries)
          </h2>
        </div>
        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">Timestamp</th>
                <th className="py-2.5 px-4">Actor & Role</th>
                <th className="py-2.5 px-4">Action</th>
                <th className="py-2.5 px-4">Target</th>
                <th className="py-2.5 px-4">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                    {formatDateTime(log.timestamp)}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <span className="font-medium text-slate-900">{log.actor}</span>
                    <span className="text-slate-400 ml-1">({log.role})</span>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[11px] text-blue-700 whitespace-nowrap">
                    {log.action}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-800 whitespace-nowrap">
                    {log.targetId}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

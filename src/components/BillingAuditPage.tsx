import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Info,
  ShieldAlert,
} from 'lucide-react';
import type { Claim, ReferenceProcedurePrice } from '../types';
import { formatINR, getStatusTextClass } from '../utils/format';

interface BillingAuditPageProps {
  claims: Claim[];
  selectedClaimId: string;
  onSelectClaimId: (id: string) => void;
  referencePrices: ReferenceProcedurePrice[];
  onOpenReviewer: (claimId: string) => void;
}

export const BillingAuditPage: React.FC<BillingAuditPageProps> = ({
  claims,
  selectedClaimId,
  onSelectClaimId,
  referencePrices,
  onOpenReviewer,
}) => {
  const claim = claims.find((c) => c.id === selectedClaimId) ?? claims[0];
  if (!claim) return null;

  const invoiceDocs = claim.documents.filter((d) => d.category === 'Hospital Invoice');
  const lineItems = invoiceDocs.flatMap((d) =>
    (d.lineItems ?? []).map((li) => ({ ...li, docName: d.fileName }))
  );
  const lineSum = lineItems.reduce((acc, item) => acc + item.lineTotal, 0);
  const declaredTotal = claim.financials.declaredTotalBill;
  const arithmeticVariance = lineItems.length > 0 ? declaredTotal - lineSum : 0;

  const refMatch = referencePrices.find((rp) =>
    claim.procedure.toLowerCase().includes(rp.procedure.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900">
            Billing Audit & Anomaly Detection
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Deterministic duplicate detection, arithmetic verification, cross-document matching, and statistical benchmarking
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <select
            value={claim.id}
            onChange={(e) => onSelectClaimId(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg"
          >
            {claims.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id} · {c.patientName} ({c.billingAnomalies.length} flags)
              </option>
            ))}
          </select>
          <button
            onClick={() => onOpenReviewer(claim.id)}
            className="px-4 py-2 text-xs font-medium bg-[#0F253E] text-white rounded-lg hover:bg-slate-800 whitespace-nowrap"
          >
            Route to Reviewer Workspace
          </button>
        </div>
      </div>

      {/* Compliance Safeguard Notice */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-slate-700">
        <Info className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
        <span>
          <strong>Human-Review Policy:</strong> Detected billing anomalies are analytical audit indicators only and never constitute proof of fraud. All flagged claims are routed to an authorized human reviewer for formal verification.
        </span>
      </div>

      {/* Top Audit Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Declared Invoice Total</div>
          <div className="text-xl font-display font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {formatINR(declaredTotal)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">{claim.hospitalName}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Itemized Line Sum</div>
          <div className="text-xl font-display font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {lineItems.length > 0 ? formatINR(lineSum) : 'No line items'}
          </div>
          <div
            className={`text-[11px] font-medium mt-1 ${
              Math.abs(arithmeticVariance) > 5 ? 'text-red-700' : 'text-teal-700'
            }`}
          >
            {lineItems.length === 0
              ? 'Upload itemized invoice'
              : Math.abs(arithmeticVariance) > 5
                ? `Variance: ${formatINR(Math.abs(arithmeticVariance))}`
                : 'Reconciles exactly'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Detected Anomalies</div>
          <div
            className={`text-xl font-display font-bold mt-1 font-mono tabular-nums ${
              claim.billingAnomalies.length > 0 ? 'text-red-700' : 'text-teal-700'
            }`}
          >
            {claim.billingAnomalies.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Across 5 audit mechanisms
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Reference Procedure Range</div>
          <div className="text-base font-display font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {refMatch
              ? `${formatINR(refMatch.typicalTotalMin)} – ${formatINR(refMatch.typicalTotalMax)}`
              : 'Not in reference table'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Synthetic benchmark ({claim.procedure})</div>
        </div>
      </div>

      {/* Anomaly List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-base font-display font-semibold text-slate-900 flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-blue-700" />
            Audit Findings ({claim.billingAnomalies.length})
          </h2>
        </div>

        {claim.billingAnomalies.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <CheckCircle2 className="w-7 h-7 text-teal-600 mx-auto" />
            <div className="text-sm font-semibold text-slate-900">
              No Billing Anomalies Detected
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              All duplicate hash checks, line-item math, cross-document totals, policy limits, and reference benchmarks passed for {claim.id}.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Anomaly ID</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Severity</th>
                  <th className="py-3 px-4">Description & Evidence</th>
                  <th className="py-3 px-4">Affected Document</th>
                  <th className="py-3 px-4 text-right">Impact</th>
                  <th className="py-3 px-4">Recommended Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {claim.billingAnomalies.map((anom) => (
                  <tr key={anom.id} className="align-top hover:bg-slate-50/60">
                    <td className="py-3.5 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {anom.id}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {anom.category}
                    </td>
                    <td className={`py-3.5 px-4 font-semibold whitespace-nowrap ${getStatusTextClass(anom.severity)}`}>
                      <span className="inline-flex items-center gap-1">
                        {anom.severity === 'Critical' || anom.severity === 'High' ? (
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        )}
                        {anom.severity}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 max-w-sm space-y-1">
                      <div className="font-semibold text-slate-900">{anom.description}</div>
                      <div className="text-slate-600">{anom.evidence}</div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-slate-600">
                      {anom.affectedDocument}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {anom.financialImpact > 0 ? formatINR(anom.financialImpact) : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 max-w-xs">
                      {anom.recommendedAction}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Itemized Invoice Line Items */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900">
              Itemized Invoice Line-Item Verification
            </h2>
            <p className="text-xs text-slate-500">
              Arithmetic check: Quantity × Unit Price = Line Total; Sum of Lines vs Declared Total
            </p>
          </div>
          <div className="text-xs font-mono font-semibold tabular-nums">
            Sum: {formatINR(lineSum)} / Declared: {formatINR(declaredTotal)}
          </div>
        </div>
        {lineItems.length === 0 ? (
          <div className="p-6 text-xs text-slate-500 text-center">
            No itemized line entries available for this claim yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Description</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4 text-right">Qty</th>
                  <th className="py-2.5 px-4 text-right">Unit Price</th>
                  <th className="py-2.5 px-4 text-right">Line Total</th>
                  <th className="py-2.5 px-4">Source Document</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lineItems.map((li) => (
                  <tr key={li.id}>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{li.description}</td>
                    <td className="py-2.5 px-4 text-slate-600">{li.category}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{li.quantity}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatINR(li.unitPrice)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums">
                      {formatINR(li.lineTotal)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500">
                      {li.docName}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

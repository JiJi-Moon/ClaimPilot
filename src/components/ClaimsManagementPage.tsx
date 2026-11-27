import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  FileDown,
  FileSearch,
  GitBranch,
  Plus,
  ShieldCheck,
  Stethoscope,
  User,
  X,
} from 'lucide-react';
import type {
  Claim,
  DocumentCategory,
  Policy,
  ReferenceProcedurePrice,
  SettlementEstimate,
  UserRole,
} from '../types';
import { formatDate, formatINR, getStatusTextClass } from '../utils/format';
import { PreFlightPanel } from './PreFlightPanel';

export type ClaimDetailTab =
  | 'preflight'
  | 'documents'
  | 'policy'
  | 'billing'
  | 'settlement'
  | 'journey'
  | 'patient';

interface ClaimsManagementPageProps {
  claims: Claim[];
  policies: Policy[];
  referencePrices: ReferenceProcedurePrice[];
  selectedClaimId: string | null;
  detailTab: ClaimDetailTab;
  statusFilter: string;
  onStatusFilterChange: (filter: string) => void;
  onSelectClaim: (id: string | null, tab?: ClaimDetailTab) => void;
  onDetailTabChange: (tab: ClaimDetailTab) => void;
  onCreateClaim: (payload: Record<string, any>) => Promise<Claim>;
  onReRunPreFlight: (claimId: string) => Promise<void>;
  onCreateMissingRequest: (
    claimId: string,
    docs: DocumentCategory[],
    query: string
  ) => Promise<void>;
  onOpenModuleForClaim: (
    module: 'documents' | 'policy' | 'billing' | 'journey' | 'reviewer',
    claimId: string
  ) => void;
  onSimulateSettlement: (
    claimId: string,
    overrides: {
      nonPayableExpenses: number;
      roomRatePerDay: number;
      roomDays: number;
      coPaymentPercent: number;
      deductibleAmount: number;
    }
  ) => Promise<SettlementEstimate>;
  showCreateModal: boolean;
  onCloseCreateModal: () => void;
  onOpenCreateModal: () => void;
  onExportPdf: (claimId: string) => Promise<void>;
  activeRole: UserRole;
}

export const ClaimsManagementPage: React.FC<ClaimsManagementPageProps> = ({
  claims,
  policies,
  selectedClaimId,
  detailTab,
  statusFilter,
  onStatusFilterChange,
  onSelectClaim,
  onDetailTabChange,
  onCreateClaim,
  onReRunPreFlight,
  onCreateMissingRequest,
  onOpenModuleForClaim,
  onSimulateSettlement,
  showCreateModal,
  onCloseCreateModal,
  onOpenCreateModal,
  onExportPdf,
  activeRole,
}) => {
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [creating, setCreating] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [newForm, setNewForm] = useState({
    patientName: '',
    patientAge: '42',
    patientGender: 'Female',
    hospitalName: 'Sunrise Multispeciality Hospital',
    policyId: policies[0]?.id ?? '',
    diagnosis: '',
    procedure: '',
    admissionDate: '2026-11-25',
    dischargeDate: '2026-11-28',
    roomDays: '3',
    roomRatePerDay: '5500',
    surgeryCharges: '50000',
    declaredTotalBill: '92000',
  });

  const [simResult, setSimResult] = useState<SettlementEstimate | null>(null);

  const filteredClaims = useMemo(() => {
    return claims.filter((c) => {
      if (statusFilter !== 'ALL' && c.currentStatusLabel !== statusFilter) return false;
      if (priorityFilter !== 'ALL' && c.priority !== priorityFilter) return false;
      return true;
    });
  }, [claims, statusFilter, priorityFilter]);

  const selectedClaim = claims.find((c) => c.id === selectedClaimId) ?? null;

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    try {
      const created = await onCreateClaim({
        ...newForm,
        patientAge: Number(newForm.patientAge) || null,
        roomDays: Number(newForm.roomDays) || 3,
        roomRatePerDay: Number(newForm.roomRatePerDay) || 5000,
        surgeryCharges: Number(newForm.surgeryCharges) || 45000,
        declaredTotalBill: Number(newForm.declaredTotalBill) || 85000,
      });
      onCloseCreateModal();
      onSelectClaim(created.id, 'preflight');
    } catch (err: any) {
      setCreateError(err?.message || 'Failed to create claim.');
    } finally {
      setCreating(false);
    }
  };

  // Claim Detail View
  if (selectedClaim) {
    const policy = policies.find((p) => p.id === selectedClaim.policyId);
    const est = simResult ?? selectedClaim.settlementEstimate;

    return (
      <div className="space-y-6">
        {/* Back + Claim Header */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <button
                onClick={() => {
                  setSimResult(null);
                  onSelectClaim(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Claims Directory
              </button>
              <div className="flex items-center gap-2.5 flex-wrap pt-1">
                <h1 className="text-xl font-display font-bold text-slate-900">
                  {selectedClaim.id} — {selectedClaim.patientName}
                </h1>
                <span className="text-slate-300">·</span>
                <span className={`text-xs font-semibold ${getStatusTextClass(selectedClaim.currentStatusLabel)}`}>
                  {selectedClaim.currentStatusLabel}
                </span>
                <span className="text-slate-300">·</span>
                <span className="text-xs text-slate-500 font-mono">
                  {selectedClaim.dataOrigin}
                </span>
              </div>
              <p className="text-xs text-slate-600">
                {selectedClaim.hospitalName} · {selectedClaim.procedure} ({selectedClaim.diagnosis}) · Stay {formatDate(selectedClaim.admissionDate)} to {formatDate(selectedClaim.dischargeDate)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <div className="text-right mr-1">
                <div className="text-[11px] text-slate-500">Declared Total Bill</div>
                <div className="text-lg font-display font-bold font-mono tabular-nums text-slate-900">
                  {formatINR(selectedClaim.financials.declaredTotalBill)}
                </div>
              </div>
              <button
                onClick={async () => {
                  setExportingPdf(true);
                  setExportError(null);
                  try {
                    await onExportPdf(selectedClaim.id);
                  } catch (err: any) {
                    setExportError(err?.message || 'PDF export failed.');
                  } finally {
                    setExportingPdf(false);
                  }
                }}
                disabled={exportingPdf}
                className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-800 rounded-lg hover:bg-slate-50 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
              >
                <FileDown className="w-3.5 h-3.5 text-blue-700" />
                {exportingPdf ? 'Generating PDF...' : 'Export PDF Report'}
              </button>
              {activeRole === 'Insurance Reviewer' && (
                <button
                  onClick={() => onOpenModuleForClaim('reviewer', selectedClaim.id)}
                  className="px-4 py-2 text-xs font-medium bg-[#0F253E] text-white rounded-lg hover:bg-slate-800 whitespace-nowrap"
                >
                  Open in Reviewer Workspace
                </button>
              )}
            </div>
          </div>

          {exportError && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {exportError}
            </div>
          )}

          {/* Sub-Navigation Tabs */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['preflight', 'Pre-Flight Check', ClipboardCheck],
                ['documents', `Documents (${selectedClaim.documents.length})`, FileSearch],
                ['policy', 'Policy Coverage', ShieldCheck],
                ['billing', `Billing Audit (${selectedClaim.billingAnomalies.length})`, CheckCircle2],
                ['settlement', 'Settlement & Clinical LOS', Calculator],
                ['journey', `Claim Journey (${selectedClaim.events.length})`, GitBranch],
                ['patient', 'Patient Summary', User],
              ] as const
            ).map(([tabId, label, Icon]) => (
              <button
                key={tabId}
                onClick={() => onDetailTabChange(tabId)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  detailTab === tabId
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Active Tab Body */}
        {detailTab === 'preflight' && (
          <PreFlightPanel
            claim={selectedClaim}
            onReRunPreFlight={() => onReRunPreFlight(selectedClaim.id)}
            onCreateMissingRequest={(docs, query) =>
              onCreateMissingRequest(selectedClaim.id, docs, query)
            }
            onJumpToDocuments={() => onOpenModuleForClaim('documents', selectedClaim.id)}
            onJumpToReviewer={
              activeRole === 'Insurance Reviewer'
                ? () => onOpenModuleForClaim('reviewer', selectedClaim.id)
                : undefined
            }
          />
        )}

        {detailTab === 'documents' && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-display font-semibold text-slate-900">
                  Uploaded Documents & Extracted Fields
                </h2>
                <p className="text-xs text-slate-500">
                  Open Document Intelligence to upload additional PDFs/images or edit extracted fields.
                </p>
              </div>
              <button
                onClick={() => onOpenModuleForClaim('documents', selectedClaim.id)}
                className="px-3.5 py-2 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700"
              >
                Open Document Intelligence Workbench
              </button>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {selectedClaim.documents.map((doc) => (
                <div key={doc.id} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold text-slate-900">{doc.fileName}</div>
                    <div className="text-slate-500">
                      {doc.category} · {doc.pageCount} page(s) · {doc.extractionSource}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-teal-700">
                    {doc.processingStatus}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {detailTab === 'policy' && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-display font-semibold text-slate-900">
                  Policy Coverage Findings ({policy?.planName ?? selectedClaim.policyNumber})
                </h2>
                <p className="text-xs text-slate-500">
                  Deterministic evaluation against linked policy clauses.
                </p>
              </div>
              <button
                onClick={() => onOpenModuleForClaim('policy', selectedClaim.id)}
                className="px-3.5 py-2 text-xs font-medium bg-[#0F253E] text-white rounded-lg hover:bg-slate-800"
              >
                Open Policy Intelligence Explorer
              </button>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {selectedClaim.coverageFindings.map((f) => (
                <div key={f.id} className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">{f.ruleEvaluated}</div>
                    <div className="text-slate-600 mt-0.5">{f.explanation}</div>
                    <div className="font-mono text-[11px] text-slate-400 mt-0.5">
                      {f.sourceDocument}
                      {f.sourcePage ? ` · p.${f.sourcePage}` : ''} · {f.difference}
                    </div>
                  </div>
                  <span className={`font-semibold shrink-0 ${getStatusTextClass(f.status)}`}>
                    {f.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {detailTab === 'billing' && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-display font-semibold text-slate-900">
                  Billing Audit Findings ({selectedClaim.billingAnomalies.length})
                </h2>
                <p className="text-xs text-slate-500">
                  View itemized line reconciliation and reference price comparison in Billing Audit.
                </p>
              </div>
              <button
                onClick={() => onOpenModuleForClaim('billing', selectedClaim.id)}
                className="px-3.5 py-2 text-xs font-medium bg-[#0F253E] text-white rounded-lg hover:bg-slate-800"
              >
                Open Full Billing Audit
              </button>
            </div>
            {selectedClaim.billingAnomalies.length === 0 ? (
              <p className="text-xs text-teal-700">Zero billing anomalies detected.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {selectedClaim.billingAnomalies.map((a) => (
                  <div key={a.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">
                        {a.category} · {a.description}
                      </span>
                      <span className={`font-semibold ${getStatusTextClass(a.severity)}`}>
                        {a.severity}
                      </span>
                    </div>
                    <p className="text-slate-600">{a.evidence}</p>
                    <p className="text-slate-500">Recommended: {a.recommendedAction}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {detailTab === 'settlement' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-display font-semibold text-slate-900">
                  Deterministic Settlement Breakdown
                </h2>
                <button
                  onClick={async () => {
                    const updated = await onSimulateSettlement(selectedClaim.id, {
                      nonPayableExpenses: selectedClaim.financials.nonPayableExpenses,
                      roomRatePerDay: selectedClaim.financials.roomRatePerDay,
                      roomDays: selectedClaim.financials.roomDays,
                      coPaymentPercent: policy?.coPaymentPercent ?? 0,
                      deductibleAmount: policy?.deductibleAmount ?? 0,
                    });
                    setSimResult(updated);
                  }}
                  className="text-blue-700 hover:underline font-medium"
                >
                  Recalculate Formula
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-lg bg-teal-50/70 border border-teal-200">
                  <div className="text-teal-800">Estimated Insurer Payment</div>
                  <div className="text-lg font-display font-bold font-mono text-teal-800 tabular-nums mt-0.5">
                    {formatINR(est.estimatedInsurerPayment)}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200">
                  <div className="text-amber-800">Estimated Patient Payment</div>
                  <div className="text-lg font-display font-bold font-mono text-amber-800 tabular-nums mt-0.5">
                    {formatINR(est.estimatedPatientPayment)}
                  </div>
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1 font-mono text-[11px] text-slate-700">
                {est.formulaBreakdown.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
              <p className="text-[11px] text-slate-500">{est.disclaimer}</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
              <h2 className="text-sm font-display font-semibold text-slate-900 flex items-center gap-2">
                <Stethoscope className="w-4 h-4 text-blue-700" />
                Medical Necessity & Length-of-Stay Advisory
              </h2>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <span className="text-slate-500">Recorded Stay</span>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {selectedClaim.medicalNecessity.recordedLengthOfStayDays ?? '—'} days
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Reference Guideline Range</span>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {selectedClaim.medicalNecessity.referenceMinDays !== null
                      ? `${selectedClaim.medicalNecessity.referenceMinDays}–${selectedClaim.medicalNecessity.referenceMaxDays} days`
                      : 'Not listed'}
                  </div>
                </div>
              </div>
              <p className="text-slate-700">{selectedClaim.medicalNecessity.advisoryNote}</p>
              <div className="text-[11px] text-slate-400">
                Source: {selectedClaim.medicalNecessity.guidelineSource}
              </div>
            </div>
          </div>
        )}

        {detailTab === 'journey' && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-display font-semibold text-slate-900">
                Claim Journey & Ownership ({selectedClaim.currentStage})
              </h2>
              <button
                onClick={() => onOpenModuleForClaim('journey', selectedClaim.id)}
                className="px-3.5 py-2 text-xs font-medium bg-[#0F253E] text-white rounded-lg hover:bg-slate-800"
              >
                Open Full Journey Tracker
              </button>
            </div>
            <p className="text-slate-700">
              <strong>Delay / Status Reason:</strong> {selectedClaim.reasonForDelay}
            </p>
            <div className="divide-y divide-slate-100">
              {[...selectedClaim.events].reverse().map((ev) => (
                <div key={ev.id} className="py-2.5 flex justify-between gap-4">
                  <div>
                    <span className="font-semibold text-slate-900">{ev.stage}</span>
                    <span className="text-slate-400 mx-1.5">·</span>
                    <span className="text-slate-700">{ev.summary}</span>
                  </div>
                  <span className="font-mono text-slate-400 shrink-0">{formatDate(ev.timestamp)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {detailTab === 'patient' && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
            <h2 className="text-sm font-display font-semibold text-slate-900">
              Patient-Facing Transparency Summary
            </h2>
            <p className="text-slate-700">
              Your claim <strong>{selectedClaim.id}</strong> for <strong>{selectedClaim.procedure}</strong> at <strong>{selectedClaim.hospitalName}</strong> is currently <strong>{selectedClaim.currentStatusLabel}</strong> with <strong>{selectedClaim.currentOwner}</strong>.
            </p>
            <p className="text-slate-700">
              Estimated insurer payment: <strong>{formatINR(est.estimatedInsurerPayment)}</strong> · Estimated patient liability: <strong>{formatINR(est.estimatedPatientPayment)}</strong> (pending final insurer assessment).
            </p>
          </div>
        )}
      </div>
    );
  }

  // Directory Table View
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900">
            Claims Management Directory
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Create cashless claims, inspect Pre-Flight Validation readiness, and filter active records
          </p>
        </div>
        {activeRole === 'Hospital Administrator' && (
          <button
            onClick={onOpenCreateModal}
            className="px-4 py-2 text-xs font-medium bg-[#0F253E] text-white rounded-lg hover:bg-slate-800 flex items-center gap-2 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            New Cashless Claim
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {[
            'ALL',
            'Ready for Review',
            'Awaiting Documents',
            'Manual Investigation',
            'Under Review',
            'Approved',
            'Rejected',
          ].map((st) => (
            <button
              key={st}
              onClick={() => onStatusFilterChange(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st === 'ALL' ? 'All Statuses' : st}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-500 font-medium">Priority:</label>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
          >
            <option value="ALL">All Priorities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Standard">Standard</option>
          </select>
        </div>
      </div>

      {/* Claims Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredClaims.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <div className="text-sm font-semibold text-slate-900">
              No Claims Match Your Filter
            </div>
            <p className="text-xs text-slate-500">
              Clear the status filter or create a new cashless claim.
            </p>
            <button
              onClick={() => {
                onStatusFilterChange('ALL');
                setPriorityFilter('ALL');
              }}
              className="px-3 py-1.5 text-xs font-medium text-blue-700 hover:underline"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Claim ID</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Hospital</th>
                  <th className="py-3 px-4">Procedure</th>
                  <th className="py-3 px-4 text-right">Total Bill</th>
                  <th className="py-3 px-4 text-right">Pre-Flight Score</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Owner</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredClaims.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => onSelectClaim(c.id, 'preflight')}
                    className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                  >
                    <td className="py-3.5 px-4 font-mono font-semibold text-blue-700 whitespace-nowrap">
                      {c.id}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {c.patientName}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">{c.hospitalName}</td>
                    <td className="py-3.5 px-4 text-slate-700">{c.procedure}</td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums">
                      {formatINR(c.financials.declaredTotalBill)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      {c.preFlight.readinessScore}/100
                    </td>
                    <td className={`py-3.5 px-4 font-semibold whitespace-nowrap ${getStatusTextClass(c.currentStatusLabel)}`}>
                      {c.currentStatusLabel}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">
                      {c.currentOwner}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectClaim(c.id, 'preflight');
                        }}
                        className="text-blue-700 font-medium hover:underline"
                      >
                        Pre-Flight & Details →
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create New Claim Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateSubmit}
            className="bg-white border border-slate-200 rounded-xl max-w-xl w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-display font-bold text-slate-900">
                Create New Cashless Claim
              </h2>
              <button
                type="button"
                onClick={onCloseCreateModal}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Patient Name *</label>
                <input
                  type="text"
                  required
                  value={newForm.patientName}
                  onChange={(e) => setNewForm({ ...newForm, patientName: e.target.value })}
                  placeholder="e.g., Vikramaditya Rao"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Hospital Name *</label>
                <input
                  type="text"
                  required
                  value={newForm.hospitalName}
                  onChange={(e) => setNewForm({ ...newForm, hospitalName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Procedure *</label>
                <input
                  type="text"
                  required
                  value={newForm.procedure}
                  onChange={(e) => setNewForm({ ...newForm, procedure: e.target.value })}
                  placeholder="e.g., Cataract Surgery"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Diagnosis</label>
                <input
                  type="text"
                  value={newForm.diagnosis}
                  onChange={(e) => setNewForm({ ...newForm, diagnosis: e.target.value })}
                  placeholder="e.g., Bilateral senile cataract"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Linked Policy</label>
                <select
                  value={newForm.policyId}
                  onChange={(e) => setNewForm({ ...newForm, policyId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  {policies.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.policyNumber} · {p.planName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Estimated Total Bill (₹)</label>
                <input
                  type="number"
                  value={newForm.declaredTotalBill}
                  onChange={(e) => setNewForm({ ...newForm, declaredTotalBill: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Admission Date</label>
                <input
                  type="date"
                  value={newForm.admissionDate}
                  onChange={(e) => setNewForm({ ...newForm, admissionDate: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Discharge Date</label>
                <input
                  type="date"
                  value={newForm.dischargeDate}
                  onChange={(e) => setNewForm({ ...newForm, dischargeDate: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            {createError && <div className="text-xs text-red-700">{createError}</div>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onCloseCreateModal}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-4 py-2 text-xs font-medium bg-[#0F253E] text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                {creating ? 'Creating Claim...' : 'Create Claim'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileWarning,
  MessageSquarePlus,
  ShieldAlert,
  Sparkles,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { Claim, DocumentCategory, Policy, UserAccount } from '../types';
import { formatDate, formatDateTime, formatINR, getStatusTextClass } from '../utils/format';

interface ReviewerWorkspacePageProps {
  claims: Claim[];
  policies: Policy[];
  selectedClaimId: string;
  onSelectClaimId: (id: string) => void;
  reviewerUser: UserAccount;
  onReviewerAction: (
    claimId: string,
    payload: {
      action: 'APPROVE' | 'QUERY' | 'REJECT';
      comments: string;
      reviewerId: string;
      reviewerName: string;
      policyCitations: string[];
      requestedDocuments?: DocumentCategory[];
    }
  ) => Promise<void>;
  onRegenerateAiSummary: (claimId: string) => Promise<void>;
}

type ReviewerQueueFilter =
  | 'assigned'
  | 'high_priority'
  | 'awaiting_review'
  | 'anomalies'
  | 'awaiting_hospital';

export const ReviewerWorkspacePage: React.FC<ReviewerWorkspacePageProps> = ({
  claims,
  policies,
  selectedClaimId,
  onSelectClaimId,
  reviewerUser,
  onReviewerAction,
  onRegenerateAiSummary,
}) => {
  const [queueFilter, setQueueFilter] = useState<ReviewerQueueFilter>('assigned');
  const [actionMode, setActionMode] = useState<'APPROVE' | 'QUERY' | 'REJECT' | null>(null);
  const [comments, setComments] = useState('');
  const [selectedCitations, setSelectedCitations] = useState<string[]>([]);
  const [requestedDocs, setRequestedDocs] = useState<DocumentCategory[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [generatingAi, setGeneratingAi] = useState(false);

  const filteredQueue = useMemo(() => {
    switch (queueFilter) {
      case 'high_priority':
        return claims.filter((c) => c.priority === 'High' || c.priority === 'Critical');
      case 'awaiting_review':
        return claims.filter(
          (c) =>
            c.currentStatusLabel === 'Ready for Review' ||
            c.currentStatusLabel === 'Under Review' ||
            c.currentStatusLabel === 'Manual Investigation'
        );
      case 'anomalies':
        return claims.filter((c) => c.billingAnomalies.length > 0);
      case 'awaiting_hospital':
        return claims.filter((c) => c.currentOwner === 'Hospital Administrator');
      default:
        return claims;
    }
  }, [claims, queueFilter]);

  const claim =
    claims.find((c) => c.id === selectedClaimId) ?? filteredQueue[0] ?? claims[0];
  const policy = policies.find((p) => p.id === claim?.policyId);

  if (!claim) return null;

  const toggleCitation = (cit: string) => {
    setSelectedCitations((prev) =>
      prev.includes(cit) ? prev.filter((x) => x !== cit) : [...prev, cit]
    );
  };

  const toggleDocReq = (doc: DocumentCategory) => {
    setRequestedDocs((prev) =>
      prev.includes(doc) ? prev.filter((d) => d !== doc) : [...prev, doc]
    );
  };

  const handleOpenAction = (mode: 'APPROVE' | 'QUERY' | 'REJECT') => {
    setActionMode(mode);
    setActionError(null);
    setActionFeedback(null);
    setComments('');
    setSelectedCitations([]);
    setRequestedDocs(claim.preFlight.documentsMissing);
  };

  const handleExecuteAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionMode) return;
    if (actionMode === 'REJECT' && !comments.trim()) {
      setActionError('Mandatory rejection reasoning is required.');
      return;
    }
    if (actionMode === 'QUERY' && !comments.trim()) {
      setActionError('Please enter a query description for the hospital.');
      return;
    }

    setSubmitting(true);
    setActionError(null);
    try {
      await onReviewerAction(claim.id, {
        action: actionMode,
        comments: comments.trim(),
        reviewerId: reviewerUser.id,
        reviewerName: reviewerUser.name,
        policyCitations: selectedCitations,
        requestedDocuments: actionMode === 'QUERY' ? requestedDocs : undefined,
      });
      setActionFeedback(
        actionMode === 'APPROVE'
          ? `Claim ${claim.id} approved and recorded under ${reviewerUser.name}.`
          : actionMode === 'QUERY'
            ? `Query sent to ${claim.hospitalName}; ownership reassigned to Hospital Administrator.`
            : `Claim ${claim.id} rejected with mandatory reasoning and audit trail.`
      );
      setActionMode(null);
    } catch (err: any) {
      setActionError(err?.message || 'Failed to record reviewer action.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegenSummary = async () => {
    setGeneratingAi(true);
    try {
      await onRegenerateAiSummary(claim.id);
    } finally {
      setGeneratingAi(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Queue Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900">
            Insurance Reviewer Workspace
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Human-in-the-loop adjudication workbench · Signed in as {reviewerUser.name} ({reviewerUser.id})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              ['assigned', `Assigned (${claims.length})`],
              ['high_priority', 'High Priority'],
              ['awaiting_review', 'Awaiting Review'],
              ['anomalies', 'With Anomalies'],
              ['awaiting_hospital', 'Awaiting Hospital'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setQueueFilter(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                queueFilter === id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split: Queue List + Complete Reviewer Packet */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Queue */}
        <div className="xl:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 text-xs font-semibold text-slate-700">
            Review Queue ({filteredQueue.length})
          </div>
          <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
            {filteredQueue.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 text-center">
                No claims match this queue filter.
              </div>
            ) : (
              filteredQueue.map((c) => {
                const isSelected = c.id === claim.id;
                return (
                  <button
                    key={c.id}
                    onClick={() => {
                      onSelectClaimId(c.id);
                      setActionMode(null);
                      setActionFeedback(null);
                    }}
                    className={`w-full text-left p-3.5 transition-colors ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-blue-700">{c.id}</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatINR(c.financials.declaredTotalBill)}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-900 mt-1">
                      {c.patientName} · {c.procedure}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {c.hospitalName}
                    </div>
                    <div className="flex items-center justify-between mt-2 text-[11px]">
                      <span className={`font-medium ${getStatusTextClass(c.currentStatusLabel)}`}>
                        {c.currentStatusLabel}
                      </span>
                      <span className="text-slate-400 font-mono">
                        {c.billingAnomalies.length} flags
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Full Packet */}
        <div className="xl:col-span-9 space-y-5">
          {/* Action Toolbar & Human Decision Safeguard */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono font-semibold text-blue-700">{claim.id}</span>
                  <span>·</span>
                  <span>{claim.priority} Priority</span>
                  <span>·</span>
                  <span className={`font-semibold ${getStatusTextClass(claim.currentStatusLabel)}`}>
                    {claim.currentStatusLabel}
                  </span>
                </div>
                <h2 className="text-lg font-display font-bold text-slate-900 mt-0.5">
                  {claim.patientName} — {claim.procedure}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  onClick={() => handleOpenAction('APPROVE')}
                  className="px-3.5 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800 flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Approve Claim
                </button>
                <button
                  onClick={() => handleOpenAction('QUERY')}
                  className="px-3.5 py-2 text-xs font-medium bg-amber-600 text-white rounded-lg hover:bg-amber-700 flex items-center gap-1.5"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" />
                  Query Hospital
                </button>
                <button
                  onClick={() => handleOpenAction('REJECT')}
                  className="px-3.5 py-2 text-xs font-medium bg-red-600 text-white rounded-lg hover:bg-red-700 flex items-center gap-1.5"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Reject Claim
                </button>
              </div>
            </div>

            {actionFeedback && (
              <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-800">
                {actionFeedback}
              </div>
            )}

            {/* Reviewer Action Drawer */}
            {actionMode && (
              <form
                onSubmit={handleExecuteAction}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-slate-900">
                    {actionMode === 'APPROVE'
                      ? `Confirm Approval (Estimated Insurer Liability: ${formatINR(claim.settlementEstimate.estimatedInsurerPayment)})`
                      : actionMode === 'QUERY'
                        ? `Raise Query & Reassign to ${claim.hospitalName}`
                        : 'Reject Claim (Mandatory Reasoning & Policy Citations Required)'}
                  </div>
                  <button
                    type="button"
                    onClick={() => setActionMode(null)}
                    className="text-xs text-slate-500 hover:text-slate-900"
                  >
                    Cancel
                  </button>
                </div>

                {actionMode === 'QUERY' && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-slate-600">
                      Select Missing Documents / Items to Request:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          'Diagnostic Reports',
                          'Hospital Invoice',
                          'Discharge Summary',
                          'Doctor Prescription',
                          'Patient Admission Form',
                          'Pre-Authorization Form',
                          'Insurance Policy',
                        ] as DocumentCategory[]
                      ).map((doc) => (
                        <button
                          type="button"
                          key={doc}
                          onClick={() => toggleDocReq(doc)}
                          className={`px-2.5 py-1 text-[11px] rounded border ${
                            requestedDocs.includes(doc)
                              ? 'bg-[#0F253E] text-white border-[#0F253E]'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          {doc}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {actionMode === 'REJECT' && policy && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-slate-600">
                      Attach Relevant Policy Clauses:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {policy.clauses.map((cl) => {
                        const cit = `${cl.documentName} (${cl.section}, p.${cl.pageNumber})`;
                        const active = selectedCitations.includes(cit);
                        return (
                          <button
                            type="button"
                            key={cl.id}
                            onClick={() => toggleCitation(cit)}
                            className={`px-2.5 py-1 text-[11px] rounded border ${
                              active
                                ? 'bg-red-700 text-white border-red-700'
                                : 'bg-white text-slate-700 border-slate-200'
                            }`}
                          >
                            {cl.section} · p.{cl.pageNumber}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    {actionMode === 'REJECT'
                      ? 'Mandatory Rejection Reason *'
                      : actionMode === 'QUERY'
                        ? 'Query Instructions for Hospital *'
                        : 'Reviewer Approval Notes (Optional)'}
                  </label>
                  <textarea
                    value={comments}
                    onChange={(e) => setComments(e.target.value)}
                    rows={3}
                    required={actionMode !== 'APPROVE'}
                    placeholder={
                      actionMode === 'REJECT'
                        ? 'State specific evidence and policy grounds for rejection...'
                        : actionMode === 'QUERY'
                          ? 'Describe required documents or billing clarifications...'
                          : 'Optional adjudication comments...'
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                </div>

                {actionError && (
                  <div className="text-xs text-red-700 font-medium">{actionError}</div>
                )}

                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-500">
                    Recorded as authorized human decision by {reviewerUser.name}
                  </span>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 text-xs font-medium bg-[#0F253E] text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
                  >
                    {submitting ? 'Recording...' : `Confirm ${actionMode}`}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Consolidated Claim Assessment Summary */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-700" />
                <h3 className="text-sm font-display font-semibold text-slate-900">
                  Consolidated Claim Assessment
                </h3>
                <span className="text-[11px] font-mono text-slate-500">
                  · AI Summary Origin: {claim.aiSummaryOrigin}
                </span>
              </div>
              <button
                onClick={handleRegenSummary}
                disabled={generatingAi}
                className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 self-start"
              >
                {generatingAi ? 'Generating via Gemini...' : 'Generate Fresh AI Summary'}
              </button>
            </div>

            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-slate-500">
                AI-Generated Summary (Advisory Only — Never Auto-Approves or Auto-Rejects)
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">{claim.aiSummary}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-slate-100 text-xs">
              <div>
                <div className="text-slate-500">Document Completeness</div>
                <div className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
                  {claim.preFlight.documentsVerified.length}/7 verified · {claim.preFlight.readinessScore}/100
                </div>
              </div>
              <div>
                <div className="text-slate-500">Missing Documents</div>
                <div className={`font-semibold mt-0.5 ${claim.preFlight.documentsMissing.length > 0 ? 'text-amber-700' : 'text-teal-700'}`}>
                  {claim.preFlight.documentsMissing.length === 0
                    ? 'None (Complete)'
                    : claim.preFlight.documentsMissing.join(', ')}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Policy Coverage Findings</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {claim.coverageFindings.filter((f) => f.status === 'Covered').length}/{claim.coverageFindings.length} Covered ·{' '}
                  <span className={claim.preFlight.policyIssues.length > 0 ? 'text-amber-700' : 'text-teal-700'}>
                    {claim.preFlight.policyIssues.length} conditional/unverified
                  </span>
                </div>
              </div>
              <div>
                <div className="text-slate-500">Billing Anomalies &amp; Mismatches</div>
                <div className={`font-semibold mt-0.5 ${claim.billingAnomalies.length > 0 ? 'text-red-700' : 'text-teal-700'}`}>
                  {claim.billingAnomalies.length} billing flag(s) · {claim.preFlight.dataMismatches.length} doc mismatch(es)
                </div>
              </div>
              <div className="sm:col-span-2">
                <div className="text-slate-500">Evidence &amp; Policy Citations</div>
                <div className="text-slate-800 mt-0.5 font-mono text-[11px]">
                  {claim.coverageFindings
                    .filter((f) => f.sourceSection || f.sourcePage)
                    .slice(0, 4)
                    .map((f) => `${f.sourceSection || f.ruleEvaluated}${f.sourcePage ? ` (p.${f.sourcePage})` : ''}`)
                    .join(' · ') || 'No policy page citations available'}
                </div>
              </div>
              <div className="sm:col-span-2">
                <div className="text-slate-500">Recommended Next Action</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {claim.preFlight.recommendation} — {claim.nextExpectedAction}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-slate-100 text-xs">
              <div>
                <div className="text-slate-500">Evidence Quality Index</div>
                <div className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
                  {claim.evidenceQualityScore}/100
                </div>
              </div>
              <div>
                <div className="text-slate-500">Declared Total Bill</div>
                <div className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
                  {formatINR(claim.settlementEstimate.totalHospitalBill)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Est. Insurer Payout</div>
                <div className="font-mono font-bold text-teal-700 mt-0.5 tabular-nums">
                  {formatINR(claim.settlementEstimate.estimatedInsurerPayment)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Est. Patient Liability</div>
                <div className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
                  {formatINR(claim.settlementEstimate.estimatedPatientPayment)}
                </div>
              </div>
            </div>
          </div>

          {/* 1 & 2: Patient, Policy, Hospital & Procedure Details */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5 text-xs">
              <h3 className="text-sm font-display font-semibold text-slate-900">
                1. Patient & Policy Details
              </h3>
              <div className="grid grid-cols-2 gap-y-2 pt-1">
                <span className="text-slate-500">Patient Name</span>
                <span className="font-medium text-slate-900">{claim.patientName} ({claim.patientId})</span>
                <span className="text-slate-500">Age / Gender</span>
                <span className="text-slate-800">{claim.patientAge ?? '—'} yrs / {claim.patientGender ?? '—'}</span>
                <span className="text-slate-500">Policy Number</span>
                <span className="font-mono text-slate-800">{claim.policyNumber}</span>
                <span className="text-slate-500">Plan & Sum Insured</span>
                <span className="text-slate-800">
                  {policy ? `${policy.planName} (${formatINR(policy.sumInsured)})` : 'Not linked'}
                </span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5 text-xs">
              <h3 className="text-sm font-display font-semibold text-slate-900">
                2. Hospital & Procedure Information
              </h3>
              <div className="grid grid-cols-2 gap-y-2 pt-1">
                <span className="text-slate-500">Hospital</span>
                <span className="font-medium text-slate-900">{claim.hospitalName}</span>
                <span className="text-slate-500">Network Status</span>
                <span className="text-slate-800">{claim.hospitalNetworkStatus}</span>
                <span className="text-slate-500">Diagnosis / Procedure</span>
                <span className="text-slate-800">{claim.diagnosis} · {claim.procedure}</span>
                <span className="text-slate-500">Admission – Discharge</span>
                <span className="font-mono text-slate-800">
                  {formatDate(claim.admissionDate)} – {formatDate(claim.dischargeDate)}
                </span>
              </div>
            </div>
          </div>

          {/* 3, 6, 7, 8: Missing Docs, Billing Audit, Mismatches & Extracted Fields */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
              <h3 className="text-sm font-display font-semibold text-slate-900 flex items-center gap-1.5">
                <FileWarning className="w-4 h-4 text-amber-600" />
                Missing Documents & Cross-Document Mismatches
              </h3>
              <div>
                <div className="font-medium text-slate-700 mb-1">Missing Documents:</div>
                {claim.preFlight.documentsMissing.length === 0 ? (
                  <p className="text-teal-700">None — all 7 required categories uploaded.</p>
                ) : (
                  <ul className="list-disc pl-4 text-amber-800 space-y-0.5">
                    {claim.preFlight.documentsMissing.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="pt-2 border-t border-slate-100">
                <div className="font-medium text-slate-700 mb-1">Cross-Document Mismatches:</div>
                {claim.preFlight.dataMismatches.length === 0 ? (
                  <p className="text-teal-700">Zero mismatches detected.</p>
                ) : (
                  <ul className="space-y-1 text-red-700">
                    {claim.preFlight.dataMismatches.map((m, idx) => (
                      <li key={idx}>
                        <strong>{m.field}:</strong> {m.details}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
              <h3 className="text-sm font-display font-semibold text-slate-900 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-red-600" />
                Billing Audit Findings ({claim.billingAnomalies.length})
              </h3>
              {claim.billingAnomalies.length === 0 ? (
                <p className="text-teal-700">No billing anomalies detected.</p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {claim.billingAnomalies.map((a) => (
                    <div key={a.id} className="pb-2 border-b border-slate-100 last:border-0">
                      <div className={`font-semibold ${getStatusTextClass(a.severity)}`}>
                        {a.severity} · {a.category}
                      </div>
                      <div className="text-slate-800">{a.description}</div>
                      <div className="text-slate-500">{a.evidence}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 4 & 5: Coverage Assessment & Policy Clause Citations */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
            <h3 className="text-sm font-display font-semibold text-slate-900">
              4 & 5. Coverage Assessment & Policy Clause Citations
            </h3>
            <div className="divide-y divide-slate-100">
              {claim.coverageFindings.map((f) => (
                <div key={f.id} className="py-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-0.5 max-w-2xl">
                    <div className="font-semibold text-slate-900">{f.ruleEvaluated}</div>
                    <div className="text-slate-600">{f.explanation}</div>
                    <div className="text-[11px] font-mono text-slate-400">
                      Citation: &ldquo;{f.exactPolicyClause}&rdquo; ({f.sourceDocument}
                      {f.sourceSection ? ` · ${f.sourceSection}` : ''}
                      {f.sourcePage ? ` · Page ${f.sourcePage}` : ''})
                    </div>
                  </div>
                  <div className={`font-semibold shrink-0 ${getStatusTextClass(f.status)}`}>
                    {f.status}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 11: Reviewer Decision Audit & Claim Journey */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-display font-semibold text-slate-900 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-blue-700" />
                Recorded Reviewer Decisions & Claim Journey
              </h3>
              <span className="text-slate-400">{claim.events.length} total events</span>
            </div>
            {claim.reviewerDecisions.length > 0 && (
              <div className="space-y-2 pb-3 border-b border-slate-100">
                {claim.reviewerDecisions.map((dec) => (
                  <div key={dec.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="flex items-center justify-between font-semibold">
                      <span className={getStatusTextClass(dec.decision)}>{dec.decision}</span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {dec.reviewerName} · {formatDateTime(dec.timestamp)}
                      </span>
                    </div>
                    <p className="text-slate-700 mt-1">{dec.comments}</p>
                    {dec.policyCitations.length > 0 && (
                      <div className="text-[11px] font-mono text-slate-500 mt-1">
                        Citations: {dec.policyCitations.join(' | ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {[...claim.events].reverse().map((ev) => (
                <div key={ev.id} className="flex items-start justify-between gap-3 py-1.5 border-b border-slate-100 last:border-0">
                  <div className="flex items-start gap-2">
                    <Clock className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                    <div>
                      <span className="font-semibold text-slate-900">{ev.stage}</span>
                      <span className="text-slate-400 mx-1">·</span>
                      <span className="text-slate-700">{ev.summary}</span>
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 shrink-0">
                    {formatDateTime(ev.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

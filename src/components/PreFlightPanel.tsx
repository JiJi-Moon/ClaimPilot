import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileWarning,
  RefreshCw,
  Send,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import type { Claim, DocumentCategory } from '../types';
import { formatDateTime } from '../utils/format';

interface PreFlightPanelProps {
  claim: Claim;
  onReRunPreFlight: () => Promise<void>;
  onCreateMissingRequest: (docs: DocumentCategory[], query: string) => Promise<void>;
  onJumpToDocuments: () => void;
  onJumpToReviewer?: () => void;
}

export const PreFlightPanel: React.FC<PreFlightPanelProps> = ({
  claim,
  onReRunPreFlight,
  onCreateMissingRequest,
  onJumpToDocuments,
  onJumpToReviewer,
}) => {
  const [running, setRunning] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [selectedDocs, setSelectedDocs] = useState<DocumentCategory[]>(
    claim.preFlight.documentsMissing
  );
  const [customQuery, setCustomQuery] = useState(
    claim.preFlight.documentsMissing.length > 0
      ? `Please upload missing required documents (${claim.preFlight.documentsMissing.join(', ')}) to complete claim pre-flight verification.`
      : 'Please provide clarification on the flagged pre-flight verification items.'
  );
  const [submittingReq, setSubmittingReq] = useState(false);

  const pf = claim.preFlight;
  const isReady = pf.recommendation === 'Ready for reviewer assessment';
  const isManual = pf.recommendation === 'Manual review required';

  const handleReRun = async () => {
    setRunning(true);
    try {
      await onReRunPreFlight();
    } finally {
      setRunning(false);
    }
  };

  const handleSendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingReq(true);
    try {
      await onCreateMissingRequest(selectedDocs, customQuery);
      setRequestOpen(false);
    } finally {
      setSubmittingReq(false);
    }
  };

  const toggleDoc = (doc: DocumentCategory) => {
    setSelectedDocs((prev) =>
      prev.includes(doc) ? prev.filter((d) => d !== doc) : [...prev, doc]
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Readiness & Recommendation Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="text-xs font-medium text-slate-500">
              Claim Pre-Flight Validation · Checked {formatDateTime(pf.checkedAt)}
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="text-xl font-display font-bold text-slate-900">
                {pf.recommendation}
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  isReady
                    ? 'text-teal-700'
                    : isManual
                      ? 'text-red-700'
                      : 'text-amber-700'
                }`}
              >
                {isReady ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : isManual ? (
                  <ShieldAlert className="w-4 h-4" />
                ) : (
                  <AlertTriangle className="w-4 h-4" />
                )}
                Submission Readiness Indicator
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              This score measures objective documentation completeness, cross-document consistency, invoice arithmetic accuracy, and deterministic policy rule evaluation. It is a completeness indicator and <strong>not</strong> a claim approval probability.
            </p>
          </div>

          <div className="flex items-center gap-6 shrink-0">
            <div className="text-right">
              <div className="text-xs text-slate-500 font-medium">Completeness Score</div>
              <div
                className={`text-4xl font-display font-bold tabular-nums ${
                  pf.readinessScore >= 85
                    ? 'text-teal-700'
                    : pf.readinessScore >= 65
                      ? 'text-amber-700'
                      : 'text-red-700'
                }`}
              >
                {pf.readinessScore}
                <span className="text-base font-normal text-slate-400">/100</span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <button
                onClick={handleReRun}
                disabled={running}
                className="px-4 py-2 text-xs font-medium bg-[#0F253E] text-white rounded-lg hover:bg-slate-800 disabled:opacity-60 flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${running ? 'animate-spin' : ''}`} />
                {running ? 'Validating...' : 'Re-Run Pre-Flight Check'}
              </button>
              <button
                onClick={() => setRequestOpen(!requestOpen)}
                className="px-4 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                Generate Missing-Document Request
              </button>
            </div>
          </div>
        </div>

        {/* Criteria Progress Breakdown */}
        <div className="mt-6 pt-5 border-t border-slate-100 grid grid-cols-1 md:grid-cols-5 gap-4">
          {pf.criteriaBreakdown.map((crit) => (
            <div key={crit.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className={crit.passed ? 'text-teal-700 font-semibold' : 'text-amber-700 font-semibold'}>
                  {crit.passed ? 'Passed' : 'Attention'}
                </span>
                <span className="font-mono text-slate-400">{crit.weight}% wt</span>
              </div>
              <div className="text-xs font-semibold text-slate-900">{crit.label}</div>
              <div className="text-[11px] text-slate-500 leading-snug">{crit.detail}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Inline Missing Document Request Form */}
      {requestOpen && (
        <form
          onSubmit={handleSendRequest}
          className="bg-white border border-blue-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-semibold text-slate-900">
              Generate Missing-Document / Clarification Request
            </h3>
            <button
              type="button"
              onClick={() => setRequestOpen(false)}
              className="text-xs text-slate-500 hover:text-slate-900"
            >
              Cancel
            </button>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-700 mb-2">
              Select documents to request from {claim.hospitalName}:
            </div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  'Diagnostic Reports',
                  'Discharge Summary',
                  'Hospital Invoice',
                  'Doctor Prescription',
                  'Patient Admission Form',
                  'Pre-Authorization Form',
                  'Insurance Policy',
                ] as DocumentCategory[]
              ).map((doc) => {
                const selected = selectedDocs.includes(doc);
                return (
                  <button
                    type="button"
                    key={doc}
                    onClick={() => toggleDoc(doc)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                      selected
                        ? 'bg-[#0F253E] text-white border-[#0F253E]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {doc}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Request Message
            </label>
            <textarea
              value={customQuery}
              onChange={(e) => setCustomQuery(e.target.value)}
              rows={3}
              required
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={submittingReq}
              className="px-4 py-2 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              {submittingReq ? 'Sending Request...' : 'Send Missing-Document Request'}
            </button>
          </div>
        </form>
      )}

      {/* 6 Pre-Flight Buckets */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {/* Documents Verified */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-semibold text-slate-900 flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-teal-700" />
              Documents Verified
            </h3>
            <span className="font-mono text-xs font-semibold text-teal-700">
              {pf.documentsVerified.length}
            </span>
          </div>
          {pf.documentsVerified.length === 0 ? (
            <p className="text-xs text-slate-500">No required documents verified yet.</p>
          ) : (
            <ul className="space-y-1.5 text-xs text-slate-700">
              {pf.documentsVerified.map((doc) => (
                <li key={doc} className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                  <span>{doc}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Documents Missing */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-semibold text-slate-900 flex items-center gap-2">
              <FileWarning className="w-4 h-4 text-amber-700" />
              Documents Missing
            </h3>
            <span className="font-mono text-xs font-semibold text-amber-700">
              {pf.documentsMissing.length}
            </span>
          </div>
          {pf.documentsMissing.length === 0 ? (
            <p className="text-xs text-teal-700">All 7 required document categories are present.</p>
          ) : (
            <>
              <ul className="space-y-1.5 text-xs text-amber-800">
                {pf.documentsMissing.map((doc) => (
                  <li key={doc} className="flex items-center gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>{doc}</span>
                  </li>
                ))}
              </ul>
              <button
                onClick={onJumpToDocuments}
                className="text-xs font-medium text-blue-700 hover:underline pt-1"
              >
                Upload missing documents now →
              </button>
            </>
          )}
        </div>

        {/* Data Mismatches */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-semibold text-slate-900 flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-red-700" />
              Data Mismatches
            </h3>
            <span className="font-mono text-xs font-semibold text-slate-700">
              {pf.dataMismatches.length}
            </span>
          </div>
          {pf.dataMismatches.length === 0 ? (
            <p className="text-xs text-teal-700">
              Patient, dates, procedure, and totals match across documents.
            </p>
          ) : (
            <ul className="space-y-2 text-xs">
              {pf.dataMismatches.map((m, i) => (
                <li key={i} className="text-red-800">
                  <div className="font-semibold">{m.field}</div>
                  <div className="text-slate-600">{m.details}</div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Policy Issues */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-semibold text-slate-900">
              Policy Issues & Conditions
            </h3>
            <span className="font-mono text-xs font-semibold text-slate-700">
              {pf.policyIssues.length}
            </span>
          </div>
          {pf.policyIssues.length === 0 ? (
            <p className="text-xs text-teal-700">No policy limit violations or unverified terms.</p>
          ) : (
            <ul className="space-y-2 text-xs text-slate-700">
              {pf.policyIssues.map((issue, idx) => (
                <li key={idx} className="pb-1.5 border-b border-slate-100 last:border-0">
                  {issue}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Billing Anomalies */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-semibold text-slate-900">
              Billing Anomalies
            </h3>
            <span className="font-mono text-xs font-semibold text-red-700">
              {pf.billingAnomaliesCount}
            </span>
          </div>
          {claim.billingAnomalies.length === 0 ? (
            <p className="text-xs text-teal-700">
              Zero duplicates or arithmetic inconsistencies found.
            </p>
          ) : (
            <ul className="space-y-2 text-xs">
              {claim.billingAnomalies.map((a) => (
                <li key={a.id} className="pb-1.5 border-b border-slate-100 last:border-0">
                  <span className="font-semibold text-red-700">{a.severity}: </span>
                  <span className="text-slate-700">{a.description}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Items Requiring Human Intervention */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-display font-semibold text-slate-900 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-blue-700" />
                Human Intervention Required
              </h3>
              <span className="font-mono text-xs font-semibold text-slate-700">
                {pf.humanInterventionItems.length}
              </span>
            </div>
            {pf.humanInterventionItems.length === 0 ? (
              <p className="text-xs text-teal-700">
                No blocking escalations; ready for standard reviewer sign-off.
              </p>
            ) : (
              <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                {pf.humanInterventionItems.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            )}
          </div>
          {onJumpToReviewer && (
            <button
              onClick={onJumpToReviewer}
              className="w-full mt-3 px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors"
            >
              Open in Reviewer Workspace →
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

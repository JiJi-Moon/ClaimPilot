import React, { useState } from 'react';
import {
  CheckCircle2,
  FileUp,
  HelpCircle,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { Claim, Policy, PolicyClause } from '../types';
import { formatINR, getStatusTextClass } from '../utils/format';

interface PolicyIntelligencePageProps {
  policies: Policy[];
  claims: Claim[];
  selectedClaimId: string;
  onSelectClaimId: (id: string) => void;
  onUploadPolicy: (file: File, linkClaimId?: string) => Promise<{ errorMessage?: string }>;
  onSearchPolicyClauses: (policyId: string, query: string) => Promise<PolicyClause[]>;
}

export const PolicyIntelligencePage: React.FC<PolicyIntelligencePageProps> = ({
  policies,
  claims,
  selectedClaimId,
  onSelectClaimId,
  onUploadPolicy,
  onSearchPolicyClauses,
}) => {
  const claim = claims.find((c) => c.id === selectedClaimId) ?? claims[0];
  const linkedPolicy =
    policies.find((p) => p.id === claim?.policyId) ?? policies[0];
  const [activePolicyId, setActivePolicyId] = useState<string>(linkedPolicy?.id ?? '');
  const activePolicy =
    policies.find((p) => p.id === activePolicyId) ?? linkedPolicy;

  const [searchQuery, setSearchQuery] = useState('');
  const [filteredClauses, setFilteredClauses] = useState<PolicyClause[] | null>(null);
  const [searching, setSearching] = useState(false);

  const [policyFile, setPolicyFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const displayedClauses = filteredClauses ?? activePolicy?.clauses ?? [];

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePolicy) return;
    setSearching(true);
    try {
      const results = await onSearchPolicyClauses(activePolicy.id, searchQuery);
      setFilteredClauses(results);
    } finally {
      setSearching(false);
    }
  };

  const handleUploadPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!policyFile) return;
    setUploading(true);
    setUploadStatus(null);
    try {
      const res = await onUploadPolicy(policyFile, claim?.id);
      setPolicyFile(null);
      setFilteredClauses(null);
      setUploadStatus(
        res.errorMessage
          ? `Policy uploaded using local text extraction fallback (${res.errorMessage}).`
          : 'Policy PDF parsed into searchable clauses and linked.'
      );
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900">
            Policy Intelligence Engine
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Clause retrieval with exact page citations paired with deterministic policy rule evaluation
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <label className="text-xs font-medium text-slate-500">Evaluate Claim:</label>
          <select
            value={claim?.id ?? ''}
            onChange={(e) => {
              const nextClaim = claims.find((c) => c.id === e.target.value);
              onSelectClaimId(e.target.value);
              if (nextClaim?.policyId) {
                setActivePolicyId(nextClaim.policyId);
                setFilteredClauses(null);
              }
            }}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg"
          >
            {claims.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id} · {c.patientName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Upload Policy + Policy Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleUploadPolicy}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900">
              Upload Insurance Policy PDF
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Divide policy documents into searchable clauses and link to the active claim.
            </p>
          </div>
          <label className="flex items-center justify-between gap-3 px-4 py-3 border border-dashed border-slate-300 rounded-lg bg-slate-50 hover:border-blue-500 cursor-pointer">
            <div className="flex items-center gap-2.5 min-w-0">
              <FileUp className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="text-xs text-slate-700 truncate">
                {policyFile ? policyFile.name : 'Choose a policy PDF file...'}
              </span>
            </div>
            <span className="text-xs font-medium text-blue-700 shrink-0">Browse</span>
            <input
              type="file"
              accept=".pdf,application/pdf"
              onChange={(e) => setPolicyFile(e.target.files?.[0] ?? null)}
              className="hidden"
            />
          </label>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              Links to: <span className="font-mono font-medium">{claim?.id ?? 'None'}</span>
            </span>
            <button
              type="submit"
              disabled={!policyFile || uploading}
              className="px-4 py-2 text-xs font-medium bg-[#0F253E] text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
            >
              {uploading ? 'Extracting Clauses...' : 'Parse & Link Policy'}
            </button>
          </div>
          {uploadStatus && (
            <div className="text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded-lg p-2.5">
              {uploadStatus}
            </div>
          )}
        </form>

        {activePolicy && (
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-xs text-slate-500">
                  {activePolicy.insurerName} · {activePolicy.policyNumber}
                </div>
                <h2 className="text-base font-display font-bold text-slate-900">
                  {activePolicy.planName}
                </h2>
              </div>
              <select
                value={activePolicy.id}
                onChange={(e) => {
                  setActivePolicyId(e.target.value);
                  setFilteredClauses(null);
                }}
                className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              >
                {policies.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.policyNumber} · {p.planName}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 border-t border-slate-100 text-xs">
              <div>
                <div className="text-slate-500">Sum Insured</div>
                <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                  {formatINR(activePolicy.sumInsured)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Room Rent Cap</div>
                <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                  {activePolicy.roomRentLimitPerDay
                    ? `${formatINR(activePolicy.roomRentLimitPerDay)}/day`
                    : 'No fixed cap'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Co-Pay / Deductible</div>
                <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                  {activePolicy.coPaymentPercent}% · {formatINR(activePolicy.deductibleAmount)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Validity Period</div>
                <div className="font-mono font-medium text-slate-800 mt-0.5">
                  {activePolicy.startDate} to {activePolicy.endDate}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Plain-Language Guide: Waiting Periods, Sub-Limits & Exclusions */}
      {activePolicy && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-display font-semibold text-slate-900">
            Plain-Language Policy Guide: Waiting Periods, Sub-Limits &amp; Exclusions
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
              <div className="font-semibold text-slate-900">Waiting Periods</div>
              <p className="text-slate-600 leading-relaxed">
                Initial waiting period is <strong className="font-mono">{activePolicy.waitingPeriodMonths} month(s)</strong>, and pre-existing condition waiting is <strong className="font-mono">{activePolicy.preExistingWaitingMonths} months</strong>. Current policy tenure is <strong className="font-mono">{activePolicy.policyTenureMonths} months</strong>.
              </p>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
              <div className="font-semibold text-slate-900">Room Rent &amp; Procedure Sub-Limits</div>
              <p className="text-slate-600 leading-relaxed">
                Daily room cap:{' '}
                <strong className="font-mono">
                  {activePolicy.roomRentLimitPerDay !== null
                    ? `${formatINR(activePolicy.roomRentLimitPerDay)}/day`
                    : 'No fixed rupee cap'}
                </strong>
                .{' '}
                {Object.keys(activePolicy.procedureSubLimits).length > 0
                  ? `Procedure caps: ${Object.entries(activePolicy.procedureSubLimits)
                      .map(([k, v]) => `${k} (${formatINR(v)})`)
                      .join(', ')}.`
                  : 'No procedure-specific rupee sub-limit listed; covered up to Sum Insured.'}
              </p>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
              <div className="font-semibold text-slate-900">Listed Exclusions</div>
              <p className="text-slate-600 leading-relaxed">
                {activePolicy.exclusions.length > 0
                  ? `Items not covered under this plan: ${activePolicy.exclusions.join(', ')}.`
                  : 'Unable to verify — no exclusion list extracted from this policy.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Deterministic Coverage Assessment Table */}
      {claim && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900">
                Deterministic Policy Rule Evaluation — {claim.id} ({claim.procedure})
              </h2>
              <p className="text-xs text-slate-500">
                Every rule is evaluated deterministically from structured claim and policy fields. Missing evidence returns &quot;Unable to verify&quot; — policies never auto-reject claims.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Rule Evaluated</th>
                  <th className="py-3 px-4">Finding</th>
                  <th className="py-3 px-4">Actual Claimed Value</th>
                  <th className="py-3 px-4">Policy Limit / Condition</th>
                  <th className="py-3 px-4">Comparison / Variance</th>
                  <th className="py-3 px-4">Supporting Clause, Section, Page &amp; Simple Explanation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {claim.coverageFindings.map((f) => (
                  <tr key={f.id} className="align-top hover:bg-slate-50/60">
                    <td className="py-3.5 px-4 font-semibold text-slate-900 min-w-[160px]">
                      {f.ruleEvaluated}
                    </td>
                    <td className={`py-3.5 px-4 font-semibold whitespace-nowrap ${getStatusTextClass(f.status)}`}>
                      <span className="inline-flex items-center gap-1.5">
                        {f.status === 'Covered' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : f.status === 'Unable to verify' ? (
                          <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                        )}
                        {f.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 font-mono text-[11px] tabular-nums">
                      {f.actualValue}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700">
                      {f.policyLimitOrCondition}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 font-mono text-[11px] tabular-nums">
                      {f.difference}
                    </td>
                    <td className="py-3.5 px-4 max-w-md space-y-1.5">
                      <p className="text-slate-700 italic">&ldquo;{f.exactPolicyClause}&rdquo;</p>
                      <p className="text-slate-700">{f.explanation}</p>
                      <div className="text-[11px] font-mono text-slate-500">
                        Document: {f.sourceDocument} ·{' '}
                        {f.sourceSection ? f.sourceSection : 'Section unavailable'} ·{' '}
                        {f.sourcePage ? `PDF Page ${f.sourcePage}` : 'Page unavailable'}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Searchable Policy Clauses */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-700" />
              Searchable Policy Clause Explorer ({displayedClauses.length})
            </h2>
            <p className="text-xs text-slate-500">
              Search clauses by keyword (e.g., room rent, waiting period, knee, sub-limit, network).
            </p>
          </div>
          <form onSubmit={handleSearch} className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search policy clauses..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg w-56"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="px-3 py-1.5 text-xs font-medium bg-[#0F253E] text-white rounded-lg hover:bg-slate-800"
            >
              {searching ? 'Searching...' : 'Retrieve'}
            </button>
            {filteredClauses && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setFilteredClauses(null);
                }}
                className="text-xs text-slate-500 hover:text-slate-900"
              >
                Reset
              </button>
            )}
          </form>
        </div>

        <div className="divide-y divide-slate-100">
          {displayedClauses.map((clause) => (
            <div key={clause.id} className="py-4 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-semibold text-slate-900">{clause.title}</div>
                <div className="font-mono text-[11px] text-slate-500">
                  {clause.documentName} · {clause.section} · Page {clause.pageNumber}
                </div>
              </div>
              <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-lg border border-slate-100">
                &ldquo;{clause.text}&rdquo;
              </p>
              <p className="text-xs text-blue-800">
                <strong>Plain language:</strong> {clause.plainLanguageExplanation}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

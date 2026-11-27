import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Send,
  User,
} from 'lucide-react';
import type { Claim, ClaimStage, UserRole } from '../types';
import { formatDateTime, getStatusTextClass } from '../utils/format';

interface ClaimJourneyPageProps {
  claims: Claim[];
  selectedClaimId: string;
  onSelectClaimId: (id: string) => void;
  activeRole: UserRole;
  onSubmitHospitalResponse: (claimId: string, note: string) => Promise<void>;
}

const ALL_STAGES: ClaimStage[] = [
  'Claim created',
  'Documents uploaded',
  'Document verification',
  'Pre-authorization assessment',
  'Additional information requested',
  'Hospital response received',
  'Insurance reviewer assessment',
  'Approval or rejection',
  'Discharge authorization',
  'Settlement processing',
  'Claim closed',
];

export const ClaimJourneyPage: React.FC<ClaimJourneyPageProps> = ({
  claims,
  selectedClaimId,
  onSelectClaimId,
  activeRole,
  onSubmitHospitalResponse,
}) => {
  const claim = claims.find((c) => c.id === selectedClaimId) ?? claims[0];
  const [responseText, setResponseText] = useState('');
  const [sending, setSending] = useState(false);

  if (!claim) return null;

  const currentStageIndex = ALL_STAGES.indexOf(claim.currentStage);
  const completedStages = new Set(claim.events.map((e) => e.stage));
  const openRequests = claim.missingDocRequests.filter((r) => r.status === 'Open');

  const handleRespond = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!responseText.trim()) return;
    setSending(true);
    try {
      await onSubmitHospitalResponse(claim.id, responseText.trim());
      setResponseText('');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900">
            Claim Journey Tracker
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Event-driven lifecycle state, ownership accountability, and delay explanation
          </p>
        </div>
        <select
          value={claim.id}
          onChange={(e) => onSelectClaimId(e.target.value)}
          className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg"
        >
          {claims.map((c) => (
            <option key={c.id} value={c.id}>
              {c.id} · {c.patientName} ({c.currentStage})
            </option>
          ))}
        </select>
      </div>

      {/* All Pending Claims Delay Tracker */}
      {(() => {
        const pendingClaims = claims.filter(
          (c) => c.currentStatusLabel !== 'Approved' && c.currentStatusLabel !== 'Rejected'
        );
        return (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-display font-semibold text-slate-900">
                  Pending Claims Delay &amp; Ownership Tracker ({pendingClaims.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Real-time bottleneck accountability across all pending claims. Select any row to inspect its lifecycle timeline below.
                </p>
              </div>
            </div>
            {pendingClaims.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 text-center">
                All claims have reached a final decision (Approved or Rejected).
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                      <th className="py-2.5 px-4">Claim &amp; Status</th>
                      <th className="py-2.5 px-4">Responsible Stakeholder</th>
                      <th className="py-2.5 px-4">Pending Action</th>
                      <th className="py-2.5 px-4">Exact Reason for Delay</th>
                      <th className="py-2.5 px-4">Last Updated</th>
                      <th className="py-2.5 px-4">Next Required Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pendingClaims.map((c) => {
                      const isSelected = c.id === claim.id;
                      return (
                        <tr
                          key={c.id}
                          onClick={() => onSelectClaimId(c.id)}
                          className={`cursor-pointer align-top transition-colors ${
                            isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-mono font-semibold text-blue-700">{c.id}</div>
                            <div className="text-slate-900 font-medium">{c.patientName}</div>
                            <div className={`font-semibold text-[11px] mt-0.5 ${getStatusTextClass(c.currentStatusLabel)}`}>
                              {c.currentStatusLabel} · {c.currentStage}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                            {c.currentOwner}
                          </td>
                          <td className="py-3 px-4 text-slate-700 min-w-[180px]">{c.pendingAction}</td>
                          <td className="py-3 px-4 text-slate-700 min-w-[200px]">{c.reasonForDelay}</td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                            {formatDateTime(c.lastUpdated)}
                          </td>
                          <td className="py-3 px-4 text-slate-800 font-medium min-w-[180px]">
                            {c.nextExpectedAction}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })()}

      {/* Delay Explanation & Current Ownership Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500">
                {claim.id} · {claim.patientName} · {claim.hospitalName}
              </div>
              <h2 className="text-base font-display font-bold text-slate-900 mt-0.5">
                Current Stage: {claim.currentStage}
              </h2>
            </div>
            <span className={`text-xs font-semibold ${getStatusTextClass(claim.currentStatusLabel)}`}>
              {claim.currentStatusLabel}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100 text-xs">
            <div>
              <div className="text-slate-500">Current Responsible Stakeholder</div>
              <div className="font-semibold text-slate-900 mt-1 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-blue-700" />
                {claim.currentOwner}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Last Updated Timestamp</div>
              <div className="font-mono font-medium text-slate-800 mt-1 tabular-nums">
                {formatDateTime(claim.lastUpdated)}
              </div>
            </div>
            <div className="sm:col-span-2">
              <div className="text-slate-500">Pending Action</div>
              <div className="font-medium text-slate-900 mt-1">{claim.pendingAction}</div>
            </div>
          </div>
        </div>

        {/* Delay Explanation Panel */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-display font-semibold text-slate-900 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-700" />
            Exact Reason for Delay &amp; Next Required Action
          </h2>
          <p className="text-xs text-slate-700 leading-relaxed">{claim.reasonForDelay}</p>
          <div className="pt-2 border-t border-slate-100 text-xs">
            <span className="text-slate-500 font-medium">Next Required Action: </span>
            <span className="text-slate-900 font-semibold">{claim.nextExpectedAction}</span>
          </div>
        </div>
      </div>

      {/* Hospital Response Form if Query / Missing Docs Open */}
      {(openRequests.length > 0 || claim.currentOwner === 'Hospital Administrator') && (
        <div className="bg-white border border-blue-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-semibold text-slate-900">
              Hospital Clarification / Query Response (Current Owner: {claim.currentOwner})
            </h3>
            <span className="text-xs font-mono text-amber-700">
              {openRequests.length} open request(s)
            </span>
          </div>
          {openRequests.map((req) => (
            <div key={req.id} className="text-xs bg-amber-50/60 border border-amber-200 rounded-lg p-3">
              <div className="font-semibold text-amber-900">
                Requested by {req.requestedBy} ({formatDateTime(req.requestedAt)}):
              </div>
              <p className="text-amber-800 mt-0.5">{req.customQuery}</p>
            </div>
          ))}
          {activeRole === 'Hospital Administrator' ? (
            <form onSubmit={handleRespond} className="space-y-2">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={responseText}
                  onChange={(e) => setResponseText(e.target.value)}
                  placeholder="Enter hospital response or confirm uploaded clarification..."
                  className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  required
                />
                <button
                  type="submit"
                  disabled={sending}
                  className="px-4 py-2 text-xs font-medium bg-[#0F253E] text-white rounded-lg hover:bg-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sending ? 'Submitting...' : 'Submit Hospital Response'}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Submitting a hospital response updates the stage to &ldquo;Hospital response received&rdquo; and returns claim ownership to the Insurance Reviewer.
              </p>
            </form>
          ) : (
            <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
              Awaiting response from <strong>Hospital Administrator</strong>. Once the hospital submits clarification or uploads requested documents, ownership automatically returns to the Insurance Reviewer.
            </div>
          )}
        </div>
      )}

      {/* 11-Stage Lifecycle Map */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-display font-semibold text-slate-900">
          11-Stage Claim Lifecycle Map
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {ALL_STAGES.map((stage, index) => {
            const isCurrent = claim.currentStage === stage;
            const isRecorded = completedStages.has(stage) || index < currentStageIndex;
            return (
              <div
                key={stage}
                className={`p-3 rounded-lg border text-xs ${
                  isCurrent
                    ? 'border-blue-600 bg-blue-50/60 text-slate-900'
                    : isRecorded
                      ? 'border-teal-200 bg-teal-50/30 text-slate-800'
                      : 'border-slate-200 bg-slate-50/50 text-slate-500'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-mono text-[11px] text-slate-400">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  {isCurrent ? (
                    <span className="text-[11px] font-semibold text-blue-700">Current</span>
                  ) : isRecorded ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                  ) : (
                    <Clock className="w-3.5 h-3.5 text-slate-300" />
                  )}
                </div>
                <div className="font-semibold">{stage}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Event History Timeline */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-display font-semibold text-slate-900">
            Recorded Event History ({claim.events.length} events)
          </h2>
          <span className="text-[11px] text-slate-400">
            Pre-seeded timestamps labeled as Demo; live actions record real ISO timestamps
          </span>
        </div>
        <div className="space-y-4">
          {[...claim.events].reverse().map((ev) => (
            <div
              key={ev.id}
              className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-4 border-b border-slate-100 last:border-0 last:pb-0"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-900">{ev.stage}</span>
                  <span className="text-slate-300">·</span>
                  <span className="text-slate-600">
                    {ev.actorName} ({ev.actorRole})
                  </span>
                </div>
                <p className="text-xs text-slate-700">{ev.summary}</p>
                {ev.details && (
                  <p className="text-xs text-slate-500 bg-slate-50 p-2 rounded border border-slate-100">
                    {ev.details}
                  </p>
                )}
              </div>
              <div className="text-[11px] font-mono text-slate-400 shrink-0 sm:text-right">
                <div>{formatDateTime(ev.timestamp)}</div>
                {ev.isSimulatedDemoTimestamp && (
                  <div className="text-[10px] text-slate-400">Simulated demo event</div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

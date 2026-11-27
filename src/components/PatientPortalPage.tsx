import React, { useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  FileWarning,
  HelpCircle,
  Send,
  Stethoscope,
  User,
} from 'lucide-react';
import type { Claim, Policy, SettlementEstimate } from '../types';
import { formatDate, formatINR, getStatusTextClass } from '../utils/format';

interface PatientPortalPageProps {
  claims: Claim[];
  policies: Policy[];
  selectedClaimId: string;
  onSelectClaimId: (id: string) => void;
  onAskPatientQuestion: (
    claimId: string,
    question: string
  ) => Promise<{ answer: string; origin: string }>;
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
}

const SUGGESTED_QUESTIONS = [
  'Why is my claim pending?',
  'Is my surgery covered?',
  'How much do I need to pay?',
  'What documents are missing?',
  'Who is currently processing my claim?',
];

export const PatientPortalPage: React.FC<PatientPortalPageProps> = ({
  claims,
  policies,
  selectedClaimId,
  onSelectClaimId,
  onAskPatientQuestion,
  onSimulateSettlement,
}) => {
  const claim = claims.find((c) => c.id === selectedClaimId) ?? claims[0];
  const policy = policies.find((p) => p.id === claim?.policyId);

  const [question, setQuestion] = useState('');
  const [qaHistory, setQaHistory] = useState<
    { question: string; answer: string; origin: string }[]
  >([]);
  const [asking, setAsking] = useState(false);

  // Settlement Estimator What-If State
  const [simInputs, setSimInputs] = useState({
    nonPayableExpenses: claim?.financials.nonPayableExpenses ?? 0,
    roomRatePerDay: claim?.financials.roomRatePerDay ?? 5000,
    roomDays: claim?.financials.roomDays ?? 3,
    coPaymentPercent: policy?.coPaymentPercent ?? 0,
    deductibleAmount: policy?.deductibleAmount ?? 0,
  });
  const [simResult, setSimResult] = useState<SettlementEstimate | null>(null);
  const [simulating, setSimulating] = useState(false);

  if (!claim) return null;

  const activeEstimate = simResult ?? claim.settlementEstimate;

  const handleAsk = async (qText: string) => {
    const trimmed = qText.trim();
    if (!trimmed) return;
    setAsking(true);
    try {
      const res = await onAskPatientQuestion(claim.id, trimmed);
      setQaHistory((prev) => [
        { question: trimmed, answer: res.answer, origin: res.origin },
        ...prev,
      ]);
      setQuestion('');
    } finally {
      setAsking(false);
    }
  };

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSimulating(true);
    try {
      const res = await onSimulateSettlement(claim.id, simInputs);
      setSimResult(res);
    } finally {
      setSimulating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900">
            Patient Communication & Transparency Portal
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Plain-language claim status, estimated insurer vs. patient liability, and policy-grounded answers
          </p>
        </div>
        <select
          value={claim.id}
          onChange={(e) => {
            const next = claims.find((c) => c.id === e.target.value);
            const nextPol = policies.find((p) => p.id === next?.policyId);
            onSelectClaimId(e.target.value);
            setQaHistory([]);
            setSimResult(null);
            if (next) {
              setSimInputs({
                nonPayableExpenses: next.financials.nonPayableExpenses,
                roomRatePerDay: next.financials.roomRatePerDay,
                roomDays: next.financials.roomDays,
                coPaymentPercent: nextPol?.coPaymentPercent ?? 0,
                deductibleAmount: nextPol?.deductibleAmount ?? 0,
              });
            }
          }}
          className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg"
        >
          {claims.map((c) => (
            <option key={c.id} value={c.id}>
              {c.patientName} · {c.id} ({c.procedure})
            </option>
          ))}
        </select>
      </div>

      {/* Patient Claim Snapshot */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div className="text-xs text-slate-500 font-mono">
              {claim.id} · Policy {claim.policyNumber}
            </div>
            <h2 className="text-lg font-display font-bold text-slate-900 mt-0.5">
              {claim.patientName} — {claim.procedure} at {claim.hospitalName}
            </h2>
            <p className="text-xs text-slate-600 mt-1">{claim.treatmentDetails}</p>
          </div>
          <div className="text-left md:text-right shrink-0">
            <div className="text-xs text-slate-500">Current Claim Status</div>
            <div className={`text-base font-display font-bold mt-0.5 ${getStatusTextClass(claim.currentStatusLabel)}`}>
              {claim.currentStatusLabel}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              Stage: {claim.currentStage}
            </div>
          </div>
        </div>

        {/* Financial Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-100">
            <div className="text-xs text-slate-500">Total Hospital Bill</div>
            <div className="text-xl font-display font-bold text-slate-900 mt-1 font-mono tabular-nums">
              {formatINR(activeEstimate.totalHospitalBill)}
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-100">
            <div className="text-xs text-slate-500">Estimated Eligible Amount</div>
            <div className="text-xl font-display font-bold text-slate-900 mt-1 font-mono tabular-nums">
              {formatINR(activeEstimate.eligibleAmount)}
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-teal-50/70 border border-teal-200">
            <div className="text-xs text-teal-800">Estimated Insurer Payment</div>
            <div className="text-xl font-display font-bold text-teal-800 mt-1 font-mono tabular-nums">
              {formatINR(activeEstimate.estimatedInsurerPayment)}
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-amber-50/70 border border-amber-200">
            <div className="text-xs text-amber-800">Estimated Patient Liability</div>
            <div className="text-xl font-display font-bold text-amber-800 mt-1 font-mono tabular-nums">
              {formatINR(activeEstimate.estimatedPatientPayment)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 text-xs">
          <div>
            <div className="text-slate-500 font-medium">Current Responsible Stakeholder</div>
            <div className="text-slate-900 font-semibold mt-1 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-blue-700" />
              {claim.currentOwner}
            </div>
          </div>
          <div>
            <div className="text-slate-500 font-medium">Pending Action</div>
            <div className="text-slate-800 mt-1">{claim.pendingAction}</div>
          </div>
          <div>
            <div className="text-slate-500 font-medium">Missing Documents</div>
            <div className="mt-1">
              {claim.preFlight.documentsMissing.length === 0 ? (
                <span className="text-teal-700 font-medium inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> None
                </span>
              ) : (
                <span className="text-amber-700 font-medium inline-flex items-center gap-1">
                  <FileWarning className="w-3.5 h-3.5" />
                  {claim.preFlight.documentsMissing.join(', ')}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Two-Column: AI Explanation Assistant + Deterministic Settlement Estimator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Patient AI Explanation Assistant */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900 flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-blue-700" />
              Plain-Language Claim Assistant
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ask questions about your claim status, policy coverage, missing documents, or out-of-pocket estimate. Answers are strictly grounded in your claim & policy records.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SUGGESTED_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={asking}
                onClick={() => handleAsk(q)}
                className="px-2.5 py-1.5 text-xs bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-800 border border-slate-200 rounded-lg transition-colors text-left"
              >
                {q}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk(question);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask a question about your claim..."
              className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              disabled={asking || !question.trim()}
              className="px-4 py-2 text-xs font-medium bg-[#0F253E] text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              {asking ? 'Answering...' : 'Ask'}
            </button>
          </form>

          <div className="space-y-3 max-h-80 overflow-y-auto pt-1">
            {qaHistory.length === 0 ? (
              <div className="text-xs text-slate-400 text-center py-4">
                Select a suggested question above or type your own to get a plain-language explanation.
              </div>
            ) : (
              qaHistory.map((item, idx) => (
                <div key={idx} className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                  <div className="font-semibold text-slate-900">Q: {item.question}</div>
                  <p className="text-slate-700 leading-relaxed">{item.answer}</p>
                  <div className="text-[10px] font-mono text-slate-400">
                    Grounded response ({item.origin})
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Deterministic Settlement Estimator */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-display font-semibold text-slate-900 flex items-center gap-2">
                <Calculator className="w-4 h-4 text-teal-700" />
                Deterministic Settlement Estimator
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Transparent step-by-step financial formula. Adjust assumptions to simulate liability.
              </p>
            </div>
            {simResult && (
              <button
                type="button"
                onClick={() => setSimResult(null)}
                className="text-xs text-blue-700 hover:underline"
              >
                Reset to Claim Baseline
              </button>
            )}
          </div>

          <form onSubmit={handleSimulate} className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Non-Payables (₹)</label>
              <input
                type="number"
                value={simInputs.nonPayableExpenses}
                onChange={(e) =>
                  setSimInputs({ ...simInputs, nonPayableExpenses: Number(e.target.value) || 0 })
                }
                className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Room Rate/Day (₹)</label>
              <input
                type="number"
                value={simInputs.roomRatePerDay}
                onChange={(e) =>
                  setSimInputs({ ...simInputs, roomRatePerDay: Number(e.target.value) || 0 })
                }
                className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Co-Payment (%)</label>
              <input
                type="number"
                value={simInputs.coPaymentPercent}
                onChange={(e) =>
                  setSimInputs({ ...simInputs, coPaymentPercent: Number(e.target.value) || 0 })
                }
                className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Deductible (₹)</label>
              <input
                type="number"
                value={simInputs.deductibleAmount}
                onChange={(e) =>
                  setSimInputs({ ...simInputs, deductibleAmount: Number(e.target.value) || 0 })
                }
                className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Room Days</label>
              <input
                type="number"
                value={simInputs.roomDays}
                onChange={(e) =>
                  setSimInputs({ ...simInputs, roomDays: Math.max(1, Number(e.target.value) || 1) })
                }
                className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={simulating}
                className="w-full px-3 py-1.5 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800"
              >
                {simulating ? 'Calculating...' : 'Recalculate'}
              </button>
            </div>
          </form>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1 font-mono text-[11px] text-slate-700">
            {activeEstimate.formulaBreakdown.map((step, i) => (
              <div key={i}>{step}</div>
            ))}
          </div>

          <p className="text-[11px] text-slate-500">{activeEstimate.disclaimer}</p>
        </div>
      </div>

      {/* Optional Medical Necessity Guideline Module */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-display font-semibold text-slate-900 flex items-center gap-2">
            <Stethoscope className="w-4 h-4 text-blue-700" />
            Medical Necessity & Length-of-Stay Guideline Check
          </h3>
          <span className="font-mono text-slate-500">
            Stay: {formatDate(claim.admissionDate)} – {formatDate(claim.dischargeDate)} (
            {claim.medicalNecessity.recordedLengthOfStayDays ?? '—'} days)
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
          <div>
            <div className="text-slate-500">Reference LOS Range</div>
            <div className="font-mono font-semibold text-slate-900 mt-0.5">
              {claim.medicalNecessity.referenceMinDays !== null
                ? `${claim.medicalNecessity.referenceMinDays}–${claim.medicalNecessity.referenceMaxDays} days`
                : 'Not listed'}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {claim.medicalNecessity.guidelineSource}
            </div>
          </div>
          <div className="md:col-span-2">
            <div className="text-slate-500">Clinical Advisory</div>
            <div className="text-slate-800 mt-0.5">{claim.medicalNecessity.advisoryNote}</div>
            {claim.medicalNecessity.clinicalConditions.length > 0 && (
              <div className="text-[11px] text-slate-500 mt-1">
                Typical clinical markers: {claim.medicalNecessity.clinicalConditions.join(' · ')}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

import type {
  BillingAnomaly,
  Claim,
  ClinicalGuidelineLOS,
  CoverageFinding,
  CrossDocFieldComparison,
  CrossDocObservation,
  DocumentCategory,
  MedicalNecessityCheck,
  Policy,
  PolicyClause,
  PreFlightCriterion,
  PreFlightResult,
  ReferenceProcedurePrice,
  SettlementEstimate,
} from '../src/types.ts';

export const REQUIRED_CLAIM_DOCUMENTS: DocumentCategory[] = [
  'Insurance Policy',
  'Patient Admission Form',
  'Doctor Prescription',
  'Diagnostic Reports',
  'Discharge Summary',
  'Hospital Invoice',
  'Pre-Authorization Form',
];

function findClause(policy: Policy | undefined, category: PolicyClause['category']): PolicyClause | undefined {
  return policy?.clauses.find((c) => c.category === category);
}

function diffDays(startIso: string, endIso: string): number | null {
  if (!startIso || !endIso) return null;
  const s = new Date(startIso);
  const e = new Date(endIso);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return null;
  const ms = e.getTime() - s.getTime();
  const days = Math.max(1, Math.round(ms / (1000 * 60 * 60 * 24)));
  return days;
}

function formatINR(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function evaluatePolicyRulesDeterministically(
  claim: Claim,
  policy: Policy | undefined
): CoverageFinding[] {
  const findings: CoverageFinding[] = [];

  if (!policy) {
    findings.push({
      id: `cov-${claim.id}-no-policy`,
      ruleEvaluated: 'Policy Record Availability',
      actualValue: claim.policyNumber || 'Not supplied',
      policyLimitOrCondition: 'Valid insurance policy schedule required',
      difference: 'Policy document unavailable',
      status: 'Unable to verify',
      exactPolicyClause: 'Unable to verify — no policy document linked to claim.',
      sourceDocument: 'Not supplied',
      sourceSection: null,
      sourcePage: null,
      explanation:
        'Coverage cannot be verified because a structured insurance policy document has not been linked or extracted.',
    });
    return findings;
  }

  const isUploadedPolicy = policy.dataOrigin !== 'pre-seeded-demo';

  // 1. Policy validity
  const validityClause = findClause(policy, 'validity');
  const admDate = claim.admissionDate ? new Date(claim.admissionDate) : null;
  const startDate = new Date(policy.startDate);
  const endDate = new Date(policy.endDate);
  let validityStatus: CoverageFinding['status'] = 'Unable to verify';
  let validityDiff = 'Admission date or policy dates missing';
  if (admDate && !Number.isNaN(admDate.getTime()) && !Number.isNaN(startDate.getTime()) && !Number.isNaN(endDate.getTime())) {
    if (policy.status === 'Active' && admDate >= startDate && admDate <= endDate) {
      validityStatus = 'Covered';
      validityDiff = 'Within active policy period';
    } else {
      validityStatus = 'Not covered under supplied evidence';
      validityDiff = `Admission (${claim.admissionDate}) outside active window or policy status is ${policy.status}`;
    }
  }
  findings.push({
    id: `cov-${claim.id}-validity`,
    ruleEvaluated: 'Policy Validity & Active Period',
    actualValue: `Admission ${claim.admissionDate || 'Unknown'} (${policy.status})`,
    policyLimitOrCondition: `${policy.startDate} to ${policy.endDate} (Active)`,
    difference: validityDiff,
    status: validityStatus,
    exactPolicyClause:
      validityClause?.text ??
      (isUploadedPolicy
        ? 'Unable to verify — policy validity clause not extracted from uploaded PDF.'
        : `Policy ${policy.policyNumber} is valid from ${policy.startDate} through ${policy.endDate} subject to premium realization.`),
    sourceDocument: validityClause?.documentName ?? policy.documentName,
    sourceSection: validityClause?.section ?? null,
    sourcePage: validityClause?.pageNumber ?? null,
    explanation:
      validityClause?.plainLanguageExplanation ??
      (validityStatus === 'Covered'
        ? 'The patient admission date falls squarely inside the active policy coverage dates.'
        : 'Policy coverage dates or active status could not be confirmed for the admission date.'),
  });

  // 2. Waiting period
  const waitingClause = findClause(policy, 'waiting_period');
  const hasWaitingEvidence = Boolean(waitingClause) || !isUploadedPolicy;
  const waitingMet = policy.policyTenureMonths >= policy.waitingPeriodMonths;
  findings.push({
    id: `cov-${claim.id}-waiting`,
    ruleEvaluated: 'Initial & Specific Illness Waiting Period',
    actualValue: `${policy.policyTenureMonths} months continuous tenure`,
    policyLimitOrCondition: `Minimum ${policy.waitingPeriodMonths} months`,
    difference: !hasWaitingEvidence
      ? 'Waiting period clause not found in uploaded policy'
      : waitingMet
        ? `+${policy.policyTenureMonths - policy.waitingPeriodMonths} months beyond minimum`
        : `Short by ${policy.waitingPeriodMonths - policy.policyTenureMonths} months`,
    status: !hasWaitingEvidence
      ? 'Unable to verify'
      : waitingMet
        ? 'Covered'
        : 'Requires human review',
    exactPolicyClause:
      waitingClause?.text ??
      (isUploadedPolicy
        ? 'Unable to verify — waiting period clause not found in supplied policy document.'
        : `Standard initial waiting period of ${policy.waitingPeriodMonths} months applies from policy inception.`),
    sourceDocument: waitingClause?.documentName ?? policy.documentName,
    sourceSection: waitingClause?.section ?? null,
    sourcePage: waitingClause?.pageNumber ?? null,
    explanation:
      waitingClause?.plainLanguageExplanation ??
      (!hasWaitingEvidence
        ? 'Unable to verify initial waiting period because no waiting-period clause was found in the uploaded policy.'
        : waitingMet
          ? 'In simple terms: your policy has been active long enough to pass the initial waiting period.'
          : 'Policy tenure is below the listed waiting period and requires human underwriter verification.'),
  });

  // 3. Pre-existing disease condition
  const pedClause = findClause(policy, 'pre_existing');
  const isPedPotentiallyApplicable =
    claim.procedure.toLowerCase().includes('knee') ||
    claim.diagnosis.toLowerCase().includes('osteoarthritis') ||
    claim.diagnosis.toLowerCase().includes('chronic');
  const pedCovered = !isPedPotentiallyApplicable || policy.policyTenureMonths >= policy.preExistingWaitingMonths;
  const pedStatus: CoverageFinding['status'] =
    isPedPotentiallyApplicable && isUploadedPolicy && !pedClause
      ? 'Unable to verify'
      : !isPedPotentiallyApplicable
        ? 'Covered'
        : pedCovered
          ? 'Conditionally covered'
          : 'Requires human review';
  findings.push({
    id: `cov-${claim.id}-ped`,
    ruleEvaluated: 'Pre-Existing Condition Window',
    actualValue: isPedPotentiallyApplicable
      ? `Chronic/degenerative indicator (${claim.diagnosis}); ${policy.policyTenureMonths}m tenure`
      : `Acute presentation (${claim.diagnosis})`,
    policyLimitOrCondition: `${policy.preExistingWaitingMonths} months waiting period for declared PED`,
    difference:
      pedStatus === 'Unable to verify'
        ? 'PED clause unavailable in supplied policy'
        : pedCovered
          ? 'Satisfied or acute condition'
          : `Tenure ${policy.policyTenureMonths}m < ${policy.preExistingWaitingMonths}m PED requirement`,
    status: pedStatus,
    exactPolicyClause:
      pedClause?.text ??
      (isUploadedPolicy
        ? 'Unable to verify — pre-existing disease clause not found in supplied policy document.'
        : `Pre-existing ailments and degenerative joint conditions carry a ${policy.preExistingWaitingMonths}-month waiting period unless continuous prior coverage is documented.`),
    sourceDocument: pedClause?.documentName ?? policy.documentName,
    sourceSection: pedClause?.section ?? null,
    sourcePage: pedClause?.pageNumber ?? null,
    explanation:
      pedClause?.plainLanguageExplanation ??
      (pedStatus === 'Unable to verify'
        ? 'Unable to verify pre-existing disease waiting terms from the uploaded policy.'
        : !isPedPotentiallyApplicable
          ? 'In simple terms: this is a sudden acute condition, so long pre-existing disease waiting rules do not block coverage.'
          : 'In simple terms: degenerative joint conditions require checking a 24-month waiting period and prior diagnostic reports.'),
  });

  // 4. Procedure coverage
  const procClause = findClause(policy, 'procedure');
  const exclClause = findClause(policy, 'exclusion');
  const lowerProc = (claim.procedure || '').toLowerCase();
  const matchedExclusion = policy.exclusions.find((ex) => lowerProc.includes(ex.toLowerCase()));
  const procStatus: CoverageFinding['status'] = !claim.procedure
    ? 'Unable to verify'
    : isUploadedPolicy && !procClause
      ? 'Unable to verify'
      : matchedExclusion
        ? 'Not covered under supplied evidence'
        : 'Covered';
  findings.push({
    id: `cov-${claim.id}-procedure`,
    ruleEvaluated: 'Procedure Eligibility Check',
    actualValue: claim.procedure || 'Not specified',
    policyLimitOrCondition: 'Medically necessary in-patient surgical hospitalization up to Sum Insured',
    difference: matchedExclusion
      ? `Matches exclusion: ${matchedExclusion}`
      : procStatus === 'Unable to verify'
        ? 'Surgical coverage clause unavailable'
        : 'Eligible in-patient procedure',
    status: procStatus,
    exactPolicyClause:
      procClause?.text ??
      (isUploadedPolicy
        ? 'Unable to verify — surgical procedure coverage clause not extracted from uploaded policy.'
        : 'In-patient surgical hospitalization expenses for medically necessary procedures are covered up to Sum Insured.'),
    sourceDocument: procClause?.documentName ?? policy.documentName,
    sourceSection: procClause?.section ?? null,
    sourcePage: procClause?.pageNumber ?? null,
    explanation:
      procClause?.plainLanguageExplanation ??
      (procStatus === 'Unable to verify'
        ? 'Unable to verify surgical procedure eligibility because no matching policy clause was extracted.'
        : matchedExclusion
          ? `The billed procedure matches a listed exclusion (${matchedExclusion}). Human reviewer confirmation required.`
          : 'In simple terms: the billed hospital surgery is an eligible in-patient treatment under this plan.'),
  });

  // 4b. Policy Exclusions check (explicit plain-language explanation)
  const hasExclusionEvidence = policy.exclusions.length > 0 || Boolean(exclClause);
  const exclStatus: CoverageFinding['status'] = !claim.procedure
    ? 'Unable to verify'
    : !hasExclusionEvidence
      ? 'Unable to verify'
      : matchedExclusion
        ? 'Not covered under supplied evidence'
        : 'Covered';
  findings.push({
    id: `cov-${claim.id}-exclusions`,
    ruleEvaluated: 'Policy Exclusions Screening',
    actualValue: claim.procedure || 'Not specified',
    policyLimitOrCondition:
      policy.exclusions.length > 0
        ? `Excluded items: ${policy.exclusions.join(', ')}`
        : 'Policy exclusion list required',
    difference: !hasExclusionEvidence
      ? 'Exclusion schedule unavailable'
      : matchedExclusion
        ? `Triggered exclusion: ${matchedExclusion}`
        : `Cleared against ${policy.exclusions.length} listed exclusion(s)`,
    status: exclStatus,
    exactPolicyClause:
      exclClause?.text ??
      (policy.exclusions.length > 0
        ? `Listed policy exclusions (${policy.exclusions.join('; ')}) are not payable under standard hospitalization benefits.`
        : 'Unable to verify — no exclusion schedule extracted from supplied policy.'),
    sourceDocument: exclClause?.documentName ?? policy.documentName,
    sourceSection: exclClause?.section ?? (policy.exclusions.length > 0 && !isUploadedPolicy ? 'General Exclusions Schedule' : null),
    sourcePage: exclClause?.pageNumber ?? null,
    explanation:
      exclClause?.plainLanguageExplanation ??
      (!hasExclusionEvidence
        ? 'Unable to verify exclusions because no exclusion list was found in the supplied policy.'
        : matchedExclusion
          ? `In simple terms: this procedure falls under the exclusion "${matchedExclusion}", so it requires formal human reviewer review.`
          : `In simple terms: this treatment is not on the policy exclusion list (${policy.exclusions.join(', ')}).`),
  });

  // 5. Room rent sub-limit
  const roomClause = findClause(policy, 'room_rent');
  const billedRate = claim.financials.roomRatePerDay;
  if (policy.roomRentLimitPerDay !== null) {
    const withinRoomLimit = billedRate <= policy.roomRentLimitPerDay;
    const excessPerDay = Math.max(0, billedRate - policy.roomRentLimitPerDay);
    findings.push({
      id: `cov-${claim.id}-room-rent`,
      ruleEvaluated: 'Room Rent Daily Sub-Limit',
      actualValue: `${formatINR(billedRate)} / day (${claim.financials.roomDays} days = ${formatINR(billedRate * claim.financials.roomDays)})`,
      policyLimitOrCondition: `${formatINR(policy.roomRentLimitPerDay)} / day maximum`,
      difference: withinRoomLimit
        ? `${formatINR(policy.roomRentLimitPerDay - billedRate)} / day under limit`
        : `+${formatINR(excessPerDay)} / day excess (${formatINR(excessPerDay * claim.financials.roomDays)} total excess)`,
      status: withinRoomLimit ? 'Covered' : 'Conditionally covered',
      exactPolicyClause:
        roomClause?.text ??
        (isUploadedPolicy
          ? `Room rent sub-limit recorded as ${formatINR(policy.roomRentLimitPerDay)}/day; exact clause text not extracted.`
          : `Illustrative room rent sub-limit: Room & boarding charges are capped at ${formatINR(policy.roomRentLimitPerDay)} per day.`),
      sourceDocument: roomClause?.documentName ?? policy.documentName,
      sourceSection: roomClause?.section ?? null,
      sourcePage: roomClause?.pageNumber ?? null,
      explanation: withinRoomLimit
        ? 'In simple terms: your daily hospital room charge is within the policy daily room limit.'
        : `In simple terms: the hospital billed ${formatINR(billedRate)}/day, which is ${formatINR(excessPerDay)}/day higher than your ${formatINR(policy.roomRentLimitPerDay)}/day cap. The ${formatINR(excessPerDay * claim.financials.roomDays)} difference is deducted from insurer payout.`,
    });
  } else {
    const roomVerified = Boolean(roomClause) || !isUploadedPolicy;
    findings.push({
      id: `cov-${claim.id}-room-rent`,
      ruleEvaluated: 'Room Rent Daily Sub-Limit',
      actualValue: `${formatINR(billedRate)} / day`,
      policyLimitOrCondition: roomVerified
        ? 'Single Private A/C Room (no fixed rupee cap)'
        : 'Room rent limit not specified in uploaded policy',
      difference: roomVerified ? 'Within standard room category' : 'Unable to verify room cap',
      status: roomVerified ? 'Covered' : 'Unable to verify',
      exactPolicyClause:
        roomClause?.text ??
        (isUploadedPolicy
          ? 'Unable to verify — room rent sub-limit clause not found in supplied policy document.'
          : 'Single Private A/C Room charges covered at actuals for network hospitalizations.'),
      sourceDocument: roomClause?.documentName ?? policy.documentName,
      sourceSection: roomClause?.section ?? null,
      sourcePage: roomClause?.pageNumber ?? null,
      explanation: roomVerified
        ? 'In simple terms: your plan covers a standard Single Private A/C room without a fixed daily rupee cap.'
        : 'Unable to verify room rent sub-limit because no room-rent clause was found in the uploaded policy.',
    });
  }

  // 6. Treatment sub-limit
  const subLimitClause = findClause(policy, 'sub_limit');
  const matchingSubLimitKey = Object.keys(policy.procedureSubLimits).find((key) =>
    lowerProc.includes(key.toLowerCase())
  );
  if (matchingSubLimitKey) {
    const cap = policy.procedureSubLimits[matchingSubLimitKey];
    const bill = claim.financials.declaredTotalBill;
    const withinCap = bill <= cap;
    findings.push({
      id: `cov-${claim.id}-sublimit`,
      ruleEvaluated: `Procedure Sub-Limit (${matchingSubLimitKey})`,
      actualValue: formatINR(bill),
      policyLimitOrCondition: `${formatINR(cap)} maximum per hospitalization`,
      difference: withinCap ? `${formatINR(cap - bill)} remaining` : `+${formatINR(bill - cap)} above cap`,
      status: withinCap ? 'Covered' : 'Conditionally covered',
      exactPolicyClause:
        subLimitClause?.text ??
        `Treatment sub-limit for ${matchingSubLimitKey} is capped at ${formatINR(cap)}.`,
      sourceDocument: subLimitClause?.documentName ?? policy.documentName,
      sourceSection: subLimitClause?.section ?? null,
      sourcePage: subLimitClause?.pageNumber ?? null,
      explanation: withinCap
        ? `In simple terms: the total claimed bill (${formatINR(bill)}) is within the ${formatINR(cap)} procedure limit.`
        : `In simple terms: this plan caps ${matchingSubLimitKey} at ${formatINR(cap)}. Because the bill is ${formatINR(bill)}, the ${formatINR(bill - cap)} excess is not covered by the insurer.`,
    });
  } else {
    // Compare overall bill vs Sum Insured / Remaining Balance
    const bill = claim.financials.declaredTotalBill;
    const withinSumInsured = bill <= policy.remainingBalance;
    findings.push({
      id: `cov-${claim.id}-suminsured`,
      ruleEvaluated: 'Sum Insured & Procedure Sub-Limit Check',
      actualValue: `${formatINR(bill)} claimed`,
      policyLimitOrCondition: `Sum Insured ${formatINR(policy.sumInsured)} (Remaining: ${formatINR(policy.remainingBalance)}; no procedure cap)`,
      difference: withinSumInsured
        ? `${formatINR(policy.remainingBalance - bill)} remaining under limit`
        : `+${formatINR(bill - policy.remainingBalance)} exceeds remaining Sum Insured`,
      status: withinSumInsured ? 'Covered' : 'Conditionally covered',
      exactPolicyClause:
        subLimitClause?.text ??
        procClause?.text ??
        `Medically necessary hospitalization is covered up to available Sum Insured of ${formatINR(policy.sumInsured)}.`,
      sourceDocument: (subLimitClause ?? procClause)?.documentName ?? policy.documentName,
      sourceSection: (subLimitClause ?? procClause)?.section ?? null,
      sourcePage: (subLimitClause ?? procClause)?.pageNumber ?? null,
      explanation: withinSumInsured
        ? `In simple terms: there is no special cap for ${claim.procedure || 'this procedure'}, and the ${formatINR(bill)} bill is well within your ${formatINR(policy.remainingBalance)} available Sum Insured.`
        : `In simple terms: the claimed amount exceeds your remaining Sum Insured by ${formatINR(bill - policy.remainingBalance)}.`,
    });
  }

  // 7. Co-payment & Deductible
  const copayClause = findClause(policy, 'copay');
  const hasCopayEvidence = Boolean(copayClause) || !isUploadedPolicy || policy.coPaymentPercent > 0 || policy.deductibleAmount > 0;
  findings.push({
    id: `cov-${claim.id}-copay`,
    ruleEvaluated: 'Co-Payment & Deductible Terms',
    actualValue: `${policy.coPaymentPercent}% co-pay · ${formatINR(policy.deductibleAmount)} deductible`,
    policyLimitOrCondition: `Mandatory ${policy.coPaymentPercent}% co-pay, ${formatINR(policy.deductibleAmount)} deductible`,
    difference: !hasCopayEvidence
      ? 'Cost-sharing clause unavailable'
      : policy.coPaymentPercent === 0 && policy.deductibleAmount === 0
        ? 'Zero cost-sharing'
        : 'Applied deterministically in settlement',
    status: hasCopayEvidence ? 'Covered' : 'Unable to verify',
    exactPolicyClause:
      copayClause?.text ??
      (isUploadedPolicy && !hasCopayEvidence
        ? 'Unable to verify — co-payment and deductible clause not found in supplied policy document.'
        : `Applicable co-payment of ${policy.coPaymentPercent}% and per-claim deductible of ${formatINR(policy.deductibleAmount)} apply to eligible expenses.`),
    sourceDocument: copayClause?.documentName ?? policy.documentName,
    sourceSection: copayClause?.section ?? null,
    sourcePage: copayClause?.pageNumber ?? null,
    explanation:
      copayClause?.plainLanguageExplanation ??
      (!hasCopayEvidence
        ? 'Unable to verify co-payment or deductible terms because no cost-sharing clause was extracted.'
        : policy.coPaymentPercent === 0 && policy.deductibleAmount === 0
          ? 'In simple terms: this plan has 0% co-payment and ₹0 deductible on covered network claims.'
          : `In simple terms: you pay the fixed ${formatINR(policy.deductibleAmount)} deductible first, plus ${policy.coPaymentPercent}% of the remaining eligible bill.`),
  });

  // 8. Network hospital status
  const networkClause = findClause(policy, 'network');
  const inNetworkMatch = policy.networkHospitals.some(
    (h) => h.toLowerCase() === (claim.hospitalName || '').toLowerCase()
  );
  let netStatus: CoverageFinding['status'] = 'Unable to verify';
  if (claim.hospitalNetworkStatus === 'In-Network' || inNetworkMatch) {
    netStatus = 'Covered';
  } else if (claim.hospitalNetworkStatus === 'Out-of-Network') {
    netStatus = 'Conditionally covered';
  }
  findings.push({
    id: `cov-${claim.id}-network`,
    ruleEvaluated: 'Network Hospital Verification',
    actualValue: `${claim.hospitalName || 'Not specified'} (${inNetworkMatch ? 'Listed in policy network' : claim.hospitalNetworkStatus})`,
    policyLimitOrCondition: 'Cashless eligibility requires active network empanelment',
    difference: netStatus === 'Covered' ? 'Empaneled cashless provider' : 'Network status unconfirmed in supplied schedule',
    status: netStatus,
    exactPolicyClause:
      networkClause?.text ??
      (isUploadedPolicy
        ? 'Unable to verify — network hospital clause not extracted from supplied policy document.'
        : 'Cashless hospitalization facility is available exclusively at empaneled network hospitals listed in the insurer schedule.'),
    sourceDocument: networkClause?.documentName ?? policy.documentName,
    sourceSection: networkClause?.section ?? null,
    sourcePage: networkClause?.pageNumber ?? null,
    explanation:
      netStatus === 'Covered'
        ? 'In simple terms: the treating hospital is part of the insurer cashless network.'
        : 'Unable to verify network empanelment automatically from the supplied policy evidence; human reviewer confirmation required.',
  });

  return findings;
}

const VALIDATED_FIELD_SPECS: {
  fieldKey: CrossDocFieldComparison['fieldKey'];
  label: string;
  getCoreValue: (claim: Claim) => string | number | null;
}[] = [
  { fieldKey: 'patientName', label: 'Patient Name', getCoreValue: (c) => c.patientName || null },
  { fieldKey: 'policyNumber', label: 'Policy Number', getCoreValue: (c) => c.policyNumber || null },
  { fieldKey: 'admissionDate', label: 'Admission Date', getCoreValue: (c) => c.admissionDate || null },
  { fieldKey: 'dischargeDate', label: 'Discharge Date', getCoreValue: (c) => c.dischargeDate || null },
  { fieldKey: 'diagnosis', label: 'Diagnosis', getCoreValue: (c) => c.diagnosis || null },
  { fieldKey: 'procedure', label: 'Procedure', getCoreValue: (c) => c.procedure || null },
  {
    fieldKey: 'totalBill',
    label: 'Bill Amount',
    getCoreValue: (c) => (c.financials.declaredTotalBill > 0 ? c.financials.declaredTotalBill : null),
  },
];

function normalizeFieldValue(fieldKey: CrossDocFieldComparison['fieldKey'], val: string | number): string {
  if (fieldKey === 'totalBill') {
    const num = Number(String(val).replace(/[^0-9.-]/g, ''));
    return Number.isFinite(num) ? String(Math.round(num)) : String(val).trim().toLowerCase();
  }
  return String(val).trim().toLowerCase().replace(/\s+/g, ' ');
}

function isBlankValue(val: string | number | null | undefined): boolean {
  if (val === null || val === undefined) return true;
  const s = String(val).trim();
  return s === '' || s.toLowerCase() === 'not found' || s.toLowerCase() === 'not supplied';
}

export function buildCrossDocumentValidation(claim: Claim): {
  fieldComparisons: CrossDocFieldComparison[];
  missingFields: string[];
} {
  const fieldComparisons: CrossDocFieldComparison[] = [];
  const missingFieldsSet = new Set<string>();

  for (const spec of VALIDATED_FIELD_SPECS) {
    const observations: CrossDocObservation[] = [];
    const matchingExtracted = claim.extractedFields.filter((ef) => ef.fieldKey === spec.fieldKey);

    for (const ef of matchingExtracted) {
      if (!isBlankValue(ef.value)) {
        observations.push({
          documentName: ef.sourceDocumentName,
          pageNumber: ef.pageNumber,
          value: ef.value,
        });
      }
    }

    const coreVal = spec.getCoreValue(claim);
    const coreNormalized = !isBlankValue(coreVal) ? normalizeFieldValue(spec.fieldKey, coreVal!) : null;

    if (observations.length === 0 && coreVal !== null && !isBlankValue(coreVal)) {
      observations.push({
        documentName: 'Claim Record Summary',
        pageNumber: null,
        value: coreVal,
      });
    } else if (observations.length > 0 && coreNormalized !== null) {
      const obsNorms = new Set(observations.map((o) => normalizeFieldValue(spec.fieldKey, o.value!)));
      if (!obsNorms.has(coreNormalized)) {
        observations.push({
          documentName: 'Claim Record Summary',
          pageNumber: null,
          value: coreVal,
        });
      }
    }

    const distinctNorms = new Map<string, CrossDocObservation[]>();
    for (const obs of observations) {
      if (isBlankValue(obs.value)) continue;
      const norm = normalizeFieldValue(spec.fieldKey, obs.value!);
      const list = distinctNorms.get(norm) ?? [];
      list.push(obs);
      distinctNorms.set(norm, list);
    }

    if (observations.length === 0) {
      missingFieldsSet.add(`${spec.label} (missing across uploaded documents)`);
      fieldComparisons.push({
        fieldKey: spec.fieldKey,
        label: spec.label,
        status: 'Missing',
        canonicalValue: null,
        observations: [],
        conflictingDocuments: [],
        detail: 'Missing — not found in supplied documents (never invented).',
      });
    } else if (distinctNorms.size > 1) {
      const conflictingDocuments = Array.from(new Set(observations.map((o) => o.documentName)));
      const detail = observations
        .map((o) => {
          const displayVal =
            spec.fieldKey === 'totalBill' && typeof o.value === 'number'
              ? formatINR(o.value)
              : String(o.value);
          return `${o.documentName}${o.pageNumber ? ` (p.${o.pageNumber})` : ''}: ${displayVal}`;
        })
        .join(' vs. ');

      fieldComparisons.push({
        fieldKey: spec.fieldKey,
        label: spec.label,
        status: 'Mismatch',
        canonicalValue: coreVal ?? observations[0].value,
        observations,
        conflictingDocuments,
        detail,
      });
    } else {
      const uniqueDocNames = Array.from(new Set(observations.map((o) => o.documentName)));
      fieldComparisons.push({
        fieldKey: spec.fieldKey,
        label: spec.label,
        status: 'Matched',
        canonicalValue: observations[0].value,
        observations,
        conflictingDocuments: [],
        detail:
          uniqueDocNames.length > 1
            ? `Consistent across ${uniqueDocNames.join(', ')}`
            : `Verified in ${uniqueDocNames[0]}`,
      });
    }
  }

  // Also capture any explicitly missing / "Not found" fields from uploaded/extracted fields or claim demographics
  for (const ef of claim.extractedFields) {
    if (isBlankValue(ef.value)) {
      missingFieldsSet.add(`${ef.label} (not found in ${ef.sourceDocumentName})`);
    }
  }
  if (claim.patientAge === null) {
    missingFieldsSet.add('Patient Age (not supplied)');
  }
  if (!claim.patientGender) {
    missingFieldsSet.add('Patient Gender (not supplied)');
  }

  return {
    fieldComparisons,
    missingFields: Array.from(missingFieldsSet),
  };
}

export function runBillingAuditDeterministically(
  claim: Claim,
  policy: Policy | undefined,
  referencePrices: ReferenceProcedurePrice[]
): BillingAnomaly[] {
  const anomalies: BillingAnomaly[] = [];
  const invoiceDocs = claim.documents.filter((d) => d.category === 'Hospital Invoice');
  const allLineItems = invoiceDocs.flatMap((doc) =>
    (doc.lineItems ?? []).map((item) => ({ ...item, docName: doc.fileName }))
  );

  // A1. Identical document hashes
  const seenHashes = new Map<string, string>();
  for (const doc of claim.documents) {
    if (!doc.sha256Hash) continue;
    const prev = seenHashes.get(doc.sha256Hash);
    if (prev) {
      anomalies.push({
        id: `anom-${claim.id}-hash-${doc.id}`,
        claimId: claim.id,
        category: 'Duplicate Detection',
        severity: 'High',
        description: `Identical file content hash detected between "${prev}" and "${doc.fileName}".`,
        evidence: `SHA-256 hash ${doc.sha256Hash.slice(0, 16)}... appears twice in claim packet.`,
        affectedDocument: doc.fileName,
        financialImpact: 0,
        recommendedAction: 'Verify whether the same document was uploaded twice and remove duplicate before assessment.',
        resolved: false,
      });
    } else {
      seenHashes.set(doc.sha256Hash, doc.fileName);
    }
  }

  // A2. Duplicate line items
  const lineKeyMap = new Map<string, typeof allLineItems>();
  for (const item of allLineItems) {
    const key = `${item.description.trim().toLowerCase()}|${item.unitPrice}|${item.quantity}`;
    const list = lineKeyMap.get(key) ?? [];
    list.push(item);
    lineKeyMap.set(key, list);
  }
  for (const [, items] of lineKeyMap.entries()) {
    if (items.length > 1) {
      const sample = items[0];
      const extraTotal = sample.lineTotal * (items.length - 1);
      anomalies.push({
        id: `anom-${claim.id}-dup-${sample.id}`,
        claimId: claim.id,
        category: 'Duplicate Detection',
        severity: 'Critical',
        description: `Repeated charge detected: "${sample.description}" billed ${items.length} times at ${formatINR(sample.unitPrice)} each.`,
        evidence: `${items.length} identical line entries found in ${sample.docName} (total duplicate value ${formatINR(extraTotal)}).`,
        affectedDocument: sample.docName,
        financialImpact: extraTotal,
        recommendedAction: 'Route to authorized human reviewer and request itemized clarification from hospital billing.',
        resolved: false,
      });
    }
  }

  // B. Arithmetic validation (qty * unitPrice vs lineTotal, sum vs declaredTotalBill)
  for (const item of allLineItems) {
    const expectedLine = Math.round(item.quantity * item.unitPrice + (item.taxAmount ?? 0));
    if (Math.abs(expectedLine - Math.round(item.lineTotal)) > 1) {
      anomalies.push({
        id: `anom-${claim.id}-math-line-${item.id}`,
        claimId: claim.id,
        category: 'Arithmetic Validation',
        severity: 'High',
        description: `Line-item arithmetic variance on "${item.description}".`,
        evidence: `Qty (${item.quantity}) × Unit Price (${formatINR(item.unitPrice)}) = ${formatINR(expectedLine)}, but line total shows ${formatINR(item.lineTotal)}.`,
        affectedDocument: item.docName,
        financialImpact: Math.abs(item.lineTotal - expectedLine),
        recommendedAction: 'Request corrected itemized invoice from hospital.',
        resolved: false,
      });
    }
  }

  if (allLineItems.length > 0) {
    const lineSum = allLineItems.reduce((acc, item) => acc + item.lineTotal, 0);
    const declared = claim.financials.declaredTotalBill;
    const diff = Math.abs(lineSum - declared);
    if (diff > 5) {
      anomalies.push({
        id: `anom-${claim.id}-math-total`,
        claimId: claim.id,
        category: 'Arithmetic Validation',
        severity: 'Critical',
        description: `Invoice line-item sum does not match declared total bill.`,
        evidence: `Sum of itemized charges is ${formatINR(lineSum)}, whereas declared invoice total is ${formatINR(declared)} (variance of ${formatINR(diff)}).`,
        affectedDocument: invoiceDocs[0]?.fileName ?? 'Hospital Invoice',
        financialImpact: diff,
        recommendedAction: 'Hold settlement and ask hospital billing desk for reconciled final invoice.',
        resolved: false,
      });
    }
  }

  // C. Cross-document mismatch across all 7 key fields (exact conflicting documents)
  const { fieldComparisons } = buildCrossDocumentValidation(claim);
  for (const comp of fieldComparisons) {
    if (comp.status !== 'Mismatch') continue;

    let financialImpact = 0;
    if (comp.fieldKey === 'totalBill') {
      const nums = comp.observations
        .map((o) => Number(String(o.value).replace(/[^0-9.-]/g, '')))
        .filter((n) => Number.isFinite(n));
      if (nums.length > 1) {
        financialImpact = Math.abs(Math.max(...nums) - Math.min(...nums));
      }
    }

    const severityMap: Record<CrossDocFieldComparison['fieldKey'], BillingAnomaly['severity']> = {
      patientName: 'High',
      policyNumber: 'High',
      admissionDate: 'High',
      dischargeDate: 'High',
      diagnosis: 'Medium',
      procedure: 'Medium',
      totalBill: 'High',
    };

    const actionMap: Record<CrossDocFieldComparison['fieldKey'], string> = {
      patientName: 'Verify patient identity against policy ID and admission record.',
      policyNumber: 'Confirm active policy certificate number across hospital and insurer records.',
      admissionDate: 'Clarify exact admission timestamp with hospital medical records.',
      dischargeDate: 'Reconcile discharge timestamp between Discharge Summary and Hospital Invoice.',
      diagnosis: 'Confirm clinical diagnosis wording with treating physician.',
      procedure: 'Confirm procedure coding consistency with treating physician.',
      totalBill: 'Reconcile pre-auth estimate or summary with final itemized invoice.',
    };

    anomalies.push({
      id: `anom-${claim.id}-mismatch-${comp.fieldKey}`,
      claimId: claim.id,
      category: 'Cross-Document Mismatch',
      severity: severityMap[comp.fieldKey],
      description: `${comp.label} differs across claim documents (${comp.conflictingDocuments.join(' vs. ')}).`,
      evidence: comp.detail,
      affectedDocument: comp.conflictingDocuments.join(' vs. '),
      financialImpact,
      recommendedAction: actionMap[comp.fieldKey],
      resolved: false,
    });
  }

  // D. Policy limit validation (Room rent & sub-limits)
  if (policy && policy.roomRentLimitPerDay !== null && claim.financials.roomRatePerDay > policy.roomRentLimitPerDay) {
    const excess = (claim.financials.roomRatePerDay - policy.roomRentLimitPerDay) * claim.financials.roomDays;
    anomalies.push({
      id: `anom-${claim.id}-room-limit`,
      claimId: claim.id,
      category: 'Policy Limit Validation',
      severity: 'Medium',
      description: `Daily room rent (${formatINR(claim.financials.roomRatePerDay)}/day) exceeds illustrative policy limit (${formatINR(policy.roomRentLimitPerDay)}/day).`,
      evidence: `${claim.financials.roomDays} days billed at ${formatINR(claim.financials.roomRatePerDay)}/day vs policy cap ${formatINR(policy.roomRentLimitPerDay)}/day.`,
      affectedDocument: invoiceDocs[0]?.fileName ?? 'Hospital Invoice',
      financialImpact: excess,
      recommendedAction: 'Apply deterministic room-rent cap deduction and notify patient/hospital of liability difference.',
      resolved: false,
    });
  }

  if (policy) {
    const lowerProc = (claim.procedure || '').toLowerCase();
    for (const [procKey, cap] of Object.entries(policy.procedureSubLimits)) {
      if (lowerProc.includes(procKey.toLowerCase()) && claim.financials.declaredTotalBill > cap) {
        const excess = claim.financials.declaredTotalBill - cap;
        anomalies.push({
          id: `anom-${claim.id}-sublimit-${procKey}`,
          claimId: claim.id,
          category: 'Policy Limit Validation',
          severity: 'Medium',
          description: `Total claim exceeds illustrative ${procKey} sub-limit of ${formatINR(cap)}.`,
          evidence: `Declared total ${formatINR(claim.financials.declaredTotalBill)} exceeds cap by ${formatINR(excess)}.`,
          affectedDocument: policy.documentName,
          financialImpact: excess,
          recommendedAction: 'Review policy sub-limit applicability and confirm estimated patient liability.',
          resolved: false,
        });
      }
    }
  }

  // E. Statistical anomalies against synthetic reference price table
  const refPrice = referencePrices.find((rp) =>
    (claim.procedure || '').toLowerCase().includes(rp.procedure.toLowerCase())
  );
  if (refPrice && claim.financials.declaredTotalBill > refPrice.typicalTotalMax * 1.2) {
    const excess = claim.financials.declaredTotalBill - refPrice.typicalTotalMax;
    anomalies.push({
      id: `anom-${claim.id}-stat-ref`,
      claimId: claim.id,
      category: 'Statistical Anomaly',
      severity: 'Low',
      description: `Total bill (${formatINR(claim.financials.declaredTotalBill)}) exceeds synthetic reference range (${formatINR(refPrice.typicalTotalMin)}–${formatINR(refPrice.typicalTotalMax)}) for ${refPrice.procedure}.`,
      evidence: `Variance of +${formatINR(excess)} above illustrative upper reference benchmark.`,
      affectedDocument: invoiceDocs[0]?.fileName ?? 'Hospital Invoice',
      financialImpact: excess,
      recommendedAction: 'Flag for reviewer clinical cost check (statistical deviation alone is not proof of error).',
      resolved: false,
    });
  }

  for (const item of allLineItems) {
    if (item.quantity >= 10 && item.category !== 'Medication') {
      anomalies.push({
        id: `anom-${claim.id}-stat-qty-${item.id}`,
        claimId: claim.id,
        category: 'Statistical Anomaly',
        severity: 'Medium',
        description: `Unusually high unit quantity (${item.quantity}) on non-medication item "${item.description}".`,
        evidence: `${item.quantity} units billed at ${formatINR(item.unitPrice)} each.`,
        affectedDocument: item.docName,
        financialImpact: item.lineTotal,
        recommendedAction: 'Verify clinical consumption log with ward nursing chart.',
        resolved: false,
      });
    }
  }

  return anomalies;
}

export function calculateSettlementDeterministically(
  claim: Claim,
  policy: Policy | undefined,
  overrides?: {
    nonPayableExpenses?: number;
    roomRatePerDay?: number;
    roomDays?: number;
    coPaymentPercent?: number;
    deductibleAmount?: number;
  }
): SettlementEstimate {
  const totalHospitalBill = Math.max(0, claim.financials.declaredTotalBill);
  const nonPayableAmount = Math.max(0, overrides?.nonPayableExpenses ?? claim.financials.nonPayableExpenses);
  const roomDays = Math.max(0, overrides?.roomDays ?? claim.financials.roomDays);
  const roomRate = Math.max(0, overrides?.roomRatePerDay ?? claim.financials.roomRatePerDay);

  let roomRentAdjustment = 0;
  if (policy && policy.roomRentLimitPerDay !== null && roomRate > policy.roomRentLimitPerDay) {
    roomRentAdjustment = (roomRate - policy.roomRentLimitPerDay) * roomDays;
  }

  const afterNonPayableAndRoom = Math.max(0, totalHospitalBill - nonPayableAmount - roomRentAdjustment);

  let subLimitAdjustment = 0;
  if (policy) {
    const lowerProc = (claim.procedure || '').toLowerCase();
    for (const [procKey, cap] of Object.entries(policy.procedureSubLimits)) {
      if (lowerProc.includes(procKey.toLowerCase()) && afterNonPayableAndRoom > cap) {
        subLimitAdjustment = Math.max(subLimitAdjustment, afterNonPayableAndRoom - cap);
      }
    }
  }

  const eligibleAmount = Math.max(0, afterNonPayableAndRoom - subLimitAdjustment);
  const deductible = Math.max(0, overrides?.deductibleAmount ?? policy?.deductibleAmount ?? 0);
  const deductibleApplied = Math.min(eligibleAmount, deductible);
  const afterDeductible = Math.max(0, eligibleAmount - deductibleApplied);

  const coPayPct = Math.max(0, Math.min(100, overrides?.coPaymentPercent ?? policy?.coPaymentPercent ?? 0));
  const coPaymentApplied = Math.round((afterDeductible * coPayPct) / 100);
  const afterCopay = Math.max(0, afterDeductible - coPaymentApplied);

  const remainingSumInsured = policy?.remainingBalance ?? afterCopay;
  const sumInsuredCapApplied = Math.max(0, afterCopay - remainingSumInsured);
  const estimatedInsurerPayment = Math.max(0, Math.min(afterCopay, remainingSumInsured));
  const estimatedPatientPayment = Math.max(0, totalHospitalBill - estimatedInsurerPayment);
  const policyAdjustmentsTotal = roomRentAdjustment + subLimitAdjustment + deductibleApplied + coPaymentApplied + sumInsuredCapApplied;

  const formulaBreakdown: string[] = [
    `1. Total Hospital Bill = ${formatINR(totalHospitalBill)}`,
    `2. Less Non-Payable Expenses = -${formatINR(nonPayableAmount)}`,
    `3. Less Room Rent Adjustment = -${formatINR(roomRentAdjustment)}${policy?.roomRentLimitPerDay ? ` (Cap ${formatINR(policy.roomRentLimitPerDay)}/day × ${roomDays}d)` : ''}`,
    `4. Less Procedure Sub-Limit Adjustment = -${formatINR(subLimitAdjustment)}`,
    `5. Eligible Amount = ${formatINR(eligibleAmount)}`,
    `6. Less Deductible = -${formatINR(deductibleApplied)}`,
    `7. Less Co-Payment (${coPayPct}%) = -${formatINR(coPaymentApplied)}`,
    `8. Sum Insured Cap Check (Remaining: ${formatINR(remainingSumInsured)}) = -${formatINR(sumInsuredCapApplied)}`,
    `9. Estimated Insurer Payment = ${formatINR(estimatedInsurerPayment)}`,
    `10. Estimated Patient Liability = ${formatINR(totalHospitalBill)} - ${formatINR(estimatedInsurerPayment)} = ${formatINR(estimatedPatientPayment)}`,
  ];

  return {
    totalHospitalBill,
    nonPayableAmount,
    roomRentAdjustment,
    subLimitAdjustment,
    eligibleAmount,
    deductibleApplied,
    coPaymentApplied,
    policyAdjustmentsTotal,
    sumInsuredCapApplied,
    estimatedInsurerPayment,
    estimatedPatientPayment,
    formulaBreakdown,
    disclaimer:
      'All monetary figures are deterministic estimates pending final authorized insurer assessment and original document verification.',
  };
}

export function runPreFlightValidationDeterministically(
  claim: Claim,
  policy: Policy | undefined,
  billingAnomalies: BillingAnomaly[],
  coverageFindings: CoverageFinding[]
): PreFlightResult {
  const presentCategories = new Set(claim.documents.map((d) => d.category));
  const documentsVerified = REQUIRED_CLAIM_DOCUMENTS.filter((cat) => presentCategories.has(cat));
  const documentsMissing = REQUIRED_CLAIM_DOCUMENTS.filter((cat) => !presentCategories.has(cat));

  const { fieldComparisons, missingFields } = buildCrossDocumentValidation(claim);

  const dataMismatches = fieldComparisons
    .filter((c) => c.status === 'Mismatch')
    .map((c) => ({
      field: c.label,
      details: c.detail,
      documents: c.conflictingDocuments,
    }));

  const mathOrDuplicateAnomalies = billingAnomalies.filter(
    (a) => a.category === 'Arithmetic Validation' || a.category === 'Duplicate Detection'
  );

  const policyIssues = coverageFindings
    .filter((f) => f.status !== 'Covered')
    .map((f) => `${f.ruleEvaluated}: ${f.status} (${f.difference})`);

  const humanInterventionItems: string[] = [];
  if (documentsMissing.length > 0) {
    humanInterventionItems.push(`Obtain missing required documents: ${documentsMissing.join(', ')}`);
  }
  for (const a of billingAnomalies.filter((x) => x.severity === 'Critical' || x.severity === 'High')) {
    humanInterventionItems.push(`${a.category} (${a.severity}): ${a.description}`);
  }
  for (const f of coverageFindings.filter(
    (x) => x.status === 'Requires human review' || x.status === 'Unable to verify' || x.status === 'Not covered under supplied evidence'
  )) {
    humanInterventionItems.push(`Policy check (${f.status}): ${f.ruleEvaluated}`);
  }

  const criteriaBreakdown: PreFlightCriterion[] = [
    {
      label: 'Required Document Completeness',
      passed: documentsMissing.length === 0,
      weight: 30,
      detail: `${documentsVerified.length}/${REQUIRED_CLAIM_DOCUMENTS.length} required document types verified`,
    },
    {
      label: 'Cross-Document Patient & Clinical Consistency',
      passed: dataMismatches.length === 0,
      weight: 20,
      detail:
        dataMismatches.length === 0
          ? 'Patient, dates, and procedure match across supplied documents'
          : `${dataMismatches.length} cross-document mismatch(es) detected`,
    },
    {
      label: 'Invoice Arithmetic & Duplicate Integrity',
      passed: mathOrDuplicateAnomalies.length === 0,
      weight: 25,
      detail:
        mathOrDuplicateAnomalies.length === 0
          ? 'Line items reconcile to declared invoice total with zero duplicates'
          : `${mathOrDuplicateAnomalies.length} arithmetic or duplicate anomaly(ies) detected`,
    },
    {
      label: 'Policy Clause & Sub-Limit Evaluation',
      passed: policy !== undefined && coverageFindings.every((f) => f.status === 'Covered'),
      weight: 15,
      detail:
        policy === undefined
          ? 'No active policy linked'
          : `${coverageFindings.filter((f) => f.status === 'Covered').length}/${coverageFindings.length} rules fully covered without conditions`,
    },
    {
      label: 'Admission & Discharge Timeline Validity',
      passed: Boolean(claim.admissionDate && claim.dischargeDate),
      weight: 10,
      detail:
        claim.admissionDate && claim.dischargeDate
          ? `${claim.admissionDate} to ${claim.dischargeDate}`
          : 'Missing admission or discharge date',
    },
  ];

  // Transparent completeness score (NOT approval probability)
  const docScore = Math.round((documentsVerified.length / REQUIRED_CLAIM_DOCUMENTS.length) * 30);
  const mismatchScore = dataMismatches.length === 0 ? 20 : Math.max(0, 20 - dataMismatches.length * 10);
  const mathScore = mathOrDuplicateAnomalies.length === 0 ? 25 : 0;
  const policyScore =
    policy === undefined
      ? 0
      : Math.round(
          (coverageFindings.filter((f) => f.status === 'Covered' || f.status === 'Conditionally covered').length /
            Math.max(1, coverageFindings.length)) *
            15
        );
  const timelineScore = claim.admissionDate && claim.dischargeDate ? 10 : 0;

  const readinessScore = Math.min(100, Math.max(0, docScore + mismatchScore + mathScore + policyScore + timelineScore));

  let recommendation: PreFlightResult['recommendation'] = 'Ready for reviewer assessment';
  if (mathOrDuplicateAnomalies.length > 0 || billingAnomalies.some((a) => a.severity === 'Critical')) {
    recommendation = 'Manual review required';
  } else if (documentsMissing.length > 0 || dataMismatches.length > 0) {
    recommendation = 'Additional information required';
  } else if (policyIssues.length > 0) {
    recommendation = 'Manual review required';
  }

  return {
    claimId: claim.id,
    readinessScore,
    recommendation,
    documentsVerified,
    documentsMissing,
    dataMismatches,
    fieldComparisons,
    missingFields,
    policyIssues,
    billingAnomaliesCount: billingAnomalies.length,
    humanInterventionItems,
    checkedAt: new Date().toISOString(),
    criteriaBreakdown,
  };
}

export function evaluateMedicalNecessityDeterministically(
  claim: Claim,
  guidelines: ClinicalGuidelineLOS[]
): MedicalNecessityCheck {
  const los = diffDays(claim.admissionDate, claim.dischargeDate);
  const match = guidelines.find((g) =>
    (claim.procedure || '').toLowerCase().includes(g.procedure.toLowerCase())
  );

  if (!match) {
    return {
      procedureName: claim.procedure || 'Unspecified Procedure',
      recordedLengthOfStayDays: los,
      referenceMinDays: null,
      referenceMaxDays: null,
      guidelineSource: 'Synthetic Reference Table — Procedure not listed',
      clinicalConditions: [],
      withinReferenceRange: null,
      advisoryNote:
        'No synthetic length-of-stay reference entry found for this procedure. Clinical review by medical officer recommended if stay appears extended.',
    };
  }

  const within = los !== null ? los >= match.minDays && los <= match.maxDays : null;
  let advisoryNote =
    'Recorded length of stay falls within the illustrative reference duration range.';
  if (los !== null && los > match.maxDays) {
    advisoryNote = `Recorded stay (${los} days) exceeds the typical reference range (${match.minDays}–${match.maxDays} days). Flagged for medical officer review — extended stay alone does not establish lack of medical necessity.`;
  } else if (los !== null && los < match.minDays) {
    advisoryNote = `Recorded stay (${los} days) is shorter than typical reference range (${match.minDays}–${match.maxDays} days); verify day-care or early discharge notes.`;
  }

  return {
    procedureName: match.procedure,
    recordedLengthOfStayDays: los,
    referenceMinDays: match.minDays,
    referenceMaxDays: match.maxDays,
    guidelineSource: match.guidelineSource,
    clinicalConditions: match.clinicalConditions,
    withinReferenceRange: within,
    advisoryNote,
  };
}

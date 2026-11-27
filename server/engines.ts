import type {
  BillingAnomaly,
  Claim,
  ClinicalGuidelineLOS,
  CoverageFinding,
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
      exactPolicyClause: 'No policy document linked to claim.',
      sourceDocument: 'Not supplied',
      sourcePage: null,
      explanation:
        'Coverage cannot be verified because a structured insurance policy document has not been linked or extracted.',
    });
    return findings;
  }

  // 1. Policy validity
  const validityClause = findClause(policy, 'validity');
  const admDate = claim.admissionDate ? new Date(claim.admissionDate) : null;
  const startDate = new Date(policy.startDate);
  const endDate = new Date(policy.endDate);
  let validityStatus: CoverageFinding['status'] = 'Unable to verify';
  let validityDiff = 'Admission date missing';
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
      `Policy ${policy.policyNumber} is valid from ${policy.startDate} through ${policy.endDate} subject to premium realization.`,
    sourceDocument: validityClause?.documentName ?? policy.documentName,
    sourcePage: validityClause?.pageNumber ?? 1,
    explanation:
      validityStatus === 'Covered'
        ? 'The patient admission date falls squarely inside the active policy coverage dates.'
        : 'Policy coverage dates or active status could not be confirmed for the admission date.',
  });

  // 2. Waiting period
  const waitingClause = findClause(policy, 'waiting_period');
  const waitingMet = policy.policyTenureMonths >= policy.waitingPeriodMonths;
  findings.push({
    id: `cov-${claim.id}-waiting`,
    ruleEvaluated: 'Initial & Specific Illness Waiting Period',
    actualValue: `${policy.policyTenureMonths} months continuous tenure`,
    policyLimitOrCondition: `Minimum ${policy.waitingPeriodMonths} months`,
    difference: waitingMet
      ? `+${policy.policyTenureMonths - policy.waitingPeriodMonths} months beyond minimum`
      : `Short by ${policy.waitingPeriodMonths - policy.policyTenureMonths} months`,
    status: waitingMet ? 'Covered' : 'Requires human review',
    exactPolicyClause:
      waitingClause?.text ??
      `Standard initial waiting period of ${policy.waitingPeriodMonths} months applies from policy inception.`,
    sourceDocument: waitingClause?.documentName ?? policy.documentName,
    sourcePage: waitingClause?.pageNumber ?? 2,
    explanation: waitingMet
      ? 'Policy tenure satisfies the standard waiting period threshold.'
      : 'Policy tenure is below the listed waiting period and requires human underwriter verification.',
  });

  // 3. Pre-existing disease condition
  const pedClause = findClause(policy, 'pre_existing');
  const isPedPotentiallyApplicable =
    claim.procedure.toLowerCase().includes('knee') ||
    claim.diagnosis.toLowerCase().includes('osteoarthritis') ||
    claim.diagnosis.toLowerCase().includes('chronic');
  const pedCovered = !isPedPotentiallyApplicable || policy.policyTenureMonths >= policy.preExistingWaitingMonths;
  findings.push({
    id: `cov-${claim.id}-ped`,
    ruleEvaluated: 'Pre-Existing Condition Window',
    actualValue: isPedPotentiallyApplicable
      ? `Chronic/degenerative indicator (${claim.diagnosis}); ${policy.policyTenureMonths}m tenure`
      : `Acute presentation (${claim.diagnosis})`,
    policyLimitOrCondition: `${policy.preExistingWaitingMonths} months waiting period for declared PED`,
    difference: pedCovered
      ? 'Satisfied or acute condition'
      : `Tenure ${policy.policyTenureMonths}m < ${policy.preExistingWaitingMonths}m PED requirement`,
    status: !isPedPotentiallyApplicable
      ? 'Covered'
      : pedCovered
        ? 'Conditionally covered'
        : 'Requires human review',
    exactPolicyClause:
      pedClause?.text ??
      `Pre-existing ailments and degenerative joint conditions carry a ${policy.preExistingWaitingMonths}-month waiting period unless continuous prior coverage is documented.`,
    sourceDocument: pedClause?.documentName ?? policy.documentName,
    sourcePage: pedClause?.pageNumber ?? 3,
    explanation: !isPedPotentiallyApplicable
      ? 'Diagnosis indicates an acute surgical event with no pre-existing condition trigger.'
      : 'Joint replacement / chronic diagnosis requires verification of symptom onset history and prior policy continuity.',
  });

  // 4. Procedure coverage & Exclusions
  const procClause = findClause(policy, 'procedure');
  const exclClause = findClause(policy, 'exclusion');
  const lowerProc = (claim.procedure || '').toLowerCase();
  const matchedExclusion = policy.exclusions.find((ex) => lowerProc.includes(ex.toLowerCase()));
  findings.push({
    id: `cov-${claim.id}-procedure`,
    ruleEvaluated: 'Procedure Eligibility & Exclusions Check',
    actualValue: claim.procedure || 'Not specified',
    policyLimitOrCondition: 'In-patient medically necessary surgery; not in policy exclusion list',
    difference: matchedExclusion ? `Matches exclusion: ${matchedExclusion}` : 'No policy exclusion matched',
    status: !claim.procedure
      ? 'Unable to verify'
      : matchedExclusion
        ? 'Not covered under supplied evidence'
        : 'Covered',
    exactPolicyClause:
      (matchedExclusion ? exclClause?.text : procClause?.text) ??
      'In-patient surgical hospitalization expenses for medically necessary procedures are covered up to Sum Insured.',
    sourceDocument: procClause?.documentName ?? policy.documentName,
    sourcePage: procClause?.pageNumber ?? 2,
    explanation: matchedExclusion
      ? `The billed procedure matches an illustrative exclusion item (${matchedExclusion}).`
      : 'The recorded surgical procedure is eligible as an in-patient hospitalization treatment and does not match listed exclusions.',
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
      actualValue: `${formatINR(billedRate)} / day (${claim.financials.roomDays} days)`,
      policyLimitOrCondition: `${formatINR(policy.roomRentLimitPerDay)} / day maximum`,
      difference: withinRoomLimit
        ? `${formatINR(policy.roomRentLimitPerDay - billedRate)} / day under limit`
        : `+${formatINR(excessPerDay)} / day excess (${formatINR(excessPerDay * claim.financials.roomDays)} total)`,
      status: withinRoomLimit ? 'Covered' : 'Conditionally covered',
      exactPolicyClause:
        roomClause?.text ??
        `Illustrative room rent sub-limit: Room & boarding charges are capped at ${formatINR(policy.roomRentLimitPerDay)} per day.`,
      sourceDocument: roomClause?.documentName ?? policy.documentName,
      sourcePage: roomClause?.pageNumber ?? 4,
      explanation: withinRoomLimit
        ? 'Billed daily room rate is within the policy room rent cap.'
        : 'Billed room rent exceeds the illustrative daily sub-limit; excess room charges are deducted in the settlement estimate and flagged for review.',
    });
  } else {
    findings.push({
      id: `cov-${claim.id}-room-rent`,
      ruleEvaluated: 'Room Rent Daily Sub-Limit',
      actualValue: `${formatINR(billedRate)} / day`,
      policyLimitOrCondition: 'Single Private A/C Room (no fixed rupee cap)',
      difference: 'Within standard room category',
      status: 'Covered',
      exactPolicyClause:
        roomClause?.text ??
        'Single Private A/C Room charges covered at actuals for network hospitalizations.',
      sourceDocument: roomClause?.documentName ?? policy.documentName,
      sourcePage: roomClause?.pageNumber ?? 4,
      explanation: 'Policy permits Single Private A/C Room without a restrictive daily rupee cap.',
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
        `Illustrative treatment sub-limit for ${matchingSubLimitKey} is capped at ${formatINR(cap)}.`,
      sourceDocument: subLimitClause?.documentName ?? policy.documentName,
      sourcePage: subLimitClause?.pageNumber ?? 5,
      explanation: withinCap
        ? 'Total billed amount falls within the illustrative procedure sub-limit.'
        : 'Total billed amount exceeds the illustrative procedure sub-limit; excess requires patient liability disclosure or reviewer confirmation.',
    });
  }

  // 7. Co-payment & Deductible
  const copayClause = findClause(policy, 'copay');
  findings.push({
    id: `cov-${claim.id}-copay`,
    ruleEvaluated: 'Co-Payment & Deductible Terms',
    actualValue: `${policy.coPaymentPercent}% co-pay · ${formatINR(policy.deductibleAmount)} deductible`,
    policyLimitOrCondition: `Mandatory ${policy.coPaymentPercent}% co-pay, ${formatINR(policy.deductibleAmount)} deductible`,
    difference:
      policy.coPaymentPercent === 0 && policy.deductibleAmount === 0
        ? 'Zero cost-sharing'
        : 'Applied deterministically in settlement',
    status: 'Covered',
    exactPolicyClause:
      copayClause?.text ??
      `Applicable co-payment of ${policy.coPaymentPercent}% and per-claim deductible of ${formatINR(policy.deductibleAmount)} apply to eligible expenses.`,
    sourceDocument: copayClause?.documentName ?? policy.documentName,
    sourcePage: copayClause?.pageNumber ?? 5,
    explanation: 'Co-payment and deductible percentages are deterministically applied after eligible expense calculation.',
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
    actualValue: `${claim.hospitalName} (${inNetworkMatch ? 'Listed in policy network' : claim.hospitalNetworkStatus})`,
    policyLimitOrCondition: 'Cashless eligibility requires active network empanelment',
    difference: netStatus === 'Covered' ? 'Empaneled cashless provider' : 'Network status unconfirmed in supplied schedule',
    status: netStatus,
    exactPolicyClause:
      networkClause?.text ??
      'Cashless hospitalization facility is available exclusively at empaneled network hospitals listed in the insurer schedule.',
    sourceDocument: networkClause?.documentName ?? policy.documentName,
    sourcePage: networkClause?.pageNumber ?? 6,
    explanation:
      netStatus === 'Covered'
        ? 'Hospital appears in the supplied network directory for cashless processing.'
        : 'Supplied policy evidence does not confirm network empanelment for this hospital; unable to verify cashless eligibility automatically.',
  });

  return findings;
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

  // C. Cross-document mismatch (extracted fields vs claim summary)
  const patientNames = new Set<string>();
  const procedures = new Set<string>();
  const admDates = new Set<string>();
  const invoiceTotals = new Set<number>();

  for (const field of claim.extractedFields) {
    if (field.value === null || field.value === '' || field.value === 'Not found') continue;
    if (field.fieldKey === 'patientName') patientNames.add(String(field.value).trim());
    if (field.fieldKey === 'procedure') procedures.add(String(field.value).trim());
    if (field.fieldKey === 'admissionDate') admDates.add(String(field.value).trim());
    if (field.fieldKey === 'totalBill' && typeof field.value === 'number') invoiceTotals.add(field.value);
  }
  if (claim.patientName) patientNames.add(claim.patientName.trim());
  if (claim.procedure) procedures.add(claim.procedure.trim());
  if (claim.admissionDate) admDates.add(claim.admissionDate.trim());
  if (claim.financials.declaredTotalBill) invoiceTotals.add(claim.financials.declaredTotalBill);

  if (patientNames.size > 1) {
    anomalies.push({
      id: `anom-${claim.id}-mismatch-name`,
      claimId: claim.id,
      category: 'Cross-Document Mismatch',
      severity: 'High',
      description: 'Patient name differs across supplied claim documents.',
      evidence: `Observed values: ${Array.from(patientNames).join(' vs. ')}.`,
      affectedDocument: 'Multiple Documents',
      financialImpact: 0,
      recommendedAction: 'Verify patient identity against policy ID and admission record.',
      resolved: false,
    });
  }

  if (procedures.size > 1) {
    anomalies.push({
      id: `anom-${claim.id}-mismatch-proc`,
      claimId: claim.id,
      category: 'Cross-Document Mismatch',
      severity: 'Medium',
      description: 'Procedure terminology varies across clinical and billing records.',
      evidence: `Observed values: ${Array.from(procedures).join(' vs. ')}.`,
      affectedDocument: 'Discharge Summary / Hospital Invoice',
      financialImpact: 0,
      recommendedAction: 'Confirm procedure coding consistency with treating physician.',
      resolved: false,
    });
  }

  if (admDates.size > 1) {
    anomalies.push({
      id: `anom-${claim.id}-mismatch-date`,
      claimId: claim.id,
      category: 'Cross-Document Mismatch',
      severity: 'High',
      description: 'Admission date mismatch detected across documents.',
      evidence: `Observed admission dates: ${Array.from(admDates).join(' vs. ')}.`,
      affectedDocument: 'Admission Form / Discharge Summary',
      financialImpact: 0,
      recommendedAction: 'Clarify exact admission timestamp with hospital medical records.',
      resolved: false,
    });
  }

  if (invoiceTotals.size > 1) {
    const vals = Array.from(invoiceTotals);
    anomalies.push({
      id: `anom-${claim.id}-mismatch-total`,
      claimId: claim.id,
      category: 'Cross-Document Mismatch',
      severity: 'High',
      description: 'Total bill figure differs between Pre-Authorization / Summary and Hospital Invoice.',
      evidence: `Observed bill totals: ${vals.map(formatINR).join(' vs. ')}.`,
      affectedDocument: 'Hospital Invoice / Pre-Authorization Form',
      financialImpact: Math.abs(Math.max(...vals) - Math.min(...vals)),
      recommendedAction: 'Reconcile pre-auth estimate with final itemized invoice.',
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

  const dataMismatches = billingAnomalies
    .filter((a) => a.category === 'Cross-Document Mismatch')
    .map((a) => ({
      field: a.description,
      details: a.evidence,
      documents: [a.affectedDocument],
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

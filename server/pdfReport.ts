import PDFDocument from 'pdfkit';
import type { Claim, Policy } from '../src/types.ts';

function inr(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return 'N/A';
  return `INR ${Math.round(amount).toLocaleString('en-IN')}`;
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return 'Not supplied';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

export function generateClaimPdfBuffer(claim: Claim, policy: Policy | undefined): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 44,
      info: {
        Title: `ClaimPilot AI Report - ${claim.id}`,
        Author: 'ClaimPilot AI',
        Subject: `Claim Summary & Audit Report for ${claim.patientName}`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;

    const sectionTitle = (title: string) => {
      if (doc.y > doc.page.height - 110) doc.addPage();
      doc.moveDown(0.7);
      doc
        .font('Helvetica-Bold')
        .fontSize(11)
        .fillColor('#0F253E')
        .text(title);
      doc
        .moveTo(doc.page.margins.left, doc.y + 2)
        .lineTo(doc.page.margins.left + pageWidth, doc.y + 2)
        .lineWidth(0.75)
        .strokeColor('#CBD5E1')
        .stroke();
      doc.moveDown(0.5);
    };

    const kvRow = (label: string, value: string) => {
      if (doc.y > doc.page.height - 70) doc.addPage();
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#475569').text(`${label}: `, { continued: true });
      doc.font('Helvetica').fontSize(9).fillColor('#0F172A').text(value);
    };

    // Header Banner
    doc
      .rect(doc.page.margins.left, doc.page.margins.top, pageWidth, 56)
      .fill('#0F253E');

    doc
      .font('Helvetica-Bold')
      .fontSize(16)
      .fillColor('#FFFFFF')
      .text(`ClaimPilot AI — Claim Summary & Audit Report`, doc.page.margins.left + 14, doc.page.margins.top + 12);

    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#CBD5E1')
      .text(
        `Claim ID: ${claim.id}  |  Generated: ${fmtDate(new Date().toISOString())}  |  Origin: ${claim.dataOrigin}`,
        doc.page.margins.left + 14,
        doc.page.margins.top + 34
      );

    doc.y = doc.page.margins.top + 68;
    doc.x = doc.page.margins.left;

    // 1. Current Status & Ownership
    sectionTitle('1. Current Status & Workflow Ownership');
    kvRow('Current Status', claim.currentStatusLabel);
    kvRow('Lifecycle Stage', claim.currentStage);
    kvRow('Priority', claim.priority);
    kvRow('Current Owner', claim.currentOwner);
    kvRow('Assigned Reviewer', claim.assignedReviewerName);
    kvRow('Pending Action', claim.pendingAction);
    kvRow('Reason for Delay / Hold', claim.reasonForDelay);
    kvRow('Next Expected Action', claim.nextExpectedAction);
    kvRow('Last Updated', fmtDate(claim.lastUpdated));

    // 2. Patient, Hospital & Policy Summary
    sectionTitle('2. Patient, Hospital & Policy Details');
    kvRow('Patient Name & ID', `${claim.patientName} (${claim.patientId})`);
    kvRow('Age / Gender', `${claim.patientAge ?? 'N/A'} yrs / ${claim.patientGender ?? 'N/A'}`);
    kvRow('Hospital & Network', `${claim.hospitalName} (${claim.hospitalNetworkStatus})`);
    kvRow('Diagnosis', claim.diagnosis);
    kvRow('Procedure', claim.procedure);
    kvRow('Hospitalization Dates', `${claim.admissionDate} to ${claim.dischargeDate}`);
    kvRow('Treating Physician', claim.doctorName);
    kvRow('Policy Number & Plan', `${claim.policyNumber}${policy ? ` (${policy.planName})` : ''}`);
    if (policy) {
      kvRow('Sum Insured / Remaining', `${inr(policy.sumInsured)} / ${inr(policy.remainingBalance)}`);
    }

    // 3. Financial & Deterministic Settlement Estimate
    sectionTitle('3. Financial Breakdown & Deterministic Settlement Estimate');
    const est = claim.settlementEstimate;
    kvRow('Declared Total Hospital Bill', inr(est.totalHospitalBill));
    kvRow('Non-Payable Expenses', inr(est.nonPayableAmount));
    kvRow('Room Rent Adjustment', inr(est.roomRentAdjustment));
    kvRow('Procedure Sub-Limit Adjustment', inr(est.subLimitAdjustment));
    kvRow('Eligible Amount', inr(est.eligibleAmount));
    kvRow('Deductible Applied', inr(est.deductibleApplied));
    kvRow('Co-Payment Applied', inr(est.coPaymentApplied));
    kvRow('Estimated Insurer Payment', inr(est.estimatedInsurerPayment));
    kvRow('Estimated Patient Liability', inr(est.estimatedPatientPayment));
    doc.moveDown(0.3);
    doc.font('Helvetica-Oblique').fontSize(8).fillColor('#64748B').text(est.disclaimer);

    // 4. Pre-Flight Completeness Validation
    sectionTitle('4. Pre-Flight Validation Readiness');
    const pf = claim.preFlight;
    kvRow('Completeness Score', `${pf.readinessScore}/100 (Documentation completeness metric, not approval probability)`);
    kvRow('Recommendation', pf.recommendation);
    kvRow('Documents Verified', pf.documentsVerified.join(', ') || 'None');
    kvRow('Documents Missing', pf.documentsMissing.join(', ') || 'None');
    if (pf.dataMismatches.length > 0) {
      kvRow(
        'Cross-Document Mismatches',
        pf.dataMismatches
          .map((m) => `${m.field} [${m.documents.join(' vs. ')}]: ${m.details}`)
          .join(' | ')
      );
    }
    if (pf.missingFields && pf.missingFields.length > 0) {
      kvRow('Missing Extracted Info', pf.missingFields.join(', '));
    }

    // 5. Billing Audit & Anomaly Findings
    sectionTitle(`5. Billing Audit & Anomaly Findings (${claim.billingAnomalies.length})`);
    doc
      .font('Helvetica-Oblique')
      .fontSize(8)
      .fillColor('#64748B')
      .text('Note: Audit anomalies are analytical indicators routed for human review and are not proof of fraud.');
    doc.moveDown(0.3);

    if (claim.billingAnomalies.length === 0) {
      doc.font('Helvetica').fontSize(9).fillColor('#0F766E').text('No billing anomalies detected.');
    } else {
      for (const anom of claim.billingAnomalies) {
        if (doc.y > doc.page.height - 95) doc.addPage();
        doc
          .font('Helvetica-Bold')
          .fontSize(9)
          .fillColor('#991B1B')
          .text(`[${anom.severity.toUpperCase()}] ${anom.category} (${anom.id})`);
        doc.font('Helvetica').fontSize(9).fillColor('#0F172A').text(`Description: ${anom.description}`);
        doc.font('Helvetica').fontSize(8.5).fillColor('#334155').text(`Evidence: ${anom.evidence}`);
        doc
          .font('Helvetica')
          .fontSize(8.5)
          .fillColor('#475569')
          .text(
            `Affected Document: ${anom.affectedDocument} | Financial Impact: ${anom.financialImpact > 0 ? inr(anom.financialImpact) : 'N/A'}`
          );
        doc.font('Helvetica').fontSize(8.5).fillColor('#1E3A5F').text(`Recommended Action: ${anom.recommendedAction}`);
        doc.moveDown(0.4);
      }
    }

    // 6. Policy Coverage Evaluation
    sectionTitle(`6. Policy Coverage Rule Evaluation (${claim.coverageFindings.length})`);
    for (const f of claim.coverageFindings) {
      if (doc.y > doc.page.height - 80) doc.addPage();
      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor('#0F172A')
        .text(`${f.ruleEvaluated} — ${f.status}`);
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor('#334155')
        .text(`Actual: ${f.actualValue} | Policy Condition: ${f.policyLimitOrCondition} | Diff: ${f.difference}`);
      const citationParts = [
        f.sourceDocument,
        f.sourceSection || null,
        f.sourcePage ? `p.${f.sourcePage}` : null,
      ].filter(Boolean);
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#475569')
        .text(`Citation (${citationParts.join(' · ')}): "${f.exactPolicyClause}"`);
      doc.moveDown(0.35);
    }

    // 7. Reviewer Decisions & Claim Journey Events
    sectionTitle('7. Reviewer Decisions & Claim Journey Timeline');
    if (claim.reviewerDecisions.length > 0) {
      for (const dec of claim.reviewerDecisions) {
        if (doc.y > doc.page.height - 70) doc.addPage();
        doc
          .font('Helvetica-Bold')
          .fontSize(9)
          .fillColor('#0F253E')
          .text(`Decision: ${dec.decision} by ${dec.reviewerName} (${fmtDate(dec.timestamp)})`);
        doc.font('Helvetica').fontSize(8.5).fillColor('#334155').text(`Comments: ${dec.comments}`);
        if (dec.policyCitations.length > 0) {
          doc.font('Helvetica').fontSize(8).fillColor('#64748B').text(`Citations: ${dec.policyCitations.join('; ')}`);
        }
        doc.moveDown(0.3);
      }
    } else {
      doc.font('Helvetica').fontSize(8.5).fillColor('#64748B').text('No final reviewer decision recorded yet.');
      doc.moveDown(0.3);
    }

    for (const ev of claim.events) {
      if (doc.y > doc.page.height - 60) doc.addPage();
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor('#0F172A')
        .text(
          `• [${fmtDate(ev.timestamp)}${ev.isSimulatedDemoTimestamp ? ' · Demo' : ''}] ${ev.stage} (${ev.actorName}): ${ev.summary}`
        );
    }

    doc.end();
  });
}

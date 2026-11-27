import { GoogleGenAI, Type } from '@google/genai';
import type {
  Claim,
  DocumentCategory,
  InvoiceLineItem,
  Policy,
  PolicyClause,
} from '../src/types.ts';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function isGeminiConfigured(): boolean {
  const apiKey = process.env.GEMINI_API_KEY;
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
}

export interface DocumentExtractionOutput {
  category: DocumentCategory;
  usedFallback: boolean;
  extractionSource: 'gemini-ai' | 'pdfjs-text' | 'deterministic-fallback';
  errorMessage?: string;
  fields: {
    fieldKey: string;
    label: string;
    section: 'patient' | 'hospital' | 'medical' | 'financial' | 'policy';
    value: string | number | null;
    pageNumber: number | null;
    confidence: number;
  }[];
  lineItems: InvoiceLineItem[];
  rawTextSummary: string;
}

const VALID_CATEGORIES: DocumentCategory[] = [
  'Insurance Policy',
  'Patient Admission Form',
  'Doctor Prescription',
  'Diagnostic Reports',
  'Discharge Summary',
  'Hospital Invoice',
  'Pre-Authorization Form',
];

function guessCategoryFromTextAndName(fileName: string, text: string): DocumentCategory {
  const combined = `${fileName} ${text}`.toLowerCase();
  if (combined.includes('invoice') || combined.includes('bill') || combined.includes('receipt')) {
    return 'Hospital Invoice';
  }
  if (combined.includes('discharge')) return 'Discharge Summary';
  if (combined.includes('diagnostic') || combined.includes('radiology') || combined.includes('x-ray') || combined.includes('mri') || combined.includes('lab') || combined.includes('usg') || combined.includes('cbc')) {
    return 'Diagnostic Reports';
  }
  if (combined.includes('prescription') || combined.includes('rx') || combined.includes('advised')) {
    return 'Doctor Prescription';
  }
  if (combined.includes('pre-auth') || combined.includes('preauth') || combined.includes('authorization')) {
    return 'Pre-Authorization Form';
  }
  if (combined.includes('policy') || combined.includes('sum insured') || combined.includes('sub-limit')) {
    return 'Insurance Policy';
  }
  return 'Patient Admission Form';
}

function deterministicRegexExtract(
  fileName: string,
  pages: { pageNumber: number; text: string }[]
): DocumentExtractionOutput {
  const fullText = pages.map((p) => p.text).join('\n');
  const category = guessCategoryFromTextAndName(fileName, fullText);
  const fields: DocumentExtractionOutput['fields'] = [];

  const matchField = (
    regex: RegExp,
    fieldKey: string,
    label: string,
    section: 'patient' | 'hospital' | 'medical' | 'financial' | 'policy',
    numeric = false
  ) => {
    for (const p of pages) {
      const m = p.text.match(regex);
      if (m && m[1]) {
        const raw = m[1].trim();
        const val = numeric ? Number(raw.replace(/[,₹\s]/g, '')) : raw;
        if (numeric && Number.isNaN(val)) continue;
        fields.push({
          fieldKey,
          label,
          section,
          value: val,
          pageNumber: p.pageNumber,
          confidence: 0.72,
        });
        return;
      }
    }
  };

  matchField(/Patient(?:\s*Name)?\s*[:\-]\s*([A-Za-z\s]{3,40})/i, 'patientName', 'Patient Name', 'patient');
  matchField(/Patient\s*ID\s*[:\-]\s*([A-Z0-9\-]{3,20})/i, 'patientId', 'Patient ID', 'patient');
  matchField(/Policy\s*(?:No|Number)\s*[:\-]\s*([A-Z0-9\-]{5,30})/i, 'policyNumber', 'Policy Number', 'policy');
  matchField(/Hospital\s*(?:Name)?\s*[:\-]\s*([A-Za-z\s]{4,50})/i, 'hospitalName', 'Hospital Name', 'hospital');
  matchField(/Diagnosis\s*[:\-]\s*([A-Za-z0-9\s,()\-]{4,70})/i, 'diagnosis', 'Diagnosis', 'medical');
  matchField(/Procedure\s*[:\-]\s*([A-Za-z0-9\s,()\-]{4,70})/i, 'procedure', 'Procedure', 'medical');
  matchField(/Admission\s*Date\s*[:\-]\s*(\d{4}-\d{2}-\d{2}|\d{2}[\/\-]\d{2}[\/\-]\d{4})/i, 'admissionDate', 'Admission Date', 'medical');
  matchField(/Discharge\s*Date\s*[:\-]\s*(\d{4}-\d{2}-\d{2}|\d{2}[\/\-]\d{2}[\/\-]\d{4})/i, 'dischargeDate', 'Discharge Date', 'medical');
  matchField(/(?:Total\s*Bill|Grand\s*Total|Invoice\s*Total)\s*[:\-]?\s*₹?\s*([\d,]{3,12})/i, 'totalBill', 'Total Bill', 'financial', true);

  return {
    category,
    usedFallback: true,
    extractionSource: fullText.trim().length > 0 ? 'pdfjs-text' : 'deterministic-fallback',
    fields,
    lineItems: [],
    rawTextSummary:
      fullText.slice(0, 280) ||
      `Processed ${fileName} locally (no embedded text layer detected; configure GEMINI_API_KEY for full OCR).`,
  };
}

export async function extractDocumentWithGemini(
  buffer: Buffer,
  mimeType: string,
  fileName: string,
  pdfPages: { pageNumber: number; text: string }[]
): Promise<DocumentExtractionOutput> {
  const ai = getGeminiClient();
  if (!ai) {
    const fallback = deterministicRegexExtract(fileName, pdfPages);
    return {
      ...fallback,
      errorMessage: 'GEMINI_API_KEY is not configured; used local PDF.js / deterministic parser.',
    };
  }

  const promptText = `You are a healthcare insurance document extraction assistant for ClaimPilot AI.
Analyze the attached file "${fileName}" (MIME: ${mimeType}).
${pdfPages.some((p) => p.text.length > 0) ? `Extracted PDF text by page:\n${pdfPages.map((p) => `--- Page ${p.pageNumber} ---\n${p.text.slice(0, 3500)}`).join('\n')}` : 'This file may be a scanned document or image. Perform OCR carefully.'}

Strict rules:
1. Classify the document into one of: ${VALID_CATEGORIES.join(', ')}.
2. Extract only information explicitly present in the document. NEVER invent, guess, or fabricate values. If a field is not present, omit it or set value to null.
3. Attribute every extracted field to its exact 1-indexed pageNumber when visible.
4. If this is a Hospital Invoice, extract itemized lineItems with description, category (Room, Consultation, Surgery, Medication, Diagnostics, Other), quantity, unitPrice, and lineTotal.`;

  try {
    const parts: any[] = [];
    if (
      mimeType.startsWith('image/') ||
      (mimeType === 'application/pdf' && buffer.byteLength <= 15 * 1024 * 1024)
    ) {
      parts.push({
        inlineData: {
          mimeType,
          data: buffer.toString('base64'),
        },
      });
    }
    parts.push({ text: promptText });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            category: { type: Type.STRING },
            rawTextSummary: { type: Type.STRING },
            fields: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  fieldKey: { type: Type.STRING },
                  label: { type: Type.STRING },
                  section: { type: Type.STRING },
                  valueString: { type: Type.STRING, nullable: true },
                  valueNumber: { type: Type.NUMBER, nullable: true },
                  pageNumber: { type: Type.INTEGER, nullable: true },
                  confidence: { type: Type.NUMBER },
                },
              },
            },
            lineItems: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  description: { type: Type.STRING },
                  category: { type: Type.STRING },
                  quantity: { type: Type.NUMBER },
                  unitPrice: { type: Type.NUMBER },
                  lineTotal: { type: Type.NUMBER },
                },
              },
            },
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    const category: DocumentCategory = VALID_CATEGORIES.includes(parsed.category)
      ? parsed.category
      : guessCategoryFromTextAndName(fileName, pdfPages.map((p) => p.text).join(' '));

    const allowedSections = new Set(['patient', 'hospital', 'medical', 'financial', 'policy']);
    const fields: DocumentExtractionOutput['fields'] = Array.isArray(parsed.fields)
      ? parsed.fields
          .map((f: any) => {
            const val =
              f.valueNumber !== null && f.valueNumber !== undefined
                ? f.valueNumber
                : f.valueString !== null && f.valueString !== undefined
                  ? f.valueString
                  : null;
            return {
              fieldKey: String(f.fieldKey || 'customField'),
              label: String(f.label || f.fieldKey || 'Field'),
              section: allowedSections.has(f.section) ? f.section : 'medical',
              value: val,
              pageNumber: typeof f.pageNumber === 'number' ? f.pageNumber : 1,
              confidence: typeof f.confidence === 'number' ? f.confidence : 0.9,
            };
          })
          .filter((f: any) => f.value !== null && f.value !== '' && f.value !== 'Not found')
      : [];

    const allowedLiCats = new Set(['Room', 'Consultation', 'Surgery', 'Medication', 'Diagnostics', 'Other']);
    const lineItems: InvoiceLineItem[] = Array.isArray(parsed.lineItems)
      ? parsed.lineItems.map((li: any, idx: number) => ({
          id: `li-ai-${Date.now()}-${idx}`,
          description: String(li.description || 'Itemized Service'),
          category: allowedLiCats.has(li.category) ? li.category : 'Other',
          quantity: Number(li.quantity) || 1,
          unitPrice: Number(li.unitPrice) || 0,
          lineTotal: Number(li.lineTotal) || 0,
          sourceDocumentName: fileName,
          pageNumber: 1,
        }))
      : [];

    return {
      category,
      usedFallback: false,
      extractionSource: 'gemini-ai',
      fields,
      lineItems,
      rawTextSummary: String(parsed.rawTextSummary || `AI extracted ${fields.length} structured fields from ${fileName}.`),
    };
  } catch (err: any) {
    console.warn('Gemini document extraction failed, falling back:', err?.message || err);
    const fallback = deterministicRegexExtract(fileName, pdfPages);
    return {
      ...fallback,
      errorMessage: `Gemini extraction fallback: ${err?.message || 'Service unavailable'}`,
    };
  }
}

export async function extractPolicyWithGemini(
  buffer: Buffer,
  mimeType: string,
  fileName: string,
  pdfPages: { pageNumber: number; text: string }[]
): Promise<{
  policy: Partial<Policy>;
  clauses: Omit<PolicyClause, 'id' | 'policyId'>[];
  usedFallback: boolean;
  errorMessage?: string;
}> {
  const ai = getGeminiClient();
  const fullText = pdfPages.map((p) => `[Page ${p.pageNumber}] ${p.text}`).join('\n');

  if (!ai) {
    const clauses: Omit<PolicyClause, 'id' | 'policyId'>[] = pdfPages
      .filter((p) => p.text.trim().length > 0)
      .slice(0, 8)
      .map((p, idx) => ({
        documentName: fileName,
        section: `Extracted Page ${p.pageNumber}`,
        pageNumber: p.pageNumber,
        title: `Policy Section ${idx + 1}`,
        text: p.text.slice(0, 420),
        plainLanguageExplanation: 'Extracted locally from policy text via PDF.js.',
        category: idx === 0 ? 'validity' : 'procedure',
      }));

    if (clauses.length === 0) {
      clauses.push({
        documentName: fileName,
        section: 'Page 1',
        pageNumber: 1,
        title: 'Uploaded Policy Document',
        text: 'No embedded text found in uploaded PDF; configure GEMINI_API_KEY for vision clause extraction.',
        plainLanguageExplanation: 'Unable to parse clauses without embedded text or Gemini vision.',
        category: 'validity',
      });
    }

    return {
      policy: {
        documentName: fileName,
        dataOrigin: 'deterministic-fallback',
      },
      clauses,
      usedFallback: true,
      errorMessage: 'GEMINI_API_KEY not configured; extracted text pages locally.',
    };
  }

  try {
    const parts: any[] = [];
    if (mimeType === 'application/pdf' && buffer.byteLength <= 15 * 1024 * 1024) {
      parts.push({ inlineData: { mimeType, data: buffer.toString('base64') } });
    }
    parts.push({
      text: `Analyze this health insurance policy PDF "${fileName}".
${fullText ? `Text extract:\n${fullText.slice(0, 12000)}` : ''}
Extract key structured policy parameters (only if present in document; otherwise null) and divide the policy into searchable clauses with exact quote text, section name, pageNumber, category (one of: validity, waiting_period, pre_existing, procedure, exclusion, room_rent, sub_limit, copay, deductible, network), and a plain-language explanation.`,
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            policyNumber: { type: Type.STRING, nullable: true },
            insurerName: { type: Type.STRING, nullable: true },
            planName: { type: Type.STRING, nullable: true },
            holderName: { type: Type.STRING, nullable: true },
            startDate: { type: Type.STRING, nullable: true },
            endDate: { type: Type.STRING, nullable: true },
            sumInsured: { type: Type.NUMBER, nullable: true },
            roomRentLimitPerDay: { type: Type.NUMBER, nullable: true },
            coPaymentPercent: { type: Type.NUMBER, nullable: true },
            deductibleAmount: { type: Type.NUMBER, nullable: true },
            waitingPeriodMonths: { type: Type.NUMBER, nullable: true },
            exclusions: { type: Type.ARRAY, items: { type: Type.STRING } },
            clauses: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  section: { type: Type.STRING },
                  pageNumber: { type: Type.INTEGER },
                  title: { type: Type.STRING },
                  text: { type: Type.STRING },
                  plainLanguageExplanation: { type: Type.STRING },
                  category: { type: Type.STRING },
                },
              },
            },
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    const validClauseCats = new Set([
      'validity',
      'waiting_period',
      'pre_existing',
      'procedure',
      'exclusion',
      'room_rent',
      'sub_limit',
      'copay',
      'deductible',
      'network',
    ]);

    const clauses: Omit<PolicyClause, 'id' | 'policyId'>[] = Array.isArray(parsed.clauses)
      ? parsed.clauses.map((c: any) => ({
          documentName: fileName,
          section: String(c.section || 'Policy Section'),
          pageNumber: Number(c.pageNumber) || 1,
          title: String(c.title || 'Policy Clause'),
          text: String(c.text || ''),
          plainLanguageExplanation: String(c.plainLanguageExplanation || ''),
          category: validClauseCats.has(c.category) ? c.category : 'procedure',
        }))
      : [];

    return {
      policy: {
        policyNumber: parsed.policyNumber || undefined,
        insurerName: parsed.insurerName || undefined,
        planName: parsed.planName || undefined,
        holderName: parsed.holderName || undefined,
        startDate: parsed.startDate || undefined,
        endDate: parsed.endDate || undefined,
        sumInsured: typeof parsed.sumInsured === 'number' ? parsed.sumInsured : undefined,
        roomRentLimitPerDay:
          typeof parsed.roomRentLimitPerDay === 'number' ? parsed.roomRentLimitPerDay : undefined,
        coPaymentPercent:
          typeof parsed.coPaymentPercent === 'number' ? parsed.coPaymentPercent : undefined,
        deductibleAmount:
          typeof parsed.deductibleAmount === 'number' ? parsed.deductibleAmount : undefined,
        waitingPeriodMonths:
          typeof parsed.waitingPeriodMonths === 'number' ? parsed.waitingPeriodMonths : undefined,
        exclusions: Array.isArray(parsed.exclusions) ? parsed.exclusions : undefined,
        documentName: fileName,
        dataOrigin: 'gemini-ai',
      },
      clauses,
      usedFallback: false,
    };
  } catch (err: any) {
    return {
      policy: { documentName: fileName, dataOrigin: 'deterministic-fallback' },
      clauses: pdfPages.slice(0, 6).map((p, i) => ({
        documentName: fileName,
        section: `Page ${p.pageNumber}`,
        pageNumber: p.pageNumber,
        title: `Policy Excerpt ${i + 1}`,
        text: p.text.slice(0, 400) || 'Text unavailable',
        plainLanguageExplanation: 'Local fallback extract (Gemini service unavailable).',
        category: 'procedure',
      })),
      usedFallback: true,
      errorMessage: err?.message || 'Gemini policy extraction failed',
    };
  }
}

export async function generateClaimSummaryWithGemini(
  claim: Claim,
  policy: Policy | undefined
): Promise<{ summary: string; origin: 'gemini-ai' | 'deterministic-fallback'; errorMessage?: string }> {
  const ai = getGeminiClient();
  const deterministicSummary = `Deterministic Assessment Summary for ${claim.id} (${claim.patientName} · ${claim.procedure} at ${claim.hospitalName}): Readiness score ${claim.preFlight.readinessScore}/100 (${claim.preFlight.recommendation}). Missing documents: ${claim.preFlight.documentsMissing.length > 0 ? claim.preFlight.documentsMissing.join(', ') : 'None'}. Billing anomalies: ${claim.billingAnomalies.length}. Estimated insurer liability: ₹${claim.settlementEstimate.estimatedInsurerPayment.toLocaleString('en-IN')} vs patient liability ₹${claim.settlementEstimate.estimatedPatientPayment.toLocaleString('en-IN')} (pending authorized human reviewer decision).`;

  if (!ai) {
    return {
      summary: deterministicSummary,
      origin: 'deterministic-fallback',
      errorMessage: 'GEMINI_API_KEY not configured.',
    };
  }

  try {
    const prompt = `Summarize this healthcare insurance claim objectively for an authorized human Insurance Reviewer.
Do NOT execute or recommend an automatic rejection; highlight verified evidence, missing documents, policy citations, and billing anomalies concisely in 3-4 sentences.

Claim ID: ${claim.id}
Patient: ${claim.patientName} (${claim.patientAge ?? 'Unknown'}y, ${claim.patientGender ?? 'Unknown'})
Hospital: ${claim.hospitalName} (${claim.hospitalNetworkStatus})
Diagnosis & Procedure: ${claim.diagnosis} / ${claim.procedure}
Admission: ${claim.admissionDate} to ${claim.dischargeDate}
Total Bill: ₹${claim.financials.declaredTotalBill}
Pre-Flight Recommendation: ${claim.preFlight.recommendation} (Score ${claim.preFlight.readinessScore}/100)
Missing Documents: ${claim.preFlight.documentsMissing.join(', ') || 'None'}
Billing Anomalies: ${claim.billingAnomalies.map((a) => `${a.severity}: ${a.description}`).join('; ') || 'None'}
Policy Findings: ${claim.coverageFindings.map((f) => `${f.ruleEvaluated}=${f.status}`).join('; ')}
Policy Plan: ${policy?.planName ?? 'Not linked'}
Settlement Estimate: Insurer ₹${claim.settlementEstimate.estimatedInsurerPayment}, Patient ₹${claim.settlementEstimate.estimatedPatientPayment}`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are an objective clinical & insurance claims analyst assisting an authorized human reviewer. Stick strictly to provided facts.',
      },
    });

    return {
      summary: (response.text ?? deterministicSummary).trim(),
      origin: 'gemini-ai',
    };
  } catch (err: any) {
    return {
      summary: deterministicSummary,
      origin: 'deterministic-fallback',
      errorMessage: err?.message || 'Gemini summary error',
    };
  }
}

export async function answerPatientQuestionWithGemini(
  claim: Claim,
  policy: Policy | undefined,
  question: string
): Promise<{ answer: string; origin: 'gemini-ai' | 'deterministic-fallback' }> {
  const ai = getGeminiClient();

  const buildGroundedFallback = (): string => {
    const q = question.toLowerCase();
    if (q.includes('why') && q.includes('pending')) {
      return `Your claim ${claim.id} is currently "${claim.currentStatusLabel}" (${claim.currentStage}) with ${claim.currentOwner}. Reason: ${claim.reasonForDelay} Next expected step: ${claim.nextExpectedAction}`;
    }
    if (q.includes('cover') || q.includes('surgery') || q.includes('policy')) {
      const procFinding = claim.coverageFindings.find((f) => f.ruleEvaluated.toLowerCase().includes('procedure'));
      return `Based on your policy (${policy?.planName ?? claim.policyNumber}), ${claim.procedure} status is "${procFinding?.status ?? 'Under review'}". ${procFinding?.explanation ?? ''} Note that all findings remain subject to final insurer review.`;
    }
    if (q.includes('pay') || q.includes('much') || q.includes('cost') || q.includes('liability')) {
      return `For your total hospital bill of ₹${claim.financials.declaredTotalBill.toLocaleString('en-IN')}, the current deterministic estimate shows an insurer payment of ₹${claim.settlementEstimate.estimatedInsurerPayment.toLocaleString('en-IN')} and an estimated patient liability of ₹${claim.settlementEstimate.estimatedPatientPayment.toLocaleString('en-IN')} (including ₹${claim.settlementEstimate.roomRentAdjustment.toLocaleString('en-IN')} room adjustment, ₹${claim.settlementEstimate.deductibleApplied.toLocaleString('en-IN')} deductible, and ₹${claim.settlementEstimate.coPaymentApplied.toLocaleString('en-IN')} co-payment). This is an estimate pending final insurer assessment.`;
    }
    if (q.includes('missing') || q.includes('document')) {
      return claim.preFlight.documentsMissing.length > 0
        ? `Currently missing documents for claim ${claim.id}: ${claim.preFlight.documentsMissing.join(', ')}. ${claim.pendingAction}`
        : `All required documents have been uploaded for claim ${claim.id}.`;
    }
    if (q.includes('who') || q.includes('processing')) {
      return `Your claim is currently owned by the ${claim.currentOwner} (${claim.currentOwner === 'Insurance Reviewer' ? claim.assignedReviewerName : claim.hospitalName}). Pending action: ${claim.pendingAction}.`;
    }
    return `Claim ${claim.id} for ${claim.procedure} at ${claim.hospitalName} is currently "${claim.currentStatusLabel}" with ${claim.currentOwner}. Estimated insurer payout is ₹${claim.settlementEstimate.estimatedInsurerPayment.toLocaleString('en-IN')} and estimated patient liability is ₹${claim.settlementEstimate.estimatedPatientPayment.toLocaleString('en-IN')} (pending final assessment).`;
  };

  if (!ai) {
    return {
      answer: buildGroundedFallback(),
      origin: 'deterministic-fallback',
    };
  }

  try {
    const context = `Claim ID: ${claim.id}
Patient: ${claim.patientName}
Hospital: ${claim.hospitalName}
Procedure: ${claim.procedure} (${claim.diagnosis})
Current Stage: ${claim.currentStage}
Current Status: ${claim.currentStatusLabel}
Current Owner: ${claim.currentOwner}
Pending Action: ${claim.pendingAction}
Reason for Delay: ${claim.reasonForDelay}
Next Expected Action: ${claim.nextExpectedAction}
Missing Documents: ${claim.preFlight.documentsMissing.join(', ') || 'None'}
Total Hospital Bill: ₹${claim.financials.declaredTotalBill}
Estimated Insurer Payment: ₹${claim.settlementEstimate.estimatedInsurerPayment}
Estimated Patient Payment: ₹${claim.settlementEstimate.estimatedPatientPayment}
Room Rent Adjustment: ₹${claim.settlementEstimate.roomRentAdjustment}
Sub-limit Adjustment: ₹${claim.settlementEstimate.subLimitAdjustment}
Deductible Applied: ₹${claim.settlementEstimate.deductibleApplied}
Co-payment Applied: ₹${claim.settlementEstimate.coPaymentApplied}
Coverage Findings: ${claim.coverageFindings.map((f) => `${f.ruleEvaluated}: ${f.status} (${f.explanation})`).join(' | ')}
Recent Events: ${claim.events.slice(-4).map((e) => `${e.timestamp} - ${e.stage}: ${e.summary}`).join(' | ')}`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Context:\n${context}\n\nPatient Question: ${question}`,
      config: {
        systemInstruction:
          'You are a clear, empathetic patient communication assistant for ClaimPilot AI. Answer ONLY using facts from the supplied context. Never invent coverage or claim status. Clearly state that monetary figures are estimates pending final insurer assessment. Keep answer concise (2-4 plain-language sentences).',
      },
    });

    return {
      answer: (response.text ?? buildGroundedFallback()).trim(),
      origin: 'gemini-ai',
    };
  } catch {
    return {
      answer: buildGroundedFallback(),
      origin: 'deterministic-fallback',
    };
  }
}

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  FileUp,
  HelpCircle,
  Info,
  Save,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import type { Claim, ClaimDocument, DocumentCategory, ExtractedField } from '../types';
import { formatBytes, formatDateTime, formatINR } from '../utils/format';

function formatExtractionSource(source: ClaimDocument['extractionSource']): string {
  switch (source) {
    case 'gemini-ai':
      return 'Gemini AI';
    case 'pdfjs-text':
      return 'Fallback Processing (PDF.js)';
    case 'deterministic-fallback':
      return 'Fallback Processing (Deterministic)';
    case 'pre-seeded-demo':
      return 'Pre-Seeded Demo';
    default:
      return source;
  }
}

interface DocumentIntelligencePageProps {
  claims: Claim[];
  selectedClaimId: string;
  onSelectClaimId: (id: string) => void;
  onUploadDocuments: (
    claimId: string,
    files: File[],
    category?: DocumentCategory
  ) => Promise<{ errorMessage?: string }>;
  onSaveClaimFields: (
    claimId: string,
    updates: Record<string, any>,
    extractedFields: ExtractedField[]
  ) => Promise<void>;
}

const DOC_CATEGORIES: DocumentCategory[] = [
  'Insurance Policy',
  'Patient Admission Form',
  'Doctor Prescription',
  'Diagnostic Reports',
  'Discharge Summary',
  'Hospital Invoice',
  'Pre-Authorization Form',
];

export const DocumentIntelligencePage: React.FC<DocumentIntelligencePageProps> = ({
  claims,
  selectedClaimId,
  onSelectClaimId,
  onUploadDocuments,
  onSaveClaimFields,
}) => {
  const claim = claims.find((c) => c.id === selectedClaimId) ?? claims[0];
  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const [categoryOverride, setCategoryOverride] = useState<string>('AUTO');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [editableFields, setEditableFields] = useState<ExtractedField[]>(
    claim?.extractedFields ?? []
  );
  const [coreEdits, setCoreEdits] = useState({
    patientName: claim?.patientName ?? '',
    patientId: claim?.patientId ?? '',
    patientAge: claim?.patientAge ?? '',
    patientGender: claim?.patientGender ?? '',
    policyNumber: claim?.policyNumber ?? '',
    hospitalName: claim?.hospitalName ?? '',
    diagnosis: claim?.diagnosis ?? '',
    procedure: claim?.procedure ?? '',
    admissionDate: claim?.admissionDate ?? '',
    dischargeDate: claim?.dischargeDate ?? '',
    doctorName: claim?.doctorName ?? '',
    treatmentDetails: claim?.treatmentDetails ?? '',
    roomCharges: claim?.financials.roomCharges ?? 0,
    consultationCharges: claim?.financials.consultationCharges ?? 0,
    surgeryCharges: claim?.financials.surgeryCharges ?? 0,
    medicationCharges: claim?.financials.medicationCharges ?? 0,
    diagnosticCharges: claim?.financials.diagnosticCharges ?? 0,
    otherExpenses: claim?.financials.otherExpenses ?? 0,
    declaredTotalBill: claim?.financials.declaredTotalBill ?? 0,
  });
  const [savingFields, setSavingFields] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!claim) return;
    setEditableFields(claim.extractedFields);
    setCoreEdits({
      patientName: claim.patientName,
      patientId: claim.patientId,
      patientAge: claim.patientAge ?? '',
      patientGender: claim.patientGender ?? '',
      policyNumber: claim.policyNumber,
      hospitalName: claim.hospitalName,
      diagnosis: claim.diagnosis,
      procedure: claim.procedure,
      admissionDate: claim.admissionDate,
      dischargeDate: claim.dischargeDate,
      doctorName: claim.doctorName,
      treatmentDetails: claim.treatmentDetails,
      roomCharges: claim.financials.roomCharges,
      consultationCharges: claim.financials.consultationCharges,
      surgeryCharges: claim.financials.surgeryCharges,
      medicationCharges: claim.financials.medicationCharges,
      diagnosticCharges: claim.financials.diagnosticCharges,
      otherExpenses: claim.financials.otherExpenses,
      declaredTotalBill: claim.financials.declaredTotalBill,
    });
  }, [claim]);

  if (!claim) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
        No claims available. Create a claim first to upload documents.
      </div>
    );
  }

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length > 0) {
      setQueuedFiles((prev) => [...prev, ...files]);
      setUploadError(null);
      setUploadNotice(null);
    }
    e.target.value = '';
  };

  const handleUpload = async () => {
    if (queuedFiles.length === 0) return;
    setUploading(true);
    setUploadProgress(25);
    setUploadError(null);
    setUploadNotice(null);

    try {
      const timer = setInterval(() => {
        setUploadProgress((p) => (p < 85 ? p + 12 : p));
      }, 250);
      const result = await onUploadDocuments(
        claim.id,
        queuedFiles,
        categoryOverride === 'AUTO' ? undefined : (categoryOverride as DocumentCategory)
      );
      clearInterval(timer);
      setUploadProgress(100);
      setQueuedFiles([]);
      setUploadNotice(
        result.errorMessage
          ? `Processed ${queuedFiles.length} file(s) with local fallback: ${result.errorMessage}`
          : `Successfully extracted and verified ${queuedFiles.length} document(s).`
      );
    } catch (err: any) {
      setUploadError(err?.message || 'Document upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleFieldValueChange = (id: string, value: string) => {
    setEditableFields((prev) =>
      prev.map((f) => {
        if (f.id !== id) return f;
        const parsed =
          typeof f.value === 'number' && value !== '' && !Number.isNaN(Number(value))
            ? Number(value)
            : value;
        return { ...f, value: parsed, editedByUser: true, verified: true };
      })
    );
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingFields(true);
    setSaveMessage(null);
    try {
      await onSaveClaimFields(
        claim.id,
        {
          patientName: coreEdits.patientName,
          patientId: coreEdits.patientId,
          patientAge: coreEdits.patientAge === '' ? null : Number(coreEdits.patientAge),
          patientGender: coreEdits.patientGender || null,
          policyNumber: coreEdits.policyNumber,
          hospitalName: coreEdits.hospitalName,
          diagnosis: coreEdits.diagnosis,
          procedure: coreEdits.procedure,
          admissionDate: coreEdits.admissionDate,
          dischargeDate: coreEdits.dischargeDate,
          doctorName: coreEdits.doctorName,
          treatmentDetails: coreEdits.treatmentDetails,
          financials: {
            roomCharges: Number(coreEdits.roomCharges) || 0,
            consultationCharges: Number(coreEdits.consultationCharges) || 0,
            surgeryCharges: Number(coreEdits.surgeryCharges) || 0,
            medicationCharges: Number(coreEdits.medicationCharges) || 0,
            diagnosticCharges: Number(coreEdits.diagnosticCharges) || 0,
            otherExpenses: Number(coreEdits.otherExpenses) || 0,
            declaredTotalBill: Number(coreEdits.declaredTotalBill) || 0,
          },
        },
        editableFields
      );
      setSaveMessage('Corrections saved and all pre-flight, billing, and policy checks recalculated.');
    } finally {
      setSavingFields(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Claim Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900">
            Smart Document Intelligence
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Multi-document PDF & image OCR extraction with page-level attribution and editable verification
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <label htmlFor="doc-claim-select" className="text-xs font-medium text-slate-500">
            Active Claim:
          </label>
          <select
            id="doc-claim-select"
            value={claim.id}
            onChange={(e) => onSelectClaimId(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-900"
          >
            {claims.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id} · {c.patientName} ({c.procedure})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Multi-File Upload Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900">
              Multi-Document Upload (PDF, PNG, JPG, JPEG)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload one or multiple medical/billing files. PDF.js extracts text pages and Gemini Vision processes scanned images and structured schemas.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <label className="text-xs text-slate-600 font-medium">Category:</label>
            <select
              value={categoryOverride}
              onChange={(e) => setCategoryOverride(e.target.value)}
              className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="AUTO">Auto-Detect via AI</option>
              {DOC_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="flex flex-col items-center justify-center border border-dashed border-slate-300 rounded-xl p-6 bg-slate-50/70 hover:bg-blue-50/30 hover:border-blue-400 cursor-pointer transition-colors">
          <UploadCloud className="w-7 h-7 text-blue-600 mb-2" />
          <span className="text-xs font-semibold text-slate-900">
            Select PDF or image files (up to 10 files, max 15 MB each)
          </span>
          <span className="text-[11px] text-slate-500 mt-1">
            Supports Insurance Policy, Admission Form, Prescription, Diagnostic Reports, Discharge Summary, Hospital Invoice, Pre-Auth
          </span>
          <input
            type="file"
            multiple
            accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
            onChange={handleFilePick}
            className="hidden"
          />
        </label>

        {queuedFiles.length > 0 && (
          <div className="space-y-3 pt-2">
            <div className="text-xs font-semibold text-slate-700">
              Queued for Processing ({queuedFiles.length} file{queuedFiles.length > 1 ? 's' : ''})
            </div>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {queuedFiles.map((f, idx) => (
                <div
                  key={`${f.name}-${idx}`}
                  className="px-3 py-2 flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FileUp className="w-4 h-4 text-blue-600 shrink-0" />
                    <span className="font-medium text-slate-800 truncate">{f.name}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-500 font-mono">{f.type || 'document'}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-500 font-mono">{formatBytes(f.size)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setQueuedFiles((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-xs text-red-600 hover:underline shrink-0"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>

            {uploading && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-600">
                  <span>Extracting pages, computing SHA-256 hash & running AI schema extraction...</span>
                  <span className="font-mono">{uploadProgress}%</span>
                </div>
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all duration-200"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleUpload}
                disabled={uploading}
                className="px-4 py-2 text-xs font-medium bg-[#0F253E] text-white rounded-lg hover:bg-slate-800 disabled:opacity-60 flex items-center gap-2"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {uploading ? 'Processing Documents...' : `Process & Extract ${queuedFiles.length} File(s)`}
              </button>
            </div>
          </div>
        )}

        {uploadNotice && (
          <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{uploadNotice}</span>
          </div>
        )}
        {uploadError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {uploadError}
          </div>
        )}
      </div>

      {/* Smart Document Validation: Cross-Document Consistency & Missing Data */}
      {(() => {
        const comparisons = claim.preFlight.fieldComparisons ?? [];
        const missingFields = claim.preFlight.missingFields ?? [];
        const mismatchedDocNames = new Set(
          comparisons.flatMap((c) => c.conflictingDocuments)
        );
        const mismatchCount = comparisons.filter((c) => c.status === 'Mismatch').length;

        return (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-display font-semibold text-slate-900">
                  Smart Document Validation &amp; Cross-Document Consistency ({claim.id})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Compares patient name, policy number, admission/discharge dates, diagnosis, procedure, and bill amount across uploaded documents. Missing fields are never invented.
                </p>
              </div>
              <div className="text-xs font-mono shrink-0">
                {mismatchCount === 0 ? (
                  <span className="text-teal-700 font-semibold">0 Mismatches Detected</span>
                ) : (
                  <span className="text-red-700 font-semibold">
                    {mismatchCount} Cross-Document Mismatch{mismatchCount > 1 ? 'es' : ''}
                  </span>
                )}
              </div>
            </div>

            {/* Missing Documents & Missing Extracted Info */}
            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 border-b border-slate-200 text-xs">
              <div className="p-4 space-y-1.5">
                <div className="font-semibold text-slate-800">Missing Required Documents</div>
                {claim.preFlight.documentsMissing.length === 0 ? (
                  <div className="text-teal-700 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    All 7 required document categories are present.
                  </div>
                ) : (
                  <ul className="space-y-1 text-amber-800">
                    {claim.preFlight.documentsMissing.map((docCat) => (
                      <li key={docCat} className="flex items-center gap-1.5 font-medium">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                        <span>Missing Document: {docCat}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="p-4 space-y-1.5">
                <div className="font-semibold text-slate-800">
                  Missing Information Across Packet
                </div>
                {missingFields.length === 0 ? (
                  <div className="text-teal-700 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    All core patient, clinical, and financial fields supplied.
                  </div>
                ) : (
                  <ul className="space-y-1 text-amber-800">
                    {missingFields.map((mf) => (
                      <li key={mf} className="flex items-center gap-1.5">
                        <HelpCircle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                        <span>{mf}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* 7-Field Cross-Document Comparison Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Compared Field</th>
                    <th className="py-2.5 px-4">Validation Status</th>
                    <th className="py-2.5 px-4">Observed Values by Document</th>
                    <th className="py-2.5 px-4">Conflicting Documents / Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {comparisons.map((comp) => (
                    <tr
                      key={comp.fieldKey}
                      className={comp.status === 'Mismatch' ? 'bg-red-50/40' : undefined}
                    >
                      <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                        {comp.label}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {comp.status === 'Matched' ? (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-teal-700">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            Matched
                          </span>
                        ) : comp.status === 'Mismatch' ? (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-red-700">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            Mismatch
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                            <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                            Missing
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 space-y-1">
                        {comp.observations.length === 0 ? (
                          <span className="text-amber-700 italic">Not found in documents</span>
                        ) : (
                          comp.observations.map((obs, idx) => (
                            <div
                              key={`${obs.documentName}-${idx}`}
                              className={`text-[11px] flex flex-wrap items-center gap-1.5 ${
                                comp.status === 'Mismatch' ? 'text-red-800 font-medium' : 'text-slate-700'
                              }`}
                            >
                              <span className="font-mono text-slate-500">
                                {obs.documentName}
                                {obs.pageNumber ? ` (p.${obs.pageNumber})` : ''}:
                              </span>
                              <span className="font-mono font-semibold tabular-nums">
                                {comp.fieldKey === 'totalBill' && typeof obs.value === 'number'
                                  ? formatINR(obs.value)
                                  : String(obs.value)}
                              </span>
                            </div>
                          ))
                        )}
                      </td>
                      <td className="py-3 px-4 text-[11px]">
                        {comp.status === 'Mismatch' ? (
                          <div className="space-y-0.5">
                            <div className="font-semibold text-red-700">
                              Conflicting files: {comp.conflictingDocuments.join(' vs. ')}
                            </div>
                            <div className="text-red-700">{comp.detail}</div>
                          </div>
                        ) : (
                          <span className="text-slate-600">{comp.detail}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Processed Document Repository inside same section or cleanly separated */}
            <div className="border-t border-slate-200">
              <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-display font-semibold text-slate-900">
                    Processed Claim Documents ({claim.documents.length})
                  </h3>
                </div>
                <span className="text-[11px] text-slate-500">
                  Extraction sources: Gemini AI or Fallback Processing
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                      <th className="py-2.5 px-4">File Name</th>
                      <th className="py-2.5 px-4">Category</th>
                      <th className="py-2.5 px-4">Extraction Source</th>
                      <th className="py-2.5 px-4 text-right">Pages</th>
                      <th className="py-2.5 px-4">SHA-256 Digest</th>
                      <th className="py-2.5 px-4">Validation</th>
                      <th className="py-2.5 px-4">Uploaded</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {claim.documents.map((doc) => {
                      const hasMismatch = mismatchedDocNames.has(doc.fileName);
                      return (
                        <tr
                          key={doc.id}
                          className={hasMismatch ? 'bg-red-50/40 hover:bg-red-50/60' : 'hover:bg-slate-50/70'}
                        >
                          <td className="py-3 px-4 font-medium text-slate-900">
                            <div className="flex items-center gap-2">
                              <FileText
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  hasMismatch ? 'text-red-600' : 'text-slate-400'
                                }`}
                              />
                              <span>{doc.fileName}</span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                              {doc.rawTextPreview}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{doc.category}</td>
                          <td className="py-3 px-4 text-[11px] whitespace-nowrap">
                            <span
                              className={`font-medium ${
                                doc.extractionSource === 'gemini-ai'
                                  ? 'text-blue-700'
                                  : doc.extractionSource === 'pre-seeded-demo'
                                    ? 'text-slate-600'
                                    : 'text-amber-700'
                              }`}
                            >
                              {formatExtractionSource(doc.extractionSource)}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">{doc.pageCount}</td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                            {doc.sha256Hash.slice(0, 12)}…
                          </td>
                          <td className="py-3 px-4 font-medium whitespace-nowrap">
                            {hasMismatch ? (
                              <span className="inline-flex items-center gap-1 text-red-700">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                Mismatch Flagged
                              </span>
                            ) : (
                              <span className="text-teal-700">{doc.processingStatus}</span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                            {formatDateTime(doc.uploadTimestamp)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Editable Structured Extraction Forms */}
      <form onSubmit={handleSaveAll} className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-display font-semibold text-slate-900">
              Structured Extracted Claim Data (Editable & Verified)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Correct any OCR or extraction discrepancy below. Saving automatically re-runs Pre-Flight, Billing Audit, and Policy Rules.
            </p>
          </div>
          <button
            type="submit"
            disabled={savingFields}
            className="px-4 py-2 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-60 flex items-center gap-2 shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            {savingFields ? 'Saving...' : 'Save Corrections & Re-Verify'}
          </button>
        </div>

        {saveMessage && (
          <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-800">
            {saveMessage}
          </div>
        )}

        {/* Core Claim Form Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Patient Name</label>
            <input
              type="text"
              value={coreEdits.patientName}
              onChange={(e) => setCoreEdits({ ...coreEdits, patientName: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Patient ID</label>
            <input
              type="text"
              value={coreEdits.patientId}
              onChange={(e) => setCoreEdits({ ...coreEdits, patientId: e.target.value })}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Age</label>
              <input
                type="number"
                value={coreEdits.patientAge}
                onChange={(e) => setCoreEdits({ ...coreEdits, patientAge: e.target.value })}
                placeholder="Not found"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Gender</label>
              <input
                type="text"
                value={coreEdits.patientGender}
                onChange={(e) => setCoreEdits({ ...coreEdits, patientGender: e.target.value })}
                placeholder="Not found"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Policy Number</label>
            <input
              type="text"
              value={coreEdits.policyNumber}
              onChange={(e) => setCoreEdits({ ...coreEdits, policyNumber: e.target.value })}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Hospital Name</label>
            <input
              type="text"
              value={coreEdits.hospitalName}
              onChange={(e) => setCoreEdits({ ...coreEdits, hospitalName: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Treating Doctor</label>
            <input
              type="text"
              value={coreEdits.doctorName}
              onChange={(e) => setCoreEdits({ ...coreEdits, doctorName: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Diagnosis</label>
            <input
              type="text"
              value={coreEdits.diagnosis}
              onChange={(e) => setCoreEdits({ ...coreEdits, diagnosis: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Procedure</label>
            <input
              type="text"
              value={coreEdits.procedure}
              onChange={(e) => setCoreEdits({ ...coreEdits, procedure: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Admission Date</label>
              <input
                type="date"
                value={coreEdits.admissionDate}
                onChange={(e) => setCoreEdits({ ...coreEdits, admissionDate: e.target.value })}
                className="w-full px-2.5 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Discharge Date</label>
              <input
                type="date"
                value={coreEdits.dischargeDate}
                onChange={(e) => setCoreEdits({ ...coreEdits, dischargeDate: e.target.value })}
                className="w-full px-2.5 py-2 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>
        </div>

        {/* Financial Breakdown Inputs */}
        <div className="pt-4 border-t border-slate-100">
          <h3 className="text-xs font-semibold text-slate-700 mb-3">
            Financial Line Summary (₹)
          </h3>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
            {(
              [
                ['roomCharges', 'Room'],
                ['consultationCharges', 'Consultation'],
                ['surgeryCharges', 'Surgery'],
                ['medicationCharges', 'Medication'],
                ['diagnosticCharges', 'Diagnostics'],
                ['otherExpenses', 'Other'],
                ['declaredTotalBill', 'Total Bill'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">{label}</label>
                <input
                  type="number"
                  value={coreEdits[key]}
                  onChange={(e) =>
                    setCoreEdits({ ...coreEdits, [key]: Number(e.target.value) || 0 })
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Document-Attributed Extracted Fields Table */}
        <div className="pt-4 border-t border-slate-100">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold text-slate-700">
              Page-Attributed Extracted Fields ({editableFields.length})
            </h3>
            <span className="text-[11px] text-slate-500 flex items-center gap-1">
              <Info className="w-3.5 h-3.5" />
              Missing values are never fabricated; empty fields show &quot;Not found&quot;.
            </span>
          </div>
          {editableFields.length === 0 ? (
            <div className="text-xs text-slate-500 py-4">
              No extracted fields yet. Upload documents above to populate structured field citations.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-3">Section</th>
                    <th className="py-2.5 px-3">Field</th>
                    <th className="py-2.5 px-3">Extracted Value (Editable)</th>
                    <th className="py-2.5 px-3">Source Document & Page</th>
                    <th className="py-2.5 px-3 text-right">Confidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {editableFields.map((ef) => (
                    <tr key={ef.id}>
                      <td className="py-2 px-3 capitalize text-slate-500">{ef.section}</td>
                      <td className="py-2 px-3 font-medium text-slate-800">{ef.label}</td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={ef.value === null ? '' : String(ef.value)}
                          placeholder="Not found"
                          onChange={(e) => handleFieldValueChange(ef.id, e.target.value)}
                          className="w-full px-2.5 py-1 text-xs border border-slate-200 rounded-md focus:border-blue-600 focus:outline-none"
                        />
                      </td>
                      <td className="py-2 px-3 text-[11px] text-slate-600 font-mono">
                        {ef.sourceDocumentName}
                        {ef.pageNumber ? ` · p. ${ef.pageNumber}` : ''}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                        {ef.editedByUser ? 'Edited' : `${Math.round(ef.confidence * 100)}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </form>
    </div>
  );
};

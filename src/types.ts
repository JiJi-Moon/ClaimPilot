export type UserRole = 'Hospital Administrator' | 'Insurance Reviewer' | 'Patient';

export interface UserAccount {
  id: string;
  name: string;
  role: UserRole;
  organization: string;
  title: string;
  email: string;
  linkedClaimId?: string;
}

export type ClaimStage =
  | 'Claim created'
  | 'Documents uploaded'
  | 'Document verification'
  | 'Pre-authorization assessment'
  | 'Additional information requested'
  | 'Hospital response received'
  | 'Insurance reviewer assessment'
  | 'Approval or rejection'
  | 'Discharge authorization'
  | 'Settlement processing'
  | 'Claim closed';

export type DocumentCategory =
  | 'Insurance Policy'
  | 'Patient Admission Form'
  | 'Doctor Prescription'
  | 'Diagnostic Reports'
  | 'Discharge Summary'
  | 'Hospital Invoice'
  | 'Pre-Authorization Form';

export interface ExtractedField {
  id: string;
  fieldKey: string;
  label: string;
  section: 'patient' | 'hospital' | 'medical' | 'financial' | 'policy';
  value: string | number | null;
  sourceDocumentId: string;
  sourceDocumentName: string;
  pageNumber: number | null;
  confidence: number;
  verified: boolean;
  editedByUser?: boolean;
}

export interface InvoiceLineItem {
  id: string;
  description: string;
  category: 'Room' | 'Consultation' | 'Surgery' | 'Medication' | 'Diagnostics' | 'Other';
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  taxAmount?: number;
  billedDate?: string;
  sourceDocumentName?: string;
  pageNumber?: number;
}

export interface ClaimDocument {
  id: string;
  claimId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  category: DocumentCategory;
  uploadTimestamp: string;
  processingStatus: 'Processed' | 'Processing' | 'Failed';
  extractionSource: 'gemini-ai' | 'pdfjs-text' | 'deterministic-fallback' | 'pre-seeded-demo';
  pageCount: number;
  sha256Hash: string;
  rawTextPreview: string;
  pages: { pageNumber: number; text: string }[];
  lineItems?: InvoiceLineItem[];
  extractedFieldsSummary?: Record<string, string | number | null>;
}

export interface PolicyClause {
  id: string;
  policyId: string;
  documentName: string;
  section: string;
  pageNumber: number;
  title: string;
  text: string;
  plainLanguageExplanation: string;
  category:
    | 'validity'
    | 'waiting_period'
    | 'pre_existing'
    | 'procedure'
    | 'exclusion'
    | 'room_rent'
    | 'sub_limit'
    | 'copay'
    | 'deductible'
    | 'network';
}

export interface Policy {
  id: string;
  policyNumber: string;
  insurerName: string;
  planName: string;
  holderName: string;
  startDate: string;
  endDate: string;
  status: 'Active' | 'Expired' | 'Pending';
  sumInsured: number;
  remainingBalance: number;
  roomRentLimitPerDay: number | null;
  procedureSubLimits: Record<string, number>;
  coPaymentPercent: number;
  deductibleAmount: number;
  waitingPeriodMonths: number;
  preExistingWaitingMonths: number;
  policyTenureMonths: number;
  exclusions: string[];
  networkHospitals: string[];
  documentName: string;
  dataOrigin: 'pre-seeded-demo' | 'gemini-ai' | 'deterministic-fallback';
  clauses: PolicyClause[];
}

export type CoverageStatus =
  | 'Covered'
  | 'Not covered under supplied evidence'
  | 'Conditionally covered'
  | 'Requires human review'
  | 'Unable to verify';

export interface CoverageFinding {
  id: string;
  ruleEvaluated: string;
  actualValue: string;
  policyLimitOrCondition: string;
  difference: string;
  status: CoverageStatus;
  exactPolicyClause: string;
  sourceDocument: string;
  sourceSection?: string | null;
  sourcePage: number | null;
  explanation: string;
}

export type AnomalyCategory =
  | 'Duplicate Detection'
  | 'Arithmetic Validation'
  | 'Cross-Document Mismatch'
  | 'Policy Limit Validation'
  | 'Statistical Anomaly';

export type AnomalySeverity = 'Low' | 'Medium' | 'High' | 'Critical';

export interface BillingAnomaly {
  id: string;
  claimId: string;
  category: AnomalyCategory;
  severity: AnomalySeverity;
  description: string;
  evidence: string;
  affectedDocument: string;
  financialImpact: number;
  recommendedAction: string;
  resolved: boolean;
}

export interface PreFlightCriterion {
  label: string;
  passed: boolean;
  weight: number;
  detail: string;
}

export interface CrossDocObservation {
  documentName: string;
  pageNumber: number | null;
  value: string | number | null;
}

export interface CrossDocFieldComparison {
  fieldKey:
    | 'patientName'
    | 'policyNumber'
    | 'admissionDate'
    | 'dischargeDate'
    | 'diagnosis'
    | 'procedure'
    | 'totalBill';
  label: string;
  status: 'Matched' | 'Mismatch' | 'Missing';
  canonicalValue: string | number | null;
  observations: CrossDocObservation[];
  conflictingDocuments: string[];
  detail: string;
}

export interface PreFlightResult {
  claimId: string;
  readinessScore: number;
  recommendation:
    | 'Ready for reviewer assessment'
    | 'Additional information required'
    | 'Manual review required';
  documentsVerified: DocumentCategory[];
  documentsMissing: DocumentCategory[];
  dataMismatches: { field: string; details: string; documents: string[] }[];
  fieldComparisons?: CrossDocFieldComparison[];
  missingFields?: string[];
  policyIssues: string[];
  billingAnomaliesCount: number;
  humanInterventionItems: string[];
  checkedAt: string;
  criteriaBreakdown: PreFlightCriterion[];
}

export interface ClaimEvent {
  id: string;
  claimId: string;
  stage: ClaimStage;
  timestamp: string;
  actorName: string;
  actorRole: UserRole | 'System';
  summary: string;
  details?: string;
  isSimulatedDemoTimestamp?: boolean;
}

export interface MissingDocumentRequest {
  id: string;
  claimId: string;
  requestedDocuments: DocumentCategory[];
  customQuery: string;
  requestedBy: string;
  requestedAt: string;
  status: 'Open' | 'Responded';
  responseNote?: string;
  respondedAt?: string;
}

export interface ReviewerDecision {
  id: string;
  claimId: string;
  decision: 'Approved' | 'Query Raised' | 'Rejected';
  reviewerId: string;
  reviewerName: string;
  comments: string;
  policyCitations: string[];
  timestamp: string;
}

export interface SettlementEstimate {
  totalHospitalBill: number;
  nonPayableAmount: number;
  roomRentAdjustment: number;
  subLimitAdjustment: number;
  eligibleAmount: number;
  deductibleApplied: number;
  coPaymentApplied: number;
  policyAdjustmentsTotal: number;
  sumInsuredCapApplied: number;
  estimatedInsurerPayment: number;
  estimatedPatientPayment: number;
  formulaBreakdown: string[];
  disclaimer: string;
}

export interface MedicalNecessityCheck {
  procedureName: string;
  recordedLengthOfStayDays: number | null;
  referenceMinDays: number | null;
  referenceMaxDays: number | null;
  guidelineSource: string;
  clinicalConditions: string[];
  withinReferenceRange: boolean | null;
  advisoryNote: string;
}

export interface Claim {
  id: string;
  patientName: string;
  patientId: string;
  patientAge: number | null;
  patientGender: string | null;
  policyId: string;
  policyNumber: string;
  hospitalName: string;
  hospitalNetworkStatus: 'In-Network' | 'Out-of-Network' | 'Unable to verify';
  diagnosis: string;
  procedure: string;
  admissionDate: string;
  dischargeDate: string;
  doctorName: string;
  treatmentDetails: string;
  financials: {
    roomCharges: number;
    roomDays: number;
    roomRatePerDay: number;
    consultationCharges: number;
    surgeryCharges: number;
    medicationCharges: number;
    diagnosticCharges: number;
    otherExpenses: number;
    nonPayableExpenses: number;
    declaredTotalBill: number;
  };
  currentStage: ClaimStage;
  currentStatusLabel:
    | 'Ready for Review'
    | 'Under Review'
    | 'Awaiting Documents'
    | 'Manual Investigation'
    | 'Approved'
    | 'Rejected';
  currentOwner: UserRole;
  pendingAction: string;
  reasonForDelay: string;
  nextExpectedAction: string;
  priority: 'Standard' | 'High' | 'Critical';
  assignedReviewerName: string;
  submittedAt: string;
  lastUpdated: string;
  dataOrigin: 'pre-seeded-demo' | 'user-created' | 'ai-analyzed';
  documents: ClaimDocument[];
  extractedFields: ExtractedField[];
  coverageFindings: CoverageFinding[];
  billingAnomalies: BillingAnomaly[];
  preFlight: PreFlightResult;
  events: ClaimEvent[];
  missingDocRequests: MissingDocumentRequest[];
  reviewerDecisions: ReviewerDecision[];
  settlementEstimate: SettlementEstimate;
  medicalNecessity: MedicalNecessityCheck;
  aiSummary: string;
  aiSummaryOrigin: 'pre-seeded-demo' | 'gemini-ai' | 'deterministic-fallback';
  evidenceQualityScore: number;
}

export interface NotificationItem {
  id: string;
  claimId: string;
  targetRole: UserRole | 'All';
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: string;
  action: string;
  targetId: string;
  details: string;
}

export interface ReferenceProcedurePrice {
  procedure: string;
  typicalTotalMin: number;
  typicalTotalMax: number;
  typicalRoomRateMax: number;
  typicalConsumablesMax: number;
}

export interface ClinicalGuidelineLOS {
  procedure: string;
  minDays: number;
  maxDays: number;
  guidelineSource: string;
  clinicalConditions: string[];
}

export interface AppDatabaseState {
  users: UserAccount[];
  policies: Policy[];
  claims: Claim[];
  notifications: NotificationItem[];
  auditLogs: AuditLogEntry[];
  referencePrices: ReferenceProcedurePrice[];
  clinicalGuidelines: ClinicalGuidelineLOS[];
}

export interface AuthUser {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  organization: string;
  title: string;
  linkedClaimId?: string;
}

export interface AuthRoleDescriptor {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  organization: string;
  title: string;
  linkedClaimId?: string;
  hasPassword: boolean;
}

export interface AuthStatusResponse {
  hasConfiguredAccounts: boolean;
  roles: AuthRoleDescriptor[];
}


import dotenv from 'dotenv';
import express from 'express';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  hashPassword,
  requireAuth,
  requireRoles,
  revokeSessionToken,
  signSessionToken,
  verifyPassword,
  type AuthenticatedRequest,
  type StoredCredential,
} from './server/auth.ts';
import {
  calculateSettlementDeterministically,
  REQUIRED_CLAIM_DOCUMENTS,
} from './server/engines.ts';
import {
  answerPatientQuestionWithGemini,
  extractDocumentWithGemini,
  extractPolicyWithGemini,
  generateClaimSummaryWithGemini,
  isGeminiConfigured,
} from './server/geminiService.ts';
import { computeSha256, extractPdfPages } from './server/pdfExtractor.ts';
import { generateClaimPdfBuffer } from './server/pdfReport.ts';
import {
  loadDatabase,
  recomputeClaimEngines,
  resetDatabaseToSeed,
  saveDatabase,
  type PersistedDatabase,
} from './server/store.ts';
import type {
  AuthUser,
  Claim,
  ClaimDocument,
  DocumentCategory,
  ExtractedField,
  Policy,
  UserRole,
} from './src/types.ts';

dotenv.config();

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
]);

const VALID_ROLES: UserRole[] = [
  'Hospital Administrator',
  'Insurance Reviewer',
  'Patient',
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024,
    files: 10,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const validExt = ['.pdf', '.png', '.jpg', '.jpeg'].includes(ext);
    if (ALLOWED_MIME_TYPES.has(file.mimetype) || validExt) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Allowed formats: PDF, PNG, JPG, JPEG.'));
    }
  },
});

function inferMimeType(file: Express.Multer.File): string {
  if (ALLOWED_MIME_TYPES.has(file.mimetype)) return file.mimetype;
  const ext = path.extname(file.originalname).toLowerCase();
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.png') return 'image/png';
  return 'image/jpeg';
}

function addAudit(
  actor: string,
  role: string,
  action: string,
  targetId: string,
  details: string
) {
  const db = loadDatabase();
  db.auditLogs.unshift({
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    actor,
    role,
    action,
    targetId,
    details,
  });
}

function sanitizeDatabaseForRole(db: PersistedDatabase, authUser: AuthUser) {
  const { authCredentials: _omit, ...publicDb } = db;
  if (authUser.role === 'Patient') {
    const targetClaimId = authUser.linkedClaimId || 'CLM-2026-002';
    const patientClaims = publicDb.claims.filter((c) => c.id === targetClaimId);
    const linkedPolicyIds = new Set(patientClaims.map((c) => c.policyId));
    return {
      ...publicDb,
      claims: patientClaims,
      policies: publicDb.policies.filter((p) => linkedPolicyIds.has(p.id)),
      notifications: publicDb.notifications.filter(
        (n) => n.targetRole === 'Patient' || n.targetRole === 'All'
      ),
      auditLogs: publicDb.auditLogs.filter((a) => a.targetId === targetClaimId),
      geminiConfigured: isGeminiConfigured(),
    };
  }
  return {
    ...publicDb,
    geminiConfigured: isGeminiConfigured(),
  };
}

function toAuthUser(cred: StoredCredential): AuthUser {
  return {
    userId: cred.userId,
    name: cred.name,
    email: cred.email,
    role: cred.role,
    organization: cred.organization,
    title: cred.title,
    linkedClaimId: cred.linkedClaimId,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // Initialize database on startup
  loadDatabase();

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: isGeminiConfigured(),
      timestamp: new Date().toISOString(),
    });
  });

  // Public auth status endpoint (exposes zero password hashes or secrets)
  app.get('/api/auth/status', (_req, res) => {
    const db = loadDatabase();
    const creds = db.authCredentials ?? [];
    const roles = db.users.map((u) => ({
      userId: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      organization: u.organization,
      title: u.title,
      linkedClaimId: u.linkedClaimId,
      hasPassword: creds.some((c) => c.email.toLowerCase() === u.email.toLowerCase()),
    }));

    res.json({
      hasConfiguredAccounts: creds.length > 0,
      roles,
    });
  });

  // First-run / claim unclaimed role account password setup
  app.post('/api/auth/setup', (req, res) => {
    const db = loadDatabase();
    const creds = db.authCredentials ?? [];
    const { role, password, initializeAllRoles } = req.body ?? {};

    if (!VALID_ROLES.includes(role)) {
      res.status(400).json({ error: 'Please select a valid role.' });
      return;
    }
    const cleanPassword = String(password || '');
    if (cleanPassword.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const targetUsers =
      initializeAllRoles && creds.length === 0
        ? db.users
        : db.users.filter((u) => u.role === role);

    const selectedDemoUser = db.users.find((u) => u.role === role);
    if (!selectedDemoUser) {
      res.status(404).json({ error: 'Role profile not found.' });
      return;
    }

    const alreadyClaimed = creds.some(
      (c) => c.email.toLowerCase() === selectedDemoUser.email.toLowerCase()
    );
    if (alreadyClaimed) {
      res.status(409).json({
        error: `Account for ${role} is already claimed. Please sign in with your password.`,
      });
      return;
    }

    const now = new Date().toISOString();
    for (const u of targetUsers) {
      const exists = creds.some((c) => c.email.toLowerCase() === u.email.toLowerCase());
      if (!exists) {
        const { hash, salt } = hashPassword(cleanPassword);
        creds.push({
          userId: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          organization: u.organization,
          title: u.title,
          linkedClaimId: u.linkedClaimId,
          passwordHash: hash,
          salt,
          createdAt: now,
        });
      }
    }

    db.authCredentials = creds;
    addAudit(
      selectedDemoUser.name,
      selectedDemoUser.role,
      'ROLE_ACCOUNT_CLAIMED',
      selectedDemoUser.id,
      initializeAllRoles
        ? `Initialized scrypt credentials for all ${targetUsers.length} role accounts.`
        : `Claimed scrypt credentials for ${selectedDemoUser.role}.`
    );
    saveDatabase(db);

    const activeCred = creds.find(
      (c) => c.email.toLowerCase() === selectedDemoUser.email.toLowerCase()
    )!;
    const authUser = toAuthUser(activeCred);
    const token = signSessionToken(authUser);
    res.status(201).json({ token, user: authUser });
  });

  // Register a new user account with a chosen role
  app.post('/api/auth/register', (req, res) => {
    const db = loadDatabase();
    const creds = db.authCredentials ?? [];
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const role = req.body?.role as UserRole;
    const organization = String(req.body?.organization || '').trim() || 'ClaimPilot Member';

    if (!name || !email || !email.includes('@')) {
      res.status(400).json({ error: 'Valid full name and email address are required.' });
      return;
    }
    if (!VALID_ROLES.includes(role)) {
      res.status(400).json({ error: 'Please select a valid role.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    if (
      creds.some((c) => c.email.toLowerCase() === email) ||
      db.users.some((u) => u.email.toLowerCase() === email)
    ) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const userId = `usr-${Date.now()}`;
    const title =
      role === 'Hospital Administrator'
        ? 'Hospital Cashless Coordinator'
        : role === 'Insurance Reviewer'
          ? 'Claims Adjudication Reviewer'
          : 'Insured Member';
    const linkedClaimId = role === 'Patient' ? 'CLM-2026-002' : undefined;
    const { hash, salt } = hashPassword(password);
    const now = new Date().toISOString();

    const newCred: StoredCredential = {
      userId,
      name,
      email,
      role,
      organization,
      title,
      linkedClaimId,
      passwordHash: hash,
      salt,
      createdAt: now,
    };

    creds.push(newCred);
    db.authCredentials = creds;
    db.users.push({
      id: userId,
      name,
      role,
      organization,
      title,
      email,
      linkedClaimId,
    });

    addAudit(name, role, 'USER_REGISTERED', userId, `Registered new ${role} account (${email}).`);
    saveDatabase(db);

    const authUser = toAuthUser(newCred);
    const token = signSessionToken(authUser);
    res.status(201).json({ token, user: authUser });
  });

  // Login with email + password
  app.post('/api/auth/login', (req, res) => {
    const db = loadDatabase();
    const creds = db.authCredentials ?? [];
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const cred = creds.find((c) => c.email.toLowerCase() === email);
    if (!cred) {
      const unclaimedDemo = db.users.find((u) => u.email.toLowerCase() === email);
      if (unclaimedDemo) {
        res.status(401).json({
          error: `No password configured yet for ${unclaimedDemo.role}. Use "First-Run Role Setup" to set a password for this role.`,
        });
        return;
      }
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (!verifyPassword(password, cred.passwordHash, cred.salt)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const authUser = toAuthUser(cred);
    const token = signSessionToken(authUser);
    addAudit(authUser.name, authUser.role, 'USER_SIGNED_IN', authUser.userId, `Authenticated as ${authUser.role}.`);
    saveDatabase(db);
    res.json({ token, user: authUser });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.authUser) {
      revokeSessionToken(req.authUser);
      addAudit(req.authUser.name, req.authUser.role, 'USER_SIGNED_OUT', req.authUser.userId, 'Session terminated.');
      saveDatabase(loadDatabase());
    }
    res.json({ ok: true });
  });

  // Protected Application Routes
  app.get('/api/state', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    res.json(sanitizeDatabaseForRole(db, req.authUser!));
  });

  app.post(
    '/api/demo/reset',
    requireAuth,
    requireRoles('Hospital Administrator', 'Insurance Reviewer'),
    (req: AuthenticatedRequest, res) => {
      const db = resetDatabaseToSeed();
      addAudit(
        req.authUser!.name,
        req.authUser!.role,
        'DEMO_RESET',
        'ALL',
        'Reset demonstration database to initial seeded synthetic claims.'
      );
      saveDatabase(db);
      res.json(sanitizeDatabaseForRole(db, req.authUser!));
    }
  );

  app.post(
    '/api/claims',
    requireAuth,
    requireRoles('Hospital Administrator'),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const body = req.body ?? {};
      const patientName = String(body.patientName || '').trim();
      const hospitalName = String(body.hospitalName || '').trim();
      const procedure = String(body.procedure || '').trim();
      const diagnosis = String(body.diagnosis || '').trim();
      const policyId = String(body.policyId || db.policies[0]?.id || '').trim();

      if (!patientName || !hospitalName || !procedure) {
        res.status(400).json({
          error: 'Patient name, hospital name, and procedure are required to create a claim.',
        });
        return;
      }

      const policy = db.policies.find((p) => p.id === policyId);
      const nextNum = db.claims.length + 1;
      const claimId = `CLM-2026-${String(nextNum).padStart(3, '0')}`;
      const now = new Date().toISOString();

      const roomDays = Math.max(1, Number(body.roomDays) || 3);
      const roomRatePerDay = Math.max(0, Number(body.roomRatePerDay) || 5000);
      const roomCharges = roomDays * roomRatePerDay;
      const surgeryCharges = Math.max(0, Number(body.surgeryCharges) || 45000);
      const consultationCharges = Math.max(0, Number(body.consultationCharges) || 5000);
      const medicationCharges = Math.max(0, Number(body.medicationCharges) || 10000);
      const diagnosticCharges = Math.max(0, Number(body.diagnosticCharges) || 8000);
      const otherExpenses = Math.max(0, Number(body.otherExpenses) || 2000);
      const nonPayableExpenses = Math.max(0, Number(body.nonPayableExpenses) || 0);
      const declaredTotalBill =
        Number(body.declaredTotalBill) > 0
          ? Number(body.declaredTotalBill)
          : roomCharges +
            surgeryCharges +
            consultationCharges +
            medicationCharges +
            diagnosticCharges +
            otherExpenses;

      const newClaim: Claim = {
        id: claimId,
        patientName,
        patientId: String(body.patientId || `PAT-${Math.floor(40000 + Math.random() * 50000)}`),
        patientAge: body.patientAge ? Number(body.patientAge) : null,
        patientGender: body.patientGender ? String(body.patientGender) : null,
        policyId: policy?.id ?? '',
        policyNumber: policy?.policyNumber ?? String(body.policyNumber || 'Not supplied'),
        hospitalName,
        hospitalNetworkStatus: policy?.networkHospitals.some(
          (h) => h.toLowerCase() === hospitalName.toLowerCase()
        )
          ? 'In-Network'
          : 'Unable to verify',
        diagnosis: diagnosis || `${procedure} — clinical indication`,
        procedure,
        admissionDate: String(body.admissionDate || now.slice(0, 10)),
        dischargeDate: String(body.dischargeDate || now.slice(0, 10)),
        doctorName: String(body.doctorName || 'Dr. Attending Physician'),
        treatmentDetails: String(
          body.treatmentDetails || `In-patient hospitalization for ${procedure}.`
        ),
        financials: {
          roomCharges,
          roomDays,
          roomRatePerDay,
          consultationCharges,
          surgeryCharges,
          medicationCharges,
          diagnosticCharges,
          otherExpenses,
          nonPayableExpenses,
          declaredTotalBill,
        },
        currentStage: 'Claim created',
        currentStatusLabel: 'Awaiting Documents',
        currentOwner: 'Hospital Administrator',
        pendingAction: 'Upload required admission, clinical, diagnostic, and billing documents',
        reasonForDelay: 'Newly created claim awaiting required supporting documentation.',
        nextExpectedAction: 'Hospital Administrator to upload documents and run Pre-Flight Validation.',
        priority: 'Standard',
        assignedReviewerName: 'Arjun Deshmukh',
        submittedAt: now,
        lastUpdated: now,
        dataOrigin: 'user-created',
        documents: [],
        extractedFields: [],
        coverageFindings: [],
        billingAnomalies: [],
        preFlight: {} as any,
        settlementEstimate: {} as any,
        medicalNecessity: {} as any,
        missingDocRequests: [],
        reviewerDecisions: [],
        events: [
          {
            id: `ev-${Date.now()}`,
            claimId,
            stage: 'Claim created',
            timestamp: now,
            actorName: req.authUser!.name,
            actorRole: req.authUser!.role,
            summary: `New cashless claim ${claimId} created for ${patientName} (${procedure}).`,
          },
        ],
        aiSummary: 'Claim created. Upload supporting documents and run AI Assessment to generate summary.',
        aiSummaryOrigin: 'deterministic-fallback',
        evidenceQualityScore: 0,
      };

      recomputeClaimEngines(db, newClaim);
      db.claims.unshift(newClaim);
      db.notifications.unshift({
        id: `notif-${Date.now()}`,
        claimId,
        targetRole: 'Hospital Administrator',
        title: `New Claim Created — ${claimId}`,
        message: `${patientName} (${procedure}) initialized. Upload documents to proceed.`,
        createdAt: now,
        read: false,
      });
      addAudit(
        req.authUser!.name,
        req.authUser!.role,
        'CLAIM_CREATED',
        claimId,
        `Created claim for ${patientName} at ${hospitalName} (₹${declaredTotalBill}).`
      );
      saveDatabase(db);
      res.status(201).json(newClaim);
    }
  );

  app.get('/api/claims/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const claim = db.claims.find((c) => c.id === req.params.id);
    if (!claim) {
      res.status(404).json({ error: 'Claim not found.' });
      return;
    }
    if (
      req.authUser!.role === 'Patient' &&
      claim.id !== (req.authUser!.linkedClaimId || 'CLM-2026-002')
    ) {
      res.status(403).json({ error: 'Patients may only access their own linked claim.' });
      return;
    }
    res.json(claim);
  });

  // PDF Summary Report Export Endpoint
  app.get('/api/claims/:id/report.pdf', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const claim = db.claims.find((c) => c.id === req.params.id);
    if (!claim) {
      res.status(404).json({ error: 'Claim not found.' });
      return;
    }
    if (
      req.authUser!.role === 'Patient' &&
      claim.id !== (req.authUser!.linkedClaimId || 'CLM-2026-002')
    ) {
      res.status(403).json({ error: 'Patients may only export reports for their own claim.' });
      return;
    }

    try {
      const policy = db.policies.find((p) => p.id === claim.policyId);
      const pdfBuffer = await generateClaimPdfBuffer(claim, policy);
      addAudit(
        req.authUser!.name,
        req.authUser!.role,
        'PDF_REPORT_EXPORTED',
        claim.id,
        `Exported PDF summary & audit report (${pdfBuffer.byteLength} bytes).`
      );
      saveDatabase(db);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="ClaimPilot_${claim.id}_Report.pdf"`
      );
      res.send(pdfBuffer);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to generate PDF report.' });
    }
  });

  app.patch(
    '/api/claims/:id/fields',
    requireAuth,
    requireRoles('Hospital Administrator', 'Insurance Reviewer'),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const claim = db.claims.find((c) => c.id === req.params.id);
      if (!claim) {
        res.status(404).json({ error: 'Claim not found.' });
        return;
      }

      const { updates, extractedFields } = req.body ?? {};

      if (updates && typeof updates === 'object') {
        if (typeof updates.patientName === 'string') claim.patientName = updates.patientName.trim();
        if (typeof updates.patientId === 'string') claim.patientId = updates.patientId.trim();
        if (updates.patientAge !== undefined) claim.patientAge = updates.patientAge === null ? null : Number(updates.patientAge);
        if (typeof updates.patientGender === 'string') claim.patientGender = updates.patientGender;
        if (typeof updates.policyNumber === 'string') claim.policyNumber = updates.policyNumber.trim();
        if (typeof updates.hospitalName === 'string') claim.hospitalName = updates.hospitalName.trim();
        if (typeof updates.diagnosis === 'string') claim.diagnosis = updates.diagnosis.trim();
        if (typeof updates.procedure === 'string') claim.procedure = updates.procedure.trim();
        if (typeof updates.admissionDate === 'string') claim.admissionDate = updates.admissionDate;
        if (typeof updates.dischargeDate === 'string') claim.dischargeDate = updates.dischargeDate;
        if (typeof updates.doctorName === 'string') claim.doctorName = updates.doctorName.trim();
        if (typeof updates.treatmentDetails === 'string') claim.treatmentDetails = updates.treatmentDetails;

        if (updates.financials && typeof updates.financials === 'object') {
          const f = updates.financials;
          if (f.roomCharges !== undefined) claim.financials.roomCharges = Number(f.roomCharges) || 0;
          if (f.roomDays !== undefined) claim.financials.roomDays = Math.max(1, Number(f.roomDays) || 1);
          if (f.roomRatePerDay !== undefined) claim.financials.roomRatePerDay = Number(f.roomRatePerDay) || 0;
          if (f.consultationCharges !== undefined) claim.financials.consultationCharges = Number(f.consultationCharges) || 0;
          if (f.surgeryCharges !== undefined) claim.financials.surgeryCharges = Number(f.surgeryCharges) || 0;
          if (f.medicationCharges !== undefined) claim.financials.medicationCharges = Number(f.medicationCharges) || 0;
          if (f.diagnosticCharges !== undefined) claim.financials.diagnosticCharges = Number(f.diagnosticCharges) || 0;
          if (f.otherExpenses !== undefined) claim.financials.otherExpenses = Number(f.otherExpenses) || 0;
          if (f.nonPayableExpenses !== undefined) claim.financials.nonPayableExpenses = Number(f.nonPayableExpenses) || 0;
          if (f.declaredTotalBill !== undefined) claim.financials.declaredTotalBill = Number(f.declaredTotalBill) || 0;
        }
      }

      if (Array.isArray(extractedFields)) {
        claim.extractedFields = extractedFields.map((ef: ExtractedField) => ({
          ...ef,
          editedByUser: true,
          verified: Boolean(ef.verified),
        }));

        for (const ef of claim.extractedFields) {
          if (ef.value === null || ef.value === '' || ef.value === 'Not found') continue;
          if (ef.fieldKey === 'patientName') claim.patientName = String(ef.value);
          if (ef.fieldKey === 'patientId') claim.patientId = String(ef.value);
          if (ef.fieldKey === 'age') claim.patientAge = Number(ef.value) || claim.patientAge;
          if (ef.fieldKey === 'gender') claim.patientGender = String(ef.value);
          if (ef.fieldKey === 'policyNumber') claim.policyNumber = String(ef.value);
          if (ef.fieldKey === 'hospitalName') claim.hospitalName = String(ef.value);
          if (ef.fieldKey === 'diagnosis') claim.diagnosis = String(ef.value);
          if (ef.fieldKey === 'procedure') claim.procedure = String(ef.value);
          if (ef.fieldKey === 'admissionDate') claim.admissionDate = String(ef.value);
          if (ef.fieldKey === 'dischargeDate') claim.dischargeDate = String(ef.value);
          if (ef.fieldKey === 'doctorName') claim.doctorName = String(ef.value);
          if (ef.fieldKey === 'totalBill' && typeof ef.value === 'number') {
            claim.financials.declaredTotalBill = ef.value;
          }
        }
      }

      recomputeClaimEngines(db, claim);
      addAudit(
        req.authUser!.name,
        req.authUser!.role,
        'FIELDS_UPDATED',
        claim.id,
        'Updated structured claim/extracted fields and re-evaluated deterministic rules.'
      );
      saveDatabase(db);
      res.json(claim);
    }
  );

  app.post(
    '/api/claims/:id/documents',
    requireAuth,
    requireRoles('Hospital Administrator', 'Insurance Reviewer'),
    upload.array('files', 10),
    async (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const claim = db.claims.find((c) => c.id === req.params.id);
      if (!claim) {
        res.status(404).json({ error: 'Claim not found.' });
        return;
      }

      const files = (req.files as Express.Multer.File[]) ?? [];
      if (files.length === 0) {
        res.status(400).json({ error: 'Please select at least one PDF, PNG, JPG, or JPEG file.' });
        return;
      }

      const overrideCategory = req.body?.category as DocumentCategory | undefined;
      const actorName = req.authUser!.name;
      const actorRole = req.authUser!.role;
      const now = new Date().toISOString();

      const uploadedResults: {
        document: ClaimDocument;
        usedFallback: boolean;
        errorMessage?: string;
      }[] = [];

      for (const file of files) {
        const mimeType = inferMimeType(file);
        const sha256Hash = computeSha256(file.buffer);
        let pdfResult = {
          pageCount: 1,
          pages: [{ pageNumber: 1, text: '' }],
          fullText: '',
        };

        if (mimeType === 'application/pdf') {
          pdfResult = await extractPdfPages(file.buffer);
        }

        const extraction = await extractDocumentWithGemini(
          file.buffer,
          mimeType,
          file.originalname,
          pdfResult.pages
        );

        const finalCategory: DocumentCategory =
          overrideCategory && REQUIRED_CLAIM_DOCUMENTS.includes(overrideCategory)
            ? overrideCategory
            : extraction.category;

        const docId = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const newDoc: ClaimDocument = {
          id: docId,
          claimId: claim.id,
          fileName: file.originalname,
          mimeType,
          fileSize: file.size,
          category: finalCategory,
          uploadTimestamp: now,
          processingStatus: 'Processed',
          extractionSource: extraction.extractionSource,
          pageCount: pdfResult.pageCount,
          sha256Hash,
          rawTextPreview: extraction.rawTextSummary,
          pages: pdfResult.pages,
          lineItems: extraction.lineItems,
        };

        claim.documents.push(newDoc);

        for (const f of extraction.fields) {
          const newField: ExtractedField = {
            id: `ef-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            fieldKey: f.fieldKey,
            label: f.label,
            section: f.section,
            value: f.value,
            sourceDocumentId: docId,
            sourceDocumentName: file.originalname,
            pageNumber: f.pageNumber,
            confidence: f.confidence,
            verified: false,
          };
          claim.extractedFields.push(newField);

          if (f.value !== null && f.value !== '' && f.value !== 'Not found') {
            if (f.fieldKey === 'diagnosis' && claim.diagnosis.includes('clinical indication')) {
              claim.diagnosis = String(f.value);
            }
            if (f.fieldKey === 'doctorName' && claim.doctorName === 'Dr. Attending Physician') {
              claim.doctorName = String(f.value);
            }
          }
        }

        for (const reqItem of claim.missingDocRequests) {
          if (
            reqItem.status === 'Open' &&
            reqItem.requestedDocuments.includes(finalCategory)
          ) {
            reqItem.status = 'Responded';
            reqItem.respondedAt = now;
            reqItem.responseNote = `Uploaded ${file.originalname} (${finalCategory}).`;
          }
        }

        uploadedResults.push({
          document: newDoc,
          usedFallback: extraction.usedFallback,
          errorMessage: extraction.errorMessage,
        });
      }

      claim.currentStage = 'Document verification';
      claim.events.push({
        id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        claimId: claim.id,
        stage: 'Documents uploaded',
        timestamp: now,
        actorName,
        actorRole,
        summary: `Uploaded ${files.length} document(s): ${files.map((f) => f.originalname).join(', ')}.`,
      });

      recomputeClaimEngines(db, claim);

      if (claim.preFlight.documentsMissing.length === 0) {
        claim.currentStage = 'Insurance reviewer assessment';
        claim.currentOwner = 'Insurance Reviewer';
        claim.pendingAction = 'Insurance reviewer assessment of complete packet';
        claim.reasonForDelay =
          claim.billingAnomalies.length > 0
            ? `Pending human review for ${claim.billingAnomalies.length} billing audit item(s).`
            : 'All required documents received; queued for reviewer assessment.';
        claim.nextExpectedAction = 'Insurance Reviewer to evaluate packet and issue decision.';
      }

      addAudit(
        actorName,
        actorRole,
        'DOCUMENTS_UPLOADED',
        claim.id,
        `Processed ${files.length} uploaded file(s) with SHA-256 verification and structured extraction.`
      );
      saveDatabase(db);

      res.json({
        claim,
        uploadedResults,
      });
    }
  );

  app.post(
    '/api/claims/:id/preflight',
    requireAuth,
    requireRoles('Hospital Administrator', 'Insurance Reviewer'),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const claim = db.claims.find((c) => c.id === req.params.id);
      if (!claim) {
        res.status(404).json({ error: 'Claim not found.' });
        return;
      }

      recomputeClaimEngines(db, claim);
      const now = new Date().toISOString();
      claim.events.push({
        id: `ev-${Date.now()}`,
        claimId: claim.id,
        stage: 'Pre-authorization assessment',
        timestamp: now,
        actorName: req.authUser!.name,
        actorRole: req.authUser!.role,
        summary: `Pre-flight check completed: ${claim.preFlight.readinessScore}/100 (${claim.preFlight.recommendation}).`,
      });

      addAudit(
        req.authUser!.name,
        req.authUser!.role,
        'PREFLIGHT_RUN',
        claim.id,
        `Readiness score ${claim.preFlight.readinessScore}/100 — ${claim.preFlight.recommendation}.`
      );
      saveDatabase(db);
      res.json(claim);
    }
  );

  app.post(
    '/api/claims/:id/missing-request',
    requireAuth,
    requireRoles('Hospital Administrator', 'Insurance Reviewer'),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const claim = db.claims.find((c) => c.id === req.params.id);
      if (!claim) {
        res.status(404).json({ error: 'Claim not found.' });
        return;
      }

      const requestedDocuments: DocumentCategory[] =
        Array.isArray(req.body?.requestedDocuments) && req.body.requestedDocuments.length > 0
          ? req.body.requestedDocuments
          : claim.preFlight.documentsMissing;

      const customQuery = String(
        req.body?.customQuery ||
          `Please submit the following missing documents: ${requestedDocuments.join(', ') || 'Supporting clinical records'}.`
      ).trim();
      const requestedBy = req.authUser!.name;
      const now = new Date().toISOString();

      claim.missingDocRequests.unshift({
        id: `mdr-${Date.now()}`,
        claimId: claim.id,
        requestedDocuments,
        customQuery,
        requestedBy,
        requestedAt: now,
        status: 'Open',
      });

      claim.currentStage = 'Additional information requested';
      claim.currentStatusLabel = 'Awaiting Documents';
      claim.currentOwner = 'Hospital Administrator';
      claim.pendingAction = customQuery;
      claim.reasonForDelay = `Awaiting additional documentation from ${claim.hospitalName}: ${requestedDocuments.join(', ') || 'Clarification requested'}.`;
      claim.nextExpectedAction = 'Hospital Administrator to upload requested items and submit response.';
      claim.lastUpdated = now;

      claim.events.push({
        id: `ev-${Date.now()}`,
        claimId: claim.id,
        stage: 'Additional information requested',
        timestamp: now,
        actorName: requestedBy,
        actorRole: req.authUser!.role,
        summary: `Additional information requested: ${requestedDocuments.join(', ') || customQuery}`,
        details: customQuery,
      });

      db.notifications.unshift({
        id: `notif-${Date.now()}`,
        claimId: claim.id,
        targetRole: 'Hospital Administrator',
        title: `Action Required: ${claim.id}`,
        message: `${requestedBy} requested: ${customQuery}`,
        createdAt: now,
        read: false,
      });
      db.notifications.unshift({
        id: `notif-${Date.now() + 1}`,
        claimId: claim.id,
        targetRole: 'Patient',
        title: `Update on Your Claim ${claim.id}`,
        message: `Your insurer asked ${claim.hospitalName} for additional information (${requestedDocuments.join(', ') || 'clinical clarification'}).`,
        createdAt: now,
        read: false,
      });

      addAudit(requestedBy, req.authUser!.role, 'MISSING_DOC_REQUESTED', claim.id, customQuery);
      saveDatabase(db);
      res.json(claim);
    }
  );

  app.post(
    '/api/claims/:id/hospital-response',
    requireAuth,
    requireRoles('Hospital Administrator'),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const claim = db.claims.find((c) => c.id === req.params.id);
      if (!claim) {
        res.status(404).json({ error: 'Claim not found.' });
        return;
      }

      const responseNote = String(req.body?.responseNote || '').trim();
      if (!responseNote) {
        res.status(400).json({ error: 'Please provide a response message for the insurer.' });
        return;
      }

      const actorName = req.authUser!.name;
      const now = new Date().toISOString();

      for (const mdr of claim.missingDocRequests) {
        if (mdr.status === 'Open') {
          mdr.status = 'Responded';
          mdr.responseNote = responseNote;
          mdr.respondedAt = now;
        }
      }

      claim.currentStage = 'Hospital response received';
      claim.currentOwner = 'Insurance Reviewer';
      claim.pendingAction = 'Review hospital response and complete adjudication';
      claim.reasonForDelay = 'Hospital response submitted; awaiting insurer reviewer evaluation.';
      claim.nextExpectedAction = `Reviewer ${claim.assignedReviewerName} to review updated packet.`;
      recomputeClaimEngines(db, claim);
      if (claim.currentStatusLabel === 'Awaiting Documents' && claim.preFlight.documentsMissing.length === 0) {
        claim.currentStatusLabel = 'Under Review';
      }

      claim.events.push({
        id: `ev-${Date.now()}`,
        claimId: claim.id,
        stage: 'Hospital response received',
        timestamp: now,
        actorName,
        actorRole: 'Hospital Administrator',
        summary: `Hospital submitted response: "${responseNote}"`,
      });

      db.notifications.unshift({
        id: `notif-${Date.now()}`,
        claimId: claim.id,
        targetRole: 'Insurance Reviewer',
        title: `Hospital Response Received — ${claim.id}`,
        message: `${claim.hospitalName} responded: ${responseNote}`,
        createdAt: now,
        read: false,
      });

      addAudit(actorName, 'Hospital Administrator', 'HOSPITAL_RESPONDED', claim.id, responseNote);
      saveDatabase(db);
      res.json(claim);
    }
  );

  app.post(
    '/api/claims/:id/reviewer-action',
    requireAuth,
    requireRoles('Insurance Reviewer'),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const claim = db.claims.find((c) => c.id === req.params.id);
      if (!claim) {
        res.status(404).json({ error: 'Claim not found.' });
        return;
      }

      const { action, comments, policyCitations, requestedDocuments } = req.body ?? {};
      const validActions = new Set(['APPROVE', 'QUERY', 'REJECT']);
      if (!validActions.has(action)) {
        res.status(400).json({ error: 'Invalid reviewer action. Must be APPROVE, QUERY, or REJECT.' });
        return;
      }

      const trimmedComments = String(comments || '').trim();
      if (action === 'REJECT' && !trimmedComments) {
        res.status(400).json({ error: 'Mandatory rejection reasoning is required before executing a rejection.' });
        return;
      }
      if (action === 'QUERY' && !trimmedComments) {
        res.status(400).json({ error: 'Please enter a query message for the hospital.' });
        return;
      }

      const actorName = req.authUser!.name;
      const actorId = req.authUser!.userId;
      const citations: string[] = Array.isArray(policyCitations) ? policyCitations : [];
      const now = new Date().toISOString();

      if (action === 'APPROVE') {
        claim.reviewerDecisions.unshift({
          id: `dec-${Date.now()}`,
          claimId: claim.id,
          decision: 'Approved',
          reviewerId: actorId,
          reviewerName: actorName,
          comments: trimmedComments || 'Approved after verifying policy coverage and itemized invoice.',
          policyCitations: citations,
          timestamp: now,
        });
        claim.currentStage = 'Discharge authorization';
        claim.currentStatusLabel = 'Approved';
        claim.currentOwner = 'Insurance Reviewer';
        claim.pendingAction = 'Settlement processing & cashless discharge authorization';
        claim.reasonForDelay = 'None — approved by authorized human reviewer.';
        claim.nextExpectedAction = 'Disburse estimated insurer payout to hospital upon final discharge.';
        claim.events.push({
          id: `ev-${Date.now()}`,
          claimId: claim.id,
          stage: 'Approval or rejection',
          timestamp: now,
          actorName,
          actorRole: 'Insurance Reviewer',
          summary: `Claim APPROVED by ${actorName}. Estimated insurer payment: ₹${claim.settlementEstimate.estimatedInsurerPayment.toLocaleString('en-IN')}.`,
          details: trimmedComments || undefined,
        });
        db.notifications.unshift({
          id: `notif-${Date.now()}`,
          claimId: claim.id,
          targetRole: 'All',
          title: `Claim Approved — ${claim.id}`,
          message: `${claim.patientName}'s claim approved by ${actorName}. Est. insurer payment ₹${claim.settlementEstimate.estimatedInsurerPayment.toLocaleString('en-IN')}.`,
          createdAt: now,
          read: false,
        });
        addAudit(actorName, 'Insurance Reviewer', 'CLAIM_APPROVED', claim.id, trimmedComments || 'Approved');
      } else if (action === 'QUERY') {
        const docsReq: DocumentCategory[] = Array.isArray(requestedDocuments) ? requestedDocuments : [];
        claim.reviewerDecisions.unshift({
          id: `dec-${Date.now()}`,
          claimId: claim.id,
          decision: 'Query Raised',
          reviewerId: actorId,
          reviewerName: actorName,
          comments: trimmedComments,
          policyCitations: citations,
          timestamp: now,
        });
        claim.missingDocRequests.unshift({
          id: `mdr-${Date.now()}`,
          claimId: claim.id,
          requestedDocuments: docsReq,
          customQuery: trimmedComments,
          requestedBy: actorName,
          requestedAt: now,
          status: 'Open',
        });
        claim.currentStage = 'Additional information requested';
        claim.currentStatusLabel = 'Awaiting Documents';
        claim.currentOwner = 'Hospital Administrator';
        claim.pendingAction = trimmedComments;
        claim.reasonForDelay = `Query raised by ${actorName}: ${trimmedComments}`;
        claim.nextExpectedAction = `${claim.hospitalName} to respond with requested documentation/clarification.`;
        claim.events.push({
          id: `ev-${Date.now()}`,
          claimId: claim.id,
          stage: 'Additional information requested',
          timestamp: now,
          actorName,
          actorRole: 'Insurance Reviewer',
          summary: `Insurer query raised by ${actorName}${docsReq.length > 0 ? ` (${docsReq.join(', ')})` : ''}.`,
          details: trimmedComments,
        });
        db.notifications.unshift({
          id: `notif-${Date.now()}`,
          claimId: claim.id,
          targetRole: 'Hospital Administrator',
          title: `Query Raised on ${claim.id}`,
          message: `${actorName}: ${trimmedComments}`,
          createdAt: now,
          read: false,
        });
        db.notifications.unshift({
          id: `notif-${Date.now() + 1}`,
          claimId: claim.id,
          targetRole: 'Patient',
          title: `Additional Info Requested — ${claim.id}`,
          message: `Your insurer requested clarification from ${claim.hospitalName}: ${trimmedComments}`,
          createdAt: now,
          read: false,
        });
        addAudit(actorName, 'Insurance Reviewer', 'CLAIM_QUERIED', claim.id, trimmedComments);
      } else if (action === 'REJECT') {
        claim.reviewerDecisions.unshift({
          id: `dec-${Date.now()}`,
          claimId: claim.id,
          decision: 'Rejected',
          reviewerId: actorId,
          reviewerName: actorName,
          comments: trimmedComments,
          policyCitations: citations,
          timestamp: now,
        });
        claim.currentStage = 'Approval or rejection';
        claim.currentStatusLabel = 'Rejected';
        claim.currentOwner = 'Insurance Reviewer';
        claim.pendingAction = 'Claim closed with rejection notice (appeal window open)';
        claim.reasonForDelay = `Rejected by ${actorName}: ${trimmedComments}`;
        claim.nextExpectedAction = 'Hospital/Patient may submit formal grievance or updated evidence.';
        claim.events.push({
          id: `ev-${Date.now()}`,
          claimId: claim.id,
          stage: 'Approval or rejection',
          timestamp: now,
          actorName,
          actorRole: 'Insurance Reviewer',
          summary: `Claim REJECTED by authorized reviewer ${actorName}.`,
          details: `${trimmedComments}${citations.length > 0 ? ` | Citations: ${citations.join('; ')}` : ''}`,
        });
        db.notifications.unshift({
          id: `notif-${Date.now()}`,
          claimId: claim.id,
          targetRole: 'All',
          title: `Claim Decision Recorded — ${claim.id}`,
          message: `${claim.id} marked Rejected by ${actorName}. Reason: ${trimmedComments}`,
          createdAt: now,
          read: false,
        });
        addAudit(actorName, 'Insurance Reviewer', 'CLAIM_REJECTED', claim.id, trimmedComments);
      }

      claim.lastUpdated = now;
      saveDatabase(db);
      res.json(claim);
    }
  );

  app.post(
    '/api/claims/:id/ai-summary',
    requireAuth,
    requireRoles('Insurance Reviewer'),
    async (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const claim = db.claims.find((c) => c.id === req.params.id);
      if (!claim) {
        res.status(404).json({ error: 'Claim not found.' });
        return;
      }
      const policy = db.policies.find((p) => p.id === claim.policyId);
      const result = await generateClaimSummaryWithGemini(claim, policy);
      claim.aiSummary = result.summary;
      claim.aiSummaryOrigin = result.origin;
      claim.lastUpdated = new Date().toISOString();
      addAudit(
        req.authUser!.name,
        req.authUser!.role,
        'AI_SUMMARY_GENERATED',
        claim.id,
        `Generated assessment summary (${result.origin}).`
      );
      saveDatabase(db);
      res.json({
        claim,
        origin: result.origin,
        errorMessage: result.errorMessage,
      });
    }
  );

  app.post('/api/claims/:id/patient-qa', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const claim = db.claims.find((c) => c.id === req.params.id);
    if (!claim) {
      res.status(404).json({ error: 'Claim not found.' });
      return;
    }
    if (
      req.authUser!.role === 'Patient' &&
      claim.id !== (req.authUser!.linkedClaimId || 'CLM-2026-002')
    ) {
      res.status(403).json({ error: 'Patients may only query their own linked claim.' });
      return;
    }
    const question = String(req.body?.question || '').trim();
    if (!question) {
      res.status(400).json({ error: 'Please enter a question.' });
      return;
    }
    const policy = db.policies.find((p) => p.id === claim.policyId);
    const result = await answerPatientQuestionWithGemini(claim, policy, question);
    res.json(result);
  });

  app.post('/api/claims/:id/settlement-simulate', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const claim = db.claims.find((c) => c.id === req.params.id);
    if (!claim) {
      res.status(404).json({ error: 'Claim not found.' });
      return;
    }
    if (
      req.authUser!.role === 'Patient' &&
      claim.id !== (req.authUser!.linkedClaimId || 'CLM-2026-002')
    ) {
      res.status(403).json({ error: 'Patients may only simulate their own claim.' });
      return;
    }
    const policy = db.policies.find((p) => p.id === claim.policyId);
    const overrides = req.body ?? {};
    const estimate = calculateSettlementDeterministically(claim, policy, {
      nonPayableExpenses:
        overrides.nonPayableExpenses !== undefined ? Number(overrides.nonPayableExpenses) : undefined,
      roomRatePerDay:
        overrides.roomRatePerDay !== undefined ? Number(overrides.roomRatePerDay) : undefined,
      roomDays: overrides.roomDays !== undefined ? Number(overrides.roomDays) : undefined,
      coPaymentPercent:
        overrides.coPaymentPercent !== undefined ? Number(overrides.coPaymentPercent) : undefined,
      deductibleAmount:
        overrides.deductibleAmount !== undefined ? Number(overrides.deductibleAmount) : undefined,
    });
    res.json(estimate);
  });

  app.post(
    '/api/policies/upload',
    requireAuth,
    requireRoles('Hospital Administrator', 'Insurance Reviewer'),
    upload.single('file'),
    async (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please upload a policy PDF file.' });
        return;
      }
      const mimeType = inferMimeType(file);
      const pdfResult =
        mimeType === 'application/pdf'
          ? await extractPdfPages(file.buffer)
          : { pageCount: 1, pages: [{ pageNumber: 1, text: '' }], fullText: '' };

      const extracted = await extractPolicyWithGemini(
        file.buffer,
        mimeType,
        file.originalname,
        pdfResult.pages
      );

      const policyId = `POL-${Date.now()}`;
      const newPolicy: Policy = {
        id: policyId,
        policyNumber: extracted.policy.policyNumber || `POL-UPLOAD-${String(db.policies.length + 1).padStart(3, '0')}`,
        insurerName: extracted.policy.insurerName || 'Uploaded Insurer Policy',
        planName: extracted.policy.planName || file.originalname.replace(/\.[^.]+$/, ''),
        holderName: extracted.policy.holderName || 'Policyholder (Extracted)',
        startDate: extracted.policy.startDate || '2026-01-01',
        endDate: extracted.policy.endDate || '2026-12-31',
        status: 'Active',
        sumInsured: extracted.policy.sumInsured ?? 500000,
        remainingBalance: extracted.policy.sumInsured ?? 500000,
        roomRentLimitPerDay: extracted.policy.roomRentLimitPerDay ?? null,
        procedureSubLimits: {},
        coPaymentPercent: extracted.policy.coPaymentPercent ?? 0,
        deductibleAmount: extracted.policy.deductibleAmount ?? 0,
        waitingPeriodMonths: extracted.policy.waitingPeriodMonths ?? 1,
        preExistingWaitingMonths: 24,
        policyTenureMonths: 24,
        exclusions: extracted.policy.exclusions ?? [],
        networkHospitals: [],
        documentName: file.originalname,
        dataOrigin: extracted.usedFallback ? 'deterministic-fallback' : 'gemini-ai',
        clauses: extracted.clauses.map((c, idx) => ({
          ...c,
          id: `cl-${policyId}-${idx + 1}`,
          policyId,
        })),
      };

      db.policies.unshift(newPolicy);

      const linkClaimId = req.body?.claimId ? String(req.body.claimId) : '';
      if (linkClaimId) {
        const claim = db.claims.find((c) => c.id === linkClaimId);
        if (claim) {
          claim.policyId = newPolicy.id;
          claim.policyNumber = newPolicy.policyNumber;
          recomputeClaimEngines(db, claim);
        }
      }

      addAudit(
        req.authUser!.name,
        req.authUser!.role,
        'POLICY_UPLOADED',
        newPolicy.id,
        `Parsed policy "${newPolicy.planName}" (${newPolicy.clauses.length} clauses, origin: ${newPolicy.dataOrigin}).`
      );
      saveDatabase(db);

      res.status(201).json({
        policy: newPolicy,
        usedFallback: extracted.usedFallback,
        errorMessage: extracted.errorMessage,
      });
    }
  );

  app.post('/api/policies/:id/search', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const policy = db.policies.find((p) => p.id === req.params.id);
    if (!policy) {
      res.status(404).json({ error: 'Policy not found.' });
      return;
    }
    const query = String(req.body?.query || '').trim().toLowerCase();
    if (!query) {
      res.json({ clauses: policy.clauses });
      return;
    }
    const tokens = query.split(/\s+/).filter((t) => t.length > 1);
    const scored = policy.clauses
      .map((clause) => {
        const hay = `${clause.title} ${clause.section} ${clause.text} ${clause.plainLanguageExplanation} ${clause.category}`.toLowerCase();
        let score = 0;
        for (const t of tokens) {
          if (hay.includes(t)) score += 1;
        }
        return { clause, score };
      })
      .sort((a, b) => b.score - a.score);

    const matched = scored.filter((s) => s.score > 0).map((s) => s.clause);
    res.json({ clauses: matched.length > 0 ? matched : policy.clauses });
  });

  app.patch('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const notif = db.notifications.find((n) => n.id === req.params.id);
    if (notif) {
      notif.read = true;
      saveDatabase(db);
    }
    res.json({ ok: true });
  });

  // Error handler for multer & API routes
  app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof multer.MulterError || err?.message?.includes('Unsupported file type')) {
      res.status(400).json({ error: err.message });
      return;
    }
    next(err);
  });

  // Mount Vite middleware in dev or serve static dist in production
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ClaimPilot AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ClaimPilot AI server:', err);
  process.exit(1);
});

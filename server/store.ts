import fs from 'fs';
import path from 'path';
import type { AppDatabaseState, Claim } from '../src/types.ts';
import type { StoredCredential } from './auth.ts';
import {
  calculateSettlementDeterministically,
  evaluateMedicalNecessityDeterministically,
  evaluatePolicyRulesDeterministically,
  runBillingAuditDeterministically,
  runPreFlightValidationDeterministically,
} from './engines.ts';
import { createSeededDatabase } from './seedData.ts';

export interface PersistedDatabase extends AppDatabaseState {
  authCredentials?: StoredCredential[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'claimpilot_db.json');

let memoryDb: PersistedDatabase | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadDatabase(): PersistedDatabase {
  if (memoryDb) return memoryDb;
  try {
    ensureDataDir();
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedDatabase;
      if (parsed && Array.isArray(parsed.claims) && Array.isArray(parsed.policies)) {
        if (!Array.isArray(parsed.authCredentials)) {
          parsed.authCredentials = [];
        }
        memoryDb = parsed;
        return memoryDb;
      }
    }
  } catch (err) {
    console.warn('Failed to load persisted DB file, initializing fresh seed:', err);
  }
  const seeded: PersistedDatabase = {
    ...createSeededDatabase(),
    authCredentials: [],
  };
  memoryDb = seeded;
  saveDatabase(memoryDb);
  return memoryDb;
}

export function saveDatabase(db: PersistedDatabase): void {
  memoryDb = db;
  try {
    ensureDataDir();
    const tmpFile = path.resolve(DATA_DIR, 'claimpilot_db.tmp.json');
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    console.warn('Could not write DB file to disk (continuing with memory store):', err);
  }
}

export function resetDatabaseToSeed(): PersistedDatabase {
  const current = loadDatabase();
  const preservedCreds = current.authCredentials ?? [];
  const seeded: PersistedDatabase = {
    ...createSeededDatabase(),
    authCredentials: preservedCreds,
  };
  // Ensure any registered custom user accounts remain in users roster
  for (const cred of preservedCreds) {
    if (!seeded.users.some((u) => u.id === cred.userId)) {
      seeded.users.push({
        id: cred.userId,
        name: cred.name,
        role: cred.role,
        organization: cred.organization,
        title: cred.title,
        email: cred.email,
        linkedClaimId: cred.linkedClaimId,
      });
    }
  }
  saveDatabase(seeded);
  return seeded;
}

export function recomputeClaimEngines(db: PersistedDatabase, claim: Claim): Claim {
  const policy =
    db.policies.find((p) => p.id === claim.policyId) ??
    db.policies.find(
      (p) =>
        claim.policyNumber &&
        p.policyNumber.toLowerCase() === claim.policyNumber.toLowerCase()
    );

  if (policy && claim.policyId !== policy.id) {
    claim.policyId = policy.id;
  }

  const coverageFindings = evaluatePolicyRulesDeterministically(claim, policy);
  const billingAnomalies = runBillingAuditDeterministically(
    claim,
    policy,
    db.referencePrices
  );
  const preFlight = runPreFlightValidationDeterministically(
    claim,
    policy,
    billingAnomalies,
    coverageFindings
  );
  const settlementEstimate = calculateSettlementDeterministically(claim, policy);
  const medicalNecessity = evaluateMedicalNecessityDeterministically(
    claim,
    db.clinicalGuidelines
  );

  const verifiedFieldsCount = claim.extractedFields.filter((f) => f.verified).length;
  const totalFields = Math.max(1, claim.extractedFields.length);
  const fieldScore = Math.round((verifiedFieldsCount / totalFields) * 40);
  const evidenceQualityScore = Math.min(
    100,
    Math.round(preFlight.readinessScore * 0.6 + fieldScore)
  );

  claim.coverageFindings = coverageFindings;
  claim.billingAnomalies = billingAnomalies;
  claim.preFlight = preFlight;
  claim.settlementEstimate = settlementEstimate;
  claim.medicalNecessity = medicalNecessity;
  claim.evidenceQualityScore = evidenceQualityScore;

  if (claim.currentStatusLabel !== 'Approved' && claim.currentStatusLabel !== 'Rejected') {
    if (billingAnomalies.some((a) => a.severity === 'Critical')) {
      claim.currentStatusLabel = 'Manual Investigation';
    } else if (preFlight.documentsMissing.length > 0 || claim.missingDocRequests.some((r) => r.status === 'Open')) {
      claim.currentStatusLabel = 'Awaiting Documents';
    } else if (preFlight.recommendation === 'Ready for reviewer assessment') {
      claim.currentStatusLabel = 'Ready for Review';
    } else {
      claim.currentStatusLabel = 'Under Review';
    }
  }

  claim.lastUpdated = new Date().toISOString();
  return claim;
}

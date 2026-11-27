
# ClaimPilot AI
### AI-Powered Cashless Claims, Discharge & Claim-Status Copilot

**Team Name:** Ctrl Alt Elite  
**Team ID:** TM-036F00  
**Hackathon:** Mavericks Gen AI Designathon 2026  

> **Clarity in every claim. Care in every decision.**

---

## 1. Project Overview

ClaimPilot AI is an AI-powered cashless health insurance claims assistance platform designed to simplify and improve the hospitalization claims journey.

The platform brings hospitals, insurance reviewers, and patients together through a unified workspace. It uses AI-assisted document understanding, policy intelligence, billing audits, and claim tracking to help identify missing information, highlight discrepancies, and improve transparency throughout the claims process.

Instead of relying on manual document verification and repeated communication between stakeholders, ClaimPilot AI provides an intelligent workflow that supports faster assessment and more informed human decisions.

**Our goal:** Make cashless hospitalization claims more transparent, efficient, and patient-friendly.

---

## 2. Problem Statement

The cashless hospitalization claims process often involves:

- Large volumes of structured and unstructured documents.
- Manual verification of medical reports, prescriptions, bills, and policy documents.
- Difficulty identifying missing or inconsistent information.
- Complex policy conditions, exclusions, waiting periods, and sub-limits.
- Billing discrepancies and duplicate line items.
- Delays caused by communication gaps between hospitals and insurers.
- Limited visibility for patients regarding claim progress.

These challenges can result in avoidable delays, repeated document requests, and a confusing experience for patients.

ClaimPilot AI addresses these challenges through an integrated AI-assisted claims workflow.

---

## 3. Proposed Solution

ClaimPilot AI provides three role-based workspaces:

### Hospital Administrator
- Create and manage hospitalization claims.
- Upload claim-related documents.
- Review document extraction results.
- Identify missing documents through pre-flight validation.
- Respond to insurance reviewer queries.
- Track claim progress.

### Insurance Reviewer
- Access consolidated claim assessments.
- Review document completeness and inconsistencies.
- Examine policy coverage findings.
- Identify billing anomalies.
- Review AI-generated summaries and supporting evidence.
- Approve, query, or reject claims with recorded actions.

### Patient
- View claim status and progress.
- Understand pending actions.
- Identify documents or information still required.
- Receive clear, patient-friendly claim explanations.
- Track the next steps in the claims journey.

---

## 4. Key Features

### 4.1 Smart Document Intelligence
- Supports PDF, PNG, and JPG document uploads.
- Extracts relevant information from claim documents.
- Uses Google Gemini for AI-assisted document understanding when configured.
- Uses PDF.js text extraction and deterministic fallback processing.
- Identifies missing information and conflicting claim details.
- Displays extraction source information.

### 4.2 Policy Intelligence
- Examines policy information and coverage conditions.
- Helps assess waiting periods, exclusions, room-rent limits, and procedure sub-limits.
- Presents relevant policy clauses and explanations.
- Supports evidence-based coverage assessment.

### 4.3 Automated Billing Audit
- Examines hospital bill line items.
- Identifies potential duplicate charges.
- Highlights invoice-total discrepancies.
- Compares billing amounts against applicable limits.
- Flags unusual items for human investigation.

### 4.4 Pre-Flight Claim Validation
- Checks claim document completeness.
- Highlights missing mandatory documents.
- Identifies inconsistencies before reviewer assessment.
- Helps hospitals address avoidable submission gaps.

### 4.5 Intelligent Claim Journey Tracker
- Displays claim progress and current status.
- Identifies the responsible stakeholder.
- Shows pending actions and delay reasons.
- Maintains claim event history.
- Supports hospital-to-reviewer query and response workflows.

### 4.6 Human-in-the-Loop Reviewer Workspace
- Consolidates document, policy, and billing findings.
- Provides AI-assisted claim summaries.
- Supports reviewer approval, query, and rejection actions.
- Records reviewer actions and comments.
- Keeps final claim decisions under human control.

### 4.7 Patient Portal
- Provides patient-friendly claim updates.
- Explains pending actions and missing information.
- Improves transparency throughout the hospitalization claim journey.

---

## 5. Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript |
| Build Tool | Vite |
| Styling | Tailwind CSS |
| Backend | Node.js, Express.js |
| Generative AI | Google Gemini API |
| Document Processing | PDF.js |
| PDF Reports | PDFKit |
| Data Visualization | Recharts |
| Icons | Lucide React |
| Persistence | Server-side JSON storage |

---

## 6. System Architecture

The application follows a modular full-stack architecture.

```text
             USERS
               |
     +---------+----------+
     |         |          |
  Hospital  Reviewer   Patient
     |         |          |
     +---------+----------+
               |
          React Frontend
               |
          Express API
               |
      +--------+---------+
      |        |         |
  Document  Policy    Billing
 Intelligence Engine   Audit
      |        |         |
      +--------+---------+
               |
        Gemini AI Service
               |
       PDF.js Extraction
               |
       Claim Processing
               |
      JSON Data Persistence
               |
       Claim Status & Reports
```

### Processing Flow

1. Hospital uploads claim documents.
2. The backend validates uploaded file types and processes the documents.
3. PDF.js extracts PDF text where available.
4. Google Gemini assists with document interpretation when configured.
5. Claim engines perform document, policy, and billing checks.
6. Pre-flight validation identifies missing information.
7. The claim is made available for reviewer assessment.
8. The reviewer approves, queries, or rejects the claim.
9. Claim status and event history are updated.
10. Patients can view relevant claim progress and updates.

---

## 7. Generative AI Utilization

Google Gemini is integrated to support document understanding and claim-related assistance.

AI-assisted capabilities include:

- Extracting information from uploaded documents.
- Interpreting medical and administrative document content.
- Generating claim summaries.
- Supporting policy document interpretation.
- Helping generate patient-friendly explanations.

### Responsible AI Approach

ClaimPilot AI follows a human-in-the-loop approach.

- AI provides assistance and recommendations.
- Deterministic logic handles monetary calculations.
- Findings should be reviewed against available evidence.
- AI does not independently approve or reject claims.
- Final claim decisions remain with authorized human reviewers.

---

## 8. Demo Scenarios

The application includes three synthetic demonstration claims.

| Claim ID | Scenario | Expected Assessment |
|---|---|---|
| CLM-2026-001 | Complete appendectomy claim | Ready for reviewer assessment |
| CLM-2026-002 | Knee replacement claim with missing diagnostic reports and room-rent variance | Missing document and billing/coverage flags |
| CLM-2026-003 | Gallbladder surgery claim with duplicate billing and invoice mismatch | Billing anomalies requiring manual review |

These scenarios demonstrate how the platform handles complete, incomplete, and potentially inconsistent claims.

**Note:** The demonstration data is synthetic and intended for hackathon evaluation.

---

## 9. Getting Started

### Prerequisites

- Node.js
- npm
- Google Gemini API key (for AI-assisted functionality)

### Step 1: Clone the Repository

```bash
git clone <YOUR_GITHUB_REPOSITORY_URL>
cd ClaimPilot-main
```

### Step 2: Install Dependencies

```bash
npm install
```

### Step 3: Configure Environment Variables

Create a `.env` file in the project root.

```env
GEMINI_API_KEY=YOUR_GEMINI_API_KEY
APP_URL=http://localhost:3000
```

Replace `YOUR_GEMINI_API_KEY` with your Gemini API key.

Keep your API key private. Do not commit your `.env` file to GitHub.

### Step 4: Start the Application

```bash
npm run dev
```

### Step 5: Open the Application

Visit:

```text
http://localhost:3000
```

### Step 6: Check Backend Health

Visit:

```text
http://localhost:3000/api/health
```

The health endpoint returns the server status and whether Gemini is configured.

---

## 10. Available Scripts

| Command | Description |
|---|---|
| `npm install` | Install project dependencies |
| `npm run dev` | Start the development server |
| `npm run build` | Build the frontend |
| `npm run lint` | Run TypeScript type checking |
| `npm run preview` | Preview the Vite production build |
| `npm start` | Start the server in production mode |

---

## 11. Demo Login Accounts

The application includes the following seeded demonstration profiles.

| Role | Demo Email |
|---|---|
| Hospital Administrator | kavita.rao@hospital-desk.demo |
| Insurance Reviewer | arjun.deshmukh@aegis-claims.demo |
| Patient | rahul.mehta@member.demo |

**First-time login:** Use the application's account setup flow to create passwords for the demonstration accounts. The application does not include predefined demo passwords.

These accounts are intended for demonstration purposes.

---

## 12. Security and Responsible Usage

The prototype includes role-based access controls and password hashing for demonstration accounts.

Additional considerations for production deployment include:

- Secure secret management.
- Encryption of sensitive data at rest and in transit.
- Strong authentication and authorization.
- Secure document storage and access controls.
- Audit-log protection.
- Data retention and deletion policies.
- Compliance review for applicable healthcare and data protection regulations.

**Important:** Do not upload real patient or confidential insurance information to an unapproved demonstration environment.

---

## 13. Future Enhancements

Potential improvements include:

- Integration with hospital information systems.
- Integration with insurer claim-management systems.
- Secure cloud-based document storage.
- Advanced retrieval-augmented policy search.
- Multilingual patient communication.
- Automated notifications and reminders.
- Expanded analytics for claim processing performance.
- Production-grade database and audit infrastructure.

---

## 14. Project Team

### Ctrl Alt Elite

| Team Member | Employee ID | Location |
|---|---|---|
| Yazhini SYou | 2000204494 | Chennai |
| Ranjitha T M | 2000204500 | Chennai |

**Team ID:** TM-036F00

**Mavericks Gen AI Designathon 2026**

---

## 15. Acknowledgement

Built as part of the **Mavericks Gen AI Designathon 2026**.

ClaimPilot AI demonstrates how Generative AI and rule-based intelligence can work together to simplify complex healthcare insurance workflows while keeping transparency, accountability, and human decision-making at the centre.

---

<p align="center">
  <strong>ClaimPilot AI</strong><br>
  Clarity in every claim. Care in every decision.
</p>

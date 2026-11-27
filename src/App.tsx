import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnalyticsPage, SettingsPage } from './components/AnalyticsAndSettingsPage';
import { BillingAuditPage } from './components/BillingAuditPage';
import { ClaimJourneyPage } from './components/ClaimJourneyPage';
import { ClaimsManagementPage, type ClaimDetailTab } from './components/ClaimsManagementPage';
import { DocumentIntelligencePage } from './components/DocumentIntelligencePage';
import { Layout, type NavSection } from './components/Layout';
import { LoginScreen } from './components/LoginScreen';
import { OverviewPage } from './components/OverviewPage';
import { PatientPortalPage } from './components/PatientPortalPage';
import { PolicyIntelligencePage } from './components/PolicyIntelligencePage';
import { ReviewerWorkspacePage } from './components/ReviewerWorkspacePage';
import type {
  AppDatabaseState,
  AuthStatusResponse,
  AuthUser,
  Claim,
  DocumentCategory,
  ExtractedField,
  NotificationItem,
  PolicyClause,
  SettlementEstimate,
} from './types';

interface ServerStateResponse extends AppDatabaseState {
  geminiConfigured: boolean;
}

export default function App() {
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [state, setState] = useState<ServerStateResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(null);
  const [activeWorkspaceClaimId, setActiveWorkspaceClaimId] = useState<string>('CLM-2026-001');
  const [detailTab, setDetailTab] = useState<ClaimDetailTab>('preflight');
  const [claimsStatusFilter, setClaimsStatusFilter] = useState<string>('ALL');
  const [showCreateModal, setShowCreateModal] = useState(false);

  const fetchAuthStatus = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch('/api/auth/status');
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
      const data = (await res.json()) as AuthStatusResponse;
      setAuthStatus(data);
    } catch (err: any) {
      setError(err?.message || 'Unable to reach ClaimPilot AI authentication service.');
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAuthStatus();
  }, [fetchAuthStatus]);

  const authedFetch = useCallback(
    async (url: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (authToken) {
        headers.set('Authorization', `Bearer ${authToken}`);
      }
      const res = await fetch(url, { ...init, headers });
      if (res.status === 401) {
        setAuthToken(null);
        setAuthUser(null);
        setState(null);
        fetchAuthStatus();
        throw new Error('Session expired. Please sign in again.');
      }
      return res;
    },
    [authToken, fetchAuthStatus]
  );

  const fetchState = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    try {
      setError(null);
      const res = await authedFetch('/api/state');
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
      const data = (await res.json()) as ServerStateResponse;
      setState(data);
      if (data.claims.length > 0 && !data.claims.some((c) => c.id === activeWorkspaceClaimId)) {
        setActiveWorkspaceClaimId(data.claims[0].id);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load ClaimPilot AI workspace.');
    } finally {
      setLoading(false);
    }
  }, [authToken, authedFetch, activeWorkspaceClaimId]);

  useEffect(() => {
    if (authToken) {
      fetchState();
    }
  }, [authToken, fetchState]);

  const handleAuthenticated = (token: string, user: AuthUser) => {
    setAuthToken(token);
    setAuthUser(user);
    setSelectedClaimId(null);
    setClaimsStatusFilter('ALL');
    if (user.role === 'Insurance Reviewer') {
      setActiveNav('reviewer');
    } else {
      setActiveNav('overview');
    }
    if (user.linkedClaimId) {
      setActiveWorkspaceClaimId(user.linkedClaimId);
    }
  };

  const handleSignOut = async () => {
    try {
      if (authToken) {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        });
      }
    } catch {
      // Ignore network errors during sign-out cleanup
    } finally {
      setAuthToken(null);
      setAuthUser(null);
      setState(null);
      setSelectedClaimId(null);
      setActiveNav('overview');
      fetchAuthStatus();
    }
  };

  const upsertClaimInState = useCallback((updatedClaim: Claim) => {
    setState((prev) => {
      if (!prev) return prev;
      const exists = prev.claims.some((c) => c.id === updatedClaim.id);
      const claims = exists
        ? prev.claims.map((c) => (c.id === updatedClaim.id ? updatedClaim : c))
        : [updatedClaim, ...prev.claims];
      return { ...prev, claims };
    });
  }, []);

  const filteredClaims = useMemo(() => {
    if (!state) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return state.claims;
    return state.claims.filter(
      (c) =>
        c.id.toLowerCase().includes(q) ||
        c.patientName.toLowerCase().includes(q) ||
        c.hospitalName.toLowerCase().includes(q) ||
        c.procedure.toLowerCase().includes(q) ||
        c.policyNumber.toLowerCase().includes(q) ||
        c.diagnosis.toLowerCase().includes(q)
    );
  }, [state, searchQuery]);

  const handleSelectClaimFromOverview = (claimId: string, initialTab: string = 'preflight') => {
    setActiveWorkspaceClaimId(claimId);
    setSelectedClaimId(claimId);
    setDetailTab((initialTab as ClaimDetailTab) || 'preflight');
    setActiveNav('claims');
  };

  const handleFilterClaimsFromOverview = (statusFilter: string) => {
    setClaimsStatusFilter(statusFilter);
    setSelectedClaimId(null);
    setActiveNav('claims');
  };

  const handleCreateClaim = async (payload: Record<string, any>): Promise<Claim> => {
    const res = await authedFetch('/api/claims', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to create claim.');
    await fetchState();
    setActiveWorkspaceClaimId(data.id);
    return data as Claim;
  };

  const handleExportPdf = async (claimId: string): Promise<void> => {
    const res = await authedFetch(`/api/claims/${encodeURIComponent(claimId)}/report.pdf`);
    if (!res.ok) {
      let msg = 'Failed to export PDF report.';
      try {
        const errData = await res.json();
        msg = errData.error || msg;
      } catch {
        // Ignore parse failure
      }
      throw new Error(msg);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ClaimPilot_${claimId}_Report.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleUploadDocuments = async (
    claimId: string,
    files: File[],
    category?: DocumentCategory
  ) => {
    const formData = new FormData();
    for (const file of files) {
      formData.append('files', file);
    }
    if (category) formData.append('category', category);

    const res = await authedFetch(`/api/claims/${encodeURIComponent(claimId)}/documents`, {
      method: 'POST',
      body: formData,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Upload failed.');
    upsertClaimInState(data.claim);
    await fetchState();
    const fallbackMsg = (data.uploadedResults as any[])?.find((r) => r.errorMessage)?.errorMessage;
    return { errorMessage: fallbackMsg };
  };

  const handleSaveClaimFields = async (
    claimId: string,
    updates: Record<string, any>,
    extractedFields: ExtractedField[]
  ) => {
    const res = await authedFetch(`/api/claims/${encodeURIComponent(claimId)}/fields`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        updates,
        extractedFields,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save fields.');
    upsertClaimInState(data);
    await fetchState();
  };

  const handleReRunPreFlight = async (claimId: string) => {
    const res = await authedFetch(`/api/claims/${encodeURIComponent(claimId)}/preflight`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Pre-flight check failed.');
    upsertClaimInState(data);
  };

  const handleCreateMissingRequest = async (
    claimId: string,
    requestedDocuments: DocumentCategory[],
    customQuery: string
  ) => {
    const res = await authedFetch(`/api/claims/${encodeURIComponent(claimId)}/missing-request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestedDocuments,
        customQuery,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to create request.');
    upsertClaimInState(data);
    await fetchState();
  };

  const handleSubmitHospitalResponse = async (claimId: string, responseNote: string) => {
    const res = await authedFetch(`/api/claims/${encodeURIComponent(claimId)}/hospital-response`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ responseNote }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to submit response.');
    upsertClaimInState(data);
    await fetchState();
  };

  const handleReviewerAction = async (
    claimId: string,
    payload: {
      action: 'APPROVE' | 'QUERY' | 'REJECT';
      comments: string;
      reviewerId: string;
      reviewerName: string;
      policyCitations: string[];
      requestedDocuments?: DocumentCategory[];
    }
  ) => {
    const res = await authedFetch(`/api/claims/${encodeURIComponent(claimId)}/reviewer-action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Reviewer action failed.');
    upsertClaimInState(data);
    await fetchState();
  };

  const handleRegenerateAiSummary = async (claimId: string) => {
    const res = await authedFetch(`/api/claims/${encodeURIComponent(claimId)}/ai-summary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to generate AI summary.');
    upsertClaimInState(data.claim);
  };

  const handleAskPatientQuestion = async (claimId: string, question: string) => {
    const res = await authedFetch(`/api/claims/${encodeURIComponent(claimId)}/patient-qa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to answer question.');
    return data as { answer: string; origin: string };
  };

  const handleSimulateSettlement = async (
    claimId: string,
    overrides: {
      nonPayableExpenses: number;
      roomRatePerDay: number;
      roomDays: number;
      coPaymentPercent: number;
      deductibleAmount: number;
    }
  ): Promise<SettlementEstimate> => {
    const res = await authedFetch(`/api/claims/${encodeURIComponent(claimId)}/settlement-simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(overrides),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Settlement simulation failed.');
    return data as SettlementEstimate;
  };

  const handleUploadPolicy = async (file: File, linkClaimId?: string) => {
    const formData = new FormData();
    formData.append('file', file);
    if (linkClaimId) formData.append('claimId', linkClaimId);

    const res = await authedFetch('/api/policies/upload', {
      method: 'POST',
      body: formData,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Policy upload failed.');
    await fetchState();
    return { errorMessage: data.errorMessage };
  };

  const handleSearchPolicyClauses = async (
    policyId: string,
    query: string
  ): Promise<PolicyClause[]> => {
    const res = await authedFetch(`/api/policies/${encodeURIComponent(policyId)}/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Policy search failed.');
    return data.clauses as PolicyClause[];
  };

  const handleNotificationClick = async (notif: NotificationItem) => {
    await authedFetch(`/api/notifications/${encodeURIComponent(notif.id)}/read`, {
      method: 'PATCH',
    });
    await fetchState();
    if (authUser?.role === 'Patient') {
      setActiveNav('overview');
    } else {
      handleSelectClaimFromOverview(notif.claimId, 'preflight');
    }
  };

  const handleResetDemo = async () => {
    const res = await authedFetch('/api/demo/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (res.ok) {
      const data = (await res.json()) as ServerStateResponse;
      setState(data);
      setSelectedClaimId(null);
      setActiveWorkspaceClaimId(data.claims[0]?.id ?? 'CLM-2026-001');
      setClaimsStatusFilter('ALL');
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-sm w-full space-y-3 text-center">
          <div className="text-base font-display font-bold text-slate-900">
            Initializing ClaimPilot AI
          </div>
          <p className="text-xs text-slate-500">Checking role authentication status...</p>
        </div>
      </div>
    );
  }

  if (!authToken || !authUser) {
    if (!authStatus) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="bg-white border border-red-200 rounded-xl p-6 max-w-md w-full space-y-3 text-center">
            <div className="text-base font-display font-bold text-red-700">
              Unable to Connect to ClaimPilot Backend
            </div>
            <p className="text-xs text-slate-600">{error || 'Unexpected auth service error'}</p>
            <button
              onClick={fetchAuthStatus}
              className="px-4 py-2 text-xs font-medium bg-[#0F253E] text-white rounded-lg"
            >
              Retry Connection
            </button>
          </div>
        </div>
      );
    }
    return <LoginScreen authStatus={authStatus} onAuthenticated={handleAuthenticated} />;
  }

  if (loading || !state) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-sm w-full space-y-3 text-center">
          {error ? (
            <>
              <div className="text-base font-display font-bold text-red-700">
                Workspace Load Error
              </div>
              <p className="text-xs text-slate-600">{error}</p>
              <button
                onClick={fetchState}
                className="px-4 py-2 text-xs font-medium bg-[#0F253E] text-white rounded-lg"
              >
                Retry
              </button>
            </>
          ) : (
            <>
              <div className="text-base font-display font-bold text-slate-900">
                Loading {authUser.role} Workspace
              </div>
              <p className="text-xs text-slate-500">
                Fetching claims, policy rules, and audit records...
              </p>
            </>
          )}
        </div>
      </div>
    );
  }

  const reviewerUser = {
    id: authUser.userId,
    name: authUser.name,
    role: authUser.role,
    organization: authUser.organization,
    title: authUser.title,
    email: authUser.email,
    linkedClaimId: authUser.linkedClaimId,
  };

  return (
    <Layout
      activeNav={activeNav}
      onNavigate={(nav) => {
        setActiveNav(nav);
        if (nav !== 'claims') setSelectedClaimId(null);
      }}
      authUser={authUser}
      onSignOut={handleSignOut}
      searchQuery={searchQuery}
      onSearchChange={(q) => {
        setSearchQuery(q);
        if (q.trim() && authUser.role !== 'Patient' && activeNav !== 'claims' && activeNav !== 'overview') {
          setActiveNav('claims');
          setSelectedClaimId(null);
        }
      }}
      notifications={state.notifications}
      onNotificationClick={handleNotificationClick}
      onResetDemo={handleResetDemo}
      geminiConfigured={state.geminiConfigured}
    >
      {/* When in Patient role on Overview, present the Patient Communication Portal directly */}
      {activeNav === 'overview' && authUser.role === 'Patient' && (
        <PatientPortalPage
          claims={filteredClaims.length > 0 ? filteredClaims : state.claims}
          policies={state.policies}
          selectedClaimId={activeWorkspaceClaimId}
          onSelectClaimId={setActiveWorkspaceClaimId}
          onAskPatientQuestion={handleAskPatientQuestion}
          onSimulateSettlement={handleSimulateSettlement}
        />
      )}

      {activeNav === 'overview' && authUser.role !== 'Patient' && (
        <OverviewPage
          claims={filteredClaims}
          activeRole={authUser.role}
          onSelectClaim={handleSelectClaimFromOverview}
          onFilterClaims={handleFilterClaimsFromOverview}
          onOpenCreateClaim={() => {
            setSelectedClaimId(null);
            setShowCreateModal(true);
            setActiveNav('claims');
          }}
        />
      )}

      {activeNav === 'claims' && authUser.role !== 'Patient' && (
        <ClaimsManagementPage
          claims={filteredClaims}
          policies={state.policies}
          referencePrices={state.referencePrices}
          selectedClaimId={selectedClaimId}
          detailTab={detailTab}
          statusFilter={claimsStatusFilter}
          onStatusFilterChange={setClaimsStatusFilter}
          onSelectClaim={(id, tab) => {
            setSelectedClaimId(id);
            if (id) setActiveWorkspaceClaimId(id);
            if (tab) setDetailTab(tab);
          }}
          onDetailTabChange={setDetailTab}
          onCreateClaim={handleCreateClaim}
          onReRunPreFlight={handleReRunPreFlight}
          onCreateMissingRequest={handleCreateMissingRequest}
          onOpenModuleForClaim={(module, claimId) => {
            setActiveWorkspaceClaimId(claimId);
            setActiveNav(module);
          }}
          onSimulateSettlement={handleSimulateSettlement}
          showCreateModal={showCreateModal}
          onCloseCreateModal={() => setShowCreateModal(false)}
          onOpenCreateModal={() => setShowCreateModal(true)}
          onExportPdf={handleExportPdf}
          activeRole={authUser.role}
        />
      )}

      {activeNav === 'documents' && authUser.role !== 'Patient' && (
        <DocumentIntelligencePage
          claims={state.claims}
          selectedClaimId={activeWorkspaceClaimId}
          onSelectClaimId={setActiveWorkspaceClaimId}
          onUploadDocuments={handleUploadDocuments}
          onSaveClaimFields={handleSaveClaimFields}
        />
      )}

      {activeNav === 'policy' && (
        <PolicyIntelligencePage
          policies={state.policies}
          claims={state.claims}
          selectedClaimId={activeWorkspaceClaimId}
          onSelectClaimId={setActiveWorkspaceClaimId}
          onUploadPolicy={handleUploadPolicy}
          onSearchPolicyClauses={handleSearchPolicyClauses}
        />
      )}

      {activeNav === 'billing' && authUser.role !== 'Patient' && (
        <BillingAuditPage
          claims={state.claims}
          selectedClaimId={activeWorkspaceClaimId}
          onSelectClaimId={setActiveWorkspaceClaimId}
          referencePrices={state.referencePrices}
          onOpenReviewer={(claimId) => {
            setActiveWorkspaceClaimId(claimId);
            if (authUser.role === 'Insurance Reviewer') {
              setActiveNav('reviewer');
            } else {
              handleSelectClaimFromOverview(claimId, 'preflight');
            }
          }}
        />
      )}

      {activeNav === 'journey' && (
        <ClaimJourneyPage
          claims={state.claims}
          selectedClaimId={activeWorkspaceClaimId}
          onSelectClaimId={setActiveWorkspaceClaimId}
          activeRole={authUser.role}
          onSubmitHospitalResponse={handleSubmitHospitalResponse}
        />
      )}

      {activeNav === 'reviewer' && authUser.role === 'Insurance Reviewer' && (
        <ReviewerWorkspacePage
          claims={state.claims}
          policies={state.policies}
          selectedClaimId={activeWorkspaceClaimId}
          onSelectClaimId={setActiveWorkspaceClaimId}
          reviewerUser={reviewerUser}
          onReviewerAction={handleReviewerAction}
          onRegenerateAiSummary={handleRegenerateAiSummary}
        />
      )}

      {activeNav === 'analytics' && authUser.role !== 'Patient' && (
        <AnalyticsPage claims={state.claims} />
      )}

      {activeNav === 'settings' && (
        <SettingsPage
          users={state.users}
          activeRole={authUser.role}
          onSwitchAccount={handleSignOut}
          referencePrices={state.referencePrices}
          clinicalGuidelines={state.clinicalGuidelines}
          auditLogs={state.auditLogs}
          geminiConfigured={state.geminiConfigured}
          onResetDemo={handleResetDemo}
        />
      )}
    </Layout>
  );
}

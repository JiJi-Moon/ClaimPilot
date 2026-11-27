import React, { useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  KeyRound,
  Lock,
  ShieldCheck,
  User,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import type { AuthStatusResponse, AuthUser, UserRole } from '../types';

interface LoginScreenProps {
  authStatus: AuthStatusResponse;
  onAuthenticated: (token: string, user: AuthUser) => void;
}

type AuthTab = 'signin' | 'setup' | 'register';

export const LoginScreen: React.FC<LoginScreenProps> = ({
  authStatus,
  onAuthenticated,
}) => {
  const unclaimedRoles = authStatus.roles.filter((r) => !r.hasPassword);
  const [tab, setTab] = useState<AuthTab>(
    authStatus.hasConfiguredAccounts ? 'signin' : 'setup'
  );

  // Sign-In state
  const [loginEmail, setLoginEmail] = useState(
    authStatus.roles[0]?.email || 'kavita.rao@hospital-desk.demo'
  );
  const [loginPassword, setLoginPassword] = useState('');

  // First-Run / Claim Role Setup state
  const [setupRole, setSetupRole] = useState<UserRole>(
    unclaimedRoles[0]?.role || 'Hospital Administrator'
  );
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [initAllRoles, setInitAllRoles] = useState(!authStatus.hasConfiguredAccounts);

  // Register state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regRole, setRegRole] = useState<UserRole>('Hospital Administrator');
  const [regOrg, setRegOrg] = useState('');
  const [regPassword, setRegPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authStatus.hasConfiguredAccounts) {
      setTab('setup');
      setInitAllRoles(true);
    }
  }, [authStatus.hasConfiguredAccounts]);

  const roleIcon = (role: UserRole) => {
    if (role === 'Hospital Administrator') return Building2;
    if (role === 'Insurance Reviewer') return UserCheck;
    return User;
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sign-in failed.');
      onAuthenticated(data.token, data.user);
    } catch (err: any) {
      setError(err?.message || 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (setupPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (setupPassword !== setupConfirm) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: setupRole,
          password: setupPassword,
          initializeAllRoles: initAllRoles,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Setup failed.');
      onAuthenticated(data.token, data.user);
    } catch (err: any) {
      setError(err?.message || 'Unable to complete role setup.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (regPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: regName,
          email: regEmail,
          role: regRole,
          organization: regOrg,
          password: regPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Registration failed.');
      onAuthenticated(data.token, data.user);
    } catch (err: any) {
      setError(err?.message || 'Unable to register account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-lg space-y-5">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#0F253E] flex items-center justify-center">
              <Activity className="w-5 h-5 text-white" />
            </div>
            <span className="font-display font-bold text-2xl tracking-tight text-slate-900">
              ClaimPilot AI
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Intelligent Claims. Faster Decisions. Complete Transparency.
          </p>
        </div>

        {/* Auth Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-5">
          {/* Segmented Mode Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setTab('signin');
                setError(null);
              }}
              className={`py-2 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'signin'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('setup');
                setError(null);
              }}
              className={`py-2 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'setup'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Claim Role Access
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('register');
                setError(null);
              }}
              className={`py-2 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'register'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Register User
            </button>
          </div>

          {tab === 'signin' && (
            <form onSubmit={handleSignIn} className="space-y-4">
              <div>
                <div className="text-xs font-medium text-slate-700 mb-2">
                  Select Role Account
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {authStatus.roles.slice(0, 3).map((r) => {
                    const Icon = roleIcon(r.role);
                    const selected = loginEmail.toLowerCase() === r.email.toLowerCase();
                    return (
                      <button
                        type="button"
                        key={r.userId}
                        onClick={() => {
                          setLoginEmail(r.email);
                          setError(null);
                        }}
                        className={`p-2.5 rounded-lg border text-left transition-colors ${
                          selected
                            ? 'border-blue-600 bg-blue-50/50'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <Icon className="w-3.5 h-3.5 text-slate-700" />
                          <span
                            className={`text-[10px] font-mono ${
                              r.hasPassword ? 'text-teal-700' : 'text-amber-700'
                            }`}
                          >
                            {r.hasPassword ? 'Active' : 'Unclaimed'}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-slate-900 mt-1.5 leading-tight">
                          {r.role}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {r.name}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Account Email
                </label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter role account password"
                    className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              {error && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#0F253E] rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                {submitting ? 'Verifying Credentials...' : 'Sign In to ClaimPilot AI'}
              </button>
            </form>
          )}

          {tab === 'setup' && (
            <form onSubmit={handleSetup} className="space-y-4">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
                <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-blue-700" />
                  {authStatus.hasConfiguredAccounts
                    ? 'Claim an Unconfigured Role Account'
                    : 'First-Run Role Password Setup'}
                </div>
                <p className="text-[11px] text-slate-600">
                  Set a password for your role workspace. Credentials are salted and hashed with scrypt on the server and never stored in plaintext.
                </p>
              </div>

              {unclaimedRoles.length === 0 ? (
                <div className="p-4 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-800">
                  All built-in role accounts are already claimed. Use <strong>Sign In</strong> or <strong>Register User</strong> to access your workspace.
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Sign In As Role
                    </label>
                    <select
                      value={setupRole}
                      onChange={(e) => setSetupRole(e.target.value as UserRole)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      {unclaimedRoles.map((r) => (
                        <option key={r.userId} value={r.role}>
                          {r.role} — {r.name} ({r.email})
                        </option>
                      ))}
                    </select>
                  </div>

                  {!authStatus.hasConfiguredAccounts && (
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={initAllRoles}
                        onChange={(e) => setInitAllRoles(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      <span>
                        Initialize all 3 demo role accounts with this password so I can test switching roles
                      </span>
                    </label>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Choose Password (min 6 chars)
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={setupPassword}
                        onChange={(e) => setSetupPassword(e.target.value)}
                        placeholder="Enter password"
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Confirm Password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={setupConfirm}
                        onChange={(e) => setSetupConfirm(e.target.value)}
                        placeholder="Confirm password"
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>

                  {error && (
                    <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#0F253E] rounded-lg hover:bg-slate-800 disabled:opacity-50"
                  >
                    {submitting ? 'Securing & Signing In...' : 'Set Password & Sign In'}
                  </button>
                </>
              )}
            </form>
          )}

          {tab === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="e.g., Dr. Neha Verma"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Role
                  </label>
                  <select
                    value={regRole}
                    onChange={(e) => setRegRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Hospital Administrator">Hospital Administrator</option>
                    <option value="Insurance Reviewer">Insurance Reviewer</option>
                    <option value="Patient">Patient</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Work / Member Email
                  </label>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="name@organization.com"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Organization / Hospital
                  </label>
                  <input
                    type="text"
                    value={regOrg}
                    onChange={(e) => setRegOrg(e.target.value)}
                    placeholder="e.g., Sunrise Hospital"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Password (min 6 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>

              {error && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#0F253E] rounded-lg hover:bg-slate-800 disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {submitting ? 'Creating Account...' : 'Create Role Account & Sign In'}
              </button>
            </form>
          )}
        </div>

        <div className="text-center text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Role-based session enforcement · Bearer authentication in memory</span>
        </div>
      </div>
    </div>
  );
};

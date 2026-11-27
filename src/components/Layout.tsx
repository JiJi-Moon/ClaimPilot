import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileSearch,
  FileText,
  GitBranch,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type { AuthUser, NotificationItem, UserRole } from '../types';
import { formatDateTime } from '../utils/format';

export type NavSection =
  | 'overview'
  | 'claims'
  | 'documents'
  | 'policy'
  | 'billing'
  | 'journey'
  | 'reviewer'
  | 'analytics'
  | 'settings';

interface LayoutProps {
  activeNav: NavSection;
  onNavigate: (nav: NavSection) => void;
  authUser: AuthUser;
  onSignOut: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  notifications: NotificationItem[];
  onNotificationClick: (notif: NotificationItem) => void;
  onResetDemo: () => void;
  geminiConfigured: boolean;
  children: React.ReactNode;
}

const NAV_ITEMS: {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  allowedRoles: UserRole[];
}[] = [
  {
    id: 'overview',
    label: 'Overview',
    icon: LayoutDashboard,
    allowedRoles: ['Hospital Administrator', 'Insurance Reviewer', 'Patient'],
  },
  {
    id: 'claims',
    label: 'Claims Management',
    icon: FileText,
    allowedRoles: ['Hospital Administrator', 'Insurance Reviewer'],
  },
  {
    id: 'documents',
    label: 'Document Intelligence',
    icon: FileSearch,
    allowedRoles: ['Hospital Administrator', 'Insurance Reviewer'],
  },
  {
    id: 'policy',
    label: 'Policy Intelligence',
    icon: ShieldCheck,
    allowedRoles: ['Hospital Administrator', 'Insurance Reviewer', 'Patient'],
  },
  {
    id: 'billing',
    label: 'Billing Audit',
    icon: ClipboardCheck,
    allowedRoles: ['Hospital Administrator', 'Insurance Reviewer'],
  },
  {
    id: 'journey',
    label: 'Claim Journey',
    icon: GitBranch,
    allowedRoles: ['Hospital Administrator', 'Insurance Reviewer', 'Patient'],
  },
  {
    id: 'reviewer',
    label: 'Reviewer Workspace',
    icon: UserCheck,
    allowedRoles: ['Insurance Reviewer'],
  },
  {
    id: 'analytics',
    label: 'Analytics',
    icon: BarChart3,
    allowedRoles: ['Hospital Administrator', 'Insurance Reviewer'],
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: Settings,
    allowedRoles: ['Hospital Administrator', 'Insurance Reviewer', 'Patient'],
  },
];

export const Layout: React.FC<LayoutProps> = ({
  activeNav,
  onNavigate,
  authUser,
  onSignOut,
  searchQuery,
  onSearchChange,
  notifications,
  onNotificationClick,
  onResetDemo,
  geminiConfigured,
  children,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const visibleNavItems = NAV_ITEMS.filter((item) =>
    item.allowedRoles.includes(authUser.role)
  );
  const relevantNotifications = notifications.filter(
    (n) => n.targetRole === 'All' || n.targetRole === authUser.role
  );
  const unreadCount = relevantNotifications.filter((n) => !n.read).length;

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Left Collapsible Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 flex flex-col bg-[#0F253E] text-slate-100 border-r border-slate-800 transition-transform duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[252px]'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-slate-800/80 shrink-0">
          {!collapsed ? (
            <button
              onClick={() => onNavigate('overview')}
              className="flex items-center gap-2.5 text-left focus:outline-none"
            >
              <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
                <Activity className="w-4 h-4 text-white" />
              </div>
              <div className="min-w-0">
                <div className="font-display font-bold text-sm tracking-tight text-white whitespace-nowrap">
                  ClaimPilot AI
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  Cashless Claims Engine
                </div>
              </div>
            </button>
          ) : (
            <button
              onClick={() => onNavigate('overview')}
              className="w-9 h-9 mx-auto rounded-lg bg-blue-600 flex items-center justify-center"
              title="ClaimPilot AI"
            >
              <Activity className="w-4 h-4 text-white" />
            </button>
          )}
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 text-slate-400 hover:text-white"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-2.5 space-y-1">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            const label =
              item.id === 'overview' && authUser.role === 'Patient'
                ? 'Patient Portal'
                : item.label;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onNavigate(item.id);
                  setMobileOpen(false);
                }}
                title={collapsed ? label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800/80 space-y-2 shrink-0">
          {!collapsed && (
            <div className="px-2 py-1 text-[11px] text-slate-400">
              AI Mode: {geminiConfigured ? 'Gemini Connected' : 'Local Fallback Active'}
            </div>
          )}
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="hidden lg:flex w-full items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <>
                <ChevronLeft className="w-4 h-4" />
                <span>Collapse Sidebar</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navigation Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 shrink-0">
          <div className="flex items-center gap-3 flex-1 min-w-0 max-w-md">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search Claim ID, patient, hospital, or procedure..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 text-slate-900 placeholder:text-slate-400"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Authenticated Role Indicator & Switch Account Action */}
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-600">
              <span className="text-slate-400">Role:</span>
              <span className="font-semibold text-slate-900 whitespace-nowrap">
                {authUser.role}
              </span>
            </div>

            {/* Notifications Menu */}
            <div className="relative">
              <button
                onClick={() => {
                  setNotifOpen(!notifOpen);
                  setProfileOpen(false);
                }}
                className="relative p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-mono font-semibold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-lg z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">
                      Notifications ({authUser.role})
                    </span>
                    <button
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-500 hover:text-slate-900"
                    >
                      Close
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {relevantNotifications.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500 text-center">
                        No notifications for this role.
                      </div>
                    ) : (
                      relevantNotifications.slice(0, 8).map((n) => (
                        <button
                          key={n.id}
                          onClick={() => {
                            onNotificationClick(n);
                            setNotifOpen(false);
                          }}
                          className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors ${
                            !n.read ? 'bg-blue-50/40' : 'bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 truncate">
                              {n.title}
                            </span>
                            {!n.read && (
                              <span className="text-[10px] font-medium text-blue-700 shrink-0">
                                New
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 mt-1 line-clamp-2">{n.message}</p>
                          <div className="text-[11px] text-slate-400 mt-1 font-mono">
                            {formatDateTime(n.createdAt)}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile Menu */}
            <div className="relative">
              <button
                onClick={() => {
                  setProfileOpen(!profileOpen);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2.5 pl-2 pr-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors text-left"
              >
                <div className="w-7 h-7 rounded-md bg-[#0F253E] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                  {authUser.name
                    .split(' ')
                    .map((p) => p[0])
                    .slice(0, 2)
                    .join('')}
                </div>
                <div className="hidden md:block leading-tight">
                  <div className="text-xs font-semibold text-slate-900 whitespace-nowrap">
                    {authUser.name}
                  </div>
                  <div className="text-[11px] text-slate-500 whitespace-nowrap">
                    {authUser.email}
                  </div>
                </div>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-68 bg-white border border-slate-200 rounded-xl shadow-lg z-40 p-3 space-y-2">
                  <div className="pb-2 border-b border-slate-100">
                    <div className="text-xs font-semibold text-slate-900">{authUser.name}</div>
                    <div className="text-[11px] text-blue-700 font-medium">{authUser.role}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{authUser.organization}</div>
                  </div>
                  <button
                    onClick={() => {
                      onNavigate('settings');
                      setProfileOpen(false);
                    }}
                    className="w-full text-left px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 rounded-md"
                  >
                    System Settings & Audit Log
                  </button>
                  {authUser.role !== 'Patient' && (
                    <button
                      onClick={() => {
                        onResetDemo();
                        setProfileOpen(false);
                      }}
                      className="w-full text-left px-2.5 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-50 rounded-md"
                    >
                      Reset Synthetic Demo Data
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setProfileOpen(false);
                      onSignOut();
                    }}
                    className="w-full text-left px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-md flex items-center gap-1.5"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Switch Role / Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};

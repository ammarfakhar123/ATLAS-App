import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Sparkles,
  MoonStar,
  CheckSquare,
  Calendar,
  FolderKanban,
  Briefcase,
  Wallet,
  PiggyBank,
  Receipt,
  GraduationCap,
  Flame,
  StickyNote,
  Settings,
  Bell,
  Sun,
  Moon,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  Clock,
  BookOpen,
  Repeat,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useModules, type ModuleKey } from '@/contexts/ModulesContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { flushSyncQueue, readCache, subscribeSyncState, writeCache } from '@/lib/offlineSync';
import { runSmartTomorrowNotifications } from '@/lib/smartNotifications';
import type { NotificationItem } from '@/types/database';
import { cn } from '@/lib/utils';
import { AtlasLogo } from '@/components/ui/AtlasLogo';
import { InstallAppButton } from '@/components/ui/InstallAppButton';

interface NavItem {
  to: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  moduleKey?: ModuleKey;
  accent?: 'emerald' | 'gold';
  children?: { to: string; label: string; icon: React.FC<{ className?: string }> }[];
}

const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/assistant', label: 'AI Assistant', icon: Sparkles, accent: 'gold' },
  {
    to: '/islamic',
    label: 'Islamic Life',
    icon: MoonStar,
    moduleKey: 'islamic',
    accent: 'emerald',
    children: [
      { to: '/islamic/namaz', label: 'Namaz', icon: Clock },
      { to: '/islamic/azkar', label: 'Daily Azkar', icon: BookOpen },
      { to: '/islamic/tasbih', label: 'Tasbih', icon: Repeat },
      { to: '/islamic/night-surah', label: 'Night Surah', icon: MoonStar },
    ],
  },
  { to: '/tasks', label: 'My Tasks', icon: CheckSquare, moduleKey: 'tasks' },
  { to: '/calendar', label: 'Calendar', icon: Calendar, moduleKey: 'calendar' },
  { to: '/projects', label: 'Projects', icon: FolderKanban, moduleKey: 'projects' },
  { to: '/business', label: 'Business & Clients', icon: Briefcase, moduleKey: 'business' },
  { to: '/finance', label: 'Finance', icon: Wallet, moduleKey: 'finance' },
  { to: '/savings', label: 'My Savings', icon: PiggyBank, moduleKey: 'savings' },
  { to: '/daily-expenses', label: 'Daily Expenses', icon: Receipt, moduleKey: 'daily_expenses' },
  { to: '/study', label: 'Study Planner', icon: GraduationCap, moduleKey: 'study' },
  { to: '/habits', label: 'Habits', icon: Flame, moduleKey: 'habits' },
  { to: '/notes', label: 'Notes', icon: StickyNote, moduleKey: 'notes' },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const MOBILE_BOTTOM_NAV: Array<{ to: string; label: string; icon: React.FC<{ className?: string }>; moduleKey?: ModuleKey }> = [
  { to: '/dashboard', label: 'Home', icon: LayoutDashboard },
  { to: '/islamic/namaz', label: 'Islamic', icon: MoonStar, moduleKey: 'islamic' },
  { to: '/assistant', label: 'ATLAS AI', icon: Sparkles },
  { to: '/tasks', label: 'Tasks', icon: CheckSquare, moduleKey: 'tasks' },
  { to: '/notes', label: 'Notes', icon: StickyNote, moduleKey: 'notes' },
];

export const AppShell: React.FC = () => {
  const { user, profile, preferences, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { isEnabled } = useModules();
  const { info, success } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>(() =>
    readCache<NotificationItem[]>(`notifications-${user?.id || 'anon'}`, [])
  );
  const [syncState, setSyncState] = useState({ online: true, pendingCount: 0, syncing: false });

  useEffect(() => {
    const unsub = subscribeSyncState(setSyncState);
    if (navigator.onLine) flushSyncQueue();
    return unsub;
  }, []);

  // Run Groq-powered 1-day-before smart notifications check automatically
  useEffect(() => {
    if (!user?.id) return;
    runSmartTomorrowNotifications(user.id, preferences?.currency || 'PKR', (newNotif) => {
      setNotifications((prev) => [newNotif, ...prev]);
      info(`${newNotif.title}: ${newNotif.message}`);
    });
  }, [user?.id, preferences?.currency, location.pathname]);

  const enableMobileNotifications = async () => {
    if (!('Notification' in window)) {
      info('System notifications are not supported in this browser.');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') success('Mobile & desktop alerts enabled!');
    else info('Notification permission was not granted.');
  };

  const visibleNavItems = NAV_ITEMS.filter((item) => !item.moduleKey || isEnabled(item.moduleKey));
  const visibleBottomNav = MOBILE_BOTTOM_NAV.filter((item) => !item.moduleKey || isEnabled(item.moduleKey)).slice(0, 4);

  const isIslamicRoute = location.pathname.startsWith('/islamic');

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!user?.id) return;
    supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(20)
      .then(({ data, error }) => {
        if (!error && data) {
          setNotifications(data as NotificationItem[]);
          writeCache(`notifications-${user.id}`, data);
        }
      });
  }, [user?.id, location.pathname]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const markAllRead = async () => {
    if (!user?.id) return;
    await supabase.from('notifications').update({ is_read: true }).eq('user_id', user.id).eq('is_read', false);
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/auth');
  };

  const initials = (profile?.full_name || user?.email || 'A')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  const renderSidebarLinks = (isMobile = false) => (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
      {visibleNavItems.map((item) => {
        const Icon = item.icon;
        const hasChildren = Boolean(item.children?.length);
        const targetTo = hasChildren ? item.children![0].to : item.to;
        const activeParent = hasChildren ? isIslamicRoute : location.pathname === item.to;

        return (
          <div key={item.to}>
            <NavLink
              to={targetTo}
              className={cn(
                'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all',
                activeParent
                  ? item.accent === 'emerald'
                    ? 'bg-emerald-500/15 text-emerald-500 dark:text-emerald-400'
                    : 'bg-atlas-gold/15 text-atlas-gold-dark dark:text-atlas-gold'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
              )}
              title={collapsed && !isMobile ? item.label : undefined}
            >
              <Icon className="h-5 w-5 shrink-0" />
              {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
            </NavLink>

            {hasChildren && (!collapsed || isMobile) && (
              <div className="mt-1 ml-4 space-y-0.5 border-l border-slate-200 pl-3 dark:border-slate-800">
                {item.children!.map((sub) => {
                  const SubIcon = sub.icon;
                  return (
                    <NavLink
                      key={sub.to}
                      to={sub.to}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all',
                          isActive
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-200'
                        )
                      }
                    >
                      <SubIcon className="h-3.5 w-3.5 shrink-0" />
                      <span>{sub.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[#F6FBF8] text-[#0B1F16] dark:bg-atlas-bg dark:text-atlas-text">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden md:flex md:flex-col md:sticky md:top-0 md:h-screen border-r border-emerald-950/10 bg-white/95 transition-all duration-200 dark:border-slate-800/80 dark:bg-atlas-secondary',
          collapsed ? 'w-20' : 'w-64'
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-emerald-950/10 px-4 dark:border-slate-800/80">
          <AtlasLogo size="sm" showText={!collapsed} />
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Toggle sidebar"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {renderSidebarLinks(false)}

        <div className="border-t border-slate-200 p-3 dark:border-slate-800/80">
          <div className={cn('flex items-center gap-3', collapsed && 'justify-center')}>
            {profile?.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt={profile.full_name}
                className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-atlas-gold/40"
              />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-atlas-gold/20 text-xs font-bold text-atlas-gold">
                {initials}
              </div>
            )}
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                  {profile?.full_name || 'ATLAS User'}
                </p>
                <p className="truncate text-xs text-slate-500 dark:text-atlas-muted">{user?.email}</p>
              </div>
            )}
            {!collapsed && (
              <button
                onClick={handleSignOut}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                title="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white dark:bg-atlas-secondary">
            <div className="flex h-16 items-center justify-between border-b border-emerald-950/10 px-4 dark:border-slate-800">
              <AtlasLogo size="sm" showText />
              <button onClick={() => setMobileMenuOpen(false)} className="rounded-lg p-2 text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderSidebarLinks(true)}
            <div className="border-t border-slate-200 p-4 dark:border-slate-800">
              <button onClick={handleSignOut} className="atlas-btn-secondary w-full justify-center text-rose-500">
                <LogOut className="h-4 w-4" /> Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur-md dark:border-slate-800/80 dark:bg-atlas-bg/85 md:px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-xl p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 md:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 md:hidden">
              <AtlasLogo size="sm" showText subtitle="" />
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!syncState.online && (
              <span className="inline-flex items-center gap-1 rounded-xl bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                <WifiOff className="h-3.5 w-3.5" /> Offline
              </span>
            )}
            {syncState.online && (syncState.syncing || syncState.pendingCount > 0) && (
              <button
                onClick={() => flushSyncQueue()}
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
              >
                <RefreshCw className={`h-3 w-3 ${syncState.syncing ? 'animate-spin' : ''}`} />
                {syncState.syncing ? 'Syncing...' : `Sync (${syncState.pendingCount})`}
              </button>
            )}
            <InstallAppButton />
            <button
              onClick={toggleTheme}
              className="rounded-xl p-2 text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Toggle theme"
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun className="h-5 w-5 text-atlas-gold" /> : <Moon className="h-5 w-5" />}
            </button>

            <div className="relative">
              <button
                onClick={() => setNotifOpen((o) => !o)}
                className="relative rounded-xl p-2 text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                aria-label="Notifications"
              >
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-atlas-gold text-[10px] font-bold text-slate-950">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-slate-800 dark:bg-atlas-card">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">Notifications</h3>
                    <div className="flex items-center gap-2">
                      {'Notification' in window && Notification.permission !== 'granted' && (
                        <button
                          onClick={enableMobileNotifications}
                          className="rounded-lg bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400"
                        >
                          Enable Alerts
                        </button>
                      )}
                      {unreadCount > 0 && (
                        <button onClick={markAllRead} className="text-xs font-medium text-atlas-gold hover:underline">
                          Mark all read
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="max-h-72 space-y-2 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-500 dark:text-atlas-muted">
                        You&apos;re all caught up!
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={cn(
                            'rounded-xl p-2.5 text-xs',
                            n.is_read
                              ? 'bg-slate-50 text-slate-500 dark:bg-atlas-secondary/60 dark:text-slate-400'
                              : 'bg-atlas-gold/10 text-slate-900 dark:text-slate-100'
                          )}
                        >
                          <p className="font-semibold">{n.title}</p>
                          {n.message && <p className="mt-0.5 opacity-80">{n.message}</p>}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={() => navigate('/settings')}
              className="hidden items-center gap-2 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-medium transition hover:border-atlas-gold/40 dark:border-slate-800 sm:flex"
            >
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt="" className="h-6 w-6 rounded-full object-cover" />
              ) : (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-atlas-gold/20 font-bold text-atlas-gold">
                  {initials}
                </span>
              )}
              <span className="max-w-[120px] truncate">{profile?.full_name || 'Profile'}</span>
            </button>
          </div>
        </header>

        {/* Page Outlet */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 pb-24 md:px-6 md:pb-8">
          <Outlet />
        </main>

        {/* Mobile Bottom Navigation (iPhone safe-area aware) */}
        <nav className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-emerald-950/10 bg-white/95 px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] backdrop-blur-md dark:border-slate-800 dark:bg-atlas-secondary/95 md:hidden">
          {visibleBottomNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'flex flex-col items-center gap-1 rounded-xl px-3 py-1 text-[11px] font-medium transition',
                    isActive ? 'text-atlas-gold' : 'text-slate-500 dark:text-slate-400'
                  )
                }
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="flex flex-col items-center gap-1 rounded-xl px-3 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400"
          >
            <Menu className="h-5 w-5" />
            <span>More</span>
          </button>
        </nav>
      </div>
    </div>
  );
};

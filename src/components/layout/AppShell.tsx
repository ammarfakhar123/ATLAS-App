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
  LayoutGrid,
  X,
  Clock,
  BookOpen,
  Repeat,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useModules, type ModuleKey } from '@/contexts/ModulesContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { flushSyncQueue, mutateWithOfflineSync, readCache, subscribeSyncState, writeCache } from '@/lib/offlineSync';
import { runSmartTomorrowNotifications } from '@/lib/smartNotifications';
import type { NotificationItem } from '@/types/database';
import { cn } from '@/lib/utils';
import { AtlasLogo } from '@/components/ui/AtlasLogo';
import { InstallAppButton } from '@/components/ui/InstallAppButton';

interface NavItem {
  to: string;
  label: string;
  shortLabel?: string;
  icon: React.FC<{ className?: string }>;
  moduleKey?: ModuleKey;
  accent?: 'emerald' | 'gold';
  children?: { to: string; label: string; icon: React.FC<{ className?: string }> }[];
}

const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { to: '/assistant', label: 'AI Assistant', shortLabel: 'ATLAS AI', icon: Sparkles, accent: 'gold' },
  {
    to: '/islamic',
    label: 'Islamic Life',
    shortLabel: 'Islamic',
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
  { to: '/tasks', label: 'My Tasks', shortLabel: 'Tasks', icon: CheckSquare, moduleKey: 'tasks' },
  { to: '/calendar', label: 'Calendar', shortLabel: 'Calendar', icon: Calendar, moduleKey: 'calendar' },
  { to: '/projects', label: 'Projects', shortLabel: 'Projects', icon: FolderKanban, moduleKey: 'projects' },
  { to: '/business', label: 'Business & Clients', shortLabel: 'Business', icon: Briefcase, moduleKey: 'business' },
  { to: '/finance', label: 'Finance', shortLabel: 'Finance', icon: Wallet, moduleKey: 'finance' },
  { to: '/savings', label: 'My Savings', shortLabel: 'Savings', icon: PiggyBank, moduleKey: 'savings' },
  { to: '/daily-expenses', label: 'Daily Expenses', shortLabel: 'Daily', icon: Receipt, moduleKey: 'daily_expenses' },
  { to: '/study', label: 'Study Planner', shortLabel: 'Study', icon: GraduationCap, moduleKey: 'study' },
  { to: '/habits', label: 'Habits', shortLabel: 'Habits', icon: Flame, moduleKey: 'habits' },
  { to: '/notes', label: 'Notes', shortLabel: 'Notes', icon: StickyNote, moduleKey: 'notes' },
  { to: '/settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

const MOBILE_BOTTOM_NAV: Array<{ to: string; label: string; icon: React.FC<{ className?: string }>; moduleKey?: ModuleKey }> = [
  { to: '/dashboard', label: 'Home', icon: LayoutDashboard },
  { to: '/finance', label: 'Finance', icon: Wallet, moduleKey: 'finance' },
  { to: '/assistant', label: 'ATLAS AI', icon: Sparkles },
  { to: '/tasks', label: 'Tasks', icon: CheckSquare, moduleKey: 'tasks' },
  { to: '/notes', label: 'Notes', icon: StickyNote, moduleKey: 'notes' },
];

function getScreenTitle(pathname: string): string {
  if (pathname.startsWith('/dashboard')) return 'ATLAS';
  if (pathname.startsWith('/assistant')) return 'ATLAS AI';
  if (pathname.startsWith('/islamic/namaz')) return 'Namaz';
  if (pathname.startsWith('/islamic/azkar')) return 'Daily Azkar';
  if (pathname.startsWith('/islamic/tasbih')) return 'Tasbih';
  if (pathname.startsWith('/islamic/night-surah')) return 'Night Surah';
  if (pathname.startsWith('/tasks')) return 'My Tasks';
  if (pathname.startsWith('/calendar')) return 'Calendar';
  if (pathname.startsWith('/projects')) return 'Projects';
  if (pathname.startsWith('/business')) return 'Business';
  if (pathname.startsWith('/finance')) return 'Finance';
  if (pathname.startsWith('/savings')) return 'My Savings';
  if (pathname.startsWith('/daily-expenses')) return 'Daily Expenses';
  if (pathname.startsWith('/study')) return 'Study Planner';
  if (pathname.startsWith('/habits')) return 'Habits';
  if (pathname.startsWith('/notes')) return 'Notes';
  if (pathname.startsWith('/settings')) return 'Settings';
  return 'ATLAS';
}

export const AppShell: React.FC = () => {
  const { user, profile, preferences, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { isEnabled } = useModules();
  const { info, success } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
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

  useEffect(() => {
    if (!user?.id) return;
    runSmartTomorrowNotifications(user.id, preferences?.currency || 'PKR', (newNotif) => {
      setNotifications((prev) => [newNotif, ...prev]);
      info(`${newNotif.title}: ${newNotif.message}`);
    });
  }, [user?.id, preferences?.currency, location.pathname]);

  const enableMobileNotifications = async () => {
    if (!('Notification' in window)) {
      info('System notifications are not supported on this device.');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') success('Mobile alerts enabled!');
    else info('Notification permission was not granted.');
  };

  const visibleNavItems = NAV_ITEMS.filter((item) => !item.moduleKey || isEnabled(item.moduleKey));
  const visibleBottomNav = MOBILE_BOTTOM_NAV.filter((item) => !item.moduleKey || isEnabled(item.moduleKey)).slice(0, 4);
  const isIslamicRoute = location.pathname.startsWith('/islamic');
  const screenTitle = getScreenTitle(location.pathname);

  useEffect(() => {
    setMoreSheetOpen(false);
    setNotifOpen(false);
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

  const handleToggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    toggleTheme();
    if (user?.id) {
      mutateWithOfflineSync({
        table: 'user_preferences',
        action: 'upsert',
        payload: { user_id: user.id, theme: nextTheme },
        onConflict: 'user_id',
      });
    }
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

  const renderDesktopSidebarLinks = () => (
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
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
              )}
              title={collapsed ? item.label : undefined}
            >
              <Icon className="h-5 w-5 shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </NavLink>

            {hasChildren && !collapsed && (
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

        {renderDesktopSidebarLinks()}

        <div className="border-t border-slate-200 p-3 dark:border-slate-800/80">
          <div className={cn('flex items-center gap-3', collapsed && 'justify-center')}>
            {profile?.avatar_url ? (
              <img src={profile.avatar_url} alt={profile.full_name} className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-emerald-500/40" />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-xs font-bold text-emerald-700 dark:text-emerald-400">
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

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Native Android Material 3 Top App Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-emerald-950/[0.06] bg-white/95 px-4 pb-2.5 pt-[calc(0.65rem+env(safe-area-inset-top))] backdrop-blur-md dark:border-slate-800/80 dark:bg-atlas-bg/95 md:h-16 md:px-6 md:py-0">
          <div className="flex items-center gap-2.5 md:hidden">
            <AtlasLogo size="sm" />
            <h1 className="text-lg font-extrabold tracking-tight text-[#0B1F16] dark:text-white">{screenTitle}</h1>
          </div>
          <div className="hidden md:block" />

          <div className="flex items-center gap-1.5">
            {!syncState.online && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                <WifiOff className="h-3 w-3" /> Offline
              </span>
            )}
            {syncState.online && (syncState.syncing || syncState.pendingCount > 0) && (
              <button
                onClick={() => flushSyncQueue()}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
              >
                <RefreshCw className={`h-3 w-3 ${syncState.syncing ? 'animate-spin' : ''}`} />
                {syncState.syncing ? 'Syncing' : `Sync (${syncState.pendingCount})`}
              </button>
            )}
            <InstallAppButton />

            <button
              onClick={handleToggleTheme}
              className="flex h-9 w-9 items-center justify-center rounded-full text-slate-600 transition active:scale-90 hover:bg-emerald-50 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="h-5 w-5 text-emerald-400" /> : <Moon className="h-5 w-5" />}
            </button>

            <div className="relative">
              <button
                onClick={() => setNotifOpen((o) => !o)}
                className="relative flex h-9 w-9 items-center justify-center rounded-full text-slate-600 transition active:scale-90 hover:bg-emerald-50 dark:text-slate-300 dark:hover:bg-slate-800"
                aria-label="Notifications"
              >
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-bold text-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-3xl border border-emerald-950/10 bg-white p-4 shadow-2xl dark:border-slate-800 dark:bg-atlas-card">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold">Notifications</h3>
                    <div className="flex items-center gap-2">
                      {'Notification' in window && Notification.permission !== 'granted' && (
                        <button
                          onClick={enableMobileNotifications}
                          className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400"
                        >
                          Enable Alerts
                        </button>
                      )}
                      {unreadCount > 0 && (
                        <button onClick={markAllRead} className="text-xs font-semibold text-emerald-600 hover:underline">
                          Mark read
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
                            'rounded-2xl p-3 text-xs',
                            n.is_read
                              ? 'bg-slate-50 text-slate-500 dark:bg-atlas-secondary/60 dark:text-slate-400'
                              : 'bg-emerald-500/10 text-slate-900 dark:text-slate-100'
                          )}
                        >
                          <p className="font-semibold">{n.title}</p>
                          {n.message && <p className="mt-0.5 opacity-85">{n.message}</p>}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={() => navigate('/settings')}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/15 text-xs font-bold text-emerald-700 transition active:scale-90 dark:text-emerald-400 md:h-auto md:w-auto md:gap-2 md:rounded-xl md:border md:border-slate-200 md:bg-transparent md:px-2.5 md:py-1.5 md:dark:border-slate-800"
              aria-label="Profile & Settings"
            >
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt="" className="h-8 w-8 rounded-full object-cover md:h-6 md:w-6" />
              ) : (
                <span>{initials}</span>
              )}
              <span className="hidden max-w-[120px] truncate text-slate-800 dark:text-slate-200 md:inline">
                {profile?.full_name || 'Profile'}
              </span>
            </button>
          </div>
        </header>

        {/* Native Islamic Sub-Tabs Pill Bar on Mobile when inside /islamic/* */}
        {isIslamicRoute && (
          <div className="flex gap-1.5 overflow-x-auto border-b border-emerald-950/[0.06] bg-white/90 px-3.5 py-2 dark:border-slate-800 dark:bg-atlas-secondary/90 md:hidden">
            {[
              { to: '/islamic/namaz', label: 'Namaz' },
              { to: '/islamic/azkar', label: 'Azkar' },
              { to: '/islamic/tasbih', label: 'Tasbih' },
              { to: '/islamic/night-surah', label: 'Night Surah' },
            ].map((sub) => (
              <NavLink
                key={sub.to}
                to={sub.to}
                className={({ isActive }) =>
                  cn(
                    'shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
                    isActive
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                  )
                }
              >
                {sub.label}
              </NavLink>
            ))}
          </div>
        )}

        {/* Main Content */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-3.5 py-4 pb-28 md:px-6 md:py-6 md:pb-8">
          <Outlet />
        </main>

        {/* Native Android Material 3 Bottom Navigation Bar */}
        <nav className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-emerald-950/[0.08] bg-white/98 px-1.5 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(4,106,56,0.06)] backdrop-blur-lg dark:border-slate-800 dark:bg-atlas-secondary/98 md:hidden">
          {visibleBottomNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'flex flex-1 flex-col items-center gap-0.5 py-0.5 text-[11px] font-semibold transition active:scale-95',
                    isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={cn(
                        'flex h-8 w-14 items-center justify-center rounded-full transition-all',
                        isActive ? 'bg-emerald-500/18 text-emerald-700 dark:text-emerald-400' : ''
                      )}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="truncate">{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
          <button
            onClick={() => setMoreSheetOpen(true)}
            className="flex flex-1 flex-col items-center gap-0.5 py-0.5 text-[11px] font-semibold text-slate-500 transition active:scale-95 dark:text-slate-400"
          >
            <span
              className={cn(
                'flex h-8 w-14 items-center justify-center rounded-full transition-all',
                moreSheetOpen ? 'bg-emerald-500/18 text-emerald-700' : ''
              )}
            >
              <LayoutGrid className="h-5 w-5" />
            </span>
            <span>Apps</span>
          </button>
        </nav>
      </div>

      {/* Native Android Bottom Sheet — All Apps Grid */}
      <AnimatePresence>
        {moreSheetOpen && (
          <div className="fixed inset-0 z-50 flex items-end md:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMoreSheetOpen(false)}
              className="fixed inset-0 bg-slate-950/55 backdrop-blur-sm"
            />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 320 }}
              className="relative z-10 w-full max-h-[82vh] overflow-y-auto rounded-t-3xl bg-white px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-3 shadow-2xl dark:bg-atlas-card"
            >
              <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-slate-300 dark:bg-slate-700" />
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <AtlasLogo size="sm" />
                  <div>
                    <p className="text-sm font-bold">{profile?.full_name || 'ATLAS'}</p>
                    <p className="text-[11px] text-slate-500">{user?.email}</p>
                  </div>
                </div>
                <button
                  onClick={() => setMoreSheetOpen(false)}
                  className="rounded-full bg-slate-100 p-2 text-slate-500 dark:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3">
                {visibleNavItems.map((item) => {
                  const Icon = item.icon;
                  const targetTo = item.children?.length ? item.children[0].to : item.to;
                  const active = item.children?.length ? isIslamicRoute : location.pathname === item.to;
                  return (
                    <button
                      key={item.to}
                      onClick={() => {
                        setMoreSheetOpen(false);
                        navigate(targetTo);
                      }}
                      className={cn(
                        'flex flex-col items-center justify-center gap-2 rounded-2xl border p-3.5 text-center transition active:scale-95',
                        active
                          ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                          : 'border-emerald-950/[0.08] bg-[#F6FBF8] text-slate-700 dark:border-slate-800 dark:bg-atlas-secondary dark:text-slate-200'
                      )}
                    >
                      <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white shadow-sm dark:bg-atlas-card">
                        <Icon className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                      </div>
                      <span className="text-[11px] font-semibold leading-tight">
                        {item.shortLabel || item.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                onClick={handleSignOut}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-500/25 bg-rose-500/5 py-3 text-sm font-semibold text-rose-600 active:scale-[0.98]"
              >
                <LogOut className="h-4 w-4" /> Sign Out
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Clock,
  CloudSun,
  MoonStar,
  BookOpen,
  CheckSquare,
  Bell,
  FolderKanban,
  Wallet,
  TrendingUp,
  Sparkles,
  SlidersHorizontal,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  CheckCircle2,
  Circle,
  Send,
  Receipt,
  Plus,
  Trash2,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useModules } from '@/contexts/ModulesContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { fetchRealTimeLocationAndWeather, getCachedLiveLocation, type LiveLocationWeather } from '@/lib/liveLocation';
import { mutateWithOfflineSync, readCache, writeCache } from '@/lib/offlineSync';
import {
  calculatePrayerSchedule,
  formatCountdown,
  formatPrayerName,
  formatTimeShort,
  type PrayerKey,
} from '@/lib/prayer';
import { formatCurrency, getGreeting, getMonthKey, getTodayISO } from '@/lib/utils';
import type {
  AzkarItem,
  AzkarProgress,
  DailyExpense,
  DashboardWidgetConfig,
  PrayerLog,
  Project,
  Reminder,
  Task,
  Transaction,
} from '@/types/database';
import { Modal } from '@/components/ui/Modal';

const DEFAULT_WIDGETS: DashboardWidgetConfig[] = [
  { id: 'clock_weather', label: 'Date, Clock & Weather', visible: true, order: 0 },
  { id: 'namaz', label: "Today's Namaz & Countdown", visible: true, order: 1 },
  { id: 'daily_expense', label: 'Daily Expense Tracker', visible: true, order: 2 },
  { id: 'azkar', label: 'Daily Azkar Progress', visible: true, order: 3 },
  { id: 'productivity', label: 'Daily Productivity Score', visible: true, order: 4 },
  { id: 'tasks', label: "Today's Tasks", visible: true, order: 5 },
  { id: 'reminders', label: 'Upcoming Reminders', visible: true, order: 6 },
  { id: 'projects', label: 'Active Projects', visible: true, order: 7 },
  { id: 'finance', label: 'Monthly Income & Expenses', visible: true, order: 8 },
  { id: 'ai_quick', label: 'ATLAS AI Quick Access', visible: true, order: 9 },
];

export const DashboardPage: React.FC = () => {
  const { user, profile, preferences, prayerSettings, refreshUserData } = useAuth();
  const { isEnabled } = useModules();
  const { success, error: showError, info } = useToast();
  const navigate = useNavigate();

  const today = getTodayISO();
  const monthPrefix = getMonthKey();
  const currency = preferences?.currency || 'PKR';

  const [now, setNow] = useState(new Date());
  const [tasks, setTasks] = useState<Task[]>(() => readCache<Task[]>(`tasks-${user?.id || 'anon'}`, []));
  const [reminders, setReminders] = useState<Reminder[]>(() => readCache<Reminder[]>(`reminders-${user?.id || 'anon'}`, []));
  const [projects, setProjects] = useState<Project[]>(() => readCache<Project[]>(`projects-${user?.id || 'anon'}`, []));
  const [transactions, setTransactions] = useState<Transaction[]>(() => readCache<Transaction[]>(`tx-${user?.id || 'anon'}`, []));
  const [prayerLog, setPrayerLog] = useState<PrayerLog | null>(() => readCache<PrayerLog | null>(`prayer-${user?.id || 'anon'}-${today}`, null));
  const [azkarList, setAzkarList] = useState<AzkarItem[]>([]);
  const [azkarProgress, setAzkarProgress] = useState<AzkarProgress[]>([]);
  const [liveLoc, setLiveLoc] = useState<LiveLocationWeather | null>(() => getCachedLiveLocation());
  const [dailyExpenses, setDailyExpenses] = useState<DailyExpense[]>(() =>
    readCache<DailyExpense[]>(`daily-expenses-${user?.id || 'anon'}`, [])
  );
  const [quickExpTitle, setQuickExpTitle] = useState('');
  const [quickExpAmount, setQuickExpAmount] = useState('');
  const [aiPrompt, setAiPrompt] = useState('');
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [widgets, setWidgets] = useState<DashboardWidgetConfig[]>(DEFAULT_WIDGETS);

  useEffect(() => {
    if (preferences?.dashboard_widgets?.length) {
      const saved = [...preferences.dashboard_widgets];
      // Ensure new daily_expense widget appears for existing users too
      if (!saved.some((w) => w.id === 'daily_expense')) {
        saved.splice(2, 0, { id: 'daily_expense', label: 'Daily Expense Tracker', visible: true, order: 2 });
      }
      setWidgets(saved.sort((a, b) => a.order - b.order));
    }
  }, [preferences?.dashboard_widgets]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    const load = async () => {
      const [tasksRes, remRes, projRes, txRes, pLogRes, azkarRes, azProgRes, dailyExpRes] = await Promise.all([
        supabase.from('tasks').select('*').eq('user_id', user.id).order('due_date', { ascending: true }).limit(20),
        supabase.from('reminders').select('*').eq('user_id', user.id).eq('is_completed', false).order('remind_at', { ascending: true }).limit(5),
        supabase.from('projects').select('*').eq('user_id', user.id).in('status', ['active', 'planning']).order('updated_at', { ascending: false }).limit(4),
        supabase.from('transactions').select('*').eq('user_id', user.id).gte('transaction_date', `${monthPrefix}-01`),
        supabase.from('prayer_logs').select('*').eq('user_id', user.id).eq('prayer_date', today).maybeSingle(),
        supabase.from('azkar').select('*').eq('user_id', user.id).order('sort_order', { ascending: true }),
        supabase.from('azkar_progress').select('*').eq('user_id', user.id).eq('log_date', today),
        supabase.from('daily_expenses').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(100),
      ]);
      if (!dailyExpRes.error && dailyExpRes.data) {
        setDailyExpenses(dailyExpRes.data as DailyExpense[]);
        writeCache(`daily-expenses-${user.id}`, dailyExpRes.data);
      }
      if (!tasksRes.error && tasksRes.data) {
        setTasks(tasksRes.data as Task[]);
        writeCache(`tasks-${user.id}`, tasksRes.data);
      }
      if (!remRes.error && remRes.data) {
        setReminders(remRes.data as Reminder[]);
        writeCache(`reminders-${user.id}`, remRes.data);
      }
      if (!projRes.error && projRes.data) {
        setProjects(projRes.data as Project[]);
        writeCache(`projects-${user.id}`, projRes.data);
      }
      if (!txRes.error && txRes.data) {
        setTransactions(txRes.data as Transaction[]);
        writeCache(`tx-${user.id}`, txRes.data);
      }
      if (!pLogRes.error && pLogRes.data) {
        setPrayerLog(pLogRes.data as PrayerLog);
        writeCache(`prayer-${user.id}-${today}`, pLogRes.data);
      }
      if (!azkarRes.error && azkarRes.data) setAzkarList(azkarRes.data as AzkarItem[]);
      if (!azProgRes.error && azProgRes.data) setAzkarProgress(azProgRes.data as AzkarProgress[]);
    };
    load();
  }, [user?.id, today, monthPrefix]);

  // Real-time automatic GPS location + live Open-Meteo weather (falls back to IP if GPS denied)
  useEffect(() => {
    fetchRealTimeLocationAndWeather(true).then((data) => {
      if (data) setLiveLoc(data);
    });
  }, []);

  const activeLat = prayerSettings?.latitude ?? liveLoc?.latitude ?? 31.5204;
  const activeLng = prayerSettings?.longitude ?? liveLoc?.longitude ?? 74.3587;
  const activeCity = liveLoc?.city || prayerSettings?.city || profile?.city || 'Lahore';

  const schedule = useMemo(
    () =>
      calculatePrayerSchedule(
        activeLat,
        activeLng,
        prayerSettings?.calculation_method ?? 'Karachi',
        prayerSettings?.asr_method ?? 'Hanafi',
        now
      ),
    [activeLat, activeLng, prayerSettings?.calculation_method, prayerSettings?.asr_method, now.getMinutes()]
  );

  const toggleTask = async (task: Task) => {
    const nextStatus = task.status === 'completed' ? 'todo' : 'completed';
    const nextTasks = tasks.map((t) => (t.id === task.id ? { ...t, status: nextStatus as Task['status'] } : t));
    setTasks(nextTasks);
    if (user) writeCache(`tasks-${user.id}`, nextTasks);

    const { synced } = await mutateWithOfflineSync({
      table: 'tasks',
      action: 'update',
      payload: { status: nextStatus, completed_at: nextStatus === 'completed' ? new Date().toISOString() : null },
      match: { id: task.id },
    });
    if (!synced) info('Saved locally — will sync when online.');
  };

  const togglePrayer = async (key: PrayerKey) => {
    if (!user) return;
    const nextVal = !(prayerLog?.[key] ?? false);
    const payload: PrayerLog = {
      id: prayerLog?.id || `local-${today}`,
      user_id: user.id,
      prayer_date: today,
      fajr: prayerLog?.fajr ?? false,
      dhuhr: prayerLog?.dhuhr ?? false,
      asr: prayerLog?.asr ?? false,
      maghrib: prayerLog?.maghrib ?? false,
      isha: prayerLog?.isha ?? false,
      notes: prayerLog?.notes ?? '',
      created_at: prayerLog?.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
      [key]: nextVal,
    };
    setPrayerLog(payload);
    writeCache(`prayer-${user.id}-${today}`, payload);

    const { synced } = await mutateWithOfflineSync({
      table: 'prayer_logs',
      action: 'upsert',
      payload: {
        user_id: user.id,
        prayer_date: today,
        fajr: payload.fajr,
        dhuhr: payload.dhuhr,
        asr: payload.asr,
        maghrib: payload.maghrib,
        isha: payload.isha,
      },
      onConflict: 'user_id,prayer_date',
    });
    if (!synced) info('Saved locally — will sync automatically.');
  };

  // Calculations from real user records (never hardcoded)
  const prayersCompletedCount = (['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as PrayerKey[]).filter(
    (k) => prayerLog?.[k]
  ).length;
  const azkarCompletedCount = azkarProgress.filter((a) => a.completed).length;
  const azkarPercent = azkarList.length > 0 ? Math.round((azkarCompletedCount / azkarList.length) * 100) : 0;

  const todayTasks = tasks.filter((t) => !t.due_date || t.due_date <= today).slice(0, 6);
  const completedTasksCount = tasks.filter((t) => t.status === 'completed').length;
  const taskPercent = tasks.length > 0 ? Math.round((completedTasksCount / tasks.length) * 100) : 0;

  const prayerPercent = Math.round((prayersCompletedCount / 5) * 100);
  const productivityScore = Math.round((prayerPercent + azkarPercent + taskPercent) / 3);

  const monthlyIncome = transactions.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
  const monthlyExpense = transactions.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);

  const moveWidget = (index: number, dir: -1 | 1) => {
    const next = [...widgets];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setWidgets(next.map((w, i) => ({ ...w, order: i })));
  };

  const toggleWidgetVisibility = (id: string) => {
    setWidgets((prev) => prev.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w)));
  };

  const saveWidgetConfig = async () => {
    if (!user) return;
    const { error } = await supabase
      .from('user_preferences')
      .upsert({ user_id: user.id, dashboard_widgets: widgets }, { onConflict: 'user_id' });
    if (error) {
      showError(error.message);
    } else {
      await refreshUserData();
      success('Dashboard layout saved!');
      setCustomizeOpen(false);
    }
  };

  const handleQuickAI = (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiPrompt.trim()) return;
    navigate(`/assistant?prompt=${encodeURIComponent(aiPrompt.trim())}`);
  };

  const handleQuickDailyExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const numeric = Number(quickExpAmount);
    if (!quickExpTitle.trim() || !numeric || numeric <= 0) return;

    const id = crypto.randomUUID();
    const item: DailyExpense = {
      id,
      user_id: user.id,
      expense_date: today,
      title: quickExpTitle.trim(),
      amount: numeric,
      created_at: new Date().toISOString(),
    };
    const next = [item, ...dailyExpenses];
    setDailyExpenses(next);
    writeCache(`daily-expenses-${user.id}`, next);
    setQuickExpTitle('');
    setQuickExpAmount('');

    await mutateWithOfflineSync({
      table: 'daily_expenses',
      action: 'insert',
      payload: {
        id,
        user_id: user.id,
        expense_date: today,
        title: item.title,
        amount: item.amount,
      },
    });
    success(`Added ${formatCurrency(numeric, currency)} to today's daily expenses.`);
  };

  const deleteQuickDailyExpense = async (id: string) => {
    if (!user) return;
    const next = dailyExpenses.filter((e) => e.id !== id);
    setDailyExpenses(next);
    writeCache(`daily-expenses-${user.id}`, next);
    await mutateWithOfflineSync({ table: 'daily_expenses', action: 'delete', match: { id } });
  };

  const todayDailyExpenses = dailyExpenses.filter((e) => e.expense_date === today);
  const todayDailyTotal = todayDailyExpenses.reduce((s, e) => s + Number(e.amount), 0);

  const renderWidget = (w: DashboardWidgetConfig) => {
    switch (w.id) {
      case 'clock_weather':
        return (
          <div key={w.id} className="atlas-card flex flex-col justify-between p-5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-atlas-gold">
                <Clock className="h-4 w-4" /> Live Time &amp; Date
              </span>
              {liveLoc && liveLoc.temperature !== null ? (
                <span className="flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  <CloudSun className="h-3.5 w-3.5" /> {liveLoc.temperature}°C • {liveLoc.weatherLabel} • {activeCity}
                </span>
              ) : (
                <span className="text-xs text-slate-500">{activeCity}</span>
              )}
            </div>
            <div className="mt-4">
              <p className="text-3xl font-bold tracking-tight tabular-nums">
                {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-atlas-muted">
                {now.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
              </p>
            </div>
          </div>
        );

      case 'namaz':
        return (
          <div key={w.id} className="atlas-card border-emerald-500/25 p-5 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link to="/islamic/namaz" className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-500">
                <MoonStar className="h-4 w-4" /> Today&apos;s Namaz Schedule
              </Link>
              <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-500">
                Next: {formatPrayerName(schedule.nextPrayer)} in {formatCountdown(schedule.nextPrayerTime, now)}
              </span>
            </div>
            <div className="mt-4 grid grid-cols-5 gap-2">
              {(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as PrayerKey[]).map((key) => {
                const done = prayerLog?.[key] ?? false;
                const isNext = schedule.nextPrayer === key;
                return (
                  <button
                    key={key}
                    onClick={() => togglePrayer(key)}
                    className={`flex flex-col items-center rounded-xl border p-2.5 text-center transition ${
                      done
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400'
                        : isNext
                          ? 'border-atlas-gold/50 bg-atlas-gold/10'
                          : 'border-slate-200 hover:border-emerald-500/40 dark:border-slate-800'
                    }`}
                  >
                    <span className="text-xs font-semibold">{formatPrayerName(key)}</span>
                    <span className="mt-1 text-[11px] opacity-80">{formatTimeShort(schedule[key])}</span>
                    <span className="mt-1.5">
                      {done ? <CheckCircle2 className="h-4 w-4 text-emerald-500" /> : <Circle className="h-4 w-4 opacity-40" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );

      case 'daily_expense':
        return (
          <div key={w.id} className="atlas-card p-5 lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-rose-500">
                <Receipt className="h-4 w-4" /> Today&apos;s Daily Expense ({today})
              </span>
              <div className="flex items-center gap-3">
                <span className="rounded-full bg-rose-500/10 px-3 py-1 text-xs font-bold text-rose-600 dark:text-rose-400">
                  Total: {formatCurrency(todayDailyTotal, currency)}
                </span>
                <Link to="/daily-expenses" className="text-xs font-semibold text-emerald-600 hover:underline">
                  Full Log
                </Link>
              </div>
            </div>

            <form onSubmit={handleQuickDailyExpense} className="mb-3 flex flex-wrap gap-2">
              <input
                value={quickExpTitle}
                onChange={(e) => setQuickExpTitle(e.target.value)}
                placeholder="Aaj kahan kharch kiya? (e.g. Chai, Bus, Lunch)"
                className="atlas-input min-w-[160px] flex-1 py-2 text-xs"
              />
              <input
                type="number"
                min={1}
                value={quickExpAmount}
                onChange={(e) => setQuickExpAmount(e.target.value)}
                placeholder={currency}
                className="atlas-input w-28 py-2 text-xs"
              />
              <button type="submit" className="atlas-btn-primary px-3.5 py-2 text-xs">
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </form>

            {todayDailyExpenses.length === 0 ? (
              <p className="py-3 text-center text-xs text-slate-500">
                No daily expenses logged today yet.
              </p>
            ) : (
              <div className="max-h-36 space-y-1.5 overflow-y-auto">
                {todayDailyExpenses.slice(0, 6).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-atlas-secondary"
                  >
                    <span className="font-medium">{item.title}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-rose-500">{formatCurrency(Number(item.amount), currency)}</span>
                      <button
                        onClick={() => deleteQuickDailyExpense(item.id)}
                        className="text-slate-400 hover:text-rose-500"
                        aria-label="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );

      case 'azkar':
        return (
          <div key={w.id} className="atlas-card p-5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-500">
                <BookOpen className="h-4 w-4" /> Daily Azkar
              </span>
              <Link to="/islamic/azkar" className="text-xs font-medium text-atlas-gold hover:underline">
                Open
              </Link>
            </div>
            <div className="mt-4 flex items-end justify-between">
              <div>
                <p className="text-3xl font-bold">{azkarPercent}%</p>
                <p className="text-xs text-slate-500 dark:text-atlas-muted">
                  {azkarCompletedCount} of {azkarList.length} completed today
                </p>
              </div>
              <Link to="/islamic/tasbih" className="atlas-btn-emerald px-3 py-1.5 text-xs">
                Tasbih
              </Link>
            </div>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${azkarPercent}%` }} />
            </div>
          </div>
        );

      case 'productivity':
        return (
          <div key={w.id} className="atlas-card p-5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-atlas-gold">
                <TrendingUp className="h-4 w-4" /> Daily Productivity
              </span>
              <span className="text-xs text-slate-400">Live Score</span>
            </div>
            <div className="mt-4">
              <p className="text-3xl font-bold text-atlas-gold">{productivityScore}/100</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-atlas-muted">
                Namaz {prayersCompletedCount}/5 • Azkar {azkarPercent}% • Tasks {taskPercent}%
              </p>
            </div>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div className="h-full rounded-full bg-atlas-gold transition-all" style={{ width: `${productivityScore}%` }} />
            </div>
          </div>
        );

      case 'finance':
        return (
          <div key={w.id} className="atlas-card p-5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-atlas-gold">
                <Wallet className="h-4 w-4" /> Monthly Finance
              </span>
              <Link to="/finance" className="text-xs font-medium text-atlas-gold hover:underline">
                Details
              </Link>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-emerald-500/10 p-3">
                <p className="text-[11px] text-emerald-500">Income</p>
                <p className="mt-0.5 text-base font-bold text-emerald-400">{formatCurrency(monthlyIncome, currency)}</p>
              </div>
              <div className="rounded-xl bg-rose-500/10 p-3">
                <p className="text-[11px] text-rose-500">Expenses</p>
                <p className="mt-0.5 text-base font-bold text-rose-400">{formatCurrency(monthlyExpense, currency)}</p>
              </div>
            </div>
          </div>
        );

      case 'tasks':
        return (
          <div key={w.id} className="atlas-card p-5 lg:col-span-2">
            <div className="mb-3 flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-atlas-gold">
                <CheckSquare className="h-4 w-4" /> Today&apos;s Tasks
              </span>
              <Link to="/tasks" className="text-xs font-medium text-atlas-gold hover:underline">
                Manage Tasks
              </Link>
            </div>
            {todayTasks.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500 dark:text-atlas-muted">
                No tasks scheduled yet. Add your first task in My Tasks.
              </p>
            ) : (
              <div className="space-y-2">
                {todayTasks.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => toggleTask(t)}
                    className="flex w-full items-center gap-3 rounded-xl border border-slate-200/70 px-3 py-2.5 text-left text-sm transition hover:border-atlas-gold/40 dark:border-slate-800"
                  >
                    {t.status === 'completed' ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                    ) : (
                      <Circle className="h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <span className={`flex-1 truncate ${t.status === 'completed' ? 'line-through opacity-50' : ''}`}>
                      {t.title}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium dark:bg-slate-800">
                      {t.category}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        );

      case 'reminders':
        return (
          <div key={w.id} className="atlas-card p-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-atlas-gold">
                <Bell className="h-4 w-4" /> Upcoming Reminders
              </span>
              <Link to="/calendar" className="text-xs font-medium text-atlas-gold hover:underline">
                Calendar
              </Link>
            </div>
            {reminders.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500 dark:text-atlas-muted">No upcoming reminders.</p>
            ) : (
              <div className="space-y-2.5">
                {reminders.map((r) => (
                  <div key={r.id} className="rounded-xl bg-slate-50 p-2.5 text-xs dark:bg-atlas-secondary">
                    <p className="font-semibold">{r.title}</p>
                    <p className="mt-0.5 text-slate-500 dark:text-atlas-muted">
                      {new Date(r.remind_at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        );

      case 'projects':
        return (
          <div key={w.id} className="atlas-card p-5 lg:col-span-2">
            <div className="mb-3 flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-atlas-gold">
                <FolderKanban className="h-4 w-4" /> Active Projects
              </span>
              <Link to="/projects" className="text-xs font-medium text-atlas-gold hover:underline">
                All Projects
              </Link>
            </div>
            {projects.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500 dark:text-atlas-muted">
                No active projects yet. Create one in Projects.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {projects.map((p) => (
                  <div key={p.id} className="rounded-xl border border-slate-200/70 p-3.5 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <p className="truncate text-sm font-semibold">{p.name}</p>
                      <span className="text-xs font-bold text-atlas-gold">{p.progress}%</span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div className="h-full rounded-full bg-atlas-gold" style={{ width: `${p.progress}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );

      case 'ai_quick':
        return (
          <div key={w.id} className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-[#046A38] via-[#0B8F4B] to-[#34B84A] p-5 text-white shadow-glow">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#D9F99D]">
              <Sparkles className="h-4 w-4" /> ATLAS AI Quick Access
            </div>
            <p className="mt-2 text-xs text-emerald-50/95">
              Ask about pending tasks, next Namaz, monthly earnings, or create a study schedule.
            </p>
            <form onSubmit={handleQuickAI} className="mt-4 flex gap-2">
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="Ask ATLAS anything..."
                className="w-full flex-1 rounded-xl border border-white/25 bg-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-emerald-100/80 focus:border-white focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center rounded-xl bg-white px-3.5 text-[#046A38] shadow-sm transition hover:bg-emerald-50"
                aria-label="Ask AI"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-6">
      {/* Personalized Greeting Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{getGreeting(profile?.full_name)}</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-atlas-muted">
            Let&apos;s make today productive, balanced, and purposeful.
          </p>
        </div>
        <button onClick={() => setCustomizeOpen(true)} className="atlas-btn-secondary">
          <SlidersHorizontal className="h-4 w-4" /> Customize Dashboard
        </button>
      </div>

      {/* Beginner-Friendly Quick Actions Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {isEnabled('tasks') && (
          <Link
            to="/tasks"
            className="flex items-center gap-2.5 rounded-2xl border border-emerald-950/10 bg-white p-3.5 text-xs font-bold shadow-sm transition active:scale-95 hover:border-emerald-500/40 dark:border-slate-800 dark:bg-atlas-card"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600">
              <CheckSquare className="h-4 w-4" />
            </span>
            <span>My Tasks</span>
          </Link>
        )}
        {isEnabled('daily_expenses') && (
          <Link
            to="/daily-expenses"
            className="flex items-center gap-2.5 rounded-2xl border border-emerald-950/10 bg-white p-3.5 text-xs font-bold shadow-sm transition active:scale-95 hover:border-emerald-500/40 dark:border-slate-800 dark:bg-atlas-card"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-500">
              <Receipt className="h-4 w-4" />
            </span>
            <span>Daily Expense</span>
          </Link>
        )}
        {isEnabled('savings') && (
          <Link
            to="/savings"
            className="flex items-center gap-2.5 rounded-2xl border border-emerald-950/10 bg-white p-3.5 text-xs font-bold shadow-sm transition active:scale-95 hover:border-emerald-500/40 dark:border-slate-800 dark:bg-atlas-card"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600">
              <Wallet className="h-4 w-4" />
            </span>
            <span>My Savings</span>
          </Link>
        )}
        <Link
          to="/assistant"
          className="flex items-center gap-2.5 rounded-2xl border border-emerald-500/30 bg-gradient-to-r from-[#046A38] to-[#0FA958] p-3.5 text-xs font-bold text-white shadow-sm transition active:scale-95"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/20 text-white">
            <Sparkles className="h-4 w-4" />
          </span>
          <span>Ask ATLAS AI</span>
        </Link>
      </div>

      {/* Widgets Grid (automatically hides disabled trackers) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {widgets
          .filter((w) => {
            if (!w.visible) return false;
            if ((w.id === 'namaz' || w.id === 'azkar') && !isEnabled('islamic')) return false;
            if (w.id === 'tasks' && !isEnabled('tasks')) return false;
            if (w.id === 'reminders' && !isEnabled('calendar')) return false;
            if (w.id === 'projects' && !isEnabled('projects')) return false;
            if (w.id === 'finance' && !isEnabled('finance')) return false;
            if (w.id === 'daily_expense' && !isEnabled('daily_expenses')) return false;
            return true;
          })
          .map((w) => renderWidget(w))}
      </div>

      {/* Customize Widgets Modal */}
      <Modal
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        title="Customize Dashboard Widgets"
        subtitle="Show, hide, or reorder your ATLAS dashboard widgets."
      >
        <div className="space-y-2">
          {widgets.map((w, idx) => (
            <div
              key={w.id}
              className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 dark:border-slate-800"
            >
              <span className="text-sm font-medium">{w.label}</span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => moveWidget(idx, -1)}
                  disabled={idx === 0}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button
                  onClick={() => moveWidget(idx, 1)}
                  disabled={idx === widgets.length - 1}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                >
                  <ArrowDown className="h-4 w-4" />
                </button>
                <button
                  onClick={() => toggleWidgetVisibility(w.id)}
                  className={`rounded-lg p-1.5 ${w.visible ? 'text-emerald-500' : 'text-slate-400'}`}
                >
                  {w.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <button onClick={() => setCustomizeOpen(false)} className="atlas-btn-secondary">
            Cancel
          </button>
          <button onClick={saveWidgetConfig} className="atlas-btn-primary">
            Save Layout
          </button>
        </div>
      </Modal>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import { Receipt, Plus, Trash2, Calendar } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { mutateWithOfflineSync, readCache, writeCache } from '@/lib/offlineSync';
import { formatCurrency, getTodayISO } from '@/lib/utils';
import type { DailyExpense } from '@/types/database';
import { EmptyState } from '@/components/ui/EmptyState';

export const DailyExpensesPage: React.FC = () => {
  const { user, preferences } = useAuth();
  const { success, error: showError, info } = useToast();

  const cacheKey = `daily-expenses-${user?.id || 'anon'}`;
  const currency = preferences?.currency || 'PKR';

  const [selectedDate, setSelectedDate] = useState(getTodayISO());
  const [expenses, setExpenses] = useState<DailyExpense[]>(() => readCache<DailyExpense[]>(cacheKey, []));
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');

  useEffect(() => {
    if (!user?.id) return;
    supabase
      .from('daily_expenses')
      .select('*')
      .eq('user_id', user.id)
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(300)
      .then(({ data, error }) => {
        if (!error && data) {
          setExpenses(data as DailyExpense[]);
          writeCache(cacheKey, data);
        }
      });
  }, [user?.id, cacheKey]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const numeric = Number(amount);
    if (!title.trim() || !numeric || numeric <= 0) {
      showError('Enter what you spent on and a valid amount.');
      return;
    }

    const id = crypto.randomUUID();
    const item: DailyExpense = {
      id,
      user_id: user.id,
      expense_date: selectedDate,
      title: title.trim(),
      amount: numeric,
      created_at: new Date().toISOString(),
    };

    const next = [item, ...expenses];
    setExpenses(next);
    writeCache(cacheKey, next);
    setTitle('');
    setAmount('');

    const { synced } = await mutateWithOfflineSync({
      table: 'daily_expenses',
      action: 'insert',
      payload: {
        id,
        user_id: user.id,
        expense_date: item.expense_date,
        title: item.title,
        amount: item.amount,
      },
    });
    if (synced) success(`Added ${formatCurrency(numeric, currency)} for ${selectedDate}`);
    else info('Saved locally — will sync automatically.');
  };

  const handleDelete = async (id: string) => {
    const next = expenses.filter((e) => e.id !== id);
    setExpenses(next);
    writeCache(cacheKey, next);
    await mutateWithOfflineSync({ table: 'daily_expenses', action: 'delete', match: { id } });
    success('Entry removed.');
  };

  const selectedDayItems = useMemo(
    () => expenses.filter((e) => e.expense_date === selectedDate),
    [expenses, selectedDate]
  );

  const selectedDayTotal = selectedDayItems.reduce((s, e) => s + Number(e.amount), 0);

  // Day-by-day summary (separate totals for each date)
  const dailyTotals = useMemo(() => {
    const map: Record<string, { date: string; total: number; count: number }> = {};
    expenses.forEach((e) => {
      if (!map[e.expense_date]) map[e.expense_date] = { date: e.expense_date, total: 0, count: 0 };
      map[e.expense_date].total += Number(e.amount);
      map[e.expense_date].count += 1;
    });
    return Object.values(map).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 14);
  }, [expenses]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Daily Expense Tracker</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-atlas-muted">
            Separate day-by-day spending log — track exactly how much you spend each day.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-emerald-600" />
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="atlas-input w-auto py-2 text-xs font-semibold"
          />
        </div>
      </div>

      {/* Quick Daily Entry Card */}
      <div className="atlas-card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
              Total Spent on {selectedDate}
            </p>
            <p className="mt-0.5 text-3xl font-extrabold text-rose-500">
              {formatCurrency(selectedDayTotal, currency)}
            </p>
          </div>
          <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            {selectedDayItems.length} item{selectedDayItems.length === 1 ? '' : 's'}
          </span>
        </div>

        <form onSubmit={handleAdd} className="grid gap-2.5 sm:grid-cols-12">
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Kahan kharch kiya? (e.g. Chai, Rickshaw, Lunch, Photocopy)"
            className="atlas-input sm:col-span-7"
          />
          <input
            type="number"
            required
            min={1}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={`Amount (${currency})`}
            className="atlas-input sm:col-span-3"
          />
          <button type="submit" className="atlas-btn-primary sm:col-span-2">
            <Plus className="h-4 w-4" /> Add
          </button>
        </form>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Selected Date Itemized List */}
        <div className="lg:col-span-2">
          {selectedDayItems.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title={`No expenses on ${selectedDate}`}
              description="Add your daily expenses above — chai, transport, snacks, stationery, etc."
            />
          ) : (
            <div className="atlas-card divide-y divide-emerald-950/10 p-4 dark:divide-slate-800">
              {selectedDayItems.map((item) => (
                <div key={item.id} className="flex items-center justify-between py-3">
                  <div>
                    <p className="text-sm font-semibold">{item.title}</p>
                    <p className="text-[11px] text-slate-400">
                      {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-bold text-rose-500">
                      {formatCurrency(Number(item.amount), currency)}
                    </span>
                    <button
                      onClick={() => handleDelete(item.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                      aria-label="Delete daily expense"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Day-by-Day Separate Totals */}
        <div className="atlas-card p-5">
          <h3 className="mb-3 text-sm font-bold">Roz Ka Hisaab (Day-by-Day)</h3>
          {dailyTotals.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No daily history yet.</p>
          ) : (
            <div className="space-y-2">
              {dailyTotals.map((day) => (
                <button
                  key={day.date}
                  onClick={() => setSelectedDate(day.date)}
                  className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs transition ${
                    selectedDate === day.date
                      ? 'bg-emerald-500/15 font-bold text-emerald-700 dark:text-emerald-400'
                      : 'bg-slate-50 hover:bg-emerald-50/50 dark:bg-atlas-secondary'
                  }`}
                >
                  <div>
                    <p className="font-semibold">{day.date}</p>
                    <p className="text-[10px] text-slate-500">{day.count} entries</p>
                  </div>
                  <span className="font-bold text-rose-500">{formatCurrency(day.total, currency)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

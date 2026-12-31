import React, { useEffect, useMemo, useState } from 'react';
import {
  Wallet,
  Plus,
  Trash2,
  TrendingUp,
  TrendingDown,
  PiggyBank,
  ChevronLeft,
  ChevronRight,
  Users,
  Clock,
  CheckCircle2,
  Calendar,
  ArrowDownLeft,
  ArrowUpRight,
  Pencil,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useBalancePrivacy } from '@/hooks/useBalancePrivacy';
import { supabase } from '@/lib/supabase';
import { mutateWithOfflineSync, readCache, writeCache } from '@/lib/offlineSync';
import { formatCurrency, getTodayISO } from '@/lib/utils';
import type { Budget, Receivable, SavingsEntry, Transaction } from '@/types/database';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';

const PIE_COLORS = ['#2596FF', '#7DD3FC', '#0284C7', '#F43F5E', '#38BDF8', '#F59E0B'];

function toISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getCycleRange(year: number, monthIndex: number, startDay: number): { startISO: string; endISO: string; label: string } {
  const safeStart = Math.min(28, Math.max(1, startDay));
  const start = new Date(year, monthIndex, safeStart);
  const end =
    safeStart === 1
      ? new Date(year, monthIndex + 1, 0)
      : new Date(year, monthIndex + 1, safeStart - 1);

  const fmt = (dt: Date) => dt.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  return {
    startISO: toISO(start),
    endISO: toISO(end),
    label: `${fmt(start)} – ${fmt(end)}`,
  };
}

export const FinancePage: React.FC = () => {
  const { user, preferences } = useAuth();
  const { success, error: showError, info } = useToast();
  const { hideBalance, toggleHideBalance, mask } = useBalancePrivacy();

  const txCacheKey = `tx-${user?.id || 'anon'}`;
  const recCacheKey = `receivables-${user?.id || 'anon'}`;
  const savCacheKey = `savings-${user?.id || 'anon'}`;
  const todayDate = new Date();

  const [activeTab, setActiveTab] = useState<'cashflow' | 'savings'>('cashflow');
  const [txFilter, setTxFilter] = useState<'all' | 'income' | 'expense'>('all');

  const [transactions, setTransactions] = useState<Transaction[]>(() => readCache<Transaction[]>(txCacheKey, []));
  const [receivables, setReceivables] = useState<Receivable[]>(() => readCache<Receivable[]>(recCacheKey, []));
  const [savingsEntries, setSavingsEntries] = useState<SavingsEntry[]>(() => readCache<SavingsEntry[]>(savCacheKey, []));
  const [budget, setBudget] = useState<Budget | null>(null);

  // Cycle selection: Month + Custom Cycle Start Day (1 = 1st to 1st)
  const [selectedYear, setSelectedYear] = useState(todayDate.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(todayDate.getMonth());
  const [cycleStartDay, setCycleStartDay] = useState<number>(() => {
    const saved = Number(localStorage.getItem('atlas-finance-cycle-day'));
    return saved >= 1 && saved <= 28 ? saved : 1;
  });

  // Target month for Expected Savings Till Date (inside Separate Savings Tab)
  const [savingsTargetMonth, setSavingsTargetMonth] = useState<string>(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 5);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });

  // Modals
  const [txModal, setTxModal] = useState(false);
  const [recModal, setRecModal] = useState(false);
  const [editingRec, setEditingRec] = useState<Receivable | null>(null);
  const [savingsModal, setSavingsModal] = useState(false);
  const [budgetModal, setBudgetModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);
  const [deleteRecTarget, setDeleteRecTarget] = useState<Receivable | null>(null);
  const [deleteSavTarget, setDeleteSavTarget] = useState<SavingsEntry | null>(null);

  // Tx form
  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Food');
  const [txDate, setTxDate] = useState(getTodayISO());
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer');
  const [description, setDescription] = useState('');

  // Receivable / Payable ("Lene Hain / Dene Hain") form
  const [recPerson, setRecPerson] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recDueDate, setRecDueDate] = useState(getTodayISO());
  const [recDirection, setRecDirection] = useState<'receive' | 'pay'>('receive');
  const [recNote, setRecNote] = useState('');

  // Separate Savings form
  const [saveAmt, setSaveAmt] = useState('');
  const [saveDate, setSaveDate] = useState(getTodayISO());
  const [saveNote, setSaveNote] = useState('');
  const [alsoRecordOut, setAlsoRecordOut] = useState(true);

  // Budget form
  const [limitAmount, setLimitAmount] = useState(0);
  const [savingsGoal, setSavingsGoal] = useState(0);

  const currency = preferences?.currency || 'PKR';
  const monthKey = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}`;
  const cycle = useMemo(() => getCycleRange(selectedYear, selectedMonth, cycleStartDay), [selectedYear, selectedMonth, cycleStartDay]);

  const handleCycleDayChange = (day: number) => {
    const safe = Math.min(28, Math.max(1, day));
    setCycleStartDay(safe);
    localStorage.setItem('atlas-finance-cycle-day', String(safe));
  };

  const shiftMonth = (delta: number) => {
    const d = new Date(selectedYear, selectedMonth + delta, 1);
    setSelectedYear(d.getFullYear());
    setSelectedMonth(d.getMonth());
  };

  const loadFinance = async () => {
    if (!user?.id) return;
    const [txRes, budRes, recRes, savRes] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', user.id).order('transaction_date', { ascending: false }).limit(500),
      supabase.from('budgets').select('*').eq('user_id', user.id).eq('month', monthKey).eq('category', 'Overall').maybeSingle(),
      supabase.from('receivables').select('*').eq('user_id', user.id).order('due_date', { ascending: true }),
      supabase.from('savings_entries').select('*').eq('user_id', user.id).order('saved_date', { ascending: false }),
    ]);
    if (!txRes.error && txRes.data) {
      setTransactions(txRes.data as Transaction[]);
      writeCache(txCacheKey, txRes.data);
    }
    if (!recRes.error && recRes.data) {
      setReceivables(recRes.data as Receivable[]);
      writeCache(recCacheKey, recRes.data);
    }
    if (!savRes.error && savRes.data) {
      setSavingsEntries(savRes.data as SavingsEntry[]);
      writeCache(savCacheKey, savRes.data);
    }
    if (!budRes.error && budRes.data) {
      const b = budRes.data as Budget;
      setBudget(b);
      setLimitAmount(Number(b.limit_amount));
      setSavingsGoal(Number(b.savings_goal));
    }
  };

  useEffect(() => {
    loadFinance();
  }, [user?.id, monthKey]);

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const numeric = Number(amount);
    if (!numeric || numeric <= 0) {
      showError('Please enter a valid positive amount.');
      return;
    }
    const txId = crypto.randomUUID();
    const newTx: Transaction = {
      id: txId,
      user_id: user.id,
      type,
      amount: numeric,
      category: category.trim() || 'General',
      transaction_date: txDate,
      payment_method: paymentMethod,
      description: description.trim(),
      created_at: new Date().toISOString(),
    };

    const nextList = [newTx, ...transactions];
    setTransactions(nextList);
    writeCache(txCacheKey, nextList);
    setAmount('');
    setDescription('');
    setTxModal(false);

    const { synced } = await mutateWithOfflineSync({
      table: 'transactions',
      action: 'insert',
      payload: {
        id: txId,
        user_id: user.id,
        type: newTx.type,
        amount: newTx.amount,
        category: newTx.category,
        transaction_date: newTx.transaction_date,
        payment_method: newTx.payment_method,
        description: newTx.description,
      },
    });
    if (synced) success('Entry recorded!');
    else info('Saved locally — will sync automatically.');
  };

  // Add strictly to SEPARATE Savings Vault (optionally logging Money Out -> Transferred to Savings in Finance)
  const handleAddSavingsDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const numeric = Number(saveAmt);
    if (!numeric || numeric <= 0) {
      showError('Please enter a valid savings amount.');
      return;
    }
    const savId = crypto.randomUUID();
    const nowISO = new Date().toISOString();
    const entry: SavingsEntry = {
      id: savId,
      user_id: user.id,
      saved_date: saveDate,
      amount: numeric,
      note: saveNote.trim() || 'Personal Savings',
      created_at: nowISO,
    };
    const nextSav = [entry, ...savingsEntries];
    setSavingsEntries(nextSav);
    writeCache(savCacheKey, nextSav);
    setSaveAmt('');
    setSaveNote('');
    setSavingsModal(false);

    await mutateWithOfflineSync({
      table: 'savings_entries',
      action: 'insert',
      payload: {
        id: savId,
        user_id: user.id,
        saved_date: entry.saved_date,
        amount: entry.amount,
        note: entry.note,
      },
    });

    // Optional: Record as Money Out ("Transferred to Savings") in Cashflow — NEVER as Income!
    if (alsoRecordOut) {
      const txId = crypto.randomUUID();
      const outTx: Transaction = {
        id: txId,
        user_id: user.id,
        type: 'expense',
        amount: numeric,
        category: 'Transferred to Savings',
        transaction_date: saveDate,
        payment_method: 'Savings Vault',
        description: entry.note,
        created_at: nowISO,
      };
      const nextTx = [outTx, ...transactions];
      setTransactions(nextTx);
      writeCache(txCacheKey, nextTx);
      await mutateWithOfflineSync({
        table: 'transactions',
        action: 'insert',
        payload: {
          id: txId,
          user_id: user.id,
          type: 'expense',
          amount: numeric,
          category: 'Transferred to Savings',
          transaction_date: saveDate,
          payment_method: 'Savings Vault',
          description: entry.note,
        },
      });
    }
    success(`Added ${formatCurrency(numeric, currency)} to your separate Savings!`);
  };

  const openAddReceivable = () => {
    setEditingRec(null);
    setRecPerson('');
    setRecAmount('');
    setRecDueDate(getTodayISO());
    setRecDirection('receive');
    setRecNote('');
    setRecModal(true);
  };

  const openEditReceivable = (r: Receivable) => {
    setEditingRec(r);
    setRecPerson(r.person_name);
    setRecAmount(String(r.amount));
    setRecDueDate(r.due_date);
    setRecDirection(r.direction === 'pay' ? 'pay' : 'receive');
    setRecNote(r.note || '');
    setRecModal(true);
  };

  const handleSaveReceivable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const numeric = Number(recAmount);
    if (!recPerson.trim() || !numeric || numeric <= 0) {
      showError('Enter person name and a valid amount.');
      return;
    }

    if (editingRec) {
      const updatedRec: Receivable = {
        ...editingRec,
        person_name: recPerson.trim(),
        amount: numeric,
        due_date: recDueDate,
        direction: recDirection,
        note: recNote.trim(),
      };
      const nextList = receivables
        .map((r) => (r.id === editingRec.id ? updatedRec : r))
        .sort((a, b) => a.due_date.localeCompare(b.due_date));
      setReceivables(nextList);
      writeCache(recCacheKey, nextList);
      setEditingRec(null);
      setRecPerson('');
      setRecAmount('');
      setRecNote('');
      setRecModal(false);

      const { synced } = await mutateWithOfflineSync({
        table: 'receivables',
        action: 'update',
        match: { id: editingRec.id },
        payload: {
          person_name: updatedRec.person_name,
          amount: updatedRec.amount,
          due_date: updatedRec.due_date,
          direction: updatedRec.direction,
          note: updatedRec.note,
        },
      });
      if (synced) success(`Updated due for ${updatedRec.person_name}!`);
      else info('Updated locally — will sync automatically.');
      return;
    }

    const id = crypto.randomUUID();
    const newRec: Receivable = {
      id,
      user_id: user.id,
      person_name: recPerson.trim(),
      amount: numeric,
      due_date: recDueDate,
      direction: recDirection,
      status: 'pending',
      note: recNote.trim(),
      received_at: null,
      created_at: new Date().toISOString(),
    };
    const nextList = [...receivables, newRec].sort((a, b) => a.due_date.localeCompare(b.due_date));
    setReceivables(nextList);
    writeCache(recCacheKey, nextList);
    setRecPerson('');
    setRecAmount('');
    setRecNote('');
    setRecModal(false);

    const { synced } = await mutateWithOfflineSync({
      table: 'receivables',
      action: 'insert',
      payload: {
        id,
        user_id: user.id,
        person_name: newRec.person_name,
        amount: newRec.amount,
        due_date: newRec.due_date,
        direction: newRec.direction,
        status: 'pending',
        note: newRec.note,
      },
    });
    if (synced) {
      success(`${recDirection === 'pay' ? 'Loan / Payable' : 'Receivable'} added: ${newRec.person_name}`);
    } else info('Saved locally — will sync automatically.');
  };

  const markReceivableReceived = async (rec: Receivable) => {
    if (!user) return;
    const nowISO = new Date().toISOString();
    const nextRecs = receivables.map((r) =>
      r.id === rec.id ? { ...r, status: 'received' as const, received_at: nowISO } : r
    );
    setReceivables(nextRecs);
    writeCache(recCacheKey, nextRecs);

    const isPay = rec.direction === 'pay';
    const txId = crypto.randomUUID();
    const settledTx: Transaction = {
      id: txId,
      user_id: user.id,
      type: isPay ? 'expense' : 'income',
      amount: Number(rec.amount),
      category: isPay ? 'Loan Repaid' : 'Receivable Paid',
      transaction_date: getTodayISO(),
      payment_method: 'Bank Transfer',
      description: `${isPay ? 'Paid to' : 'Received from'} ${rec.person_name}${rec.note ? ` — ${rec.note}` : ''}`,
      created_at: nowISO,
    };
    const nextTx = [settledTx, ...transactions];
    setTransactions(nextTx);
    writeCache(txCacheKey, nextTx);

    await Promise.all([
      mutateWithOfflineSync({
        table: 'receivables',
        action: 'update',
        payload: { status: 'received', received_at: nowISO },
        match: { id: rec.id },
      }),
      mutateWithOfflineSync({
        table: 'transactions',
        action: 'insert',
        payload: {
          id: txId,
          user_id: user.id,
          type: settledTx.type,
          amount: settledTx.amount,
          category: settledTx.category,
          transaction_date: settledTx.transaction_date,
          payment_method: settledTx.payment_method,
          description: settledTx.description,
        },
      }),
    ]);
    success(isPay ? `Marked paid to ${rec.person_name}!` : `Marked received from ${rec.person_name}!`);
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    await mutateWithOfflineSync({
      table: 'budgets',
      action: 'upsert',
      payload: {
        user_id: user.id,
        month: monthKey,
        category: 'Overall',
        limit_amount: Number(limitAmount) || 0,
        savings_goal: Number(savingsGoal) || 0,
      },
      onConflict: 'user_id,month,category',
    });
    success('Monthly budget updated!');
    setBudgetModal(false);
    loadFinance();
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const nextList = transactions.filter((t) => t.id !== deleteTarget.id);
    setTransactions(nextList);
    writeCache(txCacheKey, nextList);
    await mutateWithOfflineSync({ table: 'transactions', action: 'delete', match: { id: deleteTarget.id } });
    success('Entry deleted.');
    setDeleteTarget(null);
  };

  const confirmDeleteReceivable = async () => {
    if (!deleteRecTarget) return;
    const nextList = receivables.filter((r) => r.id !== deleteRecTarget.id);
    setReceivables(nextList);
    writeCache(recCacheKey, nextList);
    await mutateWithOfflineSync({ table: 'receivables', action: 'delete', match: { id: deleteRecTarget.id } });
    success('Due deleted.');
    setDeleteRecTarget(null);
  };

  const confirmDeleteSaving = async () => {
    if (!deleteSavTarget) return;
    const nextList = savingsEntries.filter((s) => s.id !== deleteSavTarget.id);
    setSavingsEntries(nextList);
    writeCache(savCacheKey, nextList);
    await mutateWithOfflineSync({ table: 'savings_entries', action: 'delete', match: { id: deleteSavTarget.id } });
    success('Savings entry deleted.');
    setDeleteSavTarget(null);
  };

  // STRICT Cycle-Only Cashflow (Money In / Money Out — zero Savings mixed into Income!)
  const cycleTransactions = useMemo(
    () =>
      transactions.filter(
        (t) => t.transaction_date >= cycle.startISO && t.transaction_date <= cycle.endISO && t.category !== 'Savings'
      ),
    [transactions, cycle.startISO, cycle.endISO]
  );

  const filteredCycleTransactions = useMemo(
    () => (txFilter === 'all' ? cycleTransactions : cycleTransactions.filter((t) => t.type === txFilter)),
    [cycleTransactions, txFilter]
  );

  const cycleMoneyIn = cycleTransactions.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
  const cycleMoneyOut = cycleTransactions.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);
  const cycleBalance = cycleMoneyIn - cycleMoneyOut;

  // STRICT Receivables Separation
  const pendingReceivables = useMemo(() => receivables.filter((r) => r.status === 'pending'), [receivables]);
  const currentCycleDues = useMemo(
    () => pendingReceivables.filter((r) => r.due_date >= cycle.startISO && r.due_date <= cycle.endISO),
    [pendingReceivables, cycle.startISO, cycle.endISO]
  );
  const pastOverdueDues = useMemo(
    () => pendingReceivables.filter((r) => r.due_date < cycle.startISO),
    [pendingReceivables, cycle.startISO]
  );
  const totalPastOverdue = pastOverdueDues.reduce((s, r) => s + Number(r.amount), 0);
  const totalCurrentCycleDues = currentCycleDues.reduce((s, r) => s + Number(r.amount), 0);

  // SEPARATE SAVINGS VAULT & Expected Forecast
  const totalManualSavings = useMemo(
    () => savingsEntries.reduce((s, e) => s + Number(e.amount), 0),
    [savingsEntries]
  );
  const targetEndISO = useMemo(() => {
    const [y, m] = savingsTargetMonth.split('-').map(Number);
    if (!y || !m) return '2099-12-31';
    return toISO(new Date(y, m, 0));
  }, [savingsTargetMonth]);
  const expectedDuesTillTarget = useMemo(
    () =>
      pendingReceivables
        .filter((r) => r.due_date <= targetEndISO)
        .reduce((s, r) => s + (r.direction === 'pay' ? -Number(r.amount) : Number(r.amount)), 0),
    [pendingReceivables, targetEndISO]
  );
  const totalExpectedSavingsTillTarget = totalManualSavings + expectedDuesTillTarget;

  const monthlyComparison = useMemo(() => {
    const map: Record<string, { month: string; income: number; expense: number }> = {};
    transactions
      .filter((t) => t.category !== 'Savings')
      .forEach((t) => {
        const m = t.transaction_date.slice(0, 7);
        if (!map[m]) map[m] = { month: m, income: 0, expense: 0 };
        if (t.type === 'income') map[m].income += Number(t.amount);
        else map[m].expense += Number(t.amount);
      });
    return Object.values(map).sort((a, b) => a.month.localeCompare(b.month)).slice(-6);
  }, [transactions]);

  const expenseBreakdown = useMemo(() => {
    const map: Record<string, number> = {};
    cycleTransactions
      .filter((t) => t.type === 'expense')
      .forEach((t) => {
        map[t.category] = (map[t.category] || 0) + Number(t.amount);
      });
    return Object.entries(map).map(([name, value]) => ({ name, value }));
  }, [cycleTransactions]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Personal Finance</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-atlas-muted">
            {activeTab === 'cashflow'
              ? `Monthly Cashflow (${cycle.label}) — Money In & Money Out`
              : 'Dedicated Personal Savings Vault (Separate from Monthly Finance)'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {activeTab === 'savings' ? (
            <button onClick={() => setSavingsModal(true)} className="atlas-btn-primary">
              <PiggyBank className="h-4 w-4" /> + Add to Savings
            </button>
          ) : (
            <>
              <button onClick={openAddReceivable} className="atlas-btn-secondary">
                <Users className="h-4 w-4 text-sky-600" /> + Lene / Dene Hain
              </button>
              <button onClick={() => setBudgetModal(true)} className="atlas-btn-secondary">
                Budget
              </button>
              <button onClick={() => setTxModal(true)} className="atlas-btn-primary">
                <Plus className="h-4 w-4" /> Money In / Out
              </button>
            </>
          )}
        </div>
      </div>

      {/* Top Section Switcher: Monthly Cashflow vs Separate Savings + Hide Balance */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setActiveTab('cashflow')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              activeTab === 'cashflow' ? 'bg-sky-600 text-white shadow-sm' : 'atlas-btn-secondary'
            }`}
          >
            <Wallet className="h-4 w-4" /> Monthly Finance (In / Out)
          </button>
          <button
            onClick={() => setActiveTab('savings')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              activeTab === 'savings' ? 'bg-sky-600 text-white shadow-sm' : 'atlas-btn-secondary'
            }`}
          >
            <PiggyBank className="h-4 w-4" /> My Savings ({mask(formatCurrency(totalManualSavings, currency))})
          </button>
        </div>
        <button
          type="button"
          onClick={toggleHideBalance}
          className="atlas-btn-secondary py-2 text-xs"
          title={hideBalance ? 'Show Balance' : 'Hide Balance'}
        >
          {hideBalance ? <Eye className="h-4 w-4 text-sky-600" /> : <EyeOff className="h-4 w-4 text-slate-500" />}
          {hideBalance ? 'Show Balance' : 'Hide Balance'}
        </button>
      </div>

      {/* ===================== TAB 1: MONTHLY FINANCE (IN / OUT) ===================== */}
      {activeTab === 'cashflow' && (
        <>
          {/* Month & Custom Cycle Start Date Bar */}
          <div className="atlas-card flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="flex items-center gap-2">
              <button
                onClick={() => shiftMonth(-1)}
                className="rounded-xl border border-sky-950/15 p-2 hover:bg-sky-50 dark:border-slate-700 dark:hover:bg-slate-800"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="min-w-[160px] text-center">
                <p className="text-sm font-bold">
                  {new Date(selectedYear, selectedMonth, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
                </p>
                <p className="text-[11px] text-slate-500">{cycle.label}</p>
              </div>
              <button
                onClick={() => shiftMonth(1)}
                className="rounded-xl border border-sky-950/15 p-2 hover:bg-sky-50 dark:border-slate-700 dark:hover:bg-slate-800"
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <Calendar className="h-4 w-4 text-sky-600" />
              <span className="font-medium text-slate-600 dark:text-slate-300">Cycle Start Day:</span>
              <select
                value={cycleStartDay}
                onChange={(e) => handleCycleDayChange(Number(e.target.value))}
                className="atlas-input w-auto py-1.5 text-xs"
              >
                {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>
                    {d === 1 ? '1st to 1st (Full Month)' : `${d}th to ${d - 1}th`}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Pure Cashflow KPI Cards (NO Savings mixed here!) */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="atlas-card p-5">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-sky-600">
                <ArrowDownLeft className="h-4 w-4" /> Money In (Paise Aaye)
              </p>
              <p className="mt-2 text-2xl font-bold text-sky-600 dark:text-sky-400">
                {mask(formatCurrency(cycleMoneyIn, currency))}
              </p>
            </div>
            <div className="atlas-card p-5">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-rose-500">
                <ArrowUpRight className="h-4 w-4" /> Money Out (Kharch / To Savings)
              </p>
              <p className="mt-2 text-2xl font-bold text-rose-500">{mask(formatCurrency(cycleMoneyOut, currency))}</p>
              {budget && Number(budget.limit_amount) > 0 && (
                <p className="mt-1 text-xs text-slate-500">
                  Budget limit: {mask(formatCurrency(Number(budget.limit_amount), currency))}
                </p>
              )}
            </div>
            <div className="atlas-card p-5">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <TrendingUp className="h-4 w-4 text-sky-600" /> Remaining Cashflow Balance
              </p>
              <p className={`mt-2 text-2xl font-bold ${cycleBalance >= 0 ? 'text-sky-700 dark:text-sky-300' : 'text-rose-500'}`}>
                {mask(formatCurrency(cycleBalance, currency))}
              </p>
            </div>
          </div>

          {/* Receivables / Loans ("Lene Hain / Dene Hain") */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="atlas-card p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-bold">
                  <Users className="h-4 w-4 text-sky-600" /> This Cycle Dues ({formatCurrency(totalCurrentCycleDues, currency)})
                </h3>
                <button onClick={openAddReceivable} className="text-xs font-semibold text-sky-600 hover:underline">
                  + Add
                </button>
              </div>
              {currentCycleDues.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  No pending dues scheduled in {cycle.label}.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {currentCycleDues.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-sky-950/10 bg-sky-50/40 p-3 dark:border-slate-800 dark:bg-atlas-secondary"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-bold">{r.person_name}</p>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              r.direction === 'pay' ? 'bg-rose-500/15 text-rose-600' : 'bg-sky-500/15 text-sky-700'
                            }`}
                          >
                            {r.direction === 'pay' ? 'Dene Hain' : 'Lene Hain'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Due: {r.due_date} {r.note && `• ${r.note}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className={`text-sm font-bold ${r.direction === 'pay' ? 'text-rose-500' : 'text-sky-600'}`}>
                          {formatCurrency(Number(r.amount), currency)}
                        </span>
                        <button
                          onClick={() => openEditReceivable(r)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-sky-500/15 hover:text-sky-600"
                          title="Edit Due"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => markReceivableReceived(r)}
                          className="rounded-lg bg-sky-500/15 p-1.5 text-sky-600 hover:bg-sky-500 hover:text-white"
                          title="Mark Settled"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                        </button>
                        <button onClick={() => setDeleteRecTarget(r)} className="rounded-lg p-1.5 text-slate-400 hover:text-rose-500" title="Delete Due">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="atlas-card border-amber-500/25 bg-amber-50/30 p-5 dark:border-amber-500/20 dark:bg-atlas-card/60">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-800/90 dark:text-amber-300/90">
                  <Clock className="h-4 w-4" /> Past Months Pending Dues
                </h3>
                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                  Total: {formatCurrency(totalPastOverdue, currency)}
                </span>
              </div>
              {pastOverdueDues.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">No overdue dues from previous months.</p>
              ) : (
                <div className="space-y-2">
                  {pastOverdueDues.map((r) => {
                    const dueMonthLabel = new Date(`${r.due_date}T00:00:00`).toLocaleDateString(undefined, {
                      month: 'long',
                      year: 'numeric',
                    });
                    return (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/20 bg-white/75 p-3 opacity-90 dark:bg-atlas-secondary/70"
                      >
                        <div>
                          <p className="text-sm font-semibold">{r.person_name}</p>
                          <p className="text-[11px] text-amber-700/80 dark:text-amber-400/80">
                            From {dueMonthLabel} ({r.due_date}) • {r.direction === 'pay' ? 'Dene Hain' : 'Lene Hain'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-bold text-amber-700 dark:text-amber-300">
                            {formatCurrency(Number(r.amount), currency)}
                          </span>
                          <button
                            onClick={() => openEditReceivable(r)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-sky-500/15 hover:text-sky-600"
                            title="Edit Due"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => markReceivableReceived(r)}
                            className="rounded-lg bg-sky-500/15 p-1.5 text-sky-600 hover:bg-sky-500 hover:text-white"
                            title="Mark Settled"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                          </button>
                          <button onClick={() => setDeleteRecTarget(r)} className="rounded-lg p-1.5 text-slate-400 hover:text-rose-500" title="Delete Due">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Charts */}
          {transactions.length > 0 && (
            <div className="grid gap-4 lg:grid-cols-3">
              <div className="atlas-card p-5 lg:col-span-2">
                <h3 className="mb-4 text-sm font-semibold">Money In vs Money Out (Last 6 Months)</h3>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthlyComparison}>
                      <XAxis dataKey="month" stroke="#94A3B8" fontSize={12} />
                      <YAxis stroke="#94A3B8" fontSize={12} />
                      <Tooltip contentStyle={{ backgroundColor: '#11281E', borderColor: '#1B3B2D', borderRadius: '12px', color: '#fff' }} />
                      <Bar dataKey="income" fill="#2596FF" radius={[6, 6, 0, 0]} name="Money In" />
                      <Bar dataKey="expense" fill="#F43F5E" radius={[6, 6, 0, 0]} name="Money Out" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="atlas-card p-5">
                <h3 className="mb-4 text-sm font-semibold">Money Out Breakdown (This Cycle)</h3>
                {expenseBreakdown.length === 0 ? (
                  <p className="py-16 text-center text-xs text-slate-500">No outflows in this cycle.</p>
                ) : (
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={expenseBreakdown} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label>
                          {expenseBreakdown.map((_entry, idx) => (
                            <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={{ backgroundColor: '#11281E', borderColor: '#1B3B2D', borderRadius: '12px', color: '#fff' }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Strictly Selected Cycle Transactions Table with In / Out Filter */}
          <div className="atlas-card overflow-x-auto p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold">This Cycle Cashflow ({cycle.label})</h3>
              <div className="flex gap-1.5">
                {(['all', 'income', 'expense'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setTxFilter(f)}
                    className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                      txFilter === f
                        ? 'bg-sky-600 text-white'
                        : 'border border-sky-950/15 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {f === 'all' ? 'All' : f === 'income' ? 'Money In' : 'Money Out'}
                  </button>
                ))}
              </div>
            </div>

            {filteredCycleTransactions.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No entries recorded between {cycle.label}.
              </p>
            ) : (
              <table className="w-full min-w-[540px] text-left text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="pb-2">Date</th>
                    <th className="pb-2">Flow</th>
                    <th className="pb-2">Source / Category</th>
                    <th className="pb-2">Details</th>
                    <th className="pb-2 text-right">Amount</th>
                    <th className="pb-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
                  {filteredCycleTransactions.map((t) => (
                    <tr key={t.id}>
                      <td className="py-3 text-xs text-slate-500">{t.transaction_date}</td>
                      <td className="py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            t.type === 'income'
                              ? 'bg-sky-500/15 text-sky-700 dark:text-sky-400'
                              : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {t.type === 'income' ? 'In' : 'Out'}
                        </span>
                      </td>
                      <td className="py-3 font-medium">{t.category}</td>
                      <td className="py-3 text-xs text-slate-500">{t.description || '—'}</td>
                      <td className={`py-3 text-right font-bold ${t.type === 'income' ? 'text-sky-600 dark:text-sky-400' : 'text-rose-500'}`}>
                        {t.type === 'income' ? '+' : '-'}
                        {formatCurrency(Number(t.amount), currency)}
                      </td>
                      <td className="py-3 text-right">
                        <button onClick={() => setDeleteTarget(t)} className="text-slate-400 hover:text-rose-500">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {/* ===================== TAB 2: SEPARATE SAVINGS VAULT ===================== */}
      {activeTab === 'savings' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-sky-500/30 bg-gradient-to-br from-[#0284C7] via-[#0B8F4B] to-[#34B84A] p-6 text-white shadow-glow">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#D9F99D]">
                  Expected Overall Savings Till {savingsTargetMonth}
                </p>
                <h2 className="mt-1 text-3xl font-extrabold">
                  {formatCurrency(totalExpectedSavingsTillTarget, currency)}
                </h2>
                <p className="mt-1 text-xs text-sky-50/90">
                  Your Manual Savings Vault ({formatCurrency(totalManualSavings, currency)}) + Pending Dues till{' '}
                  <strong>{savingsTargetMonth}</strong> ({formatCurrency(expectedDuesTillTarget, currency)})
                </p>
              </div>
              <div className="rounded-xl bg-white/15 p-3 backdrop-blur-sm">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#D9F99D]">
                  Check Expected Savings Till
                </label>
                <input
                  type="month"
                  value={savingsTargetMonth}
                  onChange={(e) => setSavingsTargetMonth(e.target.value)}
                  className="mt-1 rounded-lg border border-white/25 bg-white/95 px-3 py-1.5 text-xs font-semibold text-[#0B192C] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {savingsEntries.length === 0 ? (
            <EmptyState
              icon={PiggyBank}
              title="No savings added yet"
              description="Add the exact amounts you put into savings each month — completely separate from monthly Finance income."
              actionLabel="+ Add to Savings"
              onAction={() => setSavingsModal(true)}
            />
          ) : (
            <div className="atlas-card divide-y divide-sky-950/10 p-5 dark:divide-slate-800">
              <h3 className="pb-3 text-sm font-bold">
                My Savings Entries (Total: {formatCurrency(totalManualSavings, currency)})
              </h3>
              {savingsEntries.map((s) => (
                <div key={s.id} className="flex items-center justify-between py-3">
                  <div>
                    <p className="text-sm font-semibold">{s.note || 'Savings Deposit'}</p>
                    <p className="text-xs text-slate-500">{s.saved_date}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-bold text-sky-600 dark:text-sky-400">
                      +{formatCurrency(Number(s.amount), currency)}
                    </span>
                    <button onClick={() => setDeleteSavTarget(s)} className="text-slate-400 hover:text-rose-500">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add Money In / Out Modal */}
      <Modal open={txModal} onClose={() => setTxModal(false)} title="Record Money In / Money Out">
        <form onSubmit={handleSaveTx} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setType('income')}
              className={`rounded-xl py-2.5 text-sm font-semibold ${type === 'income' ? 'bg-sky-600 text-white' : 'atlas-btn-secondary'}`}
            >
              Money In (Aaye)
            </button>
            <button
              type="button"
              onClick={() => setType('expense')}
              className={`rounded-xl py-2.5 text-sm font-semibold ${type === 'expense' ? 'bg-rose-500 text-white' : 'atlas-btn-secondary'}`}
            >
              Money Out (Gaye)
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Amount ({currency})</label>
              <input type="number" required min={1} value={amount} onChange={(e) => setAmount(e.target.value)} className="atlas-input" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Date</label>
              <input type="date" required value={txDate} onChange={(e) => setTxDate(e.target.value)} className="atlas-input" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">{type === 'income' ? 'Source (Kahan se aaye)' : 'Category (Kahan gaye)'}</label>
              <input
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="atlas-input"
                placeholder={type === 'income' ? 'Salary, Client, Freelance...' : 'Food, Rent, Transferred to Savings...'}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Method</label>
              <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="atlas-input">
                <option>Bank Transfer</option>
                <option>NayaPay</option>
                <option>Cash</option>
                <option>Card</option>
                <option>JazzCash / EasyPaisa</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Details</label>
            <input value={description} onChange={(e) => setDescription(e.target.value)} className="atlas-input" />
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setTxModal(false)} className="atlas-btn-secondary">Cancel</button>
            <button type="submit" className="atlas-btn-primary">Save</button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit Receivable / Payable Modal */}
      <Modal
        open={recModal}
        onClose={() => {
          setRecModal(false);
          setEditingRec(null);
        }}
        title={editingRec ? 'Edit Due / Loan (Lene ya Dene Hain)' : 'Add Due / Loan (Lene ya Dene Hain)'}
        subtitle="ATLAS will automatically send you a smart notification 1 day before the due date."
      >
        <form onSubmit={handleSaveReceivable} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setRecDirection('receive')}
              className={`rounded-xl py-2.5 text-xs font-semibold ${
                recDirection === 'receive' ? 'bg-sky-600 text-white' : 'atlas-btn-secondary'
              }`}
            >
              Lene Hain (Receive)
            </button>
            <button
              type="button"
              onClick={() => setRecDirection('pay')}
              className={`rounded-xl py-2.5 text-xs font-semibold ${
                recDirection === 'pay' ? 'bg-rose-500 text-white' : 'atlas-btn-secondary'
              }`}
            >
              Dene Hain / Loan (Pay)
            </button>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Person / Client Name</label>
            <input required value={recPerson} onChange={(e) => setRecPerson(e.target.value)} className="atlas-input" placeholder="e.g. Ali / Usman" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Amount ({currency})</label>
              <input type="number" required min={1} value={recAmount} onChange={(e) => setRecAmount(e.target.value)} className="atlas-input" placeholder="20000" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Due Date</label>
              <input type="date" required value={recDueDate} onChange={(e) => setRecDueDate(e.target.value)} className="atlas-input" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Note (optional)</label>
            <input value={recNote} onChange={(e) => setRecNote(e.target.value)} className="atlas-input" placeholder="Project payment / Loan" />
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setRecModal(false);
                setEditingRec(null);
              }}
              className="atlas-btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="atlas-btn-primary">
              {editingRec ? 'Update' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Separate Savings Deposit Modal */}
      <Modal
        open={savingsModal}
        onClose={() => setSavingsModal(false)}
        title="Add to My Savings"
        subtitle="Saved in your dedicated Savings Vault — completely separate from Finance income."
      >
        <form onSubmit={handleAddSavingsDeposit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Amount Saved ({currency})</label>
              <input type="number" required min={1} value={saveAmt} onChange={(e) => setSaveAmt(e.target.value)} className="atlas-input" placeholder="10000" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Date</label>
              <input type="date" required value={saveDate} onChange={(e) => setSaveDate(e.target.value)} className="atlas-input" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Note</label>
            <input value={saveNote} onChange={(e) => setSaveNote(e.target.value)} className="atlas-input" placeholder="e.g. January Savings" />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={alsoRecordOut}
              onChange={(e) => setAlsoRecordOut(e.target.checked)}
              className="h-4 w-4 accent-sky-600"
            />
            Also show as &quot;Money Out → Transferred to Savings&quot; in Monthly Finance
          </label>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setSavingsModal(false)} className="atlas-btn-secondary">Cancel</button>
            <button type="submit" className="atlas-btn-primary">Add to Savings</button>
          </div>
        </form>
      </Modal>

      {/* Budget Modal */}
      <Modal open={budgetModal} onClose={() => setBudgetModal(false)} title={`Monthly Budget (${monthKey})`}>
        <form onSubmit={handleSaveBudget} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Monthly Outflow Budget ({currency})</label>
            <input type="number" min={0} value={limitAmount} onChange={(e) => setLimitAmount(Number(e.target.value))} className="atlas-input" />
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setBudgetModal(false)} className="atlas-btn-secondary">Cancel</button>
            <button type="submit" className="atlas-btn-primary">Save Budget</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} onConfirm={confirmDelete} title="Delete Entry" message="Delete this cashflow entry?" />
      <ConfirmDialog open={Boolean(deleteRecTarget)} onClose={() => setDeleteRecTarget(null)} onConfirm={confirmDeleteReceivable} title="Delete Due" message={`Delete pending due for "${deleteRecTarget?.person_name}"?`} />
      <ConfirmDialog open={Boolean(deleteSavTarget)} onClose={() => setDeleteSavTarget(null)} onConfirm={confirmDeleteSaving} title="Delete Savings Entry" message="Remove this entry from your Savings Vault?" />
    </div>
  );
};

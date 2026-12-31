import React, { useEffect, useMemo, useState } from 'react';
import { PiggyBank, Plus, Trash2, Calendar, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useBalancePrivacy } from '@/hooks/useBalancePrivacy';
import { supabase } from '@/lib/supabase';
import { mutateWithOfflineSync, readCache, writeCache } from '@/lib/offlineSync';
import { formatCurrency, getTodayISO } from '@/lib/utils';
import type { Receivable, SavingsEntry, Transaction } from '@/types/database';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';

function toISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const SavingsPage: React.FC = () => {
  const { user, preferences } = useAuth();
  const { success, error: showError } = useToast();
  const { hideBalance, toggleHideBalance, mask } = useBalancePrivacy();

  const savCacheKey = `savings-${user?.id || 'anon'}`;
  const recCacheKey = `receivables-${user?.id || 'anon'}`;
  const txCacheKey = `tx-${user?.id || 'anon'}`;
  const currency = preferences?.currency || 'PKR';

  const [savingsEntries, setSavingsEntries] = useState<SavingsEntry[]>(() => readCache<SavingsEntry[]>(savCacheKey, []));
  const [receivables, setReceivables] = useState<Receivable[]>(() => readCache<Receivable[]>(recCacheKey, []));
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SavingsEntry | null>(null);

  const [savingsTargetMonth, setSavingsTargetMonth] = useState<string>(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 5);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });

  // Add Savings form
  const [amount, setAmount] = useState('');
  const [savedDate, setSavedDate] = useState(getTodayISO());
  const [note, setNote] = useState('');
  const [alsoRecordOut, setAlsoRecordOut] = useState(true);

  useEffect(() => {
    if (!user?.id) return;
    Promise.all([
      supabase.from('savings_entries').select('*').eq('user_id', user.id).order('saved_date', { ascending: false }),
      supabase.from('receivables').select('*').eq('user_id', user.id).eq('status', 'pending'),
    ]).then(([sRes, rRes]) => {
      if (!sRes.error && sRes.data) {
        setSavingsEntries(sRes.data as SavingsEntry[]);
        writeCache(savCacheKey, sRes.data);
      }
      if (!rRes.error && rRes.data) {
        setReceivables(rRes.data as Receivable[]);
        writeCache(recCacheKey, rRes.data);
      }
    });
  }, [user?.id, savCacheKey, recCacheKey]);

  const handleAddSavings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const numeric = Number(amount);
    if (!numeric || numeric <= 0) {
      showError('Please enter a valid savings amount.');
      return;
    }

    const savId = crypto.randomUUID();
    const nowISO = new Date().toISOString();
    const entry: SavingsEntry = {
      id: savId,
      user_id: user.id,
      saved_date: savedDate,
      amount: numeric,
      note: note.trim() || 'Personal Savings',
      created_at: nowISO,
    };

    const nextSav = [entry, ...savingsEntries];
    setSavingsEntries(nextSav);
    writeCache(savCacheKey, nextSav);
    setAmount('');
    setNote('');
    setModalOpen(false);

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

    if (alsoRecordOut) {
      const txId = crypto.randomUUID();
      const outTx: Transaction = {
        id: txId,
        user_id: user.id,
        type: 'expense',
        amount: numeric,
        category: 'Transferred to Savings',
        transaction_date: savedDate,
        payment_method: 'Savings Vault',
        description: entry.note,
        created_at: nowISO,
      };
      writeCache(txCacheKey, [outTx, ...readCache<Transaction[]>(txCacheKey, [])]);
      await mutateWithOfflineSync({
        table: 'transactions',
        action: 'insert',
        payload: {
          id: txId,
          user_id: user.id,
          type: 'expense',
          amount: numeric,
          category: 'Transferred to Savings',
          transaction_date: savedDate,
          payment_method: 'Savings Vault',
          description: entry.note,
        },
      });
    }

    success(`Added ${formatCurrency(numeric, currency)} to My Savings!`);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const next = savingsEntries.filter((s) => s.id !== deleteTarget.id);
    setSavingsEntries(next);
    writeCache(savCacheKey, next);
    await mutateWithOfflineSync({ table: 'savings_entries', action: 'delete', match: { id: deleteTarget.id } });
    success('Savings entry deleted.');
    setDeleteTarget(null);
  };

  const totalActualSavings = useMemo(
    () => savingsEntries.reduce((s, e) => s + Number(e.amount), 0),
    [savingsEntries]
  );

  const targetEndISO = useMemo(() => {
    const [y, m] = savingsTargetMonth.split('-').map(Number);
    if (!y || !m) return '2099-12-31';
    return toISO(new Date(y, m, 0));
  }, [savingsTargetMonth]);

  const pendingDuesTillTarget = useMemo(
    () =>
      receivables
        .filter((r) => r.status === 'pending' && r.due_date <= targetEndISO)
        .reduce((s, r) => s + (r.direction === 'pay' ? -Number(r.amount) : Number(r.amount)), 0),
    [receivables, targetEndISO]
  );

  const expectedTotalTillTarget = totalActualSavings + pendingDuesTillTarget;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">My Savings</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-atlas-muted">
            Dedicated personal savings vault — completely separate from monthly Finance income &amp; expenses.
          </p>
        </div>
        <button onClick={() => setModalOpen(true)} className="atlas-btn-primary">
          <Plus className="h-4 w-4" /> Add to Savings
        </button>
      </div>

      {/* Main Expected Savings Forecast Banner */}
      <div className="rounded-2xl border border-sky-500/30 bg-gradient-to-br from-[#033A6B] via-[#0274BD] to-[#2596FF] p-6 text-white shadow-glow">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-sky-200">
                Expected Total Savings Till {savingsTargetMonth}
              </p>
              <button
                type="button"
                onClick={toggleHideBalance}
                className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm transition hover:bg-white/25"
                title={hideBalance ? 'Show Balance' : 'Hide Balance'}
              >
                {hideBalance ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                {hideBalance ? 'Show' : 'Hide'}
              </button>
            </div>
            <h2 className="mt-1 text-4xl font-extrabold">{mask(formatCurrency(expectedTotalTillTarget, currency))}</h2>
            <p className="mt-2 text-xs text-sky-100/90">
              Your Saved Balance: <strong>{mask(formatCurrency(totalActualSavings, currency))}</strong> • Pending Dues till{' '}
              <strong>{savingsTargetMonth}</strong>: <strong>{mask(formatCurrency(pendingDuesTillTarget, currency))}</strong>
            </p>
          </div>
          <div className="rounded-xl bg-white/15 p-3.5 backdrop-blur-sm">
            <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-200">
              <Calendar className="h-3.5 w-3.5" /> Check Savings Till Month
            </label>
            <input
              type="month"
              value={savingsTargetMonth}
              onChange={(e) => setSavingsTargetMonth(e.target.value)}
              className="mt-1.5 rounded-lg border border-white/25 bg-white/95 px-3 py-1.5 text-xs font-semibold text-[#0B192C] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="atlas-card p-5">
          <p className="text-xs font-semibold text-slate-500">Actual Saved So Far (Your Vault)</p>
          <p className="mt-1 text-2xl font-bold text-sky-600 dark:text-sky-400">
            {mask(formatCurrency(totalActualSavings, currency))}
          </p>
        </div>
        <div className="atlas-card p-5">
          <p className="text-xs font-semibold text-slate-500">Total Deposits Recorded</p>
          <p className="mt-1 text-2xl font-bold">{savingsEntries.length}</p>
        </div>
      </div>

      {/* Savings Entries List */}
      {savingsEntries.length === 0 ? (
        <EmptyState
          icon={PiggyBank}
          title="No savings added yet"
          description="Add the exact amount you save each month (e.g. 10,000 in January, 10,000 in February)."
          actionLabel="+ Add to Savings"
          onAction={() => setModalOpen(true)}
        />
      ) : (
        <div className="atlas-card divide-y divide-sky-950/10 p-5 dark:divide-slate-800">
          <h3 className="pb-3 text-sm font-bold">Savings History</h3>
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
                <button onClick={() => setDeleteTarget(s)} className="text-slate-400 hover:text-rose-500">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Savings Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add to My Savings"
        subtitle="Adds directly to your separate Savings Vault."
      >
        <form onSubmit={handleAddSavings} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Amount Saved ({currency})</label>
              <input type="number" required min={1} value={amount} onChange={(e) => setAmount(e.target.value)} className="atlas-input" placeholder="10000" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Date</label>
              <input type="date" required value={savedDate} onChange={(e) => setSavedDate(e.target.value)} className="atlas-input" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Note</label>
            <input value={note} onChange={(e) => setNote(e.target.value)} className="atlas-input" placeholder="e.g. January Savings" />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={alsoRecordOut}
              onChange={(e) => setAlsoRecordOut(e.target.checked)}
              className="h-4 w-4 accent-sky-600"
            />
            Also record as &quot;Money Out → Transferred to Savings&quot; in Monthly Finance
          </label>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setModalOpen(false)} className="atlas-btn-secondary">Cancel</button>
            <button type="submit" className="atlas-btn-primary">Save</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Delete Savings Entry"
        message="Remove this entry from My Savings?"
      />
    </div>
  );
};

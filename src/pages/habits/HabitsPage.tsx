import React, { useEffect, useState } from 'react';
import { Flame, Plus, CheckCircle2, Circle, Trash2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { getTodayISO } from '@/lib/utils';
import type { Habit, HabitLog } from '@/types/database';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';

export const HabitsPage: React.FC = () => {
  const { user } = useAuth();
  const { success, error: showError } = useToast();

  const [habits, setHabits] = useState<Habit[]>([]);
  const [logs, setLogs] = useState<HabitLog[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Habit | null>(null);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('Personal');
  const [reminderTime, setReminderTime] = useState('');

  const today = getTodayISO();

  const last7Dates = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return d.toISOString().slice(0, 10);
  });

  const loadHabits = async () => {
    if (!user?.id) return;
    const thirtyAgo = new Date();
    thirtyAgo.setDate(thirtyAgo.getDate() - 30);
    const [hRes, lRes] = await Promise.all([
      supabase.from('habits').select('*').eq('user_id', user.id).eq('is_active', true).order('created_at', { ascending: true }),
      supabase.from('habit_logs').select('*').eq('user_id', user.id).gte('log_date', thirtyAgo.toISOString().slice(0, 10)),
    ]);
    if (hRes.data) setHabits(hRes.data as Habit[]);
    if (lRes.data) setLogs(lRes.data as HabitLog[]);
  };

  useEffect(() => {
    loadHabits();
  }, [user?.id]);

  const isDone = (habitId: string, dateISO: string) =>
    logs.some((l) => l.habit_id === habitId && l.log_date === dateISO && l.completed);

  const getStreak = (habitId: string) => {
    let streak = 0;
    const d = new Date();
    for (let i = 0; i < 30; i++) {
      const iso = d.toISOString().slice(0, 10);
      if (isDone(habitId, iso)) {
        streak++;
        d.setDate(d.getDate() - 1);
      } else {
        break;
      }
    }
    return streak;
  };

  const toggleHabitToday = async (habit: Habit, dateISO = today) => {
    if (!user) return;
    const already = isDone(habit.id, dateISO);
    if (already) {
      await supabase.from('habit_logs').delete().eq('user_id', user.id).eq('habit_id', habit.id).eq('log_date', dateISO);
      setLogs((prev) => prev.filter((l) => !(l.habit_id === habit.id && l.log_date === dateISO)));
    } else {
      const { data, error } = await supabase
        .from('habit_logs')
        .upsert({ user_id: user.id, habit_id: habit.id, log_date: dateISO, completed: true, count: 1 }, { onConflict: 'user_id,habit_id,log_date' })
        .select()
        .single();
      if (!error && data) setLogs((prev) => [...prev, data as HabitLog]);
    }
  };

  const createHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const { error } = await supabase.from('habits').insert({
      user_id: user.id,
      name: name.trim(),
      category,
      reminder_time: reminderTime || null,
    });
    if (error) showError(error.message);
    else {
      success('Habit created!');
      setName('');
      setReminderTime('');
      setModalOpen(false);
      loadHabits();
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    await supabase.from('habits').delete().eq('id', deleteTarget.id);
    setHabits((prev) => prev.filter((h) => h.id !== deleteTarget.id));
    success('Habit deleted.');
    setDeleteTarget(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Habits &amp; Personal Growth</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-atlas-muted">
            Build consistency with daily check-ins and streak tracking.
          </p>
        </div>
        <button onClick={() => setModalOpen(true)} className="atlas-btn-primary">
          <Plus className="h-4 w-4" /> New Habit
        </button>
      </div>

      {habits.length === 0 ? (
        <EmptyState
          icon={Flame}
          title="No habits tracked yet"
          description="Add habits like Wake up early, Exercise, Read Quran, Drink water, or Study."
          actionLabel="Add Habit"
          onAction={() => setModalOpen(true)}
        />
      ) : (
        <div className="space-y-3">
          {habits.map((h) => {
            const doneToday = isDone(h.id, today);
            const streak = getStreak(h.id);
            return (
              <div key={h.id} className="atlas-card flex flex-wrap items-center justify-between gap-4 p-4">
                <div className="flex items-center gap-3">
                  <button onClick={() => toggleHabitToday(h)}>
                    {doneToday ? (
                      <CheckCircle2 className="h-6 w-6 text-emerald-500" />
                    ) : (
                      <Circle className="h-6 w-6 text-slate-400 hover:text-emerald-500" />
                    )}
                  </button>
                  <div>
                    <p className="text-sm font-bold">{h.name}</p>
                    <p className="text-xs text-slate-500">
                      {h.category} • <span className="font-semibold text-atlas-gold">{streak} day streak</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex gap-1.5">
                    {last7Dates.map((d) => {
                      const checked = isDone(h.id, d);
                      return (
                        <button
                          key={d}
                          onClick={() => toggleHabitToday(h, d)}
                          title={d}
                          className={`h-7 w-7 rounded-lg text-[10px] font-bold transition ${
                            checked
                              ? 'bg-emerald-500 text-white'
                              : 'border border-slate-200 text-slate-400 dark:border-slate-700'
                          }`}
                        >
                          {d.slice(8)}
                        </button>
                      );
                    })}
                  </div>
                  <button onClick={() => setDeleteTarget(h)} className="ml-2 text-slate-400 hover:text-rose-500">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Habit">
        <form onSubmit={createHabit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Habit Name</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} className="atlas-input" placeholder="e.g. Read 10 pages, Exercise 30 min" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Category</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="atlas-input">
                <option>Personal</option>
                <option>Islamic</option>
                <option>Health</option>
                <option>Study</option>
                <option>Business</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Reminder Time (optional)</label>
              <input type="time" value={reminderTime} onChange={(e) => setReminderTime(e.target.value)} className="atlas-input" />
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setModalOpen(false)} className="atlas-btn-secondary">Cancel</button>
            <button type="submit" className="atlas-btn-primary">Create Habit</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Delete Habit"
        message={`Delete habit "${deleteTarget?.name}" and its streak history?`}
      />
    </div>
  );
};

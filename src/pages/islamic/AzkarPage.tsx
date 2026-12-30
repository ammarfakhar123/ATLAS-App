import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Plus, CheckCircle2, Trash2, Repeat, Info, Flame } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { getTodayISO } from '@/lib/utils';
import { computeCurrentStreak } from '@/lib/streaks';
import type { AzkarItem, AzkarProgress } from '@/types/database';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

export const AzkarPage: React.FC = () => {
  const { user } = useAuth();
  const { success, error: showError } = useToast();

  const [azkarList, setAzkarList] = useState<AzkarItem[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, AzkarProgress>>({});
  const [progressHistory, setProgressHistory] = useState<AzkarProgress[]>([]);
  const [filter, setFilter] = useState<'all' | 'istighfar' | 'tasbih' | 'other' | 'custom'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AzkarItem | null>(null);

  // Form state for custom Azkar
  const [title, setTitle] = useState('');
  const [arabic, setArabic] = useState('');
  const [translit, setTranslit] = useState('');
  const [urdu, setUrdu] = useState('');
  const [english, setEnglish] = useState('');
  const [targetCount, setTargetCount] = useState(33);
  const [referenceNote, setReferenceNote] = useState('Personal daily remembrance routine.');

  const today = getTodayISO();

  const loadData = async () => {
    if (!user?.id) return;
    const thirtyAgo = new Date();
    thirtyAgo.setDate(thirtyAgo.getDate() - 30);
    const fromISO = thirtyAgo.toISOString().slice(0, 10);

    const [azRes, progRes] = await Promise.all([
      supabase.from('azkar').select('*').eq('user_id', user.id).order('sort_order', { ascending: true }),
      supabase.from('azkar_progress').select('*').eq('user_id', user.id).gte('log_date', fromISO),
    ]);
    if (azRes.data) setAzkarList(azRes.data as AzkarItem[]);
    if (progRes.data) {
      const rows = progRes.data as AzkarProgress[];
      setProgressHistory(rows);
      const map: Record<string, AzkarProgress> = {};
      rows
        .filter((p) => p.log_date === today)
        .forEach((p) => {
          map[p.azkar_id] = p;
        });
      setProgressMap(map);
    }
  };

  useEffect(() => {
    loadData();
  }, [user?.id, today]);

  const incrementAzkar = async (item: AzkarItem) => {
    if (!user) return;
    const current = progressMap[item.id]?.current_count ?? 0;
    const nextCount = current + 1;
    const completed = nextCount >= item.target_count;
    if (navigator.vibrate) navigator.vibrate(15);

    const { data, error } = await supabase
      .from('azkar_progress')
      .upsert(
        {
          user_id: user.id,
          azkar_id: item.id,
          log_date: today,
          current_count: nextCount,
          target_count: item.target_count,
          completed,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,azkar_id,log_date' }
      )
      .select()
      .single();

    if (error) {
      showError(error.message);
      return;
    }
    const updatedRow = data as AzkarProgress;
    setProgressMap((prev) => ({ ...prev, [item.id]: updatedRow }));
    setProgressHistory((prev) => {
      const idx = prev.findIndex((p) => p.azkar_id === item.id && p.log_date === today);
      if (idx >= 0) return prev.map((p, i) => (i === idx ? updatedRow : p));
      return [...prev, updatedRow];
    });
    if (completed && current < item.target_count) {
      success(`${item.title} completed (${item.target_count}/${item.target_count})!`);
    }
  };

  const resetAzkar = async (item: AzkarItem) => {
    if (!user) return;
    const { data, error } = await supabase
      .from('azkar_progress')
      .upsert(
        {
          user_id: user.id,
          azkar_id: item.id,
          log_date: today,
          current_count: 0,
          target_count: item.target_count,
          completed: false,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,azkar_id,log_date' }
      )
      .select()
      .single();
    if (!error && data) {
      setProgressMap((prev) => ({ ...prev, [item.id]: data as AzkarProgress }));
    }
  };

  const createCustomAzkar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const { error } = await supabase.from('azkar').insert({
      user_id: user.id,
      title: title.trim(),
      arabic_text: arabic.trim(),
      transliteration: translit.trim(),
      urdu_translation: urdu.trim(),
      english_translation: english.trim(),
      reference_note: referenceNote.trim(),
      is_sunnah: false,
      target_count: Math.max(1, targetCount),
      category: 'custom',
      is_custom: true,
      sort_order: azkarList.length + 1,
    });
    if (error) {
      showError(error.message);
      return;
    }
    success('Custom Azkar added!');
    setTitle('');
    setArabic('');
    setTranslit('');
    setUrdu('');
    setEnglish('');
    setTargetCount(33);
    setModalOpen(false);
    loadData();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const { error } = await supabase.from('azkar').delete().eq('id', deleteTarget.id);
    if (error) {
      showError(error.message);
    } else {
      success('Azkar removed.');
      setAzkarList((prev) => prev.filter((a) => a.id !== deleteTarget.id));
    }
    setDeleteTarget(null);
  };

  const filtered = filter === 'all' ? azkarList : azkarList.filter((a) => a.category === filter);
  const completedCount = azkarList.filter((a) => progressMap[a.id]?.completed).length;
  const pct = azkarList.length > 0 ? Math.round((completedCount / azkarList.length) * 100) : 0;

  const azkarStreaks = useMemo(() => {
    const perItem: Record<string, number> = {};
    const anyDates = new Set<string>();
    const datesByAzkar: Record<string, Set<string>> = {};

    progressHistory.forEach((p) => {
      if (p.completed) {
        anyDates.add(p.log_date);
        if (!datesByAzkar[p.azkar_id]) datesByAzkar[p.azkar_id] = new Set<string>();
        datesByAzkar[p.azkar_id].add(p.log_date);
      }
    });

    azkarList.forEach((a) => {
      perItem[a.id] = computeCurrentStreak(datesByAzkar[a.id] || new Set());
    });

    return {
      overall: computeCurrentStreak(anyDates),
      perItem,
    };
  }, [progressHistory, azkarList]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-500">
            <BookOpen className="h-3.5 w-3.5" /> Islamic Life • Daily Azkar
          </span>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Daily Azkar &amp; Remembrance</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500 dark:text-atlas-muted">
            <span>
              {completedCount} of {azkarList.length} completed today ({pct}%)
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-600 dark:text-amber-400">
              <Flame className="h-3.5 w-3.5" /> {azkarStreaks.overall}d Azkar Streak
            </span>
          </div>
        </div>
        <div className="flex gap-2">
          <Link to="/islamic/tasbih" className="atlas-btn-emerald">
            <Repeat className="h-4 w-4" /> Tasbih Counter
          </Link>
          <button onClick={() => setModalOpen(true)} className="atlas-btn-primary">
            <Plus className="h-4 w-4" /> Custom Azkar
          </button>
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap gap-2">
        {(['all', 'istighfar', 'tasbih', 'other', 'custom'] as const).map((cat) => (
          <button
            key={cat}
            onClick={() => setFilter(cat)}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
              filter === cat
                ? 'bg-sky-500 text-white'
                : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-atlas-card dark:text-slate-300'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Azkar Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {filtered.map((item) => {
          const prog = progressMap[item.id];
          const count = prog?.current_count ?? 0;
          const completed = prog?.completed ?? false;
          const progressPct = Math.min(100, Math.round((count / item.target_count) * 100));

          return (
            <div
              key={item.id}
              className={`atlas-card flex flex-col justify-between p-6 ${
                completed ? 'border-sky-500/50 bg-sky-500/5' : ''
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold">{item.title}</h3>
                    <span
                      className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                        item.is_sunnah
                          ? 'bg-sky-500/15 text-sky-500'
                          : 'bg-atlas-gold/15 text-atlas-gold'
                      }`}
                    >
                      {item.is_sunnah ? 'Established Sunnah' : 'Personal Daily Routine'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span
                      title="Consecutive day streak"
                      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        (azkarStreaks.perItem[item.id] ?? 0) > 0
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                          : 'bg-slate-100 text-slate-400 dark:bg-atlas-secondary'
                      }`}
                    >
                      <Flame className="h-3 w-3" /> {azkarStreaks.perItem[item.id] ?? 0}d
                    </span>
                    {completed && <CheckCircle2 className="h-5 w-5 text-sky-500" />}
                    {item.is_custom && (
                      <button
                        onClick={() => setDeleteTarget(item)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                        aria-label="Delete custom azkar"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                <p dir="rtl" className="font-arabic my-4 text-right text-3xl text-slate-900 dark:text-white">
                  {item.arabic_text}
                </p>

                {item.transliteration && (
                  <p className="text-sm font-medium italic text-atlas-gold">{item.transliteration}</p>
                )}
                {item.urdu_translation && (
                  <p dir="rtl" className="font-urdu mt-2 text-right text-base text-slate-600 dark:text-slate-300">
                    {item.urdu_translation}
                  </p>
                )}
                {item.english_translation && (
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{item.english_translation}</p>
                )}
                {item.reference_note && (
                  <p className="mt-3 flex items-start gap-1.5 text-[11px] text-slate-500 dark:text-atlas-muted">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-500" />
                    <span>{item.reference_note}</span>
                  </p>
                )}
              </div>

              <div className="mt-5 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>
                    Progress: {count} / {item.target_count}
                  </span>
                  <span>{progressPct}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-sky-500 transition-all"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="flex gap-2 pt-1">
                  <button onClick={() => incrementAzkar(item)} className="atlas-btn-emerald flex-1">
                    Count +1 ({count}/{item.target_count})
                  </button>
                  <button onClick={() => resetAzkar(item)} className="atlas-btn-secondary px-3 text-xs">
                    Reset
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Custom Azkar Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add Custom Azkar"
        subtitle="Create a personal daily remembrance with a custom repetition target."
      >
        <form onSubmit={createCustomAzkar} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">Title</label>
              <input required value={title} onChange={(e) => setTitle(e.target.value)} className="atlas-input" placeholder="e.g. Hawqalah" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Target Count</label>
              <input
                type="number"
                min={1}
                required
                value={targetCount}
                onChange={(e) => setTargetCount(Number(e.target.value))}
                className="atlas-input"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Arabic Text</label>
            <input
              dir="rtl"
              required
              value={arabic}
              onChange={(e) => setArabic(e.target.value)}
              className="atlas-input font-arabic text-xl"
              placeholder="لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Transliteration</label>
            <input value={translit} onChange={(e) => setTranslit(e.target.value)} className="atlas-input" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Urdu Translation</label>
            <input dir="rtl" value={urdu} onChange={(e) => setUrdu(e.target.value)} className="atlas-input font-urdu" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">English Translation</label>
            <input value={english} onChange={(e) => setEnglish(e.target.value)} className="atlas-input" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Reference / Note</label>
            <input value={referenceNote} onChange={(e) => setReferenceNote(e.target.value)} className="atlas-input" />
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setModalOpen(false)} className="atlas-btn-secondary">
              Cancel
            </button>
            <button type="submit" className="atlas-btn-emerald">
              Save Azkar
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Custom Azkar"
        message={`Are you sure you want to delete "${deleteTarget?.title}"?`}
      />
    </div>
  );
};

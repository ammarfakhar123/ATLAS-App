import React, { useEffect, useRef, useState } from 'react';
import { Repeat, RotateCcw, Volume2, VolumeX, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { getTodayISO } from '@/lib/utils';
import type { AzkarItem, AzkarProgress } from '@/types/database';
import { Modal } from '@/components/ui/Modal';

export const TasbihPage: React.FC = () => {
  const { user } = useAuth();
  const { success, error: showError } = useToast();

  const [azkarList, setAzkarList] = useState<AzkarItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [progressMap, setProgressMap] = useState<Record<string, AzkarProgress>>({});
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newArabic, setNewArabic] = useState('');
  const [newTarget, setNewTarget] = useState(100);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const today = getTodayISO();

  useEffect(() => {
    if (!user?.id) return;
    Promise.all([
      supabase.from('azkar').select('*').eq('user_id', user.id).order('sort_order', { ascending: true }),
      supabase.from('azkar_progress').select('*').eq('user_id', user.id).eq('log_date', today),
    ]).then(([azRes, progRes]) => {
      if (azRes.data) {
        const list = azRes.data as AzkarItem[];
        setAzkarList(list);
        if (list.length > 0 && !selectedId) setSelectedId(list[0].id);
      }
      if (progRes.data) {
        const map: Record<string, AzkarProgress> = {};
        (progRes.data as AzkarProgress[]).forEach((p) => {
          map[p.azkar_id] = p;
        });
        setProgressMap(map);
      }
    });
  }, [user?.id, today]);

  const selected = azkarList.find((a) => a.id === selectedId) || azkarList[0];
  const currentProg = selected ? progressMap[selected.id] : undefined;
  const count = currentProg?.current_count ?? 0;
  const target = selected?.target_count ?? 33;
  const pct = Math.min(100, Math.round((count / target) * 100));

  const playClickTone = () => {
    if (!soundEnabled) return;
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioContext();
      }
      const ctx = audioCtxRef.current;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 660;
      gain.gain.value = 0.05;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.045);
    } catch {
      // Ignore Web Audio errors
    }
  };

  const handleIncrement = async () => {
    if (!user || !selected) return;
    const nextCount = count + 1;
    const completed = nextCount >= target;
    if (navigator.vibrate) navigator.vibrate(completed ? [30, 40, 30] : 18);
    playClickTone();

    // Optimistic update
    setProgressMap((prev) => ({
      ...prev,
      [selected.id]: {
        id: currentProg?.id || 'temp',
        user_id: user.id,
        azkar_id: selected.id,
        log_date: today,
        current_count: nextCount,
        target_count: target,
        completed,
        updated_at: new Date().toISOString(),
      },
    }));

    const { data, error } = await supabase
      .from('azkar_progress')
      .upsert(
        {
          user_id: user.id,
          azkar_id: selected.id,
          log_date: today,
          current_count: nextCount,
          target_count: target,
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
    setProgressMap((prev) => ({ ...prev, [selected.id]: data as AzkarProgress }));
    if (completed && count < target) {
      success(`MashaAllah! Completed ${selected.title} (${target}/${target}).`);
    }
  };

  const handleReset = async () => {
    if (!user || !selected) return;
    const { data, error } = await supabase
      .from('azkar_progress')
      .upsert(
        {
          user_id: user.id,
          azkar_id: selected.id,
          log_date: today,
          current_count: 0,
          target_count: target,
          completed: false,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,azkar_id,log_date' }
      )
      .select()
      .single();
    if (!error && data) {
      setProgressMap((prev) => ({ ...prev, [selected.id]: data as AzkarProgress }));
    }
  };

  const handleCreateCustomTasbih = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newTitle.trim()) return;
    const { data, error } = await supabase
      .from('azkar')
      .insert({
        user_id: user.id,
        title: newTitle.trim(),
        arabic_text: newArabic.trim() || newTitle.trim(),
        transliteration: newTitle.trim(),
        urdu_translation: '',
        english_translation: '',
        reference_note: 'Custom personal Tasbih.',
        is_sunnah: false,
        target_count: Math.max(1, Number(newTarget) || 33),
        category: 'custom',
        is_custom: true,
        sort_order: azkarList.length + 1,
      })
      .select()
      .single();

    if (error) {
      showError(error.message);
      return;
    }
    const created = data as AzkarItem;
    setAzkarList((prev) => [...prev, created]);
    setSelectedId(created.id);
    setNewTitle('');
    setNewArabic('');
    setNewTarget(100);
    setCustomModalOpen(false);
    success(`Custom Tasbih "${created.title}" created!`);
  };

  const handleDeleteCustomTasbih = async (item: AzkarItem) => {
    const { error } = await supabase.from('azkar').delete().eq('id', item.id);
    if (error) {
      showError(error.message);
      return;
    }
    const remaining = azkarList.filter((a) => a.id !== item.id);
    setAzkarList(remaining);
    if (selectedId === item.id) setSelectedId(remaining[0]?.id || '');
    success(`Deleted "${item.title}".`);
  };

  const radius = 112;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (pct / 100) * circumference;

  const totalCompletedToday = azkarList.filter((a) => progressMap[a.id]?.completed).length;
  const dailyPct = azkarList.length > 0 ? Math.round((totalCompletedToday / azkarList.length) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-500">
            <Repeat className="h-3.5 w-3.5" /> Islamic Life • Digital Tasbih
          </span>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Tasbih Counter</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-atlas-muted">
            Daily Azkar completion: {totalCompletedToday}/{azkarList.length} ({dailyPct}%)
          </p>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => setCustomModalOpen(true)}
            className="atlas-btn-primary"
          >
            <Plus className="h-4 w-4" /> New Tasbih
          </button>
          <button
            onClick={() => setSoundEnabled((s) => !s)}
            className="atlas-btn-secondary"
            title="Toggle click sound"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4 text-emerald-500" /> : <VolumeX className="h-4 w-4" />}
            Sound {soundEnabled ? 'On' : 'Off'}
          </button>
        </div>
      </div>

      {/* Selector */}
      <div className="flex gap-2 overflow-x-auto pb-2">
        {azkarList.map((a) => {
          const done = progressMap[a.id]?.completed;
          return (
            <button
              key={a.id}
              onClick={() => setSelectedId(a.id)}
              className={`flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                selected?.id === a.id
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                  : 'border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-atlas-card dark:text-slate-300'
              }`}
            >
              {done && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
              <span>{a.title}</span>
              <span className="opacity-70">
                ({progressMap[a.id]?.current_count ?? 0}/{a.target_count})
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Circular Counter */}
      {selected && (
        <div className="atlas-card mx-auto flex max-w-xl flex-col items-center p-8 text-center">
          <p dir="rtl" className="font-arabic text-4xl text-slate-900 dark:text-white">
            {selected.arabic_text}
          </p>
          <p className="mt-2 text-sm font-medium italic text-atlas-gold">{selected.transliteration}</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-atlas-muted">{selected.english_translation}</p>

          {/* Interactive Ring Button */}
          <div className="relative my-8 flex items-center justify-center">
            <svg className="h-64 w-64 -rotate-90" viewBox="0 0 256 256">
              <circle
                cx="128"
                cy="128"
                r={radius}
                stroke="currentColor"
                strokeWidth="12"
                fill="none"
                className="text-slate-200 dark:text-slate-800"
              />
              <circle
                cx="128"
                cy="128"
                r={radius}
                stroke="#10B981"
                strokeWidth="12"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-all duration-200"
              />
            </svg>
            <button
              onClick={handleIncrement}
              className="absolute flex h-48 w-48 flex-col items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-emerald-700 text-white shadow-glow-emerald transition active:scale-95"
              aria-label="Increment tasbih counter"
            >
              <span className="text-5xl font-extrabold tabular-nums">{count}</span>
              <span className="mt-1 text-xs font-semibold uppercase tracking-widest opacity-85">
                of {target}
              </span>
              <span className="mt-2 rounded-full bg-white/20 px-3 py-0.5 text-[11px] font-semibold">
                Tap +1
              </span>
            </button>
          </div>

          <div className="flex w-full max-w-xs items-center justify-between gap-3">
            <button onClick={handleReset} className="atlas-btn-secondary flex-1">
              <RotateCcw className="h-4 w-4" /> Reset
            </button>
            <button onClick={handleIncrement} className="atlas-btn-emerald flex-1">
              +1 Count
            </button>
          </div>
          {selected.is_custom && (
            <button
              onClick={() => handleDeleteCustomTasbih(selected)}
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-rose-500 hover:underline"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete this custom Tasbih
            </button>
          )}
        </div>
      )}

      <Modal
        open={customModalOpen}
        onClose={() => setCustomModalOpen(false)}
        title="Create Custom Tasbih"
        subtitle="Add your own zikr with any custom count target (33, 100, 500, 1000...)."
      >
        <form onSubmit={handleCreateCustomTasbih} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Tasbih Name / Zikr</label>
            <input
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="atlas-input"
              placeholder="e.g. Ya Hayyu Ya Qayyum / Durood Shareef"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Arabic Text (optional)</label>
            <input
              dir="rtl"
              value={newArabic}
              onChange={(e) => setNewArabic(e.target.value)}
              className="atlas-input font-arabic text-xl"
              placeholder="يَا حَيُّ يَا قَيُّومُ"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Target Count</label>
            <input
              type="number"
              min={1}
              required
              value={newTarget}
              onChange={(e) => setNewTarget(Number(e.target.value))}
              className="atlas-input"
            />
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setCustomModalOpen(false)} className="atlas-btn-secondary">
              Cancel
            </button>
            <button type="submit" className="atlas-btn-emerald">
              Create Tasbih
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

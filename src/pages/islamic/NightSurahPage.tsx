import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MoonStar, Play, Pause, CheckCircle2, Circle, Volume2, Loader2, RefreshCw, BookOpen, Flame } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { getTodayISO } from '@/lib/utils';
import { computeBestStreak, computeCurrentStreak } from '@/lib/streaks';
import type { NightlyRecitation } from '@/types/database';

interface VerifiedAyah {
  numberInSurah: number;
  arabic: string;
  english: string;
  urdu: string;
  audioUrl: string;
}

type SurahTabId = 'baqarah_last2' | 'ayat_ul_kursi' | 'rahman' | 'waqiah' | 'mulk';

interface SurahOption {
  id: SurahTabId;
  label: string;
  arabicName: string;
  timingBadge: string;
  subtitle: string;
  endpointType: 'ayahs' | 'surah';
  refs: string[]; // e.g. ['2:285', '2:286'] or ['55']
}

const SURAH_OPTIONS: SurahOption[] = [
  {
    id: 'baqarah_last2',
    label: 'Al-Baqarah (285–286)',
    arabicName: 'آخری دو آیات سورۃ البقرۃ',
    timingBadge: 'Night Routine',
    subtitle: 'Last two Ayat of Surah Al-Baqarah for nightly recitation.',
    endpointType: 'ayahs',
    refs: ['2:285', '2:286'],
  },
  {
    id: 'ayat_ul_kursi',
    label: 'Ayat-ul-Kursi',
    arabicName: 'آیۃ الکرسی',
    timingBadge: 'After Namaz & Night',
    subtitle: 'Surah Al-Baqarah, Ayah 255 — verse of protection.',
    endpointType: 'ayahs',
    refs: ['2:255'],
  },
  {
    id: 'rahman',
    label: 'Surah Ar-Rahman',
    arabicName: 'سورۃ الرحمٰن',
    timingBadge: 'Daily Recitation',
    subtitle: 'Surah 55 — 78 Ayat with Urdu & English translation and audio.',
    endpointType: 'surah',
    refs: ['55'],
  },
  {
    id: 'waqiah',
    label: 'Surah Al-Waqiah',
    arabicName: 'سورۃ الواقعۃ',
    timingBadge: 'After Maghrib',
    subtitle: 'Surah 56 — Recommended after Maghrib prayer.',
    endpointType: 'surah',
    refs: ['56'],
  },
  {
    id: 'mulk',
    label: 'Surah Al-Mulk',
    arabicName: 'سورۃ الملک',
    timingBadge: 'Before Sleep (Night)',
    subtitle: 'Surah 67 — 30 Ayat for nightly recitation before sleep.',
    endpointType: 'surah',
    refs: ['67'],
  },
];

export const NightSurahPage: React.FC = () => {
  const { user } = useAuth();
  const { success, error: showError } = useToast();

  const [activeTab, setActiveTab] = useState<SurahTabId>('baqarah_last2');
  const [ayahs, setAyahs] = useState<VerifiedAyah[]>([]);
  const [loadingQuran, setLoadingQuran] = useState(true);
  const [quranError, setQuranError] = useState<string | null>(null);
  const [playingAyah, setPlayingAyah] = useState<number | null>(null);
  const [todayRecord, setTodayRecord] = useState<NightlyRecitation | null>(null);
  const [history, setHistory] = useState<NightlyRecitation[]>([]);
  const [surahLogs, setSurahLogs] = useState<Record<SurahTabId, string[]>>(() => {
    try {
      const raw = localStorage.getItem(`atlas-surah-streaks-${user?.id || 'anon'}`);
      if (raw) return JSON.parse(raw) as Record<SurahTabId, string[]>;
    } catch {
      // ignore
    }
    return { baqarah_last2: [], ayat_ul_kursi: [], rahman: [], waqiah: [], mulk: [] };
  });
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const cacheRef = useRef<Record<string, VerifiedAyah[]>>({});

  const today = getTodayISO();
  const currentOption = SURAH_OPTIONS.find((s) => s.id === activeTab) || SURAH_OPTIONS[0];
  const surahStorageKey = `atlas-surah-streaks-${user?.id || 'anon'}`;

  // Reload per-surah history when user changes
  useEffect(() => {
    try {
      const raw = localStorage.getItem(surahStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Record<SurahTabId, string[]>>;
        setSurahLogs({
          baqarah_last2: parsed.baqarah_last2 || [],
          ayat_ul_kursi: parsed.ayat_ul_kursi || [],
          rahman: parsed.rahman || [],
          waqiah: parsed.waqiah || [],
          mulk: parsed.mulk || [],
        });
      }
    } catch {
      // ignore
    }
  }, [surahStorageKey]);

  const persistSurahLogs = (next: Record<SurahTabId, string[]>) => {
    setSurahLogs(next);
    try {
      localStorage.setItem(surahStorageKey, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const stopAudio = () => {
    audioRef.current?.pause();
    audioRef.current = null;
    setPlayingAyah(null);
  };

  // Fetch exact verified Uthmani Quranic text, Urdu & English translations & Mishary Alafasy audio from AlQuran Cloud
  const fetchVerifiedContent = async (opt: SurahOption) => {
    stopAudio();
    if (cacheRef.current[opt.id]) {
      setAyahs(cacheRef.current[opt.id]);
      setLoadingQuran(false);
      setQuranError(null);
      return;
    }

    setLoadingQuran(true);
    setQuranError(null);
    try {
      const editions = 'quran-uthmani,ur.jalandhry,en.sahih,ar.alafasy';
      let loaded: VerifiedAyah[] = [];

      if (opt.endpointType === 'ayahs') {
        const responses = await Promise.all(
          opt.refs.map((ref) => fetch(`https://api.alquran.cloud/v1/ayah/${ref}/editions/${editions}`))
        );
        if (responses.some((r) => !r.ok)) throw new Error('Unable to reach verified Quran source.');
        const jsons = await Promise.all(responses.map((r) => r.json()));
        loaded = jsons.map((payload) => {
          const list = payload.data as Array<{
            edition: { identifier: string };
            text: string;
            audio?: string;
            numberInSurah: number;
          }>;
          const get = (id: string) => list.find((e) => e.edition.identifier === id);
          return {
            numberInSurah: list[0].numberInSurah,
            arabic: get('quran-uthmani')?.text || '',
            urdu: get('ur.jalandhry')?.text || '',
            english: get('en.sahih')?.text || '',
            audioUrl: get('ar.alafasy')?.audio || '',
          };
        });
      } else {
        const surahNum = opt.refs[0];
        const res = await fetch(`https://api.alquran.cloud/v1/surah/${surahNum}/editions/${editions}`);
        if (!res.ok) throw new Error('Unable to reach verified Quran source.');
        const json = await res.json();
        const editionsData = json.data as Array<{
          edition: { identifier: string };
          ayahs: Array<{ numberInSurah: number; text: string; audio?: string }>;
        }>;
        const ar = editionsData.find((e) => e.edition.identifier === 'quran-uthmani')?.ayahs || [];
        const ur = editionsData.find((e) => e.edition.identifier === 'ur.jalandhry')?.ayahs || [];
        const en = editionsData.find((e) => e.edition.identifier === 'en.sahih')?.ayahs || [];
        const au = editionsData.find((e) => e.edition.identifier === 'ar.alafasy')?.ayahs || [];

        loaded = ar.map((item, idx) => ({
          numberInSurah: item.numberInSurah,
          arabic: item.text,
          urdu: ur[idx]?.text || '',
          english: en[idx]?.text || '',
          audioUrl: au[idx]?.audio || '',
        }));
      }

      cacheRef.current[opt.id] = loaded;
      setAyahs(loaded);
    } catch (err) {
      setQuranError(err instanceof Error ? err.message : 'Failed to load verified Quran text.');
    } finally {
      setLoadingQuran(false);
    }
  };

  useEffect(() => {
    fetchVerifiedContent(currentOption);
    return () => {
      audioRef.current?.pause();
    };
  }, [activeTab]);

  useEffect(() => {
    if (!user?.id) return;
    supabase
      .from('nightly_recitations')
      .select('*')
      .eq('user_id', user.id)
      .order('recitation_date', { ascending: false })
      .limit(60)
      .then(({ data }) => {
        if (data) {
          const rows = data as NightlyRecitation[];
          setHistory(rows);
          setTodayRecord(rows.find((r) => r.recitation_date === today) || null);

          // Merge Supabase baqarah_completed dates into baqarah_last2 streak log
          const dbBaqarahDates = rows.filter((r) => r.baqarah_completed).map((r) => r.recitation_date);
          if (dbBaqarahDates.length > 0) {
            setSurahLogs((prev) => {
              const merged = Array.from(new Set([...(prev.baqarah_last2 || []), ...dbBaqarahDates]));
              const next = { ...prev, baqarah_last2: merged };
              try {
                localStorage.setItem(surahStorageKey, JSON.stringify(next));
              } catch {
                // ignore
              }
              return next;
            });
          }
        }
      });
  }, [user?.id, today, surahStorageKey]);

  const surahStreakStats = useMemo(() => {
    const stats = {} as Record<SurahTabId, { current: number; best: number; doneToday: boolean }>;
    for (const opt of SURAH_OPTIONS) {
      const dateSet = new Set(surahLogs[opt.id] || []);
      stats[opt.id] = {
        current: computeCurrentStreak(dateSet),
        best: computeBestStreak(dateSet),
        doneToday: dateSet.has(today),
      };
    }
    return stats;
  }, [surahLogs, today]);

  const toggleActiveSurahToday = async () => {
    const currentDates = new Set(surahLogs[activeTab] || []);
    const wasDone = currentDates.has(today);
    if (wasDone) {
      currentDates.delete(today);
    } else {
      currentDates.add(today);
    }
    const nextLogs = { ...surahLogs, [activeTab]: Array.from(currentDates) };
    persistSurahLogs(nextLogs);

    if (activeTab === 'baqarah_last2') {
      await updateChecklist('baqarah_completed');
    } else {
      success(
        wasDone
          ? `${currentOption.label} unchecked for today.`
          : `${currentOption.label} completed! Streak updated.`
      );
    }
  };

  const togglePlay = (ayahIndex: number) => {
    const ayah = ayahs[ayahIndex];
    if (!ayah?.audioUrl) {
      showError('Audio recitation is unavailable for this Ayah.');
      return;
    }

    if (playingAyah === ayah.numberInSurah && audioRef.current) {
      stopAudio();
      return;
    }

    stopAudio();
    const audio = new Audio(ayah.audioUrl);
    audioRef.current = audio;
    setPlayingAyah(ayah.numberInSurah);

    audio.onended = () => {
      if (ayahIndex + 1 < ayahs.length) {
        togglePlay(ayahIndex + 1);
      } else {
        setPlayingAyah(null);
      }
    };
    audio.onerror = () => {
      setPlayingAyah(null);
      showError('Unable to play audio recitation.');
    };
    audio.play().catch(() => setPlayingAyah(null));
  };

  const updateChecklist = async (
    field: 'baqarah_completed' | 'nightly_azkar_completed' | 'review_tasks_completed' | 'set_reminders_completed'
  ) => {
    if (!user) return;
    const nextVal = !(todayRecord?.[field] ?? false);
    const payload = {
      user_id: user.id,
      recitation_date: today,
      baqarah_completed: todayRecord?.baqarah_completed ?? false,
      nightly_azkar_completed: todayRecord?.nightly_azkar_completed ?? false,
      review_tasks_completed: todayRecord?.review_tasks_completed ?? false,
      set_reminders_completed: todayRecord?.set_reminders_completed ?? false,
      [field]: nextVal,
      completed_at: field === 'baqarah_completed' && nextVal ? new Date().toISOString() : todayRecord?.completed_at ?? null,
    };

    const { data, error } = await supabase
      .from('nightly_recitations')
      .upsert(payload, { onConflict: 'user_id,recitation_date' })
      .select()
      .single();

    if (error) {
      showError(error.message);
      return;
    }
    const updated = data as NightlyRecitation;
    setTodayRecord(updated);
    setHistory((prev) => {
      const exists = prev.some((r) => r.recitation_date === today);
      return exists ? prev.map((r) => (r.recitation_date === today ? updated : r)) : [updated, ...prev];
    });
    if (field === 'baqarah_completed' && nextVal) {
      success('Nightly recitation marked as completed!');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-600 dark:text-sky-400">
            <BookOpen className="h-3.5 w-3.5" /> {currentOption.timingBadge}
          </span>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{currentOption.label}</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-atlas-muted">{currentOption.subtitle}</p>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs font-bold text-amber-600 dark:text-amber-400">
            <Flame className="h-4 w-4" />
            <span>{surahStreakStats[activeTab]?.current ?? 0}d streak</span>
          </div>
          <button
            onClick={toggleActiveSurahToday}
            className={surahStreakStats[activeTab]?.doneToday ? 'atlas-btn-emerald' : 'atlas-btn-primary'}
          >
            <CheckCircle2 className="h-4 w-4" />
            {surahStreakStats[activeTab]?.doneToday ? 'Completed Today' : 'Mark Completed'}
          </button>
        </div>
      </div>

      {/* Surah Selector Pills with Individual Streak Scores */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {SURAH_OPTIONS.map((opt) => {
          const st = surahStreakStats[opt.id];
          return (
            <button
              key={opt.id}
              onClick={() => setActiveTab(opt.id)}
              className={`shrink-0 rounded-2xl border px-3.5 py-2 text-left transition ${
                activeTab === opt.id
                  ? 'border-sky-600 bg-sky-600 text-white shadow-sm'
                  : 'border-sky-950/10 bg-white text-slate-700 hover:bg-sky-50 dark:border-slate-800 dark:bg-atlas-card dark:text-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold">{opt.label}</p>
                <span
                  className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    activeTab === opt.id
                      ? 'bg-white/20 text-white'
                      : st?.current > 0
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        : 'bg-slate-100 text-slate-400 dark:bg-atlas-secondary'
                  }`}
                >
                  <Flame className="h-2.5 w-2.5" /> {st?.current ?? 0}d
                </span>
              </div>
              <p className={`mt-0.5 text-[10px] ${activeTab === opt.id ? 'text-sky-100' : 'text-sky-600 dark:text-sky-400'}`}>
                {st?.doneToday ? '✓ Done today • ' : ''}
                {opt.timingBadge}
              </p>
            </button>
          );
        })}
      </div>

      {/* Play All Control */}
      {!loadingQuran && ayahs.length > 0 && (
        <div className="flex items-center justify-between rounded-2xl border border-sky-500/25 bg-sky-500/10 px-4 py-3">
          <div>
            <p dir="rtl" className="font-arabic text-xl font-bold text-sky-800 dark:text-sky-300">
              {currentOption.arabicName}
            </p>
            <p className="text-xs text-sky-700/80 dark:text-sky-400/80">
              {ayahs.length} Ayah{ayahs.length === 1 ? '' : 's'} • Mishary Alafasy Audio
            </p>
          </div>
          <button
            onClick={() => (playingAyah !== null ? stopAudio() : togglePlay(0))}
            className="atlas-btn-emerald py-2 text-xs"
          >
            {playingAyah !== null ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {playingAyah !== null ? 'Stop Audio' : 'Play Recitation'}
          </button>
        </div>
      )}

      {/* Verified Ayat Display */}
      {loadingQuran ? (
        <div className="atlas-card flex flex-col items-center justify-center py-14">
          <Loader2 className="h-7 w-7 animate-spin text-sky-500" />
          <p className="mt-3 text-sm text-slate-500">Loading verified Quranic text &amp; Urdu tarjuma...</p>
        </div>
      ) : quranError ? (
        <div className="atlas-card flex flex-col items-center justify-center gap-3 p-8 text-center">
          <p className="text-sm text-rose-500">{quranError}</p>
          <button onClick={() => fetchVerifiedContent(currentOption)} className="atlas-btn-secondary">
            <RefreshCw className="h-4 w-4" /> Retry
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {ayahs.map((ayah, idx) => {
            const isPlaying = playingAyah === ayah.numberInSurah;
            return (
              <div
                key={ayah.numberInSurah}
                className={`atlas-card p-5 transition-all ${
                  isPlaying ? 'border-sky-500 ring-2 ring-sky-500/30 shadow-glow-emerald' : ''
                }`}
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="rounded-full bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-700 dark:text-sky-400">
                    Ayah {ayah.numberInSurah}
                  </span>
                  <button
                    onClick={() => togglePlay(idx)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                      isPlaying
                        ? 'bg-sky-600 text-white'
                        : 'border border-sky-500/35 text-sky-700 hover:bg-sky-500/10 dark:text-sky-400'
                    }`}
                  >
                    {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    {isPlaying ? 'Pause' : 'Play'}
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <p dir="rtl" className="font-arabic text-right text-2xl leading-[2.4] text-slate-900 dark:text-white sm:text-3xl">
                  {ayah.arabic}
                </p>

                <div className="mt-4 space-y-2.5 border-t border-sky-950/10 pt-3.5 dark:border-slate-800">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-sky-600">Urdu Tarjuma</p>
                    <p dir="rtl" className="font-urdu mt-1 text-right text-base text-slate-800 dark:text-slate-200">
                      {ayah.urdu}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">English Translation</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{ayah.english}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Nightly Checklist & Completion History */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="atlas-card p-5">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold">
            <MoonStar className="h-4 w-4 text-sky-600" /> Daily &amp; Nightly Quran Checklist
          </h3>
          <div className="space-y-2">
            {[
              { key: 'baqarah_completed' as const, label: 'Read Surah Al-Baqarah (285–286), Ayat-ul-Kursi & Surah Al-Mulk' },
              { key: 'nightly_azkar_completed' as const, label: 'Read Surah Al-Waqiah after Maghrib & Nightly Azkar' },
              { key: 'review_tasks_completed' as const, label: "Review tomorrow's tasks and priorities" },
              { key: 'set_reminders_completed' as const, label: "Set tomorrow's reminders & Fajr alarm" },
            ].map((item) => {
              const checked = todayRecord?.[item.key] ?? false;
              return (
                <button
                  key={item.key}
                  onClick={() => updateChecklist(item.key)}
                  className="flex w-full items-center gap-3 rounded-2xl border border-sky-950/10 px-3.5 py-3 text-left text-xs font-medium transition hover:border-sky-500/40 dark:border-slate-800"
                >
                  {checked ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-sky-500" />
                  ) : (
                    <Circle className="h-5 w-5 shrink-0 text-slate-400" />
                  )}
                  <span className={checked ? 'line-through opacity-60' : ''}>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="atlas-card p-5">
          <h3 className="mb-3 text-sm font-bold">Recent Nightly History</h3>
          {history.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500 dark:text-atlas-muted">
              Mark tonight&apos;s recitation completed to track your streak.
            </p>
          ) : (
            <div className="space-y-2">
              {history.slice(0, 7).map((row) => (
                <div
                  key={row.id}
                  className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs dark:bg-atlas-secondary"
                >
                  <span className="font-medium">{row.recitation_date}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-semibold ${
                      row.baqarah_completed
                        ? 'bg-sky-500/15 text-sky-600'
                        : 'bg-slate-200 text-slate-500 dark:bg-slate-800'
                    }`}
                  >
                    {row.baqarah_completed ? 'Completed' : 'In Progress'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

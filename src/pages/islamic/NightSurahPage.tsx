import React, { useEffect, useRef, useState } from 'react';
import { MoonStar, Play, Pause, CheckCircle2, Circle, Volume2, Loader2, RefreshCw } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { getTodayISO } from '@/lib/utils';
import type { NightlyRecitation } from '@/types/database';

interface VerifiedAyah {
  numberInSurah: number;
  arabic: string;
  english: string;
  urdu: string;
  transliteration: string;
  audioUrl: string;
}

export const NightSurahPage: React.FC = () => {
  const { user } = useAuth();
  const { success, error: showError } = useToast();

  const [ayahs, setAyahs] = useState<VerifiedAyah[]>([]);
  const [loadingQuran, setLoadingQuran] = useState(true);
  const [quranError, setQuranError] = useState<string | null>(null);
  const [playingAyah, setPlayingAyah] = useState<number | null>(null);
  const [todayRecord, setTodayRecord] = useState<NightlyRecitation | null>(null);
  const [history, setHistory] = useState<NightlyRecitation[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const today = getTodayISO();

  // Fetch exact verified Uthmani Quranic text, translations & Mishary Alafasy audio from AlQuran Cloud (Tanzil verified)
  const fetchVerifiedAyat = async () => {
    setLoadingQuran(true);
    setQuranError(null);
    try {
      const editions = 'quran-uthmani,en.sahih,ur.jalandhry,en.transliteration,ar.alafasy';
      const [res285, res286] = await Promise.all([
        fetch(`https://api.alquran.cloud/v1/ayah/2:285/editions/${editions}`),
        fetch(`https://api.alquran.cloud/v1/ayah/2:286/editions/${editions}`),
      ]);
      if (!res285.ok || !res286.ok) throw new Error('Unable to reach verified Quran API.');

      const [json285, json286] = await Promise.all([res285.json(), res286.json()]);

      const parseAyah = (payload: { data: Array<{ edition: { identifier: string }; text: string; audio?: string; numberInSurah: number }> }): VerifiedAyah => {
        const list = payload.data;
        const get = (id: string) => list.find((e) => e.edition.identifier === id);
        return {
          numberInSurah: list[0].numberInSurah,
          arabic: get('quran-uthmani')?.text || '',
          english: get('en.sahih')?.text || '',
          urdu: get('ur.jalandhry')?.text || '',
          transliteration: get('en.transliteration')?.text || '',
          audioUrl: get('ar.alafasy')?.audio || '',
        };
      };

      setAyahs([parseAyah(json285), parseAyah(json286)]);
    } catch (err) {
      setQuranError(err instanceof Error ? err.message : 'Failed to load verified Quranic Ayat.');
    } finally {
      setLoadingQuran(false);
    }
  };

  useEffect(() => {
    fetchVerifiedAyat();
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    supabase
      .from('nightly_recitations')
      .select('*')
      .eq('user_id', user.id)
      .order('recitation_date', { ascending: false })
      .limit(14)
      .then(({ data }) => {
        if (data) {
          const rows = data as NightlyRecitation[];
          setHistory(rows);
          setTodayRecord(rows.find((r) => r.recitation_date === today) || null);
        }
      });
  }, [user?.id, today]);

  const togglePlay = (ayah: VerifiedAyah) => {
    if (!ayah.audioUrl) {
      showError('Audio recitation URL is unavailable.');
      return;
    }

    if (playingAyah === ayah.numberInSurah && audioRef.current) {
      audioRef.current.pause();
      setPlayingAyah(null);
      return;
    }

    if (audioRef.current) {
      audioRef.current.pause();
    }

    const audio = new Audio(ayah.audioUrl);
    audioRef.current = audio;
    setPlayingAyah(ayah.numberInSurah);

    audio.onended = () => {
      if (ayah.numberInSurah === 285 && ayahs[1]) {
        togglePlay(ayahs[1]);
      } else {
        setPlayingAyah(null);
      }
    };
    audio.onerror = () => {
      setPlayingAyah(null);
      showError('Unable to play audio recitation.');
    };
    audio.play().catch(() => {
      setPlayingAyah(null);
    });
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
      success('Nightly Surah Al-Baqarah (285–286) marked as completed!');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-500">
            <MoonStar className="h-3.5 w-3.5" /> Night Routine • Verified Quran Source
          </span>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Surah Al-Baqarah (Ayat 285–286)</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-atlas-muted">
            Verified Uthmani script (Tanzil / AlQuran Cloud), Sahih International English, Jalandhry Urdu &amp; Mishary Alafasy audio.
          </p>
        </div>
        <button
          onClick={() => updateChecklist('baqarah_completed')}
          className={todayRecord?.baqarah_completed ? 'atlas-btn-emerald' : 'atlas-btn-primary'}
        >
          <CheckCircle2 className="h-4 w-4" />
          {todayRecord?.baqarah_completed ? 'Completed Tonight' : 'Mark Recitation Completed'}
        </button>
      </div>

      {/* Verified Ayat Display */}
      {loadingQuran ? (
        <div className="atlas-card flex flex-col items-center justify-center py-14">
          <Loader2 className="h-7 w-7 animate-spin text-emerald-500" />
          <p className="mt-3 text-sm text-slate-500">Loading verified Quranic text and audio...</p>
        </div>
      ) : quranError ? (
        <div className="atlas-card flex flex-col items-center justify-center gap-3 p-8 text-center">
          <p className="text-sm text-rose-400">{quranError}</p>
          <button onClick={fetchVerifiedAyat} className="atlas-btn-secondary">
            <RefreshCw className="h-4 w-4" /> Retry Loading Verified Text
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {ayahs.map((ayah) => {
            const isPlaying = playingAyah === ayah.numberInSurah;
            return (
              <div
                key={ayah.numberInSurah}
                className={`atlas-card p-6 transition-all ${
                  isPlaying ? 'border-emerald-500 ring-2 ring-emerald-500/30 shadow-glow-emerald' : ''
                }`}
              >
                <div className="mb-4 flex items-center justify-between">
                  <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-500">
                    Surah Al-Baqarah • Ayah {ayah.numberInSurah}
                  </span>
                  <button
                    onClick={() => togglePlay(ayah)}
                    className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                      isPlaying
                        ? 'bg-emerald-500 text-white'
                        : 'border border-emerald-500/40 text-emerald-500 hover:bg-emerald-500/10'
                    }`}
                  >
                    {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    {isPlaying ? 'Pause Recitation' : 'Play Audio'}
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <p dir="rtl" className="font-arabic text-right text-3xl leading-[2.4] text-slate-900 dark:text-white">
                  {ayah.arabic}
                </p>

                <div className="mt-5 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-atlas-gold">Transliteration</p>
                    <p className="mt-1 text-sm italic text-slate-600 dark:text-slate-300">{ayah.transliteration}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-500">Urdu Translation</p>
                    <p dir="rtl" className="font-urdu mt-1 text-right text-base text-slate-700 dark:text-slate-200">
                      {ayah.urdu}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-400">English Translation</p>
                    <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{ayah.english}</p>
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
          <h3 className="mb-3 text-sm font-semibold">Nightly Routine Checklist</h3>
          <div className="space-y-2">
            {[
              { key: 'baqarah_completed' as const, label: 'Read the last two Ayat of Surah Al-Baqarah (285–286)' },
              { key: 'nightly_azkar_completed' as const, label: 'Complete nightly Azkar before sleep' },
              { key: 'review_tasks_completed' as const, label: "Review tomorrow's tasks and priorities" },
              { key: 'set_reminders_completed' as const, label: "Set tomorrow's reminders & Fajr alarm" },
            ].map((item) => {
              const checked = todayRecord?.[item.key] ?? false;
              return (
                <button
                  key={item.key}
                  onClick={() => updateChecklist(item.key)}
                  className="flex w-full items-center gap-3 rounded-xl border border-slate-200 px-3.5 py-3 text-left text-sm transition hover:border-emerald-500/40 dark:border-slate-800"
                >
                  {checked ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />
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
          <h3 className="mb-3 text-sm font-semibold">Recent Nightly History</h3>
          {history.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-atlas-muted">
              Complete tonight&apos;s recitation to start tracking your nightly streak.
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
                        ? 'bg-emerald-500/15 text-emerald-500'
                        : 'bg-slate-200 text-slate-500 dark:bg-slate-800'
                    }`}
                  >
                    {row.baqarah_completed ? 'Surah Al-Baqarah Completed' : 'In Progress'}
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

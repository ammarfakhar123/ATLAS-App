import React, { useEffect, useMemo, useState } from 'react';
import {
  MoonStar,
  MapPin,
  CheckCircle2,
  Circle,
  Bell,
  BarChart3,
  Loader2,
  Settings2,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { mutateWithOfflineSync, readCache, writeCache } from '@/lib/offlineSync';
import { fetchRealTimeLocationAndWeather, getCachedLiveLocation } from '@/lib/liveLocation';
import {
  CALCULATION_METHODS,
  CITY_PRESETS,
  calculatePrayerSchedule,
  formatCountdown,
  formatPrayerName,
  formatTimeShort,
  type PrayerKey,
} from '@/lib/prayer';
import { getTodayISO } from '@/lib/utils';
import type { AsrMethodName, CalculationMethodName, PrayerLog } from '@/types/database';
import { Modal } from '@/components/ui/Modal';

const PRAYERS: PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export const NamazPage: React.FC = () => {
  const { user, prayerSettings, refreshUserData } = useAuth();
  const { success, error: showError, info } = useToast();

  const today = getTodayISO();
  const cachedLoc = getCachedLiveLocation();

  const [now, setNow] = useState(new Date());
  const [todayLog, setTodayLog] = useState<PrayerLog | null>(() =>
    readCache<PrayerLog | null>(`prayer-${user?.id || 'anon'}-${today}`, null)
  );
  const [historyLogs, setHistoryLogs] = useState<PrayerLog[]>(() =>
    readCache<PrayerLog[]>(`prayer-history-${user?.id || 'anon'}`, [])
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [locating, setLocating] = useState(false);

  // Settings form state (prefers user settings, then real-time auto-detected location)
  const [city, setCity] = useState(prayerSettings?.city || cachedLoc?.city || 'Lahore');
  const [country, setCountry] = useState(prayerSettings?.country || cachedLoc?.country || 'Pakistan');
  const [lat, setLat] = useState(prayerSettings?.latitude ?? cachedLoc?.latitude ?? 31.5204);
  const [lng, setLng] = useState(prayerSettings?.longitude ?? cachedLoc?.longitude ?? 74.3587);
  const [calcMethod, setCalcMethod] = useState<CalculationMethodName>(prayerSettings?.calculation_method || 'Karachi');
  const [asrMethod, setAsrMethod] = useState<AsrMethodName>(prayerSettings?.asr_method || 'Hanafi');
  const [remindersEnabled, setRemindersEnabled] = useState(prayerSettings?.reminders_enabled ?? true);
  const [reminderMins, setReminderMins] = useState(prayerSettings?.reminder_minutes_before ?? 10);

  useEffect(() => {
    if (!prayerSettings) {
      fetchRealTimeLocationAndWeather(false).then((loc) => {
        if (loc) {
          setCity(loc.city);
          setCountry(loc.country);
          setLat(loc.latitude);
          setLng(loc.longitude);
        }
      });
    }
  }, [prayerSettings]);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (prayerSettings) {
      setCity(prayerSettings.city);
      setCountry(prayerSettings.country);
      setLat(prayerSettings.latitude);
      setLng(prayerSettings.longitude);
      setCalcMethod(prayerSettings.calculation_method);
      setAsrMethod(prayerSettings.asr_method);
      setRemindersEnabled(prayerSettings.reminders_enabled);
      setReminderMins(prayerSettings.reminder_minutes_before);
    }
  }, [prayerSettings]);

  useEffect(() => {
    if (!user?.id) return;
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 29);
    const fromISO = thirtyDaysAgo.toISOString().slice(0, 10);

    supabase
      .from('prayer_logs')
      .select('*')
      .eq('user_id', user.id)
      .gte('prayer_date', fromISO)
      .order('prayer_date', { ascending: true })
      .then(({ data }) => {
        if (data) {
          const logs = data as PrayerLog[];
          setHistoryLogs(logs);
          setTodayLog(logs.find((l) => l.prayer_date === today) || null);
        }
      });
  }, [user?.id, today]);

  const schedule = useMemo(
    () => calculatePrayerSchedule(lat, lng, calcMethod, asrMethod, now),
    [lat, lng, calcMethod, asrMethod, now.getMinutes()]
  );

  const togglePrayer = async (key: PrayerKey) => {
    if (!user) return;
    const nextVal = !(todayLog?.[key] ?? false);
    const updated: PrayerLog = {
      id: todayLog?.id || `local-${today}`,
      user_id: user.id,
      prayer_date: today,
      fajr: todayLog?.fajr ?? false,
      dhuhr: todayLog?.dhuhr ?? false,
      asr: todayLog?.asr ?? false,
      maghrib: todayLog?.maghrib ?? false,
      isha: todayLog?.isha ?? false,
      notes: todayLog?.notes ?? '',
      created_at: todayLog?.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
      [key]: nextVal,
    };

    // Instant local update + cache (works 100% offline too)
    setTodayLog(updated);
    writeCache(`prayer-${user.id}-${today}`, updated);
    const nextHistory = historyLogs.some((l) => l.prayer_date === today)
      ? historyLogs.map((l) => (l.prayer_date === today ? updated : l))
      : [...historyLogs, updated];
    setHistoryLogs(nextHistory);
    writeCache(`prayer-history-${user.id}`, nextHistory);

    const { synced } = await mutateWithOfflineSync({
      table: 'prayer_logs',
      action: 'upsert',
      payload: {
        user_id: user.id,
        prayer_date: today,
        fajr: updated.fajr,
        dhuhr: updated.dhuhr,
        asr: updated.asr,
        maghrib: updated.maghrib,
        isha: updated.isha,
      },
      onConflict: 'user_id,prayer_date',
    });
    if (!synced) info('Saved locally — will sync automatically.');
  };

  const detectGPS = () => {
    if (!navigator.geolocation) {
      showError('Geolocation is not supported by your browser.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(4)));
        setLng(Number(pos.coords.longitude.toFixed(4)));
        setLocating(false);
        success('GPS coordinates updated!');
      },
      () => {
        setLocating(false);
        showError('Location permission denied. Select your city manually.');
      }
    );
  };

  const handleCityPreset = (cityName: string) => {
    const found = CITY_PRESETS.find((c) => c.city === cityName);
    if (found) {
      setCity(found.city);
      setCountry(found.country);
      setLat(found.latitude);
      setLng(found.longitude);
      setCalcMethod(found.defaultMethod);
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const { error } = await supabase
      .from('prayer_settings')
      .upsert(
        {
          user_id: user.id,
          city,
          country,
          latitude: lat,
          longitude: lng,
          calculation_method: calcMethod,
          asr_method: asrMethod,
          reminders_enabled: remindersEnabled,
          reminder_minutes_before: reminderMins,
        },
        { onConflict: 'user_id' }
      );
    if (error) {
      showError(error.message);
    } else {
      await refreshUserData();
      success('Namaz settings saved!');
      setSettingsOpen(false);
    }
  };

  // Consistency Stats
  const last7DaysData = useMemo(() => {
    const arr = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const log = historyLogs.find((l) => l.prayer_date === iso);
      const count = log ? PRAYERS.filter((p) => log[p]).length : 0;
      arr.push({
        day: d.toLocaleDateString(undefined, { weekday: 'short' }),
        prayers: count,
      });
    }
    return arr;
  }, [historyLogs]);

  const weeklyTotal = last7DaysData.reduce((s, d) => s + d.prayers, 0);
  const weeklyConsistency = Math.round((weeklyTotal / 35) * 100);
  const monthlyTotal = historyLogs.reduce((s, l) => s + PRAYERS.filter((p) => l[p]).length, 0);
  const monthlyConsistency = Math.round((monthlyTotal / 150) * 100);
  const todayCompleted = PRAYERS.filter((p) => todayLog?.[p]).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-500">
            <MoonStar className="h-3.5 w-3.5" /> Islamic Life • Namaz
          </span>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Five Daily Prayers</h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500 dark:text-atlas-muted">
            <MapPin className="h-4 w-4 text-emerald-500" />
            {city}, {country} • {calcMethod} ({asrMethod} Asr)
          </p>
        </div>
        <button onClick={() => setSettingsOpen(true)} className="atlas-btn-secondary">
          <Settings2 className="h-4 w-4" /> Location &amp; Method
        </button>
      </div>

      {/* Next Namaz Hero Banner */}
      <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-r from-[#034C29] via-[#0B8F4B] to-[#34B84A] p-6 text-white shadow-glow-emerald">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">Next Obligatory Prayer</p>
            <h2 className="mt-1 text-3xl font-extrabold">
              {formatPrayerName(schedule.nextPrayer)}{' '}
              <span className="text-lg font-medium text-emerald-300">at {formatTimeShort(schedule.nextPrayerTime)}</span>
            </h2>
            {schedule.currentPrayer && (
              <p className="mt-1 text-xs text-slate-300">
                Current prayer window: <strong>{formatPrayerName(schedule.currentPrayer)}</strong> • Sunrise:{' '}
                {formatTimeShort(schedule.sunrise)}
              </p>
            )}
          </div>
          <div className="rounded-2xl border border-emerald-500/30 bg-black/30 px-5 py-3 text-center">
            <p className="text-[11px] uppercase tracking-widest text-emerald-400">Countdown</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{formatCountdown(schedule.nextPrayerTime, now)}</p>
          </div>
        </div>
      </div>

      {/* Five Prayers Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {PRAYERS.map((key) => {
          const completed = todayLog?.[key] ?? false;
          const isCurrent = schedule.currentPrayer === key;
          const isNext = schedule.nextPrayer === key;

          return (
            <div
              key={key}
              className={`atlas-card flex flex-col justify-between p-5 ${
                completed
                  ? 'border-emerald-500/50 bg-emerald-500/10'
                  : isNext
                    ? 'border-atlas-gold/50'
                    : isCurrent
                      ? 'border-emerald-500/30'
                      : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-base font-bold">{formatPrayerName(key)}</span>
                {isNext && (
                  <span className="rounded-full bg-atlas-gold/20 px-2 py-0.5 text-[10px] font-bold uppercase text-atlas-gold">
                    Next
                  </span>
                )}
                {isCurrent && !isNext && (
                  <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-400">
                    Current
                  </span>
                )}
              </div>

              <p className="my-3 text-2xl font-bold tabular-nums">{formatTimeShort(schedule[key])}</p>

              <button
                onClick={() => togglePrayer(key)}
                className={`flex w-full items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold transition ${
                  completed
                    ? 'bg-emerald-500 text-white hover:bg-emerald-600'
                    : 'border border-slate-300 hover:border-emerald-500 dark:border-slate-700'
                }`}
              >
                {completed ? <CheckCircle2 className="h-4 w-4" /> : <Circle className="h-4 w-4" />}
                {completed ? 'Prayed' : 'Mark Completed'}
              </button>
            </div>
          );
        })}
      </div>

      {/* Stats & Weekly History */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="atlas-card p-5 space-y-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <BarChart3 className="h-4 w-4 text-emerald-500" /> Prayer Consistency
          </h3>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-slate-100 p-3 dark:bg-atlas-secondary">
              <p className="text-xl font-bold text-emerald-500">{todayCompleted}/5</p>
              <p className="text-[11px] text-slate-500">Today</p>
            </div>
            <div className="rounded-xl bg-slate-100 p-3 dark:bg-atlas-secondary">
              <p className="text-xl font-bold text-atlas-gold">{weeklyConsistency}%</p>
              <p className="text-[11px] text-slate-500">7 Days</p>
            </div>
            <div className="rounded-xl bg-slate-100 p-3 dark:bg-atlas-secondary">
              <p className="text-xl font-bold text-sky-400">{monthlyConsistency}%</p>
              <p className="text-[11px] text-slate-500">30 Days</p>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800">
            <Bell className="h-4 w-4 text-atlas-gold" />
            <span>
              Reminders: <strong>{remindersEnabled ? `${reminderMins} min before prayer` : 'Off'}</strong>
            </span>
          </div>
        </div>

        <div className="atlas-card p-5 lg:col-span-2">
          <h3 className="mb-4 text-sm font-semibold">Last 7 Days Prayer Log (out of 5)</h3>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={last7DaysData}>
                <XAxis dataKey="day" stroke="#94A3B8" fontSize={12} />
                <YAxis domain={[0, 5]} ticks={[0, 1, 2, 3, 4, 5]} stroke="#94A3B8" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#172033',
                    borderColor: '#334155',
                    borderRadius: '12px',
                    color: '#F8FAFC',
                  }}
                />
                <Bar dataKey="prayers" fill="#10B981" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Settings Modal */}
      <Modal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Namaz Location & Calculation Settings"
        subtitle="Configure your city, GPS coordinates, calculation method, and Asr juristic school."
      >
        <form onSubmit={saveSettings} className="space-y-4">
          <button type="button" onClick={detectGPS} disabled={locating} className="atlas-btn-emerald w-full">
            {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />}
            Detect Current GPS Location
          </button>

          <div>
            <label className="mb-1 block text-xs font-medium">City Preset (Pakistan &amp; International)</label>
            <select value={city} onChange={(e) => handleCityPreset(e.target.value)} className="atlas-input">
              {CITY_PRESETS.map((c) => (
                <option key={`${c.city}-${c.country}`} value={c.city}>
                  {c.city}, {c.country}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Latitude</label>
              <input
                type="number"
                step="0.0001"
                value={lat}
                onChange={(e) => setLat(Number(e.target.value))}
                className="atlas-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Longitude</label>
              <input
                type="number"
                step="0.0001"
                value={lng}
                onChange={(e) => setLng(Number(e.target.value))}
                className="atlas-input"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">Calculation Method</label>
            <select
              value={calcMethod}
              onChange={(e) => setCalcMethod(e.target.value as CalculationMethodName)}
              className="atlas-input"
            >
              {CALCULATION_METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Asr Method</label>
              <select
                value={asrMethod}
                onChange={(e) => setAsrMethod(e.target.value as AsrMethodName)}
                className="atlas-input"
              >
                <option value="Hanafi">Hanafi</option>
                <option value="Shafi">Shafi / Standard</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Reminder (min before)</label>
              <input
                type="number"
                min={0}
                max={60}
                value={reminderMins}
                onChange={(e) => setReminderMins(Number(e.target.value))}
                className="atlas-input"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={remindersEnabled}
              onChange={(e) => setRemindersEnabled(e.target.checked)}
              className="h-4 w-4 accent-emerald-500"
            />
            Enable prayer reminders
          </label>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setSettingsOpen(false)} className="atlas-btn-secondary">
              Cancel
            </button>
            <button type="submit" className="atlas-btn-emerald">
              Save Settings
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

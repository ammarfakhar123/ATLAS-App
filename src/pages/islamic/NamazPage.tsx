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
  BookOpen,
  ExternalLink,
  Flame,
  Trophy,
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { mutateWithOfflineSync, readCache, writeCache } from '@/lib/offlineSync';
import { fetchRealTimeLocationAndWeather, getCachedLiveLocation } from '@/lib/liveLocation';
import { computeBestStreak, computeCurrentStreak } from '@/lib/streaks';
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

interface NamazTarjumaStep {
  step: string;
  arabic: string;
  translit: string;
  urdu: string;
  english: string;
}

const NAMAZ_TARJUMA_STEPS: NamazTarjumaStep[] = [
  {
    step: '1. Takbir-e-Tahrimah (شروع نماز)',
    arabic: 'اللَّهُ أَكْبَرُ',
    translit: 'Allahu Akbar',
    urdu: 'اللہ سب سے بڑا ہے۔',
    english: 'Allah is the Greatest.',
  },
  {
    step: '2. Sana (ثناء)',
    arabic: 'سُبْحَانَكَ اللَّهُمَّ وَبِحَمْدِكَ، وَتَبَارَكَ اسْمُكَ، وَتَعَالَى جَدُّكَ، وَلَا إِلَهَ غَيْرُكَ',
    translit: 'Subhanaka Allahumma wa bihamdika, wa tabarakasmuka, wa ta‘ala jadduka, wa la ilaha ghairuk',
    urdu: 'اے اللہ! تو پاک ہے اور تیری ہی تعریف ہے، تیرا نام بڑا بابرکت ہے، تیری شان بہت بلند ہے اور تیرے سوا کوئی معبود نہیں۔',
    english: 'Glory be to You, O Allah, and praise be to You. Blessed is Your Name, exalted is Your Majesty, and there is none worthy of worship besides You.',
  },
  {
    step: '3. Ta‘awwuz & Tasmiyah (تعوذ اور تسمیہ)',
    arabic: 'أَعُوذُ بِاللَّهِ مِنَ الشَّيْطَانِ الرَّجِيمِ ۝ بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ',
    translit: 'A‘udhu billahi minash-shaitanir-rajeem. Bismillahir-Rahmanir-Raheem.',
    urdu: 'میں اللہ کی پناہ مانگتا ہوں شیطان مردود سے۔ شروع اللہ کے نام سے جو بڑا مہربان نہایت رحم والا ہے۔',
    english: 'I seek refuge in Allah from the accursed Satan. In the name of Allah, the Most Gracious, the Most Merciful.',
  },
  {
    step: '4. Surah Al-Fatihah (سورۃ الفاتحہ — نماز کا خلاصہ)',
    arabic: 'الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ ۝ الرَّحْمَٰنِ الرَّحِيمِ ۝ مَالِكِ يَوْمِ الدِّينِ ۝ إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ ۝ اهْدِنَا الصِّرَاطَ الْمُسْتَقِيمَ ۝ صِرَاطَ الَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ الْمَغْضُوبِ عَلَيْهِمْ وَلَا الضَّالِّينَ',
    translit: 'Alhamdu lillahi Rabbil-‘Alamin, Ar-Rahmanir-Rahim, Maliki yawmid-din, Iyyaka na‘budu wa iyyaka nasta‘in, Ihdinas-siratal-mustaqim, Siratal-ladhina an‘amta ‘alayhim ghayril-maghdubi ‘alayhim wa lad-dallin.',
    urdu: 'کل حمد اور شکر اللہ کے لیے ہے جو تمام جہانوں کا رب ہے، بڑا مہربان نہایت رحم فرمانے والا، روزِ جزا کا مالک ہے۔ (اے اللہ!) ہم تیری ہی عبادت کرتے ہیں اور تجھ ہی سے مدد مانگتے ہیں۔ ہمیں سیدھے راستے کی ہدایت عطا فرما، ان لوگوں کے راستے کی جن پر تو نے انعام فرمایا، نہ کہ ان کے جن پر غضب ہوا اور نہ گمراہوں کے۔',
    english: 'All praise is due to Allah, Lord of all worlds — the Most Gracious, the Most Merciful, Master of the Day of Judgment. You alone we worship and You alone we ask for help. Guide us to the straight path — the path of those You have blessed, not those who earned wrath nor those who went astray.',
  },
  {
    step: '5. Ruku (رکوع کی تسبیح)',
    arabic: 'سُبْحَانَ رَبِّيَ الْعَظِيمِ',
    translit: 'Subhana Rabbiyal-‘Azim (3x)',
    urdu: 'پاک ہے میرا رب جو بڑی عظمت والا ہے۔',
    english: 'Glory be to my Lord, the Most Great.',
  },
  {
    step: '6. Qawmah (رکوع سے اٹھتے ہوئے)',
    arabic: 'سَمِعَ اللَّهُ لِمَنْ حَمِدَهُ ۝ رَبَّنَا وَلَكَ الْحَمْدُ',
    translit: 'Sami‘Allahu liman hamidah — Rabbana wa lakal-hamd',
    urdu: 'اللہ نے اس کی سن لی جس نے اس کی تعریف کی۔ اے ہمارے رب! اور تیرے ہی لیے تمام تعریف ہے۔',
    english: 'Allah hears whoever praises Him. Our Lord, to You belongs all praise.',
  },
  {
    step: '7. Sajdah (سجدہ کی تسبیح)',
    arabic: 'سُبْحَانَ رَبِّيَ الْأَعْلَى',
    translit: 'Subhana Rabbiyal-A‘la (3x)',
    urdu: 'پاک ہے میرا رب جو سب سے بلند و برتر ہے۔',
    english: 'Glory be to my Lord, the Most High.',
  },
  {
    step: '8. Tashahhud / At-Tahiyyat (التحیات)',
    arabic: 'التَّحِيَّاتُ لِلَّهِ وَالصَّلَوَاتُ وَالطَّيِّبَاتُ، السَّلَامُ عَلَيْكَ أَيُّهَا النَّبِيُّ وَرَحْمَةُ اللَّهِ وَبَرَكَاتُهُ، السَّلَامُ عَلَيْنَا وَعَلَى عِبَادِ اللَّهِ الصَّالِحِينَ، أَشْهَدُ أَنْ لَا إِلَهَ إِلَّا اللَّهُ وَأَشْهَدُ أَنَّ مُحَمَّدًا عَبْدُهُ وَرَسُولُهُ',
    translit: 'At-tahiyyatu lillahi was-salawatu wat-tayyibat...',
    urdu: 'تمام قولی، بدنی اور مالی عبادتیں اللہ ہی کے لیے ہیں۔ اے نبی ﷺ! آپ پر سلام ہو اور اللہ کی رحمت اور اس کی برکتیں ہوں۔ ہم پر اور اللہ کے تمام نیک بندوں پر سلام ہو۔ میں گواہی دیتا ہوں کہ اللہ کے سوا کوئی معبود نہیں اور میں گواہی دیتا ہوں کہ محمد ﷺ اللہ کے بندے اور اس کے رسول ہیں۔',
    english: 'All compliments, prayers, and pure words are due to Allah. Peace be upon you, O Prophet, and the mercy of Allah and His blessings. Peace be upon us and upon the righteous servants of Allah. I bear witness that none has the right to be worshipped except Allah, and I bear witness that Muhammad is His servant and Messenger.',
  },
  {
    step: '9. Durood-e-Ibrahimi (درود ابراہیمی)',
    arabic: 'اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ كَمَا صَلَّيْتَ عَلَى إِبْرَاهِيمَ وَعَلَى آلِ إِبْرَاهِيمَ إِنَّكَ حَمِيدٌ مَجِيدٌ، اللَّهُمَّ بَارِكْ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ كَمَا بَارَكْتَ عَلَى إِبْرَاهِيمَ وَعَلَى آلِ إِبْرَاهِيمَ إِنَّكَ حَمِيدٌ مَجِيدٌ',
    translit: 'Allahumma salli ‘ala Muhammadin wa ‘ala ali Muhammad...',
    urdu: 'اے اللہ! رحمت نازل فرما محمد ﷺ پر اور آلِ محمد ﷺ پر، جس طرح تو نے رحمت نازل فرمائی ابراہیمؑ پر اور آلِ ابراہیمؑ پر، بے شک تو تعریف کیا گیا اور بزرگی والا ہے۔ اے اللہ! برکت نازل فرما محمد ﷺ پر اور آلِ محمد ﷺ پر، جس طرح تو نے برکت نازل فرمائی ابراہیمؑ پر اور آلِ ابراہیمؑ پر، بے شک تو تعریف کیا گیا اور بزرگی والا ہے۔',
    english: 'O Allah, send prayers upon Muhammad and the family of Muhammad as You sent prayers upon Ibrahim and the family of Ibrahim; indeed You are Praiseworthy and Glorious. O Allah, bless Muhammad and the family of Muhammad as You blessed Ibrahim and the family of Ibrahim.',
  },
  {
    step: '10. Dua before Salam & Salam (دعا اور سلام)',
    arabic: 'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ ۝ السَّلَامُ عَلَيْكُمْ وَرَحْمَةُ اللَّهِ',
    translit: 'Rabbana atina fid-dunya hasanatan wa fil-akhirati hasanatan wa qina ‘adhaban-nar. As-salamu ‘alaykum wa rahmatullah.',
    urdu: 'اے ہمارے رب! ہمیں دنیا میں بھی بھلائی عطا فرما اور آخرت میں بھی بھلائی عطا فرما اور ہمیں آگ کے عذاب سے بچا۔ تم پر سلامتی اور اللہ کی رحمت ہو۔',
    english: 'Our Lord, grant us good in this world and good in the Hereafter and protect us from the punishment of the Fire. Peace and mercy of Allah be upon you.',
  },
];

export const NamazPage: React.FC = () => {
  const { user, prayerSettings, refreshUserData } = useAuth();
  const { success, error: showError, info } = useToast();

  const today = getTodayISO();
  const cachedLoc = getCachedLiveLocation();

  const [now, setNow] = useState(new Date());
  const [namazTab, setNamazTab] = useState<'timings' | 'tarjuma'>('timings');
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calYear, setCalYear] = useState<number>(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState<number>(new Date().getMonth());
  const [historyLogs, setHistoryLogs] = useState<PrayerLog[]>(() =>
    readCache<PrayerLog[]>(`prayer-history-${user?.id || 'anon'}`, [])
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [locating, setLocating] = useState(false);

  const isSelectedToday = selectedDate === today;
  const selectedLog = useMemo(
    () =>
      historyLogs.find((l) => l.prayer_date === selectedDate) ||
      readCache<PrayerLog | null>(`prayer-${user?.id || 'anon'}-${selectedDate}`, null),
    [historyLogs, selectedDate, user?.id]
  );

  const shiftSelectedDate = (deltaDays: number) => {
    const d = new Date(`${selectedDate}T12:00:00`);
    d.setDate(d.getDate() + deltaDays);
    const nextISO = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (nextISO <= today) {
      setSelectedDate(nextISO);
    }
  };

  const shiftCalendarMonth = (delta: number) => {
    const d = new Date(calYear, calMonth + delta, 1);
    setCalYear(d.getFullYear());
    setCalMonth(d.getMonth());
  };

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
      fetchRealTimeLocationAndWeather(true).then((loc) => {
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
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setDate(sixMonthsAgo.getDate() - 180);
    const fromISO = sixMonthsAgo.toISOString().slice(0, 10);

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
          writeCache(`prayer-history-${user.id}`, logs);
        }
      });
  }, [user?.id, today]);

  const schedule = useMemo(
    () => calculatePrayerSchedule(lat, lng, calcMethod, asrMethod, now),
    [lat, lng, calcMethod, asrMethod, now.getMinutes()]
  );

  const selectedDateSchedule = useMemo(() => {
    if (isSelectedToday) return schedule;
    return calculatePrayerSchedule(lat, lng, calcMethod, asrMethod, new Date(`${selectedDate}T12:00:00`));
  }, [isSelectedToday, schedule, lat, lng, calcMethod, asrMethod, selectedDate]);

  const togglePrayer = async (key: PrayerKey) => {
    if (!user) return;
    const targetDate = selectedDate;
    const nextVal = !(selectedLog?.[key] ?? false);
    const updated: PrayerLog = {
      id: selectedLog?.id || `local-${targetDate}`,
      user_id: user.id,
      prayer_date: targetDate,
      fajr: selectedLog?.fajr ?? false,
      dhuhr: selectedLog?.dhuhr ?? false,
      asr: selectedLog?.asr ?? false,
      maghrib: selectedLog?.maghrib ?? false,
      isha: selectedLog?.isha ?? false,
      notes: selectedLog?.notes ?? '',
      created_at: selectedLog?.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
      [key]: nextVal,
    };

    // Instant local update + cache (works 100% offline too)
    writeCache(`prayer-${user.id}-${targetDate}`, updated);
    const nextHistory = historyLogs.some((l) => l.prayer_date === targetDate)
      ? historyLogs.map((l) => (l.prayer_date === targetDate ? updated : l))
      : [...historyLogs, updated].sort((a, b) => a.prayer_date.localeCompare(b.prayer_date));
    setHistoryLogs(nextHistory);
    writeCache(`prayer-history-${user.id}`, nextHistory);

    const { synced } = await mutateWithOfflineSync({
      table: 'prayer_logs',
      action: 'upsert',
      payload: {
        user_id: user.id,
        prayer_date: targetDate,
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
  const thirtyAgoISO = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 29);
    return d.toISOString().slice(0, 10);
  }, []);
  const monthlyTotal = historyLogs
    .filter((l) => l.prayer_date >= thirtyAgoISO)
    .reduce((s, l) => s + PRAYERS.filter((p) => l[p]).length, 0);
  const monthlyConsistency = Math.round((monthlyTotal / 150) * 100);
  const todayCompleted = PRAYERS.filter((p) => selectedLog?.[p]).length;

  // Individual prayer streaks & Overall 5/5 Namaz streak
  const prayerStreaks = useMemo(() => {
    const perPrayer: Record<PrayerKey, number> = {
      fajr: 0,
      dhuhr: 0,
      asr: 0,
      maghrib: 0,
      isha: 0,
    };
    const allFiveDates = new Set<string>();
    const anyPrayerDates = new Set<string>();

    for (const p of PRAYERS) {
      const dates = new Set<string>();
      historyLogs.forEach((l) => {
        if (l[p]) dates.add(l.prayer_date);
      });
      perPrayer[p] = computeCurrentStreak(dates);
    }

    historyLogs.forEach((l) => {
      const count = PRAYERS.filter((p) => l[p]).length;
      if (count === 5) allFiveDates.add(l.prayer_date);
      if (count > 0) anyPrayerDates.add(l.prayer_date);
    });

    return {
      perPrayer,
      perfectStreak: computeCurrentStreak(allFiveDates),
      bestPerfectStreak: computeBestStreak(allFiveDates),
      activeStreak: computeCurrentStreak(anyPrayerDates),
    };
  }, [historyLogs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-500">
            <MoonStar className="h-3.5 w-3.5" /> Islamic Life • Namaz
          </span>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Five Daily Prayers</h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500 dark:text-atlas-muted">
            <MapPin className="h-4 w-4 text-sky-500" />
            {city}, {country} • {calcMethod} ({asrMethod} Asr)
          </p>
        </div>
        <button onClick={() => setSettingsOpen(true)} className="atlas-btn-secondary">
          <Settings2 className="h-4 w-4" /> Location &amp; Method
        </button>
      </div>

      {/* Tab Switcher: Timings vs Namaz with Urdu Tarjuma */}
      <div className="flex gap-2">
        <button
          onClick={() => setNamazTab('timings')}
          className={`rounded-2xl px-4 py-2 text-xs font-semibold transition ${
            namazTab === 'timings' ? 'bg-sky-600 text-white shadow-sm' : 'atlas-btn-secondary'
          }`}
        >
          Timings &amp; Tracker
        </button>
        <button
          onClick={() => setNamazTab('tarjuma')}
          className={`inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-semibold transition ${
            namazTab === 'tarjuma' ? 'bg-sky-600 text-white shadow-sm' : 'atlas-btn-secondary'
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" /> Namaz with Urdu Tarjuma
        </button>
      </div>

      {namazTab === 'tarjuma' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-500/25 bg-sky-500/10 p-4">
            <div>
              <h2 className="text-sm font-bold text-sky-800 dark:text-sky-300">
                Namaz Step-by-Step with Urdu Tarjuma (Bayan-ul-Quran Study)
              </h2>
              <p className="mt-0.5 text-xs text-sky-700/80 dark:text-sky-400/80">
                Understand every word you recite in Salah for deeper khushu.
              </p>
            </div>
            <a
              href="https://www.tanzeem.org/bayan-ul-quran/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-700"
            >
              Dr. Israr Ahmed Bayan-ul-Quran <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          {NAMAZ_TARJUMA_STEPS.map((item) => (
            <div key={item.step} className="atlas-card p-5">
              <h3 className="text-sm font-bold text-sky-700 dark:text-sky-400">{item.step}</h3>
              <p dir="rtl" className="font-arabic mt-3 text-right text-2xl leading-[2.3] text-slate-900 dark:text-white">
                {item.arabic}
              </p>
              <p className="mt-2 text-xs italic text-slate-500">{item.translit}</p>
              <p dir="rtl" className="font-urdu mt-3 border-t border-sky-950/10 pt-3 text-right text-base text-slate-800 dark:border-slate-800 dark:text-slate-200">
                {item.urdu}
              </p>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-atlas-muted">{item.english}</p>
            </div>
          ))}
        </div>
      ) : (
        <>

      {/* Next Namaz Hero Banner */}
      <div className="rounded-2xl border border-sky-500/30 bg-gradient-to-r from-[#033A6B] via-[#0274BD] to-[#2596FF] p-6 text-white shadow-glow-emerald">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-sky-200">Next Obligatory Prayer</p>
            <h2 className="mt-1 text-3xl font-extrabold">
              {formatPrayerName(schedule.nextPrayer)}{' '}
              <span className="text-lg font-medium text-sky-200">at {formatTimeShort(schedule.nextPrayerTime)}</span>
            </h2>
            {schedule.currentPrayer && (
              <p className="mt-1 text-xs text-sky-100/90">
                Current prayer window: <strong>{formatPrayerName(schedule.currentPrayer)}</strong> • Sunrise:{' '}
                {formatTimeShort(schedule.sunrise)}
              </p>
            )}
          </div>
          <div className="flex items-center gap-3">
            <div className="rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-center backdrop-blur-sm">
              <p className="flex items-center justify-center gap-1 text-[11px] uppercase tracking-widest text-amber-200">
                <Flame className="h-3.5 w-3.5 text-amber-300" /> 5/5 Streak
              </p>
              <p className="mt-0.5 text-2xl font-extrabold tabular-nums">
                {prayerStreaks.perfectStreak} <span className="text-xs font-semibold text-sky-100">days</span>
              </p>
            </div>
            <div className="rounded-2xl border border-white/20 bg-black/25 px-5 py-3 text-center">
              <p className="text-[11px] uppercase tracking-widest text-sky-200">Countdown</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{formatCountdown(schedule.nextPrayerTime, now)}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Namaz Streak Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="atlas-card flex items-center gap-3 p-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500">
            <Flame className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-atlas-muted">All 5 Namaz Streak</p>
            <p className="text-lg font-extrabold text-slate-900 dark:text-white">{prayerStreaks.perfectStreak} days</p>
          </div>
        </div>
        <div className="atlas-card flex items-center gap-3 p-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-500">
            <Flame className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-atlas-muted">Daily Active Streak</p>
            <p className="text-lg font-extrabold text-slate-900 dark:text-white">{prayerStreaks.activeStreak} days</p>
          </div>
        </div>
        <div className="atlas-card col-span-2 flex items-center gap-3 p-4 sm:col-span-1">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-500">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-atlas-muted">Best 5/5 Streak</p>
            <p className="text-lg font-extrabold text-slate-900 dark:text-white">{prayerStreaks.bestPerfectStreak} days</p>
          </div>
        </div>
      </div>

      {/* Date Switcher (Prev / Next / Date Picker) + Progress Calendar Button */}
      <div className="atlas-card flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => shiftSelectedDate(-1)}
            className="inline-flex items-center gap-1 rounded-xl border border-sky-950/10 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-sky-50 dark:border-slate-800 dark:bg-atlas-secondary dark:text-slate-200"
          >
            <ChevronLeft className="h-4 w-4" /> Prev
          </button>

          <input
            type="date"
            max={today}
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value && e.target.value <= today) setSelectedDate(e.target.value);
            }}
            className="rounded-xl border border-sky-950/15 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-atlas-secondary dark:text-white"
          />

          <button
            type="button"
            onClick={() => shiftSelectedDate(1)}
            disabled={isSelectedToday}
            className="inline-flex items-center gap-1 rounded-xl border border-sky-950/10 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-800 dark:bg-atlas-secondary dark:text-slate-200"
          >
            Next <ChevronRight className="h-4 w-4" />
          </button>

          {!isSelectedToday && (
            <button
              type="button"
              onClick={() => setSelectedDate(today)}
              className="rounded-xl bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-sky-700 hover:bg-sky-600 hover:text-white dark:text-sky-300"
            >
              Back to Today
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <span className="text-xs font-semibold text-slate-500 dark:text-atlas-muted">
            {isSelectedToday ? 'Today' : new Date(`${selectedDate}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} •{' '}
            <strong className="text-sky-600 dark:text-sky-400">{todayCompleted}/5</strong>
          </span>
          <button
            type="button"
            onClick={() => {
              const d = new Date(`${selectedDate}T12:00:00`);
              setCalYear(d.getFullYear());
              setCalMonth(d.getMonth());
              setCalendarOpen(true);
            }}
            className="atlas-btn-primary py-1.5 text-xs"
          >
            <CalendarIcon className="h-3.5 w-3.5" /> Progress Calendar
          </button>
        </div>
      </div>

      {/* Five Prayers Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {PRAYERS.map((key) => {
          const completed = selectedLog?.[key] ?? false;
          const isCurrent = isSelectedToday && schedule.currentPrayer === key;
          const isNext = isSelectedToday && schedule.nextPrayer === key;
          const pStreak = prayerStreaks.perPrayer[key];

          return (
            <div
              key={key}
              className={`atlas-card flex flex-col justify-between p-5 ${
                completed
                  ? 'border-sky-500/50 bg-sky-500/10'
                  : isNext
                    ? 'border-atlas-gold/50'
                    : isCurrent
                      ? 'border-sky-500/30'
                      : ''
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-base font-bold">{formatPrayerName(key)}</span>
                <div className="flex items-center gap-1">
                  <span
                    title={`${formatPrayerName(key)} consecutive streak`}
                    className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      pStreak > 0
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        : 'bg-slate-100 text-slate-400 dark:bg-atlas-secondary'
                    }`}
                  >
                    <Flame className="h-3 w-3" /> {pStreak}d
                  </span>
                  {isNext && (
                    <span className="rounded-full bg-atlas-gold/20 px-2 py-0.5 text-[10px] font-bold uppercase text-atlas-gold">
                      Next
                    </span>
                  )}
                  {isCurrent && !isNext && (
                    <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-sky-400">
                      Now
                    </span>
                  )}
                </div>
              </div>

              <p className="my-3 text-2xl font-bold tabular-nums">{formatTimeShort(selectedDateSchedule[key])}</p>

              <button
                onClick={() => togglePrayer(key)}
                className={`flex w-full items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold transition ${
                  completed
                    ? 'bg-sky-500 text-white hover:bg-sky-600'
                    : 'border border-slate-300 hover:border-sky-500 dark:border-slate-700'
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
            <BarChart3 className="h-4 w-4 text-sky-500" /> Prayer Consistency
          </h3>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-slate-100 p-3 dark:bg-atlas-secondary">
              <p className="text-xl font-bold text-sky-500">{todayCompleted}/5</p>
              <p className="text-[11px] text-slate-500">{isSelectedToday ? 'Today' : selectedDate.slice(5)}</p>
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
                <Bar dataKey="prayers" fill="#2596FF" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
        </>
      )}

      {/* Date-Wise Prayer Progress Calendar Modal */}
      <Modal
        open={calendarOpen}
        onClose={() => setCalendarOpen(false)}
        title="Namaz Progress Calendar"
        subtitle="Tap any date to view or update its 5 daily prayers."
        maxWidth="max-w-xl"
      >
        {(() => {
          const firstDay = new Date(calYear, calMonth, 1).getDay();
          const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
          const monthTitle = new Date(calYear, calMonth, 1).toLocaleDateString(undefined, {
            month: 'long',
            year: 'numeric',
          });
          const logMap: Record<string, PrayerLog> = {};
          historyLogs.forEach((l) => {
            logMap[l.prayer_date] = l;
          });

          const cells: Array<{ day: number | null; iso?: string }> = [];
          for (let i = 0; i < firstDay; i++) cells.push({ day: null });
          for (let d = 1; d <= daysInMonth; d++) {
            const iso = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            cells.push({ day: d, iso });
          }

          return (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => shiftCalendarMonth(-1)}
                  className="rounded-xl border border-sky-950/10 p-2 hover:bg-sky-50 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <p className="text-sm font-bold">{monthTitle}</p>
                <button
                  type="button"
                  onClick={() => shiftCalendarMonth(1)}
                  className="rounded-xl border border-sky-950/10 p-2 hover:bg-sky-50 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold uppercase text-slate-400">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((wd) => (
                  <div key={wd}>{wd}</div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {cells.map((cell, idx) => {
                  if (!cell.day || !cell.iso) {
                    return <div key={`empty-${idx}`} className="h-14 rounded-xl" />;
                  }
                  const isFuture = cell.iso > today;
                  const log = logMap[cell.iso];
                  const count = log ? PRAYERS.filter((p) => log[p]).length : 0;
                  const isSelected = cell.iso === selectedDate;

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      disabled={isFuture}
                      onClick={() => {
                        setSelectedDate(cell.iso!);
                        setCalendarOpen(false);
                      }}
                      className={`flex h-14 flex-col items-center justify-center rounded-xl border text-xs transition ${
                        isSelected
                          ? 'ring-2 ring-sky-500 ring-offset-1 dark:ring-offset-atlas-card '
                          : ''
                      }${
                        isFuture
                          ? 'cursor-not-allowed border-transparent bg-slate-50/50 text-slate-300 dark:bg-atlas-secondary/30 dark:text-slate-600'
                          : count === 5
                            ? 'border-[#0284C7] bg-[#0284C7] text-white shadow-sm hover:brightness-105'
                            : count > 0
                              ? 'border-sky-300/60 bg-sky-50 text-sky-900 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-100'
                              : 'border-slate-200/80 bg-white text-slate-700 hover:border-sky-300 dark:border-slate-800 dark:bg-atlas-secondary dark:text-slate-300'
                      }`}
                    >
                      <span className="font-bold leading-none">{cell.day}</span>
                      {!isFuture && (
                        <>
                          <span
                            className={`mt-1 text-[10px] font-bold leading-none ${
                              count === 5
                                ? 'text-sky-100'
                                : count > 0
                                  ? 'text-sky-600 dark:text-sky-300'
                                  : 'text-slate-400'
                            }`}
                          >
                            {count}/5
                          </span>
                          <div className="mt-1 flex gap-0.5">
                            {PRAYERS.map((p) => (
                              <span
                                key={p}
                                className={`h-1 w-1 rounded-full ${
                                  log?.[p]
                                    ? count === 5
                                      ? 'bg-white'
                                      : 'bg-sky-500'
                                    : count === 5
                                      ? 'bg-white/30'
                                      : 'bg-slate-200 dark:bg-slate-700'
                                }`}
                              />
                            ))}
                          </div>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-4 border-t border-sky-950/10 pt-3 text-[11px] text-slate-500 dark:border-slate-800">
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded bg-[#0284C7]" /> 5/5 Complete
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded border border-sky-300 bg-sky-100" /> 1–4/5 Partial
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded border border-slate-200 bg-white" /> 0/5 Missed
                </span>
              </div>
            </div>
          );
        })()}
      </Modal>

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
              className="h-4 w-4 accent-sky-500"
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

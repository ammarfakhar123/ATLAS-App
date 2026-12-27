import {
  CalculationMethod,
  Coordinates,
  Madhab,
  PrayerTimes,
  Qibla,
} from 'adhan';
import type { AsrMethodName, CalculationMethodName } from '@/types/database';

export interface CityPreset {
  city: string;
  country: string;
  latitude: number;
  longitude: number;
  timezone: string;
  defaultMethod: CalculationMethodName;
}

export const CITY_PRESETS: CityPreset[] = [
  // Pakistan
  { city: 'Lahore', country: 'Pakistan', latitude: 31.5204, longitude: 74.3587, timezone: 'Asia/Karachi', defaultMethod: 'Karachi' },
  { city: 'Karachi', country: 'Pakistan', latitude: 24.8607, longitude: 67.0011, timezone: 'Asia/Karachi', defaultMethod: 'Karachi' },
  { city: 'Islamabad', country: 'Pakistan', latitude: 33.6844, longitude: 73.0479, timezone: 'Asia/Karachi', defaultMethod: 'Karachi' },
  { city: 'Rawalpindi', country: 'Pakistan', latitude: 33.5651, longitude: 73.0169, timezone: 'Asia/Karachi', defaultMethod: 'Karachi' },
  { city: 'Faisalabad', country: 'Pakistan', latitude: 31.4504, longitude: 73.135, timezone: 'Asia/Karachi', defaultMethod: 'Karachi' },
  { city: 'Multan', country: 'Pakistan', latitude: 30.1575, longitude: 71.5249, timezone: 'Asia/Karachi', defaultMethod: 'Karachi' },
  { city: 'Peshawar', country: 'Pakistan', latitude: 34.0151, longitude: 71.5249, timezone: 'Asia/Karachi', defaultMethod: 'Karachi' },
  { city: 'Quetta', country: 'Pakistan', latitude: 30.1798, longitude: 66.975, timezone: 'Asia/Karachi', defaultMethod: 'Karachi' },
  { city: 'Sialkot', country: 'Pakistan', latitude: 32.4945, longitude: 74.5229, timezone: 'Asia/Karachi', defaultMethod: 'Karachi' },
  // International
  { city: 'Makkah', country: 'Saudi Arabia', latitude: 21.4225, longitude: 39.8262, timezone: 'Asia/Riyadh', defaultMethod: 'UmmAlQura' },
  { city: 'Madinah', country: 'Saudi Arabia', latitude: 24.4672, longitude: 39.6112, timezone: 'Asia/Riyadh', defaultMethod: 'UmmAlQura' },
  { city: 'Dubai', country: 'UAE', latitude: 25.2048, longitude: 55.2708, timezone: 'Asia/Dubai', defaultMethod: 'Dubai' },
  { city: 'London', country: 'United Kingdom', latitude: 51.5072, longitude: -0.1276, timezone: 'Europe/London', defaultMethod: 'MuslimWorldLeague' },
  { city: 'New York', country: 'United States', latitude: 40.7128, longitude: -74.006, timezone: 'America/New_York', defaultMethod: 'NorthAmerica' },
  { city: 'Toronto', country: 'Canada', latitude: 43.6532, longitude: -79.3832, timezone: 'America/Toronto', defaultMethod: 'NorthAmerica' },
  { city: 'Istanbul', country: 'Turkey', latitude: 41.0082, longitude: 28.9784, timezone: 'Europe/Istanbul', defaultMethod: 'Turkey' },
  { city: 'Kuala Lumpur', country: 'Malaysia', latitude: 3.139, longitude: 101.6869, timezone: 'Asia/Kuala_Lumpur', defaultMethod: 'Singapore' },
  { city: 'Cairo', country: 'Egypt', latitude: 30.0444, longitude: 31.2357, timezone: 'Africa/Cairo', defaultMethod: 'Egyptian' },
  { city: 'Sydney', country: 'Australia', latitude: -33.8688, longitude: 151.2093, timezone: 'Australia/Sydney', defaultMethod: 'MuslimWorldLeague' },
];

export const CALCULATION_METHODS: { value: CalculationMethodName; label: string }[] = [
  { value: 'Karachi', label: 'University of Islamic Sciences, Karachi (Pakistan)' },
  { value: 'MuslimWorldLeague', label: 'Muslim World League (MWL)' },
  { value: 'NorthAmerica', label: 'ISNA (North America)' },
  { value: 'UmmAlQura', label: 'Umm al-Qura University, Makkah' },
  { value: 'Egyptian', label: 'Egyptian General Authority of Survey' },
  { value: 'Dubai', label: 'Dubai' },
  { value: 'Qatar', label: 'Qatar' },
  { value: 'Kuwait', label: 'Kuwait' },
  { value: 'MoonsightingCommittee', label: 'Moonsighting Committee Worldwide' },
  { value: 'Singapore', label: 'Singapore / Malaysia' },
  { value: 'Tehran', label: 'Institute of Geophysics, Tehran' },
  { value: 'Turkey', label: 'Diyanet İşleri Başkanlığı, Turkey' },
];

export type PrayerKey = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export interface DailyPrayerSchedule {
  fajr: Date;
  sunrise: Date;
  dhuhr: Date;
  asr: Date;
  maghrib: Date;
  isha: Date;
  currentPrayer: PrayerKey | null;
  nextPrayer: PrayerKey;
  nextPrayerTime: Date;
  qiblaDirection: number;
}

function getCalculationParams(method: CalculationMethodName, asrMethod: AsrMethodName) {
  const methodMap: Record<CalculationMethodName, () => ReturnType<typeof CalculationMethod.Karachi>> = {
    Karachi: CalculationMethod.Karachi,
    MuslimWorldLeague: CalculationMethod.MuslimWorldLeague,
    NorthAmerica: CalculationMethod.NorthAmerica,
    UmmAlQura: CalculationMethod.UmmAlQura,
    Egyptian: CalculationMethod.Egyptian,
    Dubai: CalculationMethod.Dubai,
    Qatar: CalculationMethod.Qatar,
    Kuwait: CalculationMethod.Kuwait,
    MoonsightingCommittee: CalculationMethod.MoonsightingCommittee,
    Singapore: CalculationMethod.Singapore,
    Tehran: CalculationMethod.Tehran,
    Turkey: CalculationMethod.Turkey,
  };
  const params = (methodMap[method] || CalculationMethod.Karachi)();
  params.madhab = asrMethod === 'Hanafi' ? Madhab.Hanafi : Madhab.Shafi;
  return params;
}

export function calculatePrayerSchedule(
  latitude: number,
  longitude: number,
  method: CalculationMethodName = 'Karachi',
  asrMethod: AsrMethodName = 'Hanafi',
  date: Date = new Date()
): DailyPrayerSchedule {
  const coords = new Coordinates(latitude, longitude);
  const params = getCalculationParams(method, asrMethod);
  const times = new PrayerTimes(coords, date, params);
  const qiblaDirection = Qibla(coords);

  const now = date.getTime();
  const ordered: { key: PrayerKey; time: Date }[] = [
    { key: 'fajr', time: times.fajr },
    { key: 'dhuhr', time: times.dhuhr },
    { key: 'asr', time: times.asr },
    { key: 'maghrib', time: times.maghrib },
    { key: 'isha', time: times.isha },
  ];

  let currentPrayer: PrayerKey | null = null;
  let nextPrayer: PrayerKey = 'fajr';
  let nextPrayerTime: Date;

  const upcoming = ordered.find((p) => p.time.getTime() > now);
  if (upcoming) {
    nextPrayer = upcoming.key;
    nextPrayerTime = upcoming.time;
    const idx = ordered.findIndex((p) => p.key === upcoming.key);
    if (idx > 0) {
      currentPrayer = ordered[idx - 1].key;
    }
  } else {
    currentPrayer = 'isha';
    const tomorrow = new Date(date);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowTimes = new PrayerTimes(coords, tomorrow, params);
    nextPrayer = 'fajr';
    nextPrayerTime = tomorrowTimes.fajr;
  }

  return {
    fajr: times.fajr,
    sunrise: times.sunrise,
    dhuhr: times.dhuhr,
    asr: times.asr,
    maghrib: times.maghrib,
    isha: times.isha,
    currentPrayer,
    nextPrayer,
    nextPrayerTime,
    qiblaDirection,
  };
}

export function formatPrayerName(key: PrayerKey): string {
  const labels: Record<PrayerKey, string> = {
    fajr: 'Fajr',
    dhuhr: 'Dhuhr',
    asr: 'Asr',
    maghrib: 'Maghrib',
    isha: 'Isha',
  };
  return labels[key];
}

export function formatCountdown(targetDate: Date, now: Date = new Date()): string {
  const diffMs = Math.max(0, targetDate.getTime() - now.getTime());
  const totalSeconds = Math.floor(diffMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
}

export function formatTimeShort(date: Date): string {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function getCompassCardinal(degrees: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(((degrees % 360) / 45)) % 8;
  return dirs[idx];
}

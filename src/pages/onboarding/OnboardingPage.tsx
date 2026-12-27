import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapPin, Compass, CheckCircle2, Sparkles, Loader2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { CALCULATION_METHODS, CITY_PRESETS } from '@/lib/prayer';
import type { AsrMethodName, CalculationMethodName } from '@/types/database';
import { getTodayISO } from '@/lib/utils';
import { AtlasLogo } from '@/components/ui/AtlasLogo';

export const OnboardingPage: React.FC = () => {
  const { user, profile, refreshUserData } = useAuth();
  const { success, error: showError } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [selectedCity, setSelectedCity] = useState('Lahore');
  const [country, setCountry] = useState('Pakistan');
  const [latitude, setLatitude] = useState(31.5204);
  const [longitude, setLongitude] = useState(74.3587);
  const [timezone, setTimezone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Karachi');
  const [calcMethod, setCalcMethod] = useState<CalculationMethodName>('Karachi');
  const [asrMethod, setAsrMethod] = useState<AsrMethodName>('Hanafi');
  const [currency, setCurrency] = useState('PKR');
  const [addSampleData, setAddSampleData] = useState(false);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleCitySelect = (cityName: string) => {
    const preset = CITY_PRESETS.find((c) => c.city === cityName);
    if (preset) {
      setSelectedCity(preset.city);
      setCountry(preset.country);
      setLatitude(preset.latitude);
      setLongitude(preset.longitude);
      setTimezone(preset.timezone);
      setCalcMethod(preset.defaultMethod);
    }
  };

  const detectLocation = () => {
    if (!navigator.geolocation) {
      showError('Geolocation is not supported by your browser. Please pick your city manually.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(Number(pos.coords.latitude.toFixed(4)));
        setLongitude(Number(pos.coords.longitude.toFixed(4)));
        setLocating(false);
        success('Location detected! Accurate Namaz timings and Qibla direction are ready.');
      },
      () => {
        setLocating(false);
        showError('Location permission denied. You can select your city manually below.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      const [p1, p2, p3] = await Promise.all([
        supabase.from('profiles').upsert({
          id: user.id,
          full_name: fullName.trim() || user.email?.split('@')[0] || 'User',
          email: user.email || '',
          city: selectedCity,
          country,
          timezone,
          onboarding_completed: true,
        }),
        supabase.from('prayer_settings').upsert(
          {
            user_id: user.id,
            city: selectedCity,
            country,
            latitude,
            longitude,
            calculation_method: calcMethod,
            asr_method: asrMethod,
          },
          { onConflict: 'user_id' }
        ),
        supabase.from('user_preferences').upsert(
          {
            user_id: user.id,
            currency,
          },
          { onConflict: 'user_id' }
        ),
      ]);

      if (p1.error) throw p1.error;
      if (p2.error) throw p2.error;
      if (p3.error) throw p3.error;

      // Optional clearly labeled onboarding examples
      if (addSampleData) {
        const today = getTodayISO();
        await Promise.all([
          supabase.from('tasks').insert([
            {
              user_id: user.id,
              title: '[Example] Review weekly goals in ATLAS',
              description: 'Optional onboarding example task — feel free to edit or delete.',
              priority: 'medium',
              category: 'Personal',
              due_date: today,
              status: 'todo',
            },
            {
              user_id: user.id,
              title: '[Example] Complete daily Azkar after Fajr',
              description: 'Optional onboarding example task.',
              priority: 'high',
              category: 'Islamic',
              due_date: today,
              status: 'todo',
            },
          ]),
          supabase.from('habits').insert([
            { user_id: user.id, name: 'Wake up for Fajr', category: 'Islamic', color: '#10B981' },
            { user_id: user.id, name: 'Drink 8 glasses of water', category: 'Health', color: '#38BDF8' },
            { user_id: user.id, name: 'Read 20 minutes', category: 'Personal', color: '#D4A84F' },
          ]),
        ]);
      }

      await refreshUserData();
      success('Welcome to ATLAS! Your workspace is ready.');
      navigate('/dashboard');
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to save onboarding settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F6FBF8] p-4 dark:bg-atlas-bg">
      <div className="w-full max-w-2xl">
        <div className="mb-6 flex flex-col items-center text-center">
          <AtlasLogo size="xl" />
          <h1 className="mt-3 text-2xl font-bold text-[#0B1F16] dark:text-white">Welcome to ATLAS</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-atlas-muted">
            Personalize your profile, location for accurate Namaz timings, and workspace preferences.
          </p>
        </div>

        <form onSubmit={handleComplete} className="atlas-card space-y-6 p-6 sm:p-8">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Full Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your name"
                className="atlas-input"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Preferred Currency
              </label>
              <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="atlas-input">
                <option value="PKR">PKR — Pakistani Rupee</option>
                <option value="USD">USD — US Dollar</option>
                <option value="GBP">GBP — British Pound</option>
                <option value="EUR">EUR — Euro</option>
                <option value="AED">AED — UAE Dirham</option>
                <option value="SAR">SAR — Saudi Riyal</option>
              </select>
            </div>
          </div>

          {/* Location & Namaz Setup */}
          <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                <Compass className="h-4 w-4" />
                Location &amp; Namaz Calculation
              </div>
              <button
                type="button"
                onClick={detectLocation}
                disabled={locating}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-600 transition hover:bg-emerald-500/25 dark:text-emerald-400"
              >
                {locating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MapPin className="h-3.5 w-3.5" />}
                Use My GPS Location
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Select City (Manual Fallback)
                </label>
                <select
                  value={selectedCity}
                  onChange={(e) => handleCitySelect(e.target.value)}
                  className="atlas-input"
                >
                  {CITY_PRESETS.map((c) => (
                    <option key={`${c.city}-${c.country}`} value={c.city}>
                      {c.city}, {c.country}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Asr Juristic Method
                </label>
                <select
                  value={asrMethod}
                  onChange={(e) => setAsrMethod(e.target.value as AsrMethodName)}
                  className="atlas-input"
                >
                  <option value="Hanafi">Hanafi (Standard in Pakistan / South Asia)</option>
                  <option value="Shafi">Shafi / Maliki / Hanbali</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Calculation Method
              </label>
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

            <p className="text-xs text-slate-500 dark:text-atlas-muted">
              Coordinates: {latitude}, {longitude} • Timezone: {timezone}
            </p>
          </div>

          {/* Optional Onboarding Sample Data */}
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-4 transition hover:border-atlas-gold/40 dark:border-slate-800">
            <input
              type="checkbox"
              checked={addSampleData}
              onChange={(e) => setAddSampleData(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-atlas-gold"
            />
            <div>
              <span className="flex items-center gap-1.5 text-sm font-medium text-slate-900 dark:text-white">
                <Sparkles className="h-4 w-4 text-atlas-gold" />
                Include optional starter examples
              </span>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-atlas-muted">
                Adds 2 clearly labeled example tasks and 3 starter habits to help you explore ATLAS. Leave unchecked for a completely blank workspace.
              </p>
            </div>
          </label>

          <button type="submit" disabled={saving} className="atlas-btn-primary w-full py-3">
            <CheckCircle2 className="h-4 w-4" />
            {saving ? 'Setting up your workspace...' : 'Launch ATLAS Dashboard'}
          </button>
        </form>
      </div>
    </div>
  );
};

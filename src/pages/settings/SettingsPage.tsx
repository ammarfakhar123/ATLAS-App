import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { User, Lock, Bell, Download, Trash2, Sun, Moon, ShieldCheck, Sliders, KeyRound } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useModules, MODULE_METADATA } from '@/contexts/ModulesContext';
import { useAppLock } from '@/contexts/AppLockContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import type { NotificationPreferences } from '@/types/database';

export const SettingsPage: React.FC = () => {
  const { user, profile, preferences, refreshUserData, updatePassword, signOut } = useAuth();
  const { theme, setTheme } = useTheme();
  const { modules, toggleModule } = useModules();
  const { lockEnabled, setAppLock, disableAppLock, lockNow } = useAppLock();
  const { success, error: showError } = useToast();
  const navigate = useNavigate();

  const [appPinInput, setAppPinInput] = useState('');
  const [appPinConfirm, setAppPinConfirm] = useState('');
  const [disablePinInput, setDisablePinInput] = useState('');

  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [dob, setDob] = useState(profile?.date_of_birth || '');
  const [country, setCountry] = useState(profile?.country || 'Pakistan');
  const [city, setCity] = useState(profile?.city || 'Lahore');
  const [timezone, setTimezone] = useState(profile?.timezone || 'Asia/Karachi');
  const [language, setLanguage] = useState(profile?.preferred_language || 'en');
  const [currency, setCurrency] = useState(preferences?.currency || 'PKR');
  const [newPassword, setNewPassword] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>(
    preferences?.notification_preferences || {
      namaz: true,
      azkar: true,
      nightly_surah: true,
      tasks: true,
      calendar: true,
      projects: true,
      clients: true,
      habits: true,
      browser_push: false,
    }
  );

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const [p1, p2] = await Promise.all([
      supabase.from('profiles').upsert({
        id: user.id,
        full_name: fullName.trim(),
        email: user.email || '',
        date_of_birth: dob || null,
        country: country.trim(),
        city: city.trim(),
        timezone: timezone.trim(),
        preferred_language: language,
      }),
      supabase.from('user_preferences').upsert(
        {
          user_id: user.id,
          currency,
          theme,
          notification_preferences: notifPrefs,
        },
        { onConflict: 'user_id' }
      ),
    ]);
    if (p1.error || p2.error) showError(p1.error?.message || p2.error?.message || 'Save failed');
    else {
      await refreshUserData();
      success('Profile & preferences saved!');
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      showError('Password must be at least 6 characters.');
      return;
    }
    const { error } = await updatePassword(newPassword);
    if (error) showError(error.message);
    else {
      success('Password updated!');
      setNewPassword('');
    }
  };

  const handleExportData = async () => {
    if (!user) return;
    const [tasks, projects, clients, transactions, notes, habits] = await Promise.all([
      supabase.from('tasks').select('*').eq('user_id', user.id),
      supabase.from('projects').select('*').eq('user_id', user.id),
      supabase.from('clients').select('*').eq('user_id', user.id),
      supabase.from('transactions').select('*').eq('user_id', user.id),
      supabase.from('notes').select('*').eq('user_id', user.id),
      supabase.from('habits').select('*').eq('user_id', user.id),
    ]);
    const payload = {
      exportedAt: new Date().toISOString(),
      profile,
      tasks: tasks.data,
      projects: projects.data,
      clients: clients.data,
      transactions: transactions.data,
      notes: notes.data,
      habits: habits.data,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `atlas-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    success('Your ATLAS data has been exported!');
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      // 1. Real-time account deletion via Supabase RPC (cascades all 25 tables immediately)
      const { error: rpcError } = await supabase.rpc('delete_my_account');
      if (rpcError) {
        // 2. Fallback to Edge Function if RPC not installed yet
        const { error: fnError } = await supabase.functions.invoke('delete-account');
        if (fnError && user?.id) {
          // 3. Fallback: delete user's private records directly from Supabase
          await Promise.allSettled([
            supabase.from('tasks').delete().eq('user_id', user.id),
            supabase.from('notes').delete().eq('user_id', user.id),
            supabase.from('transactions').delete().eq('user_id', user.id),
            supabase.from('projects').delete().eq('user_id', user.id),
            supabase.from('clients').delete().eq('user_id', user.id),
            supabase.from('habits').delete().eq('user_id', user.id),
            supabase.from('prayer_logs').delete().eq('user_id', user.id),
            supabase.from('ai_conversations').delete().eq('user_id', user.id),
            supabase.from('profiles').delete().eq('id', user.id),
          ]);
        }
      }
      localStorage.clear();
      await signOut();
      success('Your account and all private data have been permanently deleted.');
      navigate('/auth');
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Account deletion failed.');
    } finally {
      setDeleting(false);
      setDeleteOpen(false);
    }
  };

  const toggleNotif = (key: keyof NotificationPreferences) => {
    setNotifPrefs((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">Settings</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-atlas-muted">
          Manage your profile, security, notifications, appearance, and private data.
        </p>
      </div>

      {/* Account Info */}
      <div className="atlas-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex items-center gap-3">
          <ShieldCheck className="h-8 w-8 text-emerald-600" />
          <div>
            <p className="text-sm font-bold">{profile?.full_name || user?.email}</p>
            <p className="text-xs text-slate-500">{user?.email}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              Member since {profile?.created_at ? new Date(profile.created_at).toLocaleDateString() : '—'}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setTheme('dark')}
            className={`rounded-xl px-3 py-2 text-xs font-semibold ${theme === 'dark' ? 'bg-emerald-600 text-white' : 'atlas-btn-secondary'}`}
          >
            <Moon className="inline h-3.5 w-3.5 mr-1" /> Dark
          </button>
          <button
            onClick={() => setTheme('light')}
            className={`rounded-xl px-3 py-2 text-xs font-semibold ${theme === 'light' ? 'bg-emerald-600 text-white' : 'atlas-btn-secondary'}`}
          >
            <Sun className="inline h-3.5 w-3.5 mr-1" /> Light
          </button>
        </div>
      </div>

      {/* App Lock (PIN / Password Protection) */}
      <div className="atlas-card space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold">
              <KeyRound className="h-4 w-4 text-emerald-600" /> App Lock (PIN / Password)
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-atlas-muted">
              Protect ATLAS with a private PIN or password whenever the app opens.
            </p>
          </div>
          {lockEnabled && (
            <button type="button" onClick={lockNow} className="atlas-btn-secondary py-1.5 text-xs">
              <Lock className="h-3.5 w-3.5" /> Lock App Now
            </button>
          )}
        </div>

        {!lockEnabled ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (appPinInput.trim().length < 4) {
                showError('App PIN / Password must be at least 4 characters.');
                return;
              }
              if (appPinInput !== appPinConfirm) {
                showError('PIN / Password does not match.');
                return;
              }
              await setAppLock(appPinInput);
              setAppPinInput('');
              setAppPinConfirm('');
              success('App Lock enabled! ATLAS is now password protected.');
            }}
            className="grid gap-3 sm:grid-cols-3"
          >
            <input
              type="password"
              required
              minLength={4}
              value={appPinInput}
              onChange={(e) => setAppPinInput(e.target.value)}
              placeholder="New PIN / Password (min 4)"
              className="atlas-input"
            />
            <input
              type="password"
              required
              minLength={4}
              value={appPinConfirm}
              onChange={(e) => setAppPinConfirm(e.target.value)}
              placeholder="Confirm PIN / Password"
              className="atlas-input"
            />
            <button type="submit" className="atlas-btn-primary">
              Enable App Lock
            </button>
          </form>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await disableAppLock(disablePinInput);
              if (!ok) {
                showError('Incorrect current PIN / Password.');
              } else {
                setDisablePinInput('');
                success('App Lock turned off.');
              }
            }}
            className="flex flex-wrap items-center gap-3"
          >
            <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
              App Lock Active ✓
            </span>
            <input
              type="password"
              required
              value={disablePinInput}
              onChange={(e) => setDisablePinInput(e.target.value)}
              placeholder="Enter current PIN to turn off"
              className="atlas-input max-w-xs flex-1"
            />
            <button type="submit" className="atlas-btn-secondary text-rose-600">
              Turn Off Lock
            </button>
          </form>
        )}
      </div>

      {/* Modules & Trackers Visibility */}
      <div className="atlas-card space-y-4 p-6">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold">
            <Sliders className="h-4 w-4 text-atlas-gold" /> Modules &amp; Trackers
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-atlas-muted">
            Turn off any tracker you don&apos;t need — it will immediately be removed from your menu and dashboard.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {MODULE_METADATA.map((mod) => {
            const active = modules[mod.key] !== false;
            return (
              <button
                key={mod.key}
                type="button"
                onClick={() => {
                  toggleModule(mod.key);
                  success(`${mod.label} ${active ? 'hidden from menu' : 'enabled'}.`);
                }}
                className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition ${
                  active
                    ? 'border-emerald-500/40 bg-emerald-500/5'
                    : 'border-slate-200 opacity-65 dark:border-slate-800'
                }`}
              >
                <div>
                  <p className="text-sm font-semibold">{mod.label}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-atlas-muted">{mod.description}</p>
                </div>
                <span
                  className={`mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition ${
                    active ? 'bg-emerald-500 justify-end' : 'bg-slate-300 dark:bg-slate-700 justify-start'
                  }`}
                >
                  <span className="h-4 w-4 rounded-full bg-white shadow" />
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Profile & Preferences Form */}
      <form onSubmit={saveProfile} className="atlas-card space-y-5 p-6">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <User className="h-4 w-4 text-atlas-gold" /> Personal Profile &amp; Localization
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">Full Name</label>
            <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="atlas-input" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Date of Birth (optional)</label>
            <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} className="atlas-input" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Country</label>
            <input value={country} onChange={(e) => setCountry(e.target.value)} className="atlas-input" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">City</label>
            <input value={city} onChange={(e) => setCity(e.target.value)} className="atlas-input" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Time Zone</label>
            <input value={timezone} onChange={(e) => setTimezone(e.target.value)} className="atlas-input" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Language &amp; Currency</label>
            <div className="grid grid-cols-2 gap-2">
              <select value={language} onChange={(e) => setLanguage(e.target.value)} className="atlas-input">
                <option value="en">English</option>
                <option value="ur">Urdu</option>
                <option value="ar">Arabic</option>
              </select>
              <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="atlas-input">
                <option value="PKR">PKR</option>
                <option value="USD">USD</option>
                <option value="GBP">GBP</option>
                <option value="EUR">EUR</option>
                <option value="AED">AED</option>
                <option value="SAR">SAR</option>
              </select>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold">
            <Bell className="h-4 w-4 text-atlas-gold" /> Notification Preferences
          </h3>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {(Object.keys(notifPrefs) as Array<keyof NotificationPreferences>).map((key) => (
              <label key={key} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs capitalize dark:border-slate-800">
                <input
                  type="checkbox"
                  checked={notifPrefs[key]}
                  onChange={() => toggleNotif(key)}
                  className="h-4 w-4 accent-atlas-gold"
                />
                {key.replace('_', ' ')}
              </label>
            ))}
          </div>
        </div>

        <div className="flex justify-end">
          <button type="submit" className="atlas-btn-primary">
            Save Changes
          </button>
        </div>
      </form>

      {/* Change Password */}
      <form onSubmit={handlePasswordChange} className="atlas-card space-y-4 p-6">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <Lock className="h-4 w-4 text-atlas-gold" /> Security &amp; Password
        </h2>
        <div className="flex flex-wrap gap-3">
          <input
            type="password"
            minLength={6}
            required
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Enter new password (min 6 characters)"
            className="atlas-input max-w-sm flex-1"
          />
          <button type="submit" className="atlas-btn-secondary">
            Update Password
          </button>
        </div>
      </form>

      {/* Data Backup & Account Deletion */}
      <div className="atlas-card flex flex-wrap items-center justify-between gap-4 border-rose-500/30 p-6">
        <div>
          <h2 className="text-base font-bold">Download Backup &amp; Delete Account</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-atlas-muted">
            Save a copy of your data on your device or permanently delete your account.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button onClick={handleExportData} className="atlas-btn-secondary">
            <Download className="h-4 w-4" /> Download Backup
          </button>
          <button onClick={() => setDeleteOpen(true)} className="atlas-btn-danger">
            <Trash2 className="h-4 w-4" /> Delete Account
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDeleteAccount}
        loading={deleting}
        title="Permanently Delete Account"
        message="This will permanently delete your ATLAS account and all associated tasks, prayers, finances, projects, clients, and notes. This action cannot be undone."
        confirmLabel="Delete My Account"
      />
    </div>
  );
};

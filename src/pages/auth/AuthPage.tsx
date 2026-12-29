import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Mail, Lock, User, ArrowRight, ShieldCheck, AlertTriangle, Sparkles, MoonStar, CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { AtlasLogo } from '@/components/ui/AtlasLogo';

type AuthMode = 'login' | 'signup' | 'forgot' | 'reset';

export const AuthPage: React.FC<{ initialMode?: AuthMode }> = ({ initialMode = 'login' }) => {
  const { signInWithGoogle, signInWithEmail, signUpWithEmail, sendPasswordReset, updatePassword, isConfigured } = useAuth();
  const { success, error: showError } = useToast();
  const navigate = useNavigate();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);

    try {
      if (mode === 'login') {
        const { error } = await signInWithEmail(email, password);
        if (error) throw error;
        success('Welcome back to ATLAS!');
        navigate('/dashboard');
      } else if (mode === 'signup') {
        if (!fullName.trim()) throw new Error('Please enter your full name.');
        if (password.length < 6) throw new Error('Password must be at least 6 characters.');
        const { error } = await signUpWithEmail(email, password, fullName.trim());
        if (error) throw error;
        success('Account created! Please verify your email if confirmation is enabled, or sign in.');
        navigate('/dashboard');
      } else if (mode === 'forgot') {
        const { error } = await sendPasswordReset(email);
        if (error) throw error;
        success('Password reset link sent to your email.');
        setMode('login');
      } else if (mode === 'reset') {
        if (password.length < 6) throw new Error('Password must be at least 6 characters.');
        if (password !== confirmPassword) throw new Error('Passwords do not match.');
        const { error } = await updatePassword(password);
        if (error) throw error;
        success('Password updated successfully!');
        navigate('/dashboard');
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setSubmitting(true);
    const { error } = await signInWithGoogle();
    if (error) {
      showError(error.message);
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-[#F6FBF8] dark:bg-atlas-bg">
      {/* Left Brand Showcase — High-contrast Emerald-to-Lime Gradient matching ATLAS Logo */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#034C29] via-[#077A41] to-[#0FA958] p-12 text-white lg:flex lg:w-1/2">
        <div className="pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-[#84E148]/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-[#A3E635]/20 blur-3xl" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white p-1.5 shadow-lg">
            <img src="/atlas-logo.png" alt="ATLAS Logo" className="h-full w-full object-contain" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-widest text-white">ATLAS</h1>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#C6F68D]">Personal AI Operating System</p>
          </div>
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <h2 className="text-4xl font-bold leading-tight text-white">
            One intelligent command center for your <span className="text-[#C6F68D]">entire life</span>.
          </h2>
          <p className="text-base leading-relaxed text-emerald-50/90">
            Manage daily Namaz &amp; Azkar, tasks, projects, business clients, personal finances, university studies, habits, and your private AI voice assistant — all in one place.
          </p>

          <div className="grid grid-cols-1 gap-3 pt-2">
            {[
              { icon: MoonStar, text: 'Location-based Namaz timings, Daily Azkar, Tasbih & Nightly Surah Al-Baqarah', color: 'text-[#C6F68D]' },
              { icon: Sparkles, text: 'Smart voice & chat AI assistant in English and Roman Urdu', color: 'text-[#C6F68D]' },
              { icon: ShieldCheck, text: 'Private, encrypted cloud sync across iPhone, Android & Desktop', color: 'text-[#C6F68D]' },
            ].map((feat, idx) => (
              <div key={idx} className="flex items-start gap-3 rounded-xl border border-white/20 bg-white/10 p-3.5 backdrop-blur-sm">
                <feat.icon className={`mt-0.5 h-5 w-5 shrink-0 ${feat.color}`} />
                <span className="text-sm text-white/95">{feat.text}</span>
              </div>
            ))}
          </div>
        </div>

        <p className="relative z-10 text-xs text-emerald-100/75">
          © {new Date().getFullYear()} ATLAS Personal AI OS. Private, encrypted, and built for daily excellence.
        </p>
      </div>

      {/* Right Auth Form (Edge-to-edge native feel on mobile, card on desktop) */}
      <div className="flex flex-1 flex-col items-center justify-center px-5 py-8 pt-[calc(2rem+env(safe-area-inset-top))] sm:p-10">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md space-y-6"
        >
          <div className="flex flex-col items-center text-center lg:hidden">
            <AtlasLogo size="xl" />
            <span className="mt-2.5 bg-gradient-to-r from-[#046A38] via-[#0FA958] to-[#52C42E] bg-clip-text text-xl font-extrabold tracking-widest text-transparent">
              ATLAS
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-widest text-emerald-700/80 dark:text-emerald-400">
              Personal AI OS
            </span>
          </div>

          {!isConfigured && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-700 dark:text-amber-300">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Supabase Environment Not Configured
              </div>
              <p className="mt-1.5 leading-relaxed">
                Copy <code className="rounded bg-black/10 px-1 py-0.5 dark:bg-white/10">.env.example</code> to{' '}
                <code className="rounded bg-black/10 px-1 py-0.5 dark:bg-white/10">.env</code>, add your{' '}
                <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, and run{' '}
                <code>supabase/migrations/001_initial_schema.sql</code> in Supabase SQL Editor.
              </p>
            </div>
          )}

          <div className="atlas-card p-7 sm:p-8">
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
                {mode === 'login' && 'Sign in to ATLAS'}
                {mode === 'signup' && 'Create your ATLAS account'}
                {mode === 'forgot' && 'Reset your password'}
                {mode === 'reset' && 'Set a new password'}
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-atlas-muted">
                {mode === 'login' && 'Access your private personal operating system.'}
                {mode === 'signup' && 'Start organizing your deen, work, studies & finances.'}
                {mode === 'forgot' && 'We will email you a secure password recovery link.'}
                {mode === 'reset' && 'Choose a strong password for your account.'}
              </p>
            </div>

            {(mode === 'login' || mode === 'signup') && (
              <>
                <button
                  type="button"
                  onClick={handleGoogle}
                  disabled={submitting}
                  className="atlas-btn-secondary w-full justify-center py-3 font-semibold"
                >
                  <svg className="h-5 w-5" viewBox="0 0 24 24">
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  </svg>
                  Continue with Google
                </button>

                <div className="my-5 flex items-center gap-3">
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                  <span className="text-xs font-medium uppercase tracking-wider text-slate-400">or with email</span>
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                </div>
              </>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ammar Khan"
                      className="atlas-input pl-10"
                    />
                  </div>
                </div>
              )}

              {mode !== 'reset' && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="atlas-input pl-10"
                    />
                  </div>
                </div>
              )}

              {mode !== 'forgot' && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      {mode === 'reset' ? 'New Password' : 'Password'}
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => setMode('forgot')}
                        className="text-xs font-medium text-atlas-gold hover:underline"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="atlas-input pl-10"
                    />
                  </div>
                </div>
              )}

              {mode === 'reset' && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Confirm New Password
                  </label>
                  <div className="relative">
                    <CheckCircle2 className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="atlas-input pl-10"
                    />
                  </div>
                </div>
              )}

              <button type="submit" disabled={submitting} className="atlas-btn-primary mt-2 w-full py-3">
                <span>
                  {submitting
                    ? 'Please wait...'
                    : mode === 'login'
                      ? 'Sign In'
                      : mode === 'signup'
                        ? 'Create Account'
                        : mode === 'forgot'
                          ? 'Send Reset Link'
                          : 'Update Password'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            <div className="mt-6 text-center text-sm text-slate-500 dark:text-atlas-muted">
              {mode === 'login' && (
                <>
                  New to ATLAS?{' '}
                  <button onClick={() => setMode('signup')} className="font-semibold text-atlas-gold hover:underline">
                    Create an account
                  </button>
                </>
              )}
              {(mode === 'signup' || mode === 'forgot') && (
                <>
                  Already have an account?{' '}
                  <button onClick={() => setMode('login')} className="font-semibold text-atlas-gold hover:underline">
                    Sign in
                  </button>
                </>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
};

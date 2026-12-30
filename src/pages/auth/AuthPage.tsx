import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Mail, Lock, User, ArrowRight, AlertTriangle, CheckCircle2 } from 'lucide-react';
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
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#F4F9FF] px-5 py-10 pt-[calc(2.5rem+env(safe-area-inset-top))] dark:bg-atlas-bg">
      {/* Subtle Sky-Blue Ambient Glow */}
      <div className="pointer-events-none absolute -top-32 left-1/2 h-96 w-[38rem] -translate-x-1/2 rounded-full bg-sky-400/15 blur-3xl dark:bg-sky-500/10" />
      <div className="pointer-events-none absolute -bottom-32 right-1/4 h-80 w-80 rounded-full bg-cyan-300/15 blur-3xl dark:bg-sky-600/10" />

      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="relative z-10 w-full max-w-[420px] space-y-6"
      >
        {/* Centered Minimal Brand Header */}
        <div className="flex flex-col items-center text-center">
          <AtlasLogo size="lg" />
          <h1 className="mt-3 bg-gradient-to-r from-[#0284C7] via-[#2596FF] to-[#56C2FF] bg-clip-text text-2xl font-extrabold tracking-[0.22em] text-transparent">
            ATLAS
          </h1>
          <p className="mt-1.5 text-sm font-medium text-slate-500 dark:text-atlas-muted">
            All-in-One Dashboard &amp; CRM for Students and Freelancers
          </p>
        </div>

        {!isConfigured && (
          <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-700 dark:text-amber-300">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Configuration Required
            </div>
            <p className="mt-1.5 leading-relaxed">
              Please check your environment variables to connect your cloud account.
            </p>
          </div>
        )}

        {/* Centered Premium Auth Card */}
        <div className="rounded-3xl border border-sky-950/[0.08] bg-white/95 p-7 shadow-[0_14px_45px_rgba(37,150,255,0.10)] backdrop-blur-md dark:border-sky-900/60 dark:bg-atlas-card/95 sm:p-8">
          <div className="mb-6 text-center">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              {mode === 'login' && 'Welcome back'}
              {mode === 'signup' && 'Create your account'}
              {mode === 'forgot' && 'Reset your password'}
              {mode === 'reset' && 'Set a new password'}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-atlas-muted">
              {mode === 'login' && 'Sign in to continue to your workspace'}
              {mode === 'signup' && 'Get started with your personal workspace'}
              {mode === 'forgot' && 'We will send a password recovery link to your email'}
              {mode === 'reset' && 'Choose a strong password for your account'}
            </p>
          </div>

          {(mode === 'login' || mode === 'signup') && (
            <>
              <button
                type="button"
                onClick={handleGoogle}
                disabled={submitting}
                className="atlas-btn-secondary w-full justify-center py-2.5 font-semibold"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24">
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                </svg>
                Continue with Google
              </button>

              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">or with email</span>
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
                    placeholder="Muhammad Ammar"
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
                      className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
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

          <div className="mt-6 text-center text-xs text-slate-500 dark:text-atlas-muted">
            {mode === 'login' && (
              <>
                New to ATLAS?{' '}
                <button onClick={() => setMode('signup')} className="font-semibold text-sky-600 hover:underline dark:text-sky-400">
                  Create an account
                </button>
              </>
            )}
            {(mode === 'signup' || mode === 'forgot') && (
              <>
                Already have an account?{' '}
                <button onClick={() => setMode('login')} className="font-semibold text-sky-600 hover:underline dark:text-sky-400">
                  Sign in
                </button>
              </>
            )}
          </div>
        </div>

        <p className="text-center text-[11px] text-slate-400 dark:text-slate-500">
          © {new Date().getFullYear()} ATLAS • Student &amp; Freelancer Workspace
        </p>
      </motion.div>
    </div>
  );
};

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Mail, Lock, User, ArrowRight, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { AtlasLogo } from '@/components/ui/AtlasLogo';

type AuthMode = 'login' | 'signup' | 'forgot' | 'reset';

export const AuthPage: React.FC<{ initialMode?: AuthMode }> = ({ initialMode = 'login' }) => {
  const { signInWithEmail, signUpWithEmail, sendPasswordReset, updatePassword, isConfigured } = useAuth();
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

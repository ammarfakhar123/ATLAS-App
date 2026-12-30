import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { ModulesProvider } from '@/contexts/ModulesContext';
import { AppLockProvider } from '@/contexts/AppLockContext';
import { AppLockScreen } from '@/components/ui/AppLockScreen';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { AppShell } from '@/components/layout/AppShell';
import { AuthPage } from '@/pages/auth/AuthPage';
import { OnboardingPage } from '@/pages/onboarding/OnboardingPage';

// Lazy-loaded pages for ultra-fast initial load
const DashboardPage = lazy(() => import('@/pages/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const AssistantPage = lazy(() => import('@/pages/assistant/AssistantPage').then((m) => ({ default: m.AssistantPage })));
const NamazPage = lazy(() => import('@/pages/islamic/NamazPage').then((m) => ({ default: m.NamazPage })));
const AzkarPage = lazy(() => import('@/pages/islamic/AzkarPage').then((m) => ({ default: m.AzkarPage })));
const TasbihPage = lazy(() => import('@/pages/islamic/TasbihPage').then((m) => ({ default: m.TasbihPage })));
const NightSurahPage = lazy(() => import('@/pages/islamic/NightSurahPage').then((m) => ({ default: m.NightSurahPage })));
const TasksPage = lazy(() => import('@/pages/tasks/TasksPage').then((m) => ({ default: m.TasksPage })));
const CalendarPage = lazy(() => import('@/pages/calendar/CalendarPage').then((m) => ({ default: m.CalendarPage })));
const ProjectsPage = lazy(() => import('@/pages/projects/ProjectsPage').then((m) => ({ default: m.ProjectsPage })));
const BusinessPage = lazy(() => import('@/pages/business/BusinessPage').then((m) => ({ default: m.BusinessPage })));
const FinancePage = lazy(() => import('@/pages/finance/FinancePage').then((m) => ({ default: m.FinancePage })));
const SavingsPage = lazy(() => import('@/pages/savings/SavingsPage').then((m) => ({ default: m.SavingsPage })));
const DailyExpensesPage = lazy(() => import('@/pages/daily-expenses/DailyExpensesPage').then((m) => ({ default: m.DailyExpensesPage })));
const StudyPage = lazy(() => import('@/pages/study/StudyPage').then((m) => ({ default: m.StudyPage })));
const HabitsPage = lazy(() => import('@/pages/habits/HabitsPage').then((m) => ({ default: m.HabitsPage })));
const NotesPage = lazy(() => import('@/pages/notes/NotesPage').then((m) => ({ default: m.NotesPage })));
const SettingsPage = lazy(() => import('@/pages/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, profile, loading } = useAuth();
  if (loading) return <LoadingSpinner fullScreen />;
  if (!user) return <Navigate to="/auth" replace />;
  if (profile && !profile.onboarding_completed) {
    return <Navigate to="/onboarding" replace />;
  }
  return <>{children}</>;
};

const OnboardingRoute: React.FC = () => {
  const { user, profile, loading } = useAuth();
  if (loading) return <LoadingSpinner fullScreen />;
  if (!user) return <Navigate to="/auth" replace />;
  if (profile?.onboarding_completed) return <Navigate to="/dashboard" replace />;
  return <OnboardingPage />;
};

const PublicAuthRoute: React.FC<{ mode?: 'login' | 'signup' | 'forgot' | 'reset' }> = ({ mode = 'login' }) => {
  const { user, loading } = useAuth();
  if (loading) return <LoadingSpinner fullScreen />;
  if (user && mode !== 'reset') return <Navigate to="/dashboard" replace />;
  return <AuthPage initialMode={mode} />;
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <ToastProvider>
        <ModulesProvider>
          <AppLockProvider>
            <AuthProvider>
              <AppLockScreen />
              <BrowserRouter>
              <Suspense fallback={<LoadingSpinner fullScreen />}>
                <Routes>
                  <Route path="/auth" element={<PublicAuthRoute mode="login" />} />
                  <Route path="/reset-password" element={<PublicAuthRoute mode="reset" />} />
                  <Route path="/onboarding" element={<OnboardingRoute />} />

                  <Route
                    path="/"
                    element={
                      <ProtectedRoute>
                        <AppShell />
                      </ProtectedRoute>
                    }
                  >
                    <Route index element={<Navigate to="/dashboard" replace />} />
                    <Route path="dashboard" element={<DashboardPage />} />
                    <Route path="assistant" element={<AssistantPage />} />
                    <Route path="islamic" element={<Navigate to="/islamic/namaz" replace />} />
                    <Route path="islamic/namaz" element={<NamazPage />} />
                    <Route path="islamic/azkar" element={<AzkarPage />} />
                    <Route path="islamic/tasbih" element={<TasbihPage />} />
                    <Route path="islamic/night-surah" element={<NightSurahPage />} />
                    <Route path="tasks" element={<TasksPage />} />
                    <Route path="calendar" element={<CalendarPage />} />
                    <Route path="projects" element={<ProjectsPage />} />
                    <Route path="business" element={<BusinessPage />} />
                    <Route path="finance" element={<FinancePage />} />
                    <Route path="savings" element={<SavingsPage />} />
                    <Route path="daily-expenses" element={<DailyExpensesPage />} />
                    <Route path="study" element={<StudyPage />} />
                    <Route path="habits" element={<HabitsPage />} />
                    <Route path="notes" element={<NotesPage />} />
                    <Route path="settings" element={<SettingsPage />} />
                  </Route>

                  <Route path="*" element={<Navigate to="/dashboard" replace />} />
                </Routes>
              </Suspense>
            </BrowserRouter>
            </AuthProvider>
          </AppLockProvider>
        </ModulesProvider>
      </ToastProvider>
    </ThemeProvider>
  );
};

export default App;

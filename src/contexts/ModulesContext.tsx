import React, { createContext, useContext, useEffect, useState } from 'react';

export type ModuleKey =
  | 'islamic'
  | 'tasks'
  | 'calendar'
  | 'projects'
  | 'business'
  | 'finance'
  | 'savings'
  | 'daily_expenses'
  | 'study'
  | 'habits'
  | 'notes';

export type EnabledModules = Record<ModuleKey, boolean>;

export const MODULE_METADATA: Array<{ key: ModuleKey; label: string; description: string }> = [
  { key: 'islamic', label: 'Islamic Life', description: 'Namaz timings, Daily Azkar, Tasbih & Night Surah' },
  { key: 'tasks', label: 'My Tasks', description: 'Daily to-do lists, priorities & recurring tasks' },
  { key: 'calendar', label: 'Calendar & Meetings', description: 'Schedule events, classes, meetings & reminders' },
  { key: 'projects', label: 'Projects', description: 'Track multi-step projects, subtasks & milestones' },
  { key: 'business', label: 'Business & Clients', description: 'Client CRM, revenue & follow-ups' },
  { key: 'finance', label: 'Personal Finance', description: 'Monthly cycles, receivables, budgets & cashflow' },
  { key: 'savings', label: 'My Savings', description: 'Separate personal savings vault & target month forecast' },
  { key: 'daily_expenses', label: 'Daily Expense Tracker', description: 'Separate day-by-day quick spending log' },
  { key: 'study', label: 'Study Planner', description: 'Subjects, weekly timetable, exams & study logs' },
  { key: 'habits', label: 'Habits Tracker', description: 'Daily habit check-ins & consistency streaks' },
  { key: 'notes', label: 'Notes & Knowledge Base', description: 'Fast offline-ready notes, custom categories & tags' },
];

const DEFAULT_MODULES: EnabledModules = {
  islamic: true,
  tasks: true,
  calendar: true,
  projects: true,
  business: true,
  finance: true,
  savings: true,
  daily_expenses: true,
  study: true,
  habits: true,
  notes: true,
};

const STORAGE_KEY = 'atlas-enabled-modules';

interface ModulesContextValue {
  modules: EnabledModules;
  toggleModule: (key: ModuleKey) => void;
  setModuleEnabled: (key: ModuleKey, enabled: boolean) => void;
  isEnabled: (key: ModuleKey) => boolean;
}

const ModulesContext = createContext<ModulesContextValue | undefined>(undefined);

export const ModulesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [modules, setModules] = useState<EnabledModules>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return { ...DEFAULT_MODULES, ...JSON.parse(saved) };
    } catch {
      // Ignore
    }
    return DEFAULT_MODULES;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(modules));
    } catch {
      // Ignore
    }
  }, [modules]);

  const toggleModule = (key: ModuleKey) => {
    setModules((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const setModuleEnabled = (key: ModuleKey, enabled: boolean) => {
    setModules((prev) => ({ ...prev, [key]: enabled }));
  };

  const isEnabled = (key: ModuleKey) => modules[key] !== false;

  return (
    <ModulesContext.Provider value={{ modules, toggleModule, setModuleEnabled, isEnabled }}>
      {children}
    </ModulesContext.Provider>
  );
};

export function useModules() {
  const ctx = useContext(ModulesContext);
  if (!ctx) throw new Error('useModules must be used within ModulesProvider');
  return ctx;
}

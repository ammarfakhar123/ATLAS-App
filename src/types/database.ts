export interface Profile {
  id: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
  date_of_birth: string | null;
  country: string;
  city: string;
  timezone: string;
  preferred_language: string;
  onboarding_completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface DashboardWidgetConfig {
  id: string;
  label: string;
  visible: boolean;
  order: number;
}

export interface NotificationPreferences {
  namaz: boolean;
  azkar: boolean;
  nightly_surah: boolean;
  tasks: boolean;
  calendar: boolean;
  projects: boolean;
  clients: boolean;
  habits: boolean;
  browser_push: boolean;
}

export interface UserPreferences {
  id: string;
  user_id: string;
  theme: 'dark' | 'light';
  currency: string;
  dashboard_widgets: DashboardWidgetConfig[];
  notification_preferences: NotificationPreferences;
  created_at: string;
  updated_at: string;
}

export type CalculationMethodName =
  | 'Karachi'
  | 'MuslimWorldLeague'
  | 'NorthAmerica'
  | 'UmmAlQura'
  | 'Egyptian'
  | 'Dubai'
  | 'Qatar'
  | 'Kuwait'
  | 'MoonsightingCommittee'
  | 'Singapore'
  | 'Tehran'
  | 'Turkey';

export type AsrMethodName = 'Shafi' | 'Hanafi';

export interface PrayerSettings {
  id: string;
  user_id: string;
  latitude: number;
  longitude: number;
  city: string;
  country: string;
  calculation_method: CalculationMethodName;
  asr_method: AsrMethodName;
  reminders_enabled: boolean;
  reminder_minutes_before: number;
  nightly_surah_time: string;
  created_at: string;
  updated_at: string;
}

export interface PrayerLog {
  id: string;
  user_id: string;
  prayer_date: string;
  fajr: boolean;
  dhuhr: boolean;
  asr: boolean;
  maghrib: boolean;
  isha: boolean;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface AzkarItem {
  id: string;
  user_id: string;
  title: string;
  arabic_text: string;
  transliteration: string;
  urdu_translation: string;
  english_translation: string;
  reference_note: string;
  is_sunnah: boolean;
  target_count: number;
  category: 'istighfar' | 'tasbih' | 'other' | 'custom';
  is_custom: boolean;
  sort_order: number;
  created_at: string;
}

export interface AzkarProgress {
  id: string;
  user_id: string;
  azkar_id: string;
  log_date: string;
  current_count: number;
  target_count: number;
  completed: boolean;
  updated_at: string;
}

export interface NightlyRecitation {
  id: string;
  user_id: string;
  recitation_date: string;
  baqarah_completed: boolean;
  nightly_azkar_completed: boolean;
  review_tasks_completed: boolean;
  set_reminders_completed: boolean;
  completed_at: string | null;
  created_at: string;
}

export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskCategory = 'Personal' | 'University' | 'Business' | 'Health' | 'Islamic' | 'Other';
export type TaskStatus = 'todo' | 'in_progress' | 'completed';

export interface Task {
  id: string;
  user_id: string;
  title: string;
  description: string;
  priority: TaskPriority;
  category: TaskCategory;
  status: TaskStatus;
  due_date: string | null;
  due_time: string | null;
  is_recurring: boolean;
  recurrence_rule: 'daily' | 'weekly' | 'monthly' | null;
  reminder_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Project {
  id: string;
  user_id: string;
  client_id?: string | null;
  name: string;
  description: string;
  category: string;
  status: 'planning' | 'active' | 'on_hold' | 'completed';
  start_date: string | null;
  deadline: string | null;
  progress: number;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface ProjectTask {
  id: string;
  user_id: string;
  project_id: string;
  title: string;
  completed: boolean;
  due_date: string | null;
  created_at: string;
}

export interface Milestone {
  id: string;
  user_id: string;
  project_id: string;
  title: string;
  target_date: string | null;
  completed: boolean;
  created_at: string;
}

export interface CalendarEvent {
  id: string;
  user_id: string;
  title: string;
  description: string;
  start_time: string;
  end_time: string;
  all_day: boolean;
  category: string;
  is_recurring: boolean;
  recurrence_rule: 'daily' | 'weekly' | 'monthly' | null;
  reminder_minutes: number;
  color: string;
  created_at: string;
  updated_at: string;
}

export interface Reminder {
  id: string;
  user_id: string;
  title: string;
  description: string;
  remind_at: string;
  category: string;
  is_completed: boolean;
  created_at: string;
}

export interface Client {
  id: string;
  user_id: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  services: string;
  billing_type?: 'one_time' | 'monthly';
  project_value: number;
  amount_paid: number;
  payment_status: 'pending' | 'partial' | 'paid' | 'overdue';
  status: 'lead' | 'active' | 'completed' | 'archived';
  follow_up_date: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface InvoiceLineItem {
  description: string;
  amount: number;
}

export interface Invoice {
  id: string;
  user_id: string;
  client_id: string | null;
  client_name: string;
  client_business: string;
  client_email: string;
  invoice_number: string;
  invoice_month: string; // e.g. "2026-12"
  due_date?: string | null;
  items: InvoiceLineItem[];
  total_amount: number;
  status: 'unpaid' | 'paid';
  sent_at: string | null;
  paid_at: string | null;
  notes: string;
  created_at: string;
}

export interface Transaction {
  id: string;
  user_id: string;
  type: 'income' | 'expense';
  amount: number;
  category: string;
  transaction_date: string;
  payment_method: string;
  description: string;
  created_at: string;
}

export interface Receivable {
  id: string;
  user_id: string;
  person_name: string;
  amount: number;
  due_date: string;
  direction?: 'receive' | 'pay';
  status: 'pending' | 'received';
  note: string;
  received_at: string | null;
  created_at: string;
}

export interface DailyExpense {
  id: string;
  user_id: string;
  expense_date: string;
  title: string;
  amount: number;
  created_at: string;
}

export interface SavingsEntry {
  id: string;
  user_id: string;
  saved_date: string;
  amount: number;
  note: string;
  created_at: string;
}

export interface BusinessExpense {
  id: string;
  user_id: string;
  expense_date: string;
  category: 'Tools & Software' | 'Employee Salary' | 'Outsource Project' | 'Marketing / Ads' | 'Transfer to Personal' | 'Other';
  title: string;
  amount: number;
  notes: string;
  created_at: string;
}

export interface Budget {
  id: string;
  user_id: string;
  month: string;
  category: string;
  limit_amount: number;
  savings_goal: number;
  created_at: string;
  updated_at: string;
}

export interface Subject {
  id: string;
  user_id: string;
  name: string;
  code: string;
  instructor: string;
  color: string;
  schedule_day: string;
  schedule_time: string;
  room: string;
  created_at: string;
}

export interface Assignment {
  id: string;
  user_id: string;
  subject_id: string | null;
  title: string;
  type: 'assignment' | 'exam' | 'quiz' | 'project';
  due_date: string | null;
  status: 'pending' | 'in_progress' | 'submitted' | 'graded';
  grade: string;
  notes: string;
  created_at: string;
}

export interface StudySession {
  id: string;
  user_id: string;
  subject_id: string | null;
  topic: string;
  duration_minutes: number;
  session_date: string;
  notes: string;
  created_at: string;
}

export interface Habit {
  id: string;
  user_id: string;
  name: string;
  category: string;
  target_per_day: number;
  reminder_time: string | null;
  color: string;
  is_active: boolean;
  created_at: string;
}

export interface HabitLog {
  id: string;
  user_id: string;
  habit_id: string;
  log_date: string;
  completed: boolean;
  count: number;
  created_at: string;
}

export interface Note {
  id: string;
  user_id: string;
  title: string;
  content: string;
  category: string;
  tags: string[];
  is_pinned: boolean;
  attachment_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  type: 'namaz' | 'azkar' | 'nightly_surah' | 'task' | 'calendar' | 'project' | 'client' | 'habit' | 'general';
  title: string;
  message: string;
  is_read: boolean;
  scheduled_for: string | null;
  created_at: string;
}

export interface AIConversation {
  id: string;
  user_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface AIMessage {
  id: string;
  user_id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  action_taken: Record<string, unknown> | null;
  created_at: string;
}

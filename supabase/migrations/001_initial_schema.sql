-- ============================================================================
-- ATLAS — Personal AI Operating System
-- Complete Supabase PostgreSQL Schema, Indexes, Triggers & Row Level Security
-- ============================================================================
-- Run this SQL script in your Supabase Dashboard -> SQL Editor.
-- It creates all 25 relational tables, strict RLS policies, automatic
-- profile provisioning on user signup, and private storage bucket policies.
-- ============================================================================

create extension if not exists "pgcrypto";

-- Helper function for automatic updated_at timestamps
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 1. PROFILES
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  avatar_url text,
  date_of_birth date,
  country text not null default 'Pakistan',
  city text not null default 'Lahore',
  timezone text not null default 'Asia/Karachi',
  preferred_language text not null default 'en',
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 2. USER PREFERENCES
-- ============================================================================
create table if not exists public.user_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  theme text not null default 'light' check (theme in ('dark', 'light')),
  currency text not null default 'PKR',
  dashboard_widgets jsonb not null default '[
    {"id":"clock_weather","label":"Date, Clock & Weather","visible":true,"order":0},
    {"id":"namaz","label":"Today''s Namaz & Countdown","visible":true,"order":1},
    {"id":"azkar","label":"Daily Azkar Progress","visible":true,"order":2},
    {"id":"productivity","label":"Daily Productivity Score","visible":true,"order":3},
    {"id":"tasks","label":"Today''s Tasks","visible":true,"order":4},
    {"id":"reminders","label":"Upcoming Reminders","visible":true,"order":5},
    {"id":"projects","label":"Active Projects","visible":true,"order":6},
    {"id":"finance","label":"Monthly Income & Expenses","visible":true,"order":7},
    {"id":"ai_quick","label":"ATLAS AI Quick Access","visible":true,"order":8}
  ]'::jsonb,
  notification_preferences jsonb not null default '{
    "namaz": true,
    "azkar": true,
    "nightly_surah": true,
    "tasks": true,
    "calendar": true,
    "projects": true,
    "clients": true,
    "habits": true,
    "browser_push": false
  }'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_user_preferences_updated_at
  before update on public.user_preferences
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 3. PRAYER SETTINGS
-- ============================================================================
create table if not exists public.prayer_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  latitude double precision not null default 31.5204,
  longitude double precision not null default 74.3587,
  city text not null default 'Lahore',
  country text not null default 'Pakistan',
  calculation_method text not null default 'Karachi'
    check (calculation_method in ('Karachi','MuslimWorldLeague','NorthAmerica','UmmAlQura','Egyptian','Dubai','Qatar','Kuwait','MoonsightingCommittee','Singapore','Tehran','Turkey')),
  asr_method text not null default 'Hanafi' check (asr_method in ('Shafi', 'Hanafi')),
  reminders_enabled boolean not null default true,
  reminder_minutes_before integer not null default 10 check (reminder_minutes_before between 0 and 60),
  nightly_surah_time text not null default '22:00',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_prayer_settings_updated_at
  before update on public.prayer_settings
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 4. PRAYER LOGS
-- ============================================================================
create table if not exists public.prayer_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  prayer_date date not null,
  fajr boolean not null default false,
  dhuhr boolean not null default false,
  asr boolean not null default false,
  maghrib boolean not null default false,
  isha boolean not null default false,
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, prayer_date)
);

create index if not exists idx_prayer_logs_user_date on public.prayer_logs(user_id, prayer_date desc);

create trigger trg_prayer_logs_updated_at
  before update on public.prayer_logs
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 5. AZKAR (User-customizable & seeded authentic adhkar)
-- ============================================================================
create table if not exists public.azkar (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  arabic_text text not null,
  transliteration text not null default '',
  urdu_translation text not null default '',
  english_translation text not null default '',
  reference_note text not null default '',
  is_sunnah boolean not null default false,
  target_count integer not null default 33 check (target_count > 0),
  category text not null default 'other' check (category in ('istighfar', 'tasbih', 'other', 'custom')),
  is_custom boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_azkar_user on public.azkar(user_id, sort_order);

-- ============================================================================
-- 6. AZKAR PROGRESS
-- ============================================================================
create table if not exists public.azkar_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  azkar_id uuid not null references public.azkar(id) on delete cascade,
  log_date date not null default current_date,
  current_count integer not null default 0 check (current_count >= 0),
  target_count integer not null default 33 check (target_count > 0),
  completed boolean not null default false,
  updated_at timestamptz not null default now(),
  unique(user_id, azkar_id, log_date)
);

create index if not exists idx_azkar_progress_user_date on public.azkar_progress(user_id, log_date desc);

-- ============================================================================
-- 7. NIGHTLY RECITATIONS (Surah Al-Baqarah 285-286 + Night Checklist)
-- ============================================================================
create table if not exists public.nightly_recitations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  recitation_date date not null default current_date,
  baqarah_completed boolean not null default false,
  nightly_azkar_completed boolean not null default false,
  review_tasks_completed boolean not null default false,
  set_reminders_completed boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique(user_id, recitation_date)
);

create index if not exists idx_nightly_recitations_user_date on public.nightly_recitations(user_id, recitation_date desc);

-- ============================================================================
-- 8. TASKS
-- ============================================================================
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text not null default '',
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  category text not null default 'Personal' check (category in ('Personal', 'University', 'Business', 'Health', 'Islamic', 'Other')),
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'completed')),
  due_date date,
  due_time time,
  is_recurring boolean not null default false,
  recurrence_rule text check (recurrence_rule in ('daily', 'weekly', 'monthly') or recurrence_rule is null),
  reminder_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_tasks_user_due on public.tasks(user_id, due_date, status);

create trigger trg_tasks_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 9. PROJECTS
-- ============================================================================
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid,
  name text not null,
  description text not null default '',
  category text not null default 'Personal',
  status text not null default 'active' check (status in ('planning', 'active', 'on_hold', 'completed')),
  start_date date,
  deadline date,
  progress integer not null default 0 check (progress between 0 and 100),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_projects_user on public.projects(user_id, status);

create trigger trg_projects_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 10. PROJECT TASKS
-- ============================================================================
create table if not exists public.project_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  completed boolean not null default false,
  due_date date,
  created_at timestamptz not null default now()
);

create index if not exists idx_project_tasks_project on public.project_tasks(project_id);

-- ============================================================================
-- 11. MILESTONES
-- ============================================================================
create table if not exists public.milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  target_date date,
  completed boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_milestones_project on public.milestones(project_id);

-- ============================================================================
-- 12. CALENDAR EVENTS
-- ============================================================================
create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text not null default '',
  start_time timestamptz not null,
  end_time timestamptz not null,
  all_day boolean not null default false,
  category text not null default 'Personal',
  is_recurring boolean not null default false,
  recurrence_rule text check (recurrence_rule in ('daily', 'weekly', 'monthly') or recurrence_rule is null),
  reminder_minutes integer not null default 15,
  color text not null default '#D4A84F',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_calendar_events_user_time on public.calendar_events(user_id, start_time);

create trigger trg_calendar_events_updated_at
  before update on public.calendar_events
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 13. REMINDERS
-- ============================================================================
create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text not null default '',
  remind_at timestamptz not null,
  category text not null default 'Personal',
  is_completed boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_reminders_user_time on public.reminders(user_id, remind_at);

-- ============================================================================
-- 14. CLIENTS (Business CRM)
-- ============================================================================
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  email text not null default '',
  phone text not null default '',
  company text not null default '',
  services text not null default '',
  billing_type text not null default 'one_time' check (billing_type in ('one_time', 'monthly')),
  project_value numeric(12, 2) not null default 0,
  amount_paid numeric(12, 2) not null default 0,
  payment_status text not null default 'pending' check (payment_status in ('pending', 'partial', 'paid', 'overdue')),
  status text not null default 'active' check (status in ('lead', 'active', 'completed', 'archived')),
  follow_up_date date,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_clients_user on public.clients(user_id, status);

create trigger trg_clients_updated_at
  before update on public.clients
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 15. TRANSACTIONS (Personal Finance)
-- ============================================================================
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('income', 'expense')),
  amount numeric(12, 2) not null check (amount > 0),
  category text not null default 'General',
  transaction_date date not null default current_date,
  payment_method text not null default 'Bank Transfer',
  description text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_transactions_user_date on public.transactions(user_id, transaction_date desc);

-- ============================================================================
-- 16. BUDGETS
-- ============================================================================
create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  month text not null, -- YYYY-MM
  category text not null default 'Overall',
  limit_amount numeric(12, 2) not null default 0,
  savings_goal numeric(12, 2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, month, category)
);

create trigger trg_budgets_updated_at
  before update on public.budgets
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 17. SUBJECTS (Study Planner)
-- ============================================================================
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  code text not null default '',
  instructor text not null default '',
  color text not null default '#D4A84F',
  schedule_day text not null default 'Monday',
  schedule_time text not null default '09:00',
  room text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_subjects_user on public.subjects(user_id);

-- ============================================================================
-- 18. ASSIGNMENTS & EXAMS
-- ============================================================================
create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  title text not null,
  type text not null default 'assignment' check (type in ('assignment', 'exam', 'quiz', 'project')),
  due_date date,
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'submitted', 'graded')),
  grade text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_assignments_user on public.assignments(user_id, due_date);

-- ============================================================================
-- 19. STUDY SESSIONS
-- ============================================================================
create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  topic text not null,
  duration_minutes integer not null default 45 check (duration_minutes > 0),
  session_date date not null default current_date,
  notes text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_study_sessions_user on public.study_sessions(user_id, session_date desc);

-- ============================================================================
-- 20. HABITS
-- ============================================================================
create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  category text not null default 'Personal',
  target_per_day integer not null default 1 check (target_per_day > 0),
  reminder_time text,
  color text not null default '#10B981',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_habits_user on public.habits(user_id);

-- ============================================================================
-- 21. HABIT LOGS
-- ============================================================================
create table if not exists public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  habit_id uuid not null references public.habits(id) on delete cascade,
  log_date date not null default current_date,
  completed boolean not null default true,
  count integer not null default 1,
  created_at timestamptz not null default now(),
  unique(user_id, habit_id, log_date)
);

create index if not exists idx_habit_logs_user_date on public.habit_logs(user_id, log_date desc);

-- ============================================================================
-- 22. NOTES (Knowledge Base)
-- ============================================================================
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  content text not null default '',
  category text not null default 'Personal',
  tags text[] not null default '{}',
  is_pinned boolean not null default false,
  attachment_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_notes_user on public.notes(user_id, is_pinned desc, updated_at desc);

create trigger trg_notes_updated_at
  before update on public.notes
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 23. NOTIFICATIONS
-- ============================================================================
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null default 'general'
    check (type in ('namaz','azkar','nightly_surah','task','calendar','project','client','habit','general')),
  title text not null,
  message text not null default '',
  is_read boolean not null default false,
  scheduled_for timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user on public.notifications(user_id, is_read, created_at desc);

-- ============================================================================
-- 24. AI CONVERSATIONS
-- ============================================================================
create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New Conversation',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_ai_conversations_user on public.ai_conversations(user_id, updated_at desc);

create trigger trg_ai_conversations_updated_at
  before update on public.ai_conversations
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 25. AI MESSAGES
-- ============================================================================
create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  action_taken jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_messages_conv on public.ai_messages(conversation_id, created_at asc);

-- ============================================================================
-- 26. RECEIVABLES (Kisne Dene Hain / Expected Dues)
-- ============================================================================
create table if not exists public.receivables (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  person_name text not null,
  amount numeric(12, 2) not null check (amount > 0),
  due_date date not null,
  direction text not null default 'receive' check (direction in ('receive', 'pay')),
  status text not null default 'pending' check (status in ('pending', 'received')),
  note text not null default '',
  received_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_receivables_user_due on public.receivables(user_id, due_date);
alter table public.receivables enable row level security;
create policy "Select own receivables" on public.receivables for select using (auth.uid() = user_id);
create policy "Insert own receivables" on public.receivables for insert with check (auth.uid() = user_id);
create policy "Update own receivables" on public.receivables for update using (auth.uid() = user_id);
create policy "Delete own receivables" on public.receivables for delete using (auth.uid() = user_id);

-- ============================================================================
-- 27. DAILY EXPENSES (Separate Quick Daily Expense Log)
-- ============================================================================
create table if not exists public.daily_expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  expense_date date not null default current_date,
  title text not null,
  amount numeric(12, 2) not null check (amount > 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_daily_expenses_user_date on public.daily_expenses(user_id, expense_date desc);
alter table public.daily_expenses enable row level security;
drop policy if exists "Own daily_expenses" on public.daily_expenses;
create policy "Own daily_expenses" on public.daily_expenses for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================================
-- 28. INVOICES (Monthly & One-Time Client Invoicing)
-- ============================================================================
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid references public.clients(id) on delete set null,
  client_name text not null,
  client_business text not null default '',
  client_email text not null default '',
  invoice_number text not null,
  invoice_month text not null,
  due_date date,
  items jsonb not null default '[]'::jsonb,
  total_amount numeric(12, 2) not null default 0,
  status text not null default 'unpaid' check (status in ('unpaid', 'paid')),
  sent_at timestamptz,
  paid_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_invoices_user_month on public.invoices(user_id, invoice_month desc);
alter table public.invoices enable row level security;
drop policy if exists "Own invoices" on public.invoices;
create policy "Own invoices" on public.invoices for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================================
-- 29. SAVINGS ENTRIES (Completely Separate from Monthly Income/Expense)
-- ============================================================================
create table if not exists public.savings_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  saved_date date not null default current_date,
  amount numeric(12, 2) not null check (amount > 0),
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_savings_entries_user_date on public.savings_entries(user_id, saved_date desc);
alter table public.savings_entries enable row level security;
drop policy if exists "Own savings_entries" on public.savings_entries;
create policy "Own savings_entries" on public.savings_entries for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================================
-- 30. BUSINESS EXPENSES & TRANSFERS TO PERSONAL
-- ============================================================================
create table if not exists public.business_expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  expense_date date not null default current_date,
  category text not null default 'Tools & Software',
  title text not null,
  amount numeric(12, 2) not null check (amount > 0),
  notes text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_business_expenses_user_date on public.business_expenses(user_id, expense_date desc);
alter table public.business_expenses enable row level security;
drop policy if exists "Own business_expenses" on public.business_expenses;
create policy "Own business_expenses" on public.business_expenses for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) ON ALL 25 TABLES
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.prayer_settings enable row level security;
alter table public.prayer_logs enable row level security;
alter table public.azkar enable row level security;
alter table public.azkar_progress enable row level security;
alter table public.nightly_recitations enable row level security;
alter table public.tasks enable row level security;
alter table public.projects enable row level security;
alter table public.project_tasks enable row level security;
alter table public.milestones enable row level security;
alter table public.calendar_events enable row level security;
alter table public.reminders enable row level security;
alter table public.clients enable row level security;
alter table public.transactions enable row level security;
alter table public.budgets enable row level security;
alter table public.subjects enable row level security;
alter table public.assignments enable row level security;
alter table public.study_sessions enable row level security;
alter table public.habits enable row level security;
alter table public.habit_logs enable row level security;
alter table public.notes enable row level security;
alter table public.notifications enable row level security;
alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;

-- Profiles policy (uses id = auth.uid())
create policy "Users can view own profile" on public.profiles for select using (auth.uid() = id);
create policy "Users can insert own profile" on public.profiles for insert with check (auth.uid() = id);
create policy "Users can update own profile" on public.profiles for update using (auth.uid() = id);
create policy "Users can delete own profile" on public.profiles for delete using (auth.uid() = id);

-- Generic user_id RLS policy generator for remaining 24 tables
do $$
declare
  tbl text;
  tables text[] := array[
    'user_preferences','prayer_settings','prayer_logs','azkar','azkar_progress',
    'nightly_recitations','tasks','projects','project_tasks','milestones',
    'calendar_events','reminders','clients','transactions','budgets',
    'subjects','assignments','study_sessions','habits','habit_logs',
    'notes','notifications','ai_conversations','ai_messages'
  ];
begin
  foreach tbl in array tables loop
    execute format('create policy "Select own %1$s" on public.%1$s for select using (auth.uid() = user_id);', tbl);
    execute format('create policy "Insert own %1$s" on public.%1$s for insert with check (auth.uid() = user_id);', tbl);
    execute format('create policy "Update own %1$s" on public.%1$s for update using (auth.uid() = user_id);', tbl);
    execute format('create policy "Delete own %1$s" on public.%1$s for delete using (auth.uid() = user_id);', tbl);
  end loop;
end $$;

-- ============================================================================
-- AUTOMATIC PROFILE & DEFAULT SETTINGS ON USER SIGNUP
-- ============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'avatar_url', new.raw_user_meta_data->>'picture')
  )
  on conflict (id) do nothing;

  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.prayer_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  -- Seed authentic default daily Azkar for the new user
  insert into public.azkar (user_id, title, arabic_text, transliteration, urdu_translation, english_translation, reference_note, is_sunnah, target_count, category, is_custom, sort_order)
  values
    (new.id, 'Istighfar (Astaghfirullah)', 'أَسْتَغْفِرُ اللَّهَ', 'Astaghfirullah', 'میں اللہ سے معافی مانگتا ہوں', 'I seek forgiveness from Allah.', 'Personal daily routine target (33x). Seeking forgiveness frequently is strongly encouraged in the Sunnah (Sahih Muslim 2702).', false, 33, 'istighfar', false, 1),
    (new.id, 'Tasbih (SubhanAllah)', 'سُبْحَانَ اللَّهِ', 'SubhanAllah', 'اللہ پاک ہے', 'Glory be to Allah.', 'Established Sunnah — Tasbih after obligatory prayers (33x): Sahih Muslim 597.', true, 33, 'tasbih', false, 2),
    (new.id, 'Tahmid (Alhamdulillah)', 'الْحَمْدُ لِلَّهِ', 'Alhamdulillah', 'تمام تعریفیں اللہ کے لیے ہیں', 'All praise is due to Allah.', 'Established Sunnah — Tahmid after obligatory prayers (33x): Sahih Muslim 597.', true, 33, 'tasbih', false, 3),
    (new.id, 'Takbir (Allahu Akbar)', 'اللَّهُ أَكْبَرُ', 'Allahu Akbar', 'اللہ سب سے بڑا ہے', 'Allah is the Greatest.', 'Established Sunnah — Takbir after obligatory prayers (33x): Sahih Muslim 597.', true, 33, 'tasbih', false, 4),
    (new.id, 'Tahlil (La ilaha illallah)', 'لَا إِلَهَ إِلَّا اللَّهُ', 'La ilaha illallah', 'اللہ کے سوا کوئی معبود نہیں', 'There is no deity worthy of worship except Allah.', 'Established Sunnah — Best remembrance (Jami at-Tirmidhi 3383). Configurable personal daily count.', true, 33, 'other', false, 5),
    (new.id, 'SubhanAllahi wa bihamdihi', 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ', 'SubhanAllahi wa bihamdihi', 'اللہ پاک ہے اور اسی کی تعریف ہے', 'Glory be to Allah and praise be to Him.', 'Established Sunnah — Recommended 100 times daily (Sahih al-Bukhari 6405).', true, 100, 'other', false, 6),
    (new.id, 'Astaghfirullah wa atubu ilayh', 'أَسْتَغْفِرُ اللَّهَ وَأَتُوبُ إِلَيْهِ', 'Astaghfirullah wa atubu ilayh', 'میں اللہ سے معافی مانگتا ہوں اور اسی کی طرف توبہ کرتا ہوں', 'I seek forgiveness from Allah and repent to Him.', 'Established Sunnah — Prophet (ﷺ) sought forgiveness more than 70–100 times daily (Sahih al-Bukhari 6307).', true, 100, 'other', false, 7),
    (new.id, 'Durood Shareef', 'اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ', 'Allahumma salli ala Muhammadin wa ala ali Muhammad', 'اے اللہ! محمد ﷺ اور آلِ محمد ﷺ پر درود نازل فرما', 'O Allah, send blessings upon Muhammad and upon the family of Muhammad.', 'Established Sunnah — Sending Salawat upon the Prophet (ﷺ) (Sahih Muslim 408). Configurable daily target.', true, 33, 'other', false, 8);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- STORAGE BUCKET FOR AVATARS & NOTE ATTACHMENTS
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('atlas-files', 'atlas-files', false)
on conflict (id) do nothing;

create policy "Users can upload own files"
  on storage.objects for insert
  with check (bucket_id = 'atlas-files' and auth.uid()::text = (storage.foldername(name))[1]);

create policy "Users can read own files"
  on storage.objects for select
  using (bucket_id = 'atlas-files' and auth.uid()::text = (storage.foldername(name))[1]);

create policy "Users can update own files"
  on storage.objects for update
  using (bucket_id = 'atlas-files' and auth.uid()::text = (storage.foldername(name))[1]);

create policy "Users can delete own files"
  on storage.objects for delete
  using (bucket_id = 'atlas-files' and auth.uid()::text = (storage.foldername(name))[1]);

-- ============================================================================
-- REAL-TIME SELF-SERVICE ACCOUNT DELETION RPC (CASCADES ALL 25 TABLES)
-- ============================================================================
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  delete from auth.users where id = uid;
end;
$$;

grant execute on function public.delete_my_account() to authenticated;

-- GRANT TABLE & SEQUENCE PRIVILEGES TO AUTHENTICATED ROLE (REQUIRED FOR RLS ACCESS)
grant usage on schema public to anon, authenticated;
grant all on all tables in schema public to authenticated;
grant all on all sequences in schema public to authenticated;
alter default privileges in schema public grant all on tables to authenticated;
alter default privileges in schema public grant all on sequences to authenticated;

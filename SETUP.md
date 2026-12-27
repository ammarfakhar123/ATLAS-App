# ATLAS — Personal AI Operating System Setup Guide

This guide walks you through connecting **ATLAS** to your Supabase project, enabling Google OAuth, deploying the AI Assistant & Account Deletion Edge Functions, and deploying to Vercel.

---

## 1. Local Development Setup

```bash
npm install
cp .env.example .env
```

Edit `.env` and add your Supabase project URL and public anon key (found in **Supabase Dashboard → Project Settings → API**):

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY

# Optional: OpenWeatherMap API key for the Dashboard weather widget
VITE_WEATHER_API_KEY=
```

Start the dev server:

```bash
npm run dev
```

---

## 2. Supabase Database & Row Level Security (RLS)

1. Open your **Supabase Dashboard → SQL Editor → New Query**.
2. Copy the entire contents of `supabase/migrations/001_initial_schema.sql` and click **Run**.
3. This automatically creates:
   - All **25 relational tables** (`profiles`, `user_preferences`, `prayer_settings`, `prayer_logs`, `azkar`, `azkar_progress`, `nightly_recitations`, `tasks`, `projects`, `project_tasks`, `milestones`, `calendar_events`, `reminders`, `clients`, `transactions`, `budgets`, `subjects`, `assignments`, `study_sessions`, `habits`, `habit_logs`, `notes`, `notifications`, `ai_conversations`, `ai_messages`).
   - Strict **Row Level Security (RLS)** policies on every table so each user can only access their own private records.
   - Automatic `handle_new_user()` trigger that creates the user's profile, preferences, prayer settings, and authentic default Azkar upon signup.
   - Private `atlas-files` Storage bucket with per-user folder RLS policies.

---

## 3. Google OAuth Configuration

1. In **Google Cloud Console → APIs & Services → Credentials**, create an **OAuth 2.0 Client ID** (Web application).
2. Add your Supabase callback URL as an Authorized Redirect URI:
   ```
   https://YOUR_PROJECT_ID.supabase.co/auth/v1/callback
   ```
3. In **Supabase Dashboard → Authentication → Providers → Google**, enable Google and paste your Google Client ID and Client Secret.
4. In **Supabase Dashboard → Authentication → URL Configuration**, add your Site URL and Redirect URLs:
   - `http://localhost:5173/dashboard`
   - `http://localhost:5173/reset-password`
   - `https://your-vercel-domain.vercel.app/dashboard`
   - `https://your-vercel-domain.vercel.app/reset-password`

---

## 4. Deploy Supabase Edge Functions (AI Assistant & Account Deletion)

Install the [Supabase CLI](https://supabase.com/docs/guides/cli), log in, and link your project:

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_ID
```

Set your preferred AI provider secret (kept strictly server-side — never exposed to the frontend):

```bash
# Option A: Google Gemini (Default)
supabase secrets set AI_PROVIDER=gemini GEMINI_API_KEY=your_gemini_api_key

# Option B: Groq
# supabase secrets set AI_PROVIDER=groq GROQ_API_KEY=your_groq_api_key

# Option C: OpenAI
# supabase secrets set AI_PROVIDER=openai OPENAI_API_KEY=your_openai_api_key
```

Deploy both Edge Functions:

```bash
supabase functions deploy ai-assistant
supabase functions deploy delete-account
```

---

## 5. Deploy to Vercel

1. Push this repository to GitHub/GitLab/Bitbucket.
2. Import the repository in [Vercel](https://vercel.com).
3. Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and optionally `VITE_WEATHER_API_KEY` in **Vercel Project Settings → Environment Variables**.
4. Deploy! `vercel.json` is pre-configured for SPA client-side routing.

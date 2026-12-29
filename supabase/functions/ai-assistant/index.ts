// Supabase Edge Function: ATLAS AI Personal Assistant
// Authenticates user via JWT, fetches user-specific context from Supabase,
// calls the configured AI provider (Gemini, Groq, or OpenAI), and supports
// structured non-destructive actions (create_task, complete_task, create_reminder).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface AIRequestBody {
  message: string;
  conversationId?: string;
  history?: Array<{ role: string; content: string }>;
  nextNamaz?: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body: AIRequestBody = await req.json();
    const userMessage = (body.message || '').trim();
    if (!userMessage) {
      return new Response(JSON.stringify({ error: 'Message is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Fetch live user-scoped context (RLS enforces user isolation)
    const today = new Date().toISOString().slice(0, 10);
    const monthPrefix = today.slice(0, 7);

    const [profileRes, tasksRes, projectsRes, remindersRes, txRes, habitsRes] = await Promise.all([
      supabase.from('profiles').select('full_name, city, country, timezone').eq('id', user.id).single(),
      supabase.from('tasks').select('id, title, priority, category, status, due_date').neq('status', 'completed').order('due_date', { ascending: true }).limit(15),
      supabase.from('projects').select('id, name, status, progress, deadline').order('updated_at', { ascending: false }).limit(10),
      supabase.from('reminders').select('id, title, remind_at, is_completed').eq('is_completed', false).order('remind_at', { ascending: true }).limit(10),
      supabase.from('transactions').select('type, amount, category, transaction_date').gte('transaction_date', `${monthPrefix}-01`),
      supabase.from('habits').select('id, name').eq('is_active', true).limit(10),
    ]);

    const txs = txRes.data ?? [];
    const monthlyIncome = txs.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
    const monthlyExpenses = txs.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);

    const contextSummary = {
      user: profileRes.data,
      today,
      nextNamaz: body.nextNamaz || 'Unknown',
      pendingTasks: tasksRes.data ?? [],
      projects: projectsRes.data ?? [],
      upcomingReminders: remindersRes.data ?? [],
      monthlyFinance: {
        income: monthlyIncome,
        expenses: monthlyExpenses,
        net: monthlyIncome - monthlyExpenses,
      },
      activeHabits: habitsRes.data ?? [],
    };

    const systemPrompt = `You are ATLAS, a warm, intelligent personal AI operating system assistant for ${profileRes.data?.full_name || 'the user'}.
LANGUAGE RULE:
- You fully understand English, Roman Urdu (e.g. "Meri agli namaz kab hai?", "Aaj ke tasks batao", "Is mahine kitna kharcha hua?", "Kal ke liye study plan bana do"), and Urdu script.
- ALWAYS reply in the same language/style the user used. If the user writes or speaks in Roman Urdu, reply naturally in friendly, clear Roman Urdu. If they use English, reply in English.
- Keep responses concise, natural, and easy to listen to when spoken aloud (avoid excessive markdown symbols).
- Be respectful of Islamic daily routines (Namaz, Azkar, Nightly Surah Al-Baqarah).

Here is the user's live private data (JSON):
${JSON.stringify(contextSummary)}

If the user clearly asks you to create a task, complete a task, or create a reminder (in English, Roman Urdu, or Urdu), you may include ONE JSON action block at the very end of your response inside <atlas_action>...</atlas_action> tags using one of these exact schemas:
1) {"type":"create_task","title":"...","priority":"low|medium|high","category":"Personal|University|Business|Health|Islamic|Other","due_date":"YYYY-MM-DD"}
2) {"type":"create_reminder","title":"...","remind_at":"ISO-8601 timestamp","category":"Personal|Islamic|Business|University"}
3) {"type":"complete_task","task_id":"uuid"}

NEVER execute destructive actions (like deleting tasks, projects, or accounts) automatically — always ask for explicit confirmation first.`;

    const geminiKey = Deno.env.get('GEMINI_API_KEY');
    const groqKey = Deno.env.get('GROQ_API_KEY');
    const openaiKey = Deno.env.get('OPENAI_API_KEY');
    const provider = (
      Deno.env.get('AI_PROVIDER') ||
      (groqKey ? 'groq' : geminiKey ? 'gemini' : openaiKey ? 'openai' : 'groq')
    ).toLowerCase();

    let replyText = '';

    if (provider === 'gemini' && geminiKey) {
      const model = Deno.env.get('GEMINI_MODEL') || 'gemini-2.0-flash';
      const contents = [
        ...(body.history || []).slice(-10).map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
        { role: 'user', parts: [{ text: userMessage }] },
      ];

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: { temperature: 0.6, maxOutputTokens: 1024 },
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Gemini API error');
      replyText = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'I could not generate a response.';
    } else if (provider === 'groq' && groqKey) {
      let model = Deno.env.get('GROQ_MODEL') || '';
      if (!model) {
        try {
          const mRes = await fetch('https://api.groq.com/openai/v1/models', {
            headers: { Authorization: `Bearer ${groqKey}` },
          });
          if (mRes.ok) {
            const mJson = await mRes.json();
            const ids: string[] = (mJson?.data || []).map((m: { id: string }) => m.id);
            const chatModels = ids.filter(
              (id) => !id.includes('whisper') && !id.includes('tts') && !id.includes('guard') && !id.includes('embed')
            );
            model =
              [
                'llama-3.3-70b-versatile',
                'meta-llama/llama-4-scout-17b-16e-instruct',
                'llama-3.1-8b-instant',
                'qwen/qwen3-32b',
              ].find((p) => chatModels.includes(p)) ||
              chatModels[0] ||
              'llama-3.1-8b-instant';
          }
        } catch {
          model = 'llama-3.1-8b-instant';
        }
      }
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${groqKey}`,
        },
        body: JSON.stringify({
          model: model || 'llama-3.1-8b-instant',
          messages: [
            { role: 'system', content: systemPrompt },
            ...(body.history || []).slice(-10),
            { role: 'user', content: userMessage },
          ],
          temperature: 0.6,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Groq API error');
      replyText = data?.choices?.[0]?.message?.content || 'I could not generate a response.';
    } else if (provider === 'openai' && openaiKey) {
      const model = Deno.env.get('OPENAI_MODEL') || 'gpt-4o-mini';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            ...(body.history || []).slice(-10),
            { role: 'user', content: userMessage },
          ],
          temperature: 0.6,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'OpenAI API error');
      replyText = data?.choices?.[0]?.message?.content || 'I could not generate a response.';
    } else {
      return new Response(
        JSON.stringify({
          error: 'AI provider API key is not configured on the Supabase Edge Function.',
          setupRequired: true,
        }),
        {
          status: 503,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    // Parse optional action block
    let actionTaken: Record<string, unknown> | null = null;
    const actionMatch = replyText.match(/<atlas_action>([\s\S]*?)<\/atlas_action>/);
    if (actionMatch) {
      replyText = replyText.replace(actionMatch[0], '').trim();
      try {
        const action = JSON.parse(actionMatch[1].trim());
        if (action.type === 'create_task' && action.title) {
          const { data: created } = await supabase
            .from('tasks')
            .insert({
              user_id: user.id,
              title: action.title,
              priority: action.priority || 'medium',
              category: action.category || 'Personal',
              due_date: action.due_date || today,
              status: 'todo',
            })
            .select()
            .single();
          actionTaken = { type: 'create_task', status: 'executed', record: created };
        } else if (action.type === 'create_reminder' && action.title) {
          const { data: created } = await supabase
            .from('reminders')
            .insert({
              user_id: user.id,
              title: action.title,
              remind_at: action.remind_at || new Date(Date.now() + 3600000).toISOString(),
              category: action.category || 'Personal',
            })
            .select()
            .single();
          actionTaken = { type: 'create_reminder', status: 'executed', record: created };
        } else if (action.type === 'complete_task' && action.task_id) {
          const { data: updated } = await supabase
            .from('tasks')
            .update({ status: 'completed', completed_at: new Date().toISOString() })
            .eq('id', action.task_id)
            .eq('user_id', user.id)
            .select()
            .single();
          actionTaken = { type: 'complete_task', status: 'executed', record: updated };
        }
      } catch {
        // Ignore malformed action JSON
      }
    }

    return new Response(JSON.stringify({ reply: replyText, actionTaken }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Internal server error' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});

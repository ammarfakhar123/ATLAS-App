import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

let cachedGroqModel: string | null = null;

async function resolveGroqModel(groqKey: string, envModel?: string): Promise<string> {
  if (envModel) return envModel;
  if (cachedGroqModel) return cachedGroqModel;

  try {
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${groqKey}` },
    });
    if (res.ok) {
      const json = await res.json();
      const ids: string[] = (json?.data || []).map((m: { id: string }) => m.id);
      const chatModels = ids.filter(
        (id) =>
          !id.includes('whisper') &&
          !id.includes('tts') &&
          !id.includes('guard') &&
          !id.includes('embed') &&
          !id.includes('orpheus') &&
          !id.includes('playai')
      );
      const preferred = [
        'llama-3.3-70b-versatile',
        'meta-llama/llama-4-scout-17b-16e-instruct',
        'meta-llama/llama-4-maverick-17b-128e-instruct',
        'llama-3.1-8b-instant',
        'qwen/qwen3-32b',
        'openai/gpt-oss-120b',
        'openai/gpt-oss-20b',
      ];
      const match = preferred.find((p) => chatModels.includes(p)) || chatModels[0];
      if (match) {
        cachedGroqModel = match;
        return match;
      }
    }
  } catch {
    // Fallback below
  }
  return 'llama-3.1-8b-instant';
}

function buildSystemPrompt(userName: string, context: Record<string, unknown>): string {
  return `You are ATLAS, a warm, intelligent personal AI voice & chat assistant for ${userName}.
LANGUAGE RULE:
- You naturally understand English, Roman Urdu (e.g. "Meri agli namaz kab hai?", "Maine aaj 1000 ka khana liya", "Aaj 500 petrol par lagaye", "Aaj 20000 salary mili"), and Urdu script.
- ALWAYS reply in the same language and style the user used. If they speak or type in Roman Urdu or Urdu, write your reply in clear, natural Roman Urdu (e.g. "Wa Alaikum Assalam! Main bilkul theek hoon, aapka 1000 rupay ka kharcha Finance mein add kar diya hai.").
- Keep responses concise, helpful, and clean.
- Respect Islamic daily routines (Namaz, Azkar, Nightly Surah Al-Baqarah).

User's live context:
${JSON.stringify(context)}

ACTIONS:
Whenever the user tells you they spent money, bought something, received income/salary/payment, wants a task, reminder, or note added, YOU MUST append ONE JSON block at the very end inside <atlas_action>...</atlas_action> tags using one of these exact schemas:
1) Add Expense or Income (e.g. "maine aaj hazar ka ye liya", "finance mein 1000 dal do", "aaj 500 kharch kiye", "50000 salary mili"):
{"type":"add_transaction","tx_type":"expense","amount":1000,"category":"Food|Transport|Shopping|Bills|Health|General","description":"short description","transaction_date":"YYYY-MM-DD"}
(Set "tx_type":"income" and category "Salary|Client|Business|Other" for money received. Convert Urdu number words like "hazar"=1000, "panch so"=500, "do hazar"=2000 into digits!)
2) Create Task:
{"type":"create_task","title":"...","priority":"low|medium|high","category":"Personal|University|Business|Health|Islamic|Other","due_date":"YYYY-MM-DD"}
3) Create Reminder:
{"type":"create_reminder","title":"...","remind_at":"ISO-8601 timestamp","category":"Personal|Islamic|Business|University"}
4) Add Note:
{"type":"add_note","title":"...","content":"...","category":"Personal|Business|University|Ideas"}

Never execute destructive deletions automatically — ask for confirmation first.`;
}

function atlasLocalApiPlugin(env: Record<string, string>): Plugin {
  return {
    name: 'atlas-local-ai-api',
    configureServer(server) {
      server.middlewares.use('/api/ai', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }

        const groqKey = env.GROQ_API_KEY || process.env.GROQ_API_KEY;
        if (!groqKey) {
          res.statusCode = 503;
          res.end(JSON.stringify({ error: 'AI service key not configured.' }));
          return;
        }

        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
          const message = String(body.message || '').trim();
          if (!message) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'Message is required.' }));
            return;
          }

          const model = await resolveGroqModel(groqKey, env.GROQ_MODEL);
          const userName = body.context?.userName || 'Friend';
          const systemPrompt = buildSystemPrompt(userName, body.context || {});

          const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${groqKey}`,
            },
            body: JSON.stringify({
              model,
              messages: [
                { role: 'system', content: systemPrompt },
                ...(body.history || []).slice(-10),
                { role: 'user', content: message },
              ],
              temperature: 0.5,
              max_tokens: 1024,
            }),
          });

          const data = await groqRes.json();
          if (!groqRes.ok) {
            cachedGroqModel = null;
            res.statusCode = 502;
            res.end(JSON.stringify({ error: data?.error?.message || 'AI service error.' }));
            return;
          }

          const reply = data?.choices?.[0]?.message?.content || 'I could not generate a response.';
          res.statusCode = 200;
          res.end(JSON.stringify({ reply }));
        } catch (err) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Internal server error' }));
        }
      });

      // Groq-powered 1-day-before smart notification generator
      server.middlewares.use('/api/smart-notifications', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }
        const groqKey = env.GROQ_API_KEY || process.env.GROQ_API_KEY;
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
          const items = Array.isArray(body.items) ? body.items : [];
          if (!groqKey || items.length === 0) {
            res.statusCode = 200;
            res.end(JSON.stringify({ notifications: [] }));
            return;
          }

          const model = await resolveGroqModel(groqKey, env.GROQ_MODEL);
          const tomorrowDate = body.tomorrowDate || 'tomorrow';
          const currency = body.currency || 'PKR';

          const prompt = `You are ATLAS Smart Reminder Manager.
Tomorrow's date is ${tomorrowDate}. Currency is ${currency}.
Generate a JSON array of clear, friendly 1-day-before notifications in Roman Urdu for each item below.
- If kind is "pay": remind the user that tomorrow they have to PAY this person (e.g. "Kal Loan / Payment Deni Hai" -> "Kal ${tomorrowDate} ko aapne [Name] ko ${currency} [Amount] dene hain.").
- If kind is "receive": remind the user that tomorrow they have to RECEIVE money from this person (e.g. "Kal Paise Lene Hain" -> "Kal ${tomorrowDate} ko aapne [Name] se ${currency} [Amount] lene hain.").
- For task/project/assignment/client: short friendly Roman Urdu 1-day-before reminder.

Items:
${JSON.stringify(items)}

Return ONLY valid JSON in this exact shape (no markdown, no explanation):
{"notifications":[{"id":"item_id","type":"general","title":"short title","message":"clear 1-sentence Roman Urdu reminder"}]}`;

          const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${groqKey}`,
            },
            body: JSON.stringify({
              model,
              messages: [{ role: 'user', content: prompt }],
              temperature: 0.3,
              max_tokens: 800,
            }),
          });
          const data = await groqRes.json();
          const raw = String(data?.choices?.[0]?.message?.content || '').trim();
          const jsonMatch = raw.match(/\{[\s\S]*\}/);
          const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : { notifications: [] };
          res.statusCode = 200;
          res.end(JSON.stringify({ notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [] }));
        } catch {
          res.statusCode = 200;
          res.end(JSON.stringify({ notifications: [] }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), atlasLocalApiPlugin(env)],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    build: {
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks: {
            vendor: ['react', 'react-dom', 'react-router-dom'],
            supabase: ['@supabase/supabase-js'],
            charts: ['recharts'],
            motion: ['framer-motion'],
          },
        },
      },
    },
  };
});

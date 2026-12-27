// Vercel Serverless Function: /api/ai
// Uses server-side GROQ_API_KEY (never exposed to frontend browser).

interface ReqLike {
  method?: string;
  body?: {
    message?: string;
    history?: Array<{ role: string; content: string }>;
    context?: Record<string, unknown>;
  };
}

interface ResLike {
  status: (code: number) => ResLike;
  json: (data: unknown) => void;
  setHeader: (key: string, val: string) => void;
  end: () => void;
}

let cachedModel: string | null = null;

async function resolveGroqModel(groqKey: string): Promise<string> {
  if (process.env.GROQ_MODEL) return process.env.GROQ_MODEL;
  if (cachedModel) return cachedModel;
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
        cachedModel = match;
        return match;
      }
    }
  } catch {
    // Fallback
  }
  return 'llama-3.1-8b-instant';
}

export default async function handler(req: ReqLike, res: ResLike) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const groqKey = process.env.GROQ_API_KEY;
  if (!groqKey) {
    res.status(503).json({ error: 'AI service is temporarily unavailable.' });
    return;
  }

  try {
    const body = req.body || {};
    const message = String(body.message || '').trim();
    if (!message) {
      res.status(400).json({ error: 'Message is required.' });
      return;
    }

    const model = await resolveGroqModel(groqKey);
    const userName = (body.context?.userName as string) || 'Friend';
    const systemPrompt = `You are ATLAS, a warm, intelligent personal AI voice & chat assistant for ${userName}.
LANGUAGE RULE:
- You naturally understand English, Roman Urdu (e.g. "Meri agli namaz kab hai?", "Maine aaj 1000 ka khana liya", "Aaj 500 petrol par lagaye", "Aaj 20000 salary mili"), and Urdu script.
- ALWAYS reply in the same language and style the user used. If they speak or type in Roman Urdu or Urdu, write your reply in clear, natural Roman Urdu (e.g. "Wa Alaikum Assalam! Main bilkul theek hoon, aapka 1000 rupay ka kharcha Finance mein add kar diya hai.").
- Keep responses concise, helpful, and clean.
- Respect Islamic daily routines (Namaz, Azkar, Nightly Surah Al-Baqarah).

User's live context:
${JSON.stringify(body.context || {})}

ACTIONS:
Whenever the user tells you they spent money, bought something, received income/salary/payment, wants a task, reminder, or note added, YOU MUST append ONE JSON block at the very end inside <atlas_action>...</atlas_action> tags using one of these exact schemas:
1) Add Expense or Income:
{"type":"add_transaction","tx_type":"expense","amount":1000,"category":"Food|Transport|Shopping|Bills|Health|General","description":"short description","transaction_date":"YYYY-MM-DD"}
(Set "tx_type":"income" for money received. Convert Urdu number words like "hazar"=1000, "panch so"=500 into digits!)
2) Create Task:
{"type":"create_task","title":"...","priority":"low|medium|high","category":"Personal|University|Business|Health|Islamic|Other","due_date":"YYYY-MM-DD"}
3) Create Reminder:
{"type":"create_reminder","title":"...","remind_at":"ISO-8601 timestamp","category":"Personal|Islamic|Business|University"}
4) Add Note:
{"type":"add_note","title":"...","content":"...","category":"Personal|Business|University|Ideas"}

Never execute destructive deletions automatically — ask for confirmation first.`;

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
      cachedModel = null;
      res.status(502).json({ error: data?.error?.message || 'AI response failed.' });
      return;
    }

    const reply = data?.choices?.[0]?.message?.content || 'I could not generate a response.';
    res.status(200).json({ reply });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Internal error' });
  }
}

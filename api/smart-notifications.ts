// Vercel Serverless Function: /api/smart-notifications
// Uses Groq server-side to craft clear 1-day-before Roman Urdu notifications
// for upcoming loans (dene hain), receivables (lene hain), tasks, deadlines & follow-ups.

interface ReqLike {
  method?: string;
  body?: {
    tomorrowDate?: string;
    currency?: string;
    items?: Array<{
      id: string;
      kind: 'receive' | 'pay' | 'task' | 'project' | 'assignment' | 'client';
      title: string;
      amount?: number;
      note?: string;
    }>;
  };
}

interface ResLike {
  status: (code: number) => ResLike;
  json: (data: unknown) => void;
  setHeader: (key: string, val: string) => void;
  end: () => void;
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
  const items = req.body?.items || [];
  const tomorrowDate = req.body?.tomorrowDate || 'tomorrow';
  const currency = req.body?.currency || 'PKR';

  if (items.length === 0) {
    res.status(200).json({ notifications: [] });
    return;
  }

  if (!groqKey) {
    res.status(200).json({ notifications: [] });
    return;
  }

  try {
    const modelsRes = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${groqKey}` },
    });
    let model = process.env.GROQ_MODEL || 'llama-3.1-8b-instant';
    if (modelsRes.ok) {
      const mJson = await modelsRes.json();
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
        model;
    }

    const prompt = `You are ATLAS Smart Reminder Manager.
Tomorrow's date is ${tomorrowDate}. Currency is ${currency}.
Generate a JSON array of clear, friendly 1-day-before notifications in Roman Urdu for each item below.
- If kind is "pay": remind the user that tomorrow they have to PAY this person (e.g. "Kal Payment / Loan Dena Hai" -> "Kal ${tomorrowDate} ko aapne [Name] ko ${currency} [Amount] dene hain.").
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
    res.status(200).json({ notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [] });
  } catch {
    res.status(200).json({ notifications: [] });
  }
}

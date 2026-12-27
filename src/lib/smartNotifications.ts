import { supabase } from './supabase';
import { mutateWithOfflineSync, readCache, writeCache } from './offlineSync';
import type { NotificationItem, Receivable, Task, Project, Client, Assignment } from '@/types/database';

function getTomorrowISO(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const SENT_LOG_KEY = 'atlas-smart-notifs-sent';

function getSentSet(): Set<string> {
  try {
    const raw = localStorage.getItem(SENT_LOG_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function markSent(keys: string[]) {
  const set = getSentSet();
  keys.forEach((k) => set.add(k));
  try {
    localStorage.setItem(SENT_LOG_KEY, JSON.stringify(Array.from(set).slice(-200)));
  } catch {
    // Ignore
  }
}

async function fireDeviceNotification(title: string, body: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && reg.showNotification) {
        await reg.showNotification(title, {
          body,
          icon: '/atlas-logo.png',
          badge: '/atlas-logo.png',
        });
        return;
      }
    }
    new Notification(title, { body, icon: '/atlas-logo.png' });
  } catch {
    // Ignore browser notification errors
  }
}

export async function runSmartTomorrowNotifications(
  userId: string,
  currency = 'PKR',
  onNewNotification?: (n: NotificationItem) => void
): Promise<NotificationItem[]> {
  const tomorrow = getTomorrowISO();
  const sentSet = getSentSet();

  // Gather tomorrow's items from Supabase + local offline cache
  const [recRes, taskRes, projRes, clientRes, assRes] = await Promise.all([
    supabase.from('receivables').select('*').eq('user_id', userId).eq('status', 'pending').eq('due_date', tomorrow),
    supabase.from('tasks').select('*').eq('user_id', userId).neq('status', 'completed').eq('due_date', tomorrow),
    supabase.from('projects').select('*').eq('user_id', userId).neq('status', 'completed').eq('deadline', tomorrow),
    supabase.from('clients').select('*').eq('user_id', userId).eq('follow_up_date', tomorrow),
    supabase.from('assignments').select('*').eq('user_id', userId).neq('status', 'submitted').eq('due_date', tomorrow),
  ]);

  const receivables: Receivable[] =
    !recRes.error && recRes.data
      ? (recRes.data as Receivable[])
      : readCache<Receivable[]>(`receivables-${userId}`, []).filter(
          (r) => r.status === 'pending' && r.due_date === tomorrow
        );

  const tasks: Task[] =
    !taskRes.error && taskRes.data
      ? (taskRes.data as Task[])
      : readCache<Task[]>(`tasks-${userId}`, []).filter((t) => t.status !== 'completed' && t.due_date === tomorrow);

  const projects: Project[] = !projRes.error && projRes.data ? (projRes.data as Project[]) : [];
  const clients: Client[] = !clientRes.error && clientRes.data ? (clientRes.data as Client[]) : [];
  const assignments: Assignment[] = !assRes.error && assRes.data ? (assRes.data as Assignment[]) : [];

  const candidateItems: Array<{
    id: string;
    dedupKey: string;
    kind: 'receive' | 'pay' | 'task' | 'project' | 'assignment' | 'client';
    title: string;
    amount?: number;
    note?: string;
  }> = [];

  receivables.forEach((r) => {
    const key = `rec-${r.id}-${tomorrow}`;
    if (!sentSet.has(key)) {
      candidateItems.push({
        id: r.id,
        dedupKey: key,
        kind: r.direction === 'pay' ? 'pay' : 'receive',
        title: r.person_name,
        amount: Number(r.amount),
        note: r.note,
      });
    }
  });

  tasks.forEach((t) => {
    const key = `task-${t.id}-${tomorrow}`;
    if (!sentSet.has(key)) {
      candidateItems.push({ id: t.id, dedupKey: key, kind: 'task', title: t.title });
    }
  });

  projects.forEach((p) => {
    const key = `proj-${p.id}-${tomorrow}`;
    if (!sentSet.has(key)) {
      candidateItems.push({ id: p.id, dedupKey: key, kind: 'project', title: p.name });
    }
  });

  clients.forEach((c) => {
    const key = `client-${c.id}-${tomorrow}`;
    if (!sentSet.has(key)) {
      candidateItems.push({ id: c.id, dedupKey: key, kind: 'client', title: c.name });
    }
  });

  assignments.forEach((a) => {
    const key = `ass-${a.id}-${tomorrow}`;
    if (!sentSet.has(key)) {
      candidateItems.push({ id: a.id, dedupKey: key, kind: 'assignment', title: a.title });
    }
  });

  if (candidateItems.length === 0) return [];

  // Ask Groq (/api/smart-notifications) to generate natural 1-day-before notifications
  let generated: Array<{ id: string; title: string; message: string; type?: string }> = [];
  if (navigator.onLine) {
    try {
      const res = await fetch('/api/smart-notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tomorrowDate: tomorrow,
          currency,
          items: candidateItems.map(({ id, kind, title, amount, note }) => ({ id, kind, title, amount, note })),
        }),
      });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.notifications)) generated = json.notifications;
      }
    } catch {
      // Fallback below
    }
  }

  // Deterministic fallback if offline so 1-day-before alerts STILL fire reliably
  if (generated.length === 0) {
    generated = candidateItems.map((item) => {
      if (item.kind === 'pay') {
        return {
          id: item.id,
          type: 'general',
          title: 'Kal Loan / Payment Deni Hai',
          message: `Kal (${tomorrow}) aapne ${item.title} ko ${currency} ${item.amount?.toLocaleString()} dene hain.`,
        };
      }
      if (item.kind === 'receive') {
        return {
          id: item.id,
          type: 'general',
          title: 'Kal Paise Lene Hain',
          message: `Kal (${tomorrow}) aapne ${item.title} se ${currency} ${item.amount?.toLocaleString()} lene hain.`,
        };
      }
      return {
        id: item.id,
        type: item.kind === 'task' ? 'task' : item.kind === 'project' ? 'project' : 'general',
        title: `Kal Deadline Hai: ${item.title}`,
        message: `Yaad dahani: "${item.title}" kal (${tomorrow}) due hai.`,
      };
    });
  }

  const createdList: NotificationItem[] = [];
  const notifCacheKey = `notifications-${userId}`;
  const existingCache = readCache<NotificationItem[]>(notifCacheKey, []);

  for (const g of generated) {
    const id = crypto.randomUUID();
    const item: NotificationItem = {
      id,
      user_id: userId,
      type: (g.type as NotificationItem['type']) || 'general',
      title: g.title,
      message: g.message,
      is_read: false,
      scheduled_for: new Date().toISOString(),
      created_at: new Date().toISOString(),
    };
    createdList.push(item);

    await mutateWithOfflineSync({
      table: 'notifications',
      action: 'insert',
      payload: {
        id,
        user_id: userId,
        type: item.type,
        title: item.title,
        message: item.message,
        is_read: false,
      },
    });

    onNewNotification?.(item);
    await fireDeviceNotification(item.title, item.message);
  }

  writeCache(notifCacheKey, [...createdList, ...existingCache].slice(0, 40));
  markSent(candidateItems.map((c) => c.dedupKey));
  return createdList;
}

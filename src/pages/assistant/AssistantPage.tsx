import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Sparkles,
  Send,
  Plus,
  Trash2,
  MessageSquare,
  CheckCircle2,
  Loader2,
  Bot,
  User as UserIcon,
  Mic,
  MicOff,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { mutateWithOfflineSync, readCache, writeCache } from '@/lib/offlineSync';
import { calculatePrayerSchedule, formatPrayerName, formatTimeShort } from '@/lib/prayer';
import { getTodayISO, getMonthKey } from '@/lib/utils';
import type { AIConversation, AIMessage, Note, Task, Transaction } from '@/types/database';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: { transcript: string };
    };
  };
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const AssistantPage: React.FC = () => {
  const { user, profile, prayerSettings } = useAuth();
  const { error: showError, success } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [conversations, setConversations] = useState<AIConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AIMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AIConversation | null>(null);

  // Speech-to-Text (Voice Input only)
  const [listening, setListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState<'en-PK' | 'ur-PK' | 'en-US'>('en-PK');

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const transcriptBufferRef = useRef<string>('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const q = searchParams.get('prompt');
    if (q) {
      setInput(q);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    supabase
      .from('ai_conversations')
      .select('*')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false })
      .then(({ data, error }) => {
        if (!error && data && data.length > 0) {
          const list = data as AIConversation[];
          setConversations(list);
          setActiveConvId((prev) => prev || list[0].id);
        }
      });
  }, [user?.id]);

  useEffect(() => {
    if (!activeConvId || activeConvId.startsWith('local-')) {
      return;
    }
    supabase
      .from('ai_messages')
      .select('*')
      .eq('conversation_id', activeConvId)
      .order('created_at', { ascending: true })
      .then(({ data, error }) => {
        if (!error && data) setMessages(data as AIMessage[]);
      });
  }, [activeConvId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const createConversation = async (title = 'New Chat'): Promise<string> => {
    if (user) {
      const { data, error } = await supabase
        .from('ai_conversations')
        .insert({ user_id: user.id, title })
        .select()
        .single();
      if (!error && data) {
        const conv = data as AIConversation;
        setConversations((prev) => [conv, ...prev]);
        setActiveConvId(conv.id);
        setMessages([]);
        return conv.id;
      }
    }
    const localConv: AIConversation = {
      id: `local-${Date.now()}`,
      user_id: user?.id || 'local',
      title,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    setConversations((prev) => [localConv, ...prev]);
    setActiveConvId(localConv.id);
    setMessages([]);
    return localConv.id;
  };

  const gatherLiveContext = async () => {
    const today = getTodayISO();
    const monthPrefix = getMonthKey();
    const sched = calculatePrayerSchedule(
      prayerSettings?.latitude ?? 31.5204,
      prayerSettings?.longitude ?? 74.3587,
      prayerSettings?.calculation_method ?? 'Karachi',
      prayerSettings?.asr_method ?? 'Hanafi'
    );

    const ctx: Record<string, unknown> = {
      userName: profile?.full_name || user?.email?.split('@')[0] || 'Friend',
      city: prayerSettings?.city || profile?.city || 'Lahore',
      today,
      nextNamaz: `${formatPrayerName(sched.nextPrayer)} at ${formatTimeShort(sched.nextPrayerTime)}`,
      todayNamazSchedule: {
        Fajr: formatTimeShort(sched.fajr),
        Dhuhr: formatTimeShort(sched.dhuhr),
        Asr: formatTimeShort(sched.asr),
        Maghrib: formatTimeShort(sched.maghrib),
        Isha: formatTimeShort(sched.isha),
      },
    };

    if (user?.id) {
      const [tasksRes, projectsRes, remRes, txRes] = await Promise.all([
        supabase.from('tasks').select('id, title, priority, category, status, due_date').eq('user_id', user.id).neq('status', 'completed').limit(15),
        supabase.from('projects').select('id, name, status, progress, deadline').eq('user_id', user.id).limit(10),
        supabase.from('reminders').select('id, title, remind_at').eq('user_id', user.id).eq('is_completed', false).limit(10),
        supabase.from('transactions').select('type, amount, category').eq('user_id', user.id).gte('transaction_date', `${monthPrefix}-01`),
      ]);
      if (!tasksRes.error) ctx.pendingTasks = tasksRes.data;
      if (!projectsRes.error) ctx.projects = projectsRes.data;
      if (!remRes.error) ctx.upcomingReminders = remRes.data;
      if (!txRes.error && txRes.data) {
        const income = txRes.data.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
        const expenses = txRes.data.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);
        ctx.monthlyFinance = { income, expenses, net: income - expenses };
      }
    }
    return ctx;
  };

  const handleSend = async (promptOverride?: string) => {
    const text = (promptOverride ?? input).trim();
    if (!text || sending) return;

    setSending(true);
    setInput('');

    try {
      let convId = activeConvId;
      if (!convId) {
        convId = await createConversation(text.slice(0, 48));
      }

      const localUserMsg: AIMessage = {
        id: `u-${Date.now()}`,
        user_id: user?.id || 'local',
        conversation_id: convId,
        role: 'user',
        content: text,
        action_taken: null,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, localUserMsg]);

      if (user && !convId.startsWith('local-')) {
        await supabase.from('ai_messages').insert({
          user_id: user.id,
          conversation_id: convId,
          role: 'user',
          content: text,
        });
      }

      const liveContext = await gatherLiveContext();

      // Call local/web /api/ai first; inside standalone Android/iOS mobile app fall back to Supabase Edge Function
      let replyRaw = '';
      let usedApi = false;
      try {
        const apiRes = await fetch('/api/ai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            history: messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
            context: liveContext,
          }),
        });
        if (apiRes.ok) {
          const apiData = await apiRes.json();
          if (apiData?.reply) {
            replyRaw = String(apiData.reply);
            usedApi = true;
          }
        }
      } catch {
        // Standalone mobile app — fall through to Supabase Edge Function
      }

      if (!usedApi) {
        const { data: fnData, error: fnErr } = await supabase.functions.invoke('ai-assistant', {
          body: {
            message: text,
            conversationId: convId,
            history: messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
            nextNamaz: String(liveContext.nextNamaz || ''),
          },
        });
        if (fnErr || !fnData?.reply) {
          throw new Error(fnData?.error || fnErr?.message || 'Could not reach ATLAS AI right now. Please try again.');
        }
        replyRaw = String(fnData.reply);
      }

      let replyContent = replyRaw || 'Done.';
      let actionTaken: Record<string, unknown> | null = null;

      // Strip any stray <atlas_voice> tags if present
      replyContent = replyContent.replace(/<atlas_voice>[\s\S]*?<\/atlas_voice>/g, '').trim();

      // Parse & execute optional non-destructive ATLAS action (offline-first + Supabase sync)
      const actionMatch = replyContent.match(/<atlas_action>([\s\S]*?)<\/atlas_action>/);
      if (actionMatch) {
        replyContent = replyContent.replace(actionMatch[0], '').trim();
        if (user) {
          try {
            const action = JSON.parse(actionMatch[1].trim());
            const today = getTodayISO();

            if (action.type === 'add_transaction' && Number(action.amount) > 0) {
              const txType = action.tx_type === 'income' ? 'income' : 'expense';
              const amount = Number(action.amount);
              const txId = crypto.randomUUID();
              const newTx: Transaction = {
                id: txId,
                user_id: user.id,
                type: txType,
                amount,
                category: action.category || (txType === 'income' ? 'Income' : 'General'),
                transaction_date: action.transaction_date || today,
                payment_method: 'Cash',
                description: action.description || 'Added via ATLAS',
                created_at: new Date().toISOString(),
              };
              const txKey = `tx-${user.id}`;
              writeCache(txKey, [newTx, ...readCache<Transaction[]>(txKey, [])]);
              await mutateWithOfflineSync({
                table: 'transactions',
                action: 'insert',
                payload: {
                  id: txId,
                  user_id: user.id,
                  type: newTx.type,
                  amount: newTx.amount,
                  category: newTx.category,
                  transaction_date: newTx.transaction_date,
                  payment_method: newTx.payment_method,
                  description: newTx.description,
                },
              });
              actionTaken = {
                type: 'add_transaction',
                title: `${txType === 'income' ? 'Income' : 'Expense'} ${amount.toLocaleString()} (${newTx.category})`,
              };
              success(`Finance updated: ${txType === 'income' ? '+' : '-'}${amount.toLocaleString()} (${newTx.category})`);
            } else if (action.type === 'create_task' && action.title) {
              const taskId = crypto.randomUUID();
              const nowISO = new Date().toISOString();
              const newTask: Task = {
                id: taskId,
                user_id: user.id,
                title: action.title,
                description: '',
                priority: action.priority || 'medium',
                category: action.category || 'Personal',
                status: 'todo',
                due_date: action.due_date || today,
                due_time: null,
                is_recurring: false,
                recurrence_rule: null,
                reminder_at: null,
                completed_at: null,
                created_at: nowISO,
                updated_at: nowISO,
              };
              const taskKey = `tasks-${user.id}`;
              writeCache(taskKey, [newTask, ...readCache<Task[]>(taskKey, [])]);
              await mutateWithOfflineSync({
                table: 'tasks',
                action: 'insert',
                payload: {
                  id: taskId,
                  user_id: user.id,
                  title: newTask.title,
                  priority: newTask.priority,
                  category: newTask.category,
                  due_date: newTask.due_date,
                  status: 'todo',
                },
              });
              actionTaken = { type: 'create_task', title: `Task: ${action.title}` };
              success(`Task added: ${action.title}`);
            } else if (action.type === 'create_reminder' && action.title) {
              const remId = crypto.randomUUID();
              await mutateWithOfflineSync({
                table: 'reminders',
                action: 'insert',
                payload: {
                  id: remId,
                  user_id: user.id,
                  title: action.title,
                  remind_at: action.remind_at || new Date(Date.now() + 3600000).toISOString(),
                  category: action.category || 'Personal',
                },
              });
              actionTaken = { type: 'create_reminder', title: `Reminder: ${action.title}` };
              success(`Reminder set: ${action.title}`);
            } else if (action.type === 'add_note' && action.title) {
              const noteId = crypto.randomUUID();
              const nowISO = new Date().toISOString();
              const newNote: Note = {
                id: noteId,
                user_id: user.id,
                title: action.title,
                content: action.content || action.title,
                category: action.category || 'Personal',
                tags: ['voice'],
                is_pinned: false,
                attachment_url: null,
                created_at: nowISO,
                updated_at: nowISO,
              };
              const noteKey = `notes-${user.id}`;
              writeCache(noteKey, [newNote, ...readCache<Note[]>(noteKey, [])]);
              await mutateWithOfflineSync({
                table: 'notes',
                action: 'insert',
                payload: {
                  id: noteId,
                  user_id: user.id,
                  title: newNote.title,
                  content: newNote.content,
                  category: newNote.category,
                  tags: newNote.tags,
                  is_pinned: false,
                },
              });
              actionTaken = { type: 'add_note', title: `Note: ${action.title}` };
              success(`Note saved: ${action.title}`);
            }
          } catch {
            // Ignore malformed action JSON
          }
        }
      }

      const aiMsgId = `a-${Date.now()}`;
      const localAiMsg: AIMessage = {
        id: aiMsgId,
        user_id: user?.id || 'local',
        conversation_id: convId,
        role: 'assistant',
        content: replyContent,
        action_taken: actionTaken,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, localAiMsg]);

      if (user && !convId.startsWith('local-')) {
        await supabase.from('ai_messages').insert({
          user_id: user.id,
          conversation_id: convId,
          role: 'assistant',
          content: replyContent,
          action_taken: actionTaken,
        });
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const toggleVoiceInput = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const SpeechRecognitionCtor =
      (window as unknown as { SpeechRecognition?: new () => BrowserSpeechRecognition }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => BrowserSpeechRecognition }).webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      showError('Voice input is not supported in this browser. Try Chrome, Edge, or Safari.');
      return;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = voiceLang;
    recognition.continuous = false;
    recognition.interimResults = true;
    transcriptBufferRef.current = '';

    recognition.onresult = (event) => {
      let combined = '';
      for (let i = 0; i < event.results.length; i++) {
        combined += event.results[i][0].transcript;
      }
      transcriptBufferRef.current = combined.trim();
      setInput(combined.trim());
    };

    recognition.onerror = (event) => {
      setListening(false);
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        showError('Please allow microphone access to use voice input.');
      }
    };

    recognition.onend = () => {
      setListening(false);
      const spoken = transcriptBufferRef.current.trim();
      if (spoken) {
        transcriptBufferRef.current = '';
        handleSend(spoken);
      }
    };

    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  };

  const confirmDeleteConversation = async () => {
    if (!deleteTarget) return;
    if (!deleteTarget.id.startsWith('local-')) {
      await supabase.from('ai_conversations').delete().eq('id', deleteTarget.id);
    }
    setConversations((prev) => prev.filter((c) => c.id !== deleteTarget.id));
    if (activeConvId === deleteTarget.id) {
      setActiveConvId(null);
      setMessages([]);
    }
    success('Conversation deleted.');
    setDeleteTarget(null);
  };

  return (
    <div className="flex h-[calc(100vh-8.5rem)] flex-col gap-4 lg:flex-row">
      {/* Conversations Sidebar */}
      <div className="atlas-card flex w-full flex-col p-4 lg:w-72">
        <button onClick={() => createConversation()} className="atlas-btn-primary w-full">
          <Plus className="h-4 w-4" /> New Chat
        </button>

        <div className="mt-4 flex-1 space-y-1.5 overflow-y-auto">
          {conversations.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500 dark:text-atlas-muted">
              No chats yet. Tap the mic or type to chat with ATLAS!
            </p>
          ) : (
            conversations.map((conv) => (
              <div
                key={conv.id}
                onClick={() => setActiveConvId(conv.id)}
                className={`group flex cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs font-medium transition ${
                  activeConvId === conv.id
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-600 hover:bg-emerald-50 dark:text-slate-300 dark:hover:bg-slate-800/70'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <MessageSquare className="h-4 w-4 shrink-0" />
                  <span className="truncate">{conv.title}</span>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setDeleteTarget(conv);
                  }}
                  className="rounded p-1 opacity-0 transition hover:text-rose-500 group-hover:opacity-100"
                  aria-label="Delete conversation"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Chat Area */}
      <div className="atlas-card flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-950/10 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#046A38] to-[#0FA958] text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold">ATLAS Assistant</h1>
              <p className="text-[11px] text-slate-500 dark:text-atlas-muted">
                Voice Input &amp; Chat • English &amp; Roman Urdu
              </p>
            </div>
          </div>

          <select
            value={voiceLang}
            onChange={(e) => setVoiceLang(e.target.value as 'en-PK' | 'ur-PK' | 'en-US')}
            className="rounded-xl border border-emerald-950/15 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-atlas-secondary dark:text-slate-200"
            title="Voice input language"
          >
            <option value="en-PK">Mic: Roman Urdu / Eng</option>
            <option value="ur-PK">Mic: Urdu (اردو)</option>
            <option value="en-US">Mic: English</option>
          </select>
        </div>

        {/* Messages */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.length === 0 && (
            <div className="mx-auto max-w-xl py-6 text-center">
              <button
                onClick={toggleVoiceInput}
                className={`mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full shadow-glow transition active:scale-95 ${
                  listening
                    ? 'animate-pulse bg-rose-500 text-white'
                    : 'bg-gradient-to-br from-[#046A38] via-[#0FA958] to-[#84E148] text-white'
                }`}
                aria-label="Start voice input"
              >
                {listening ? <MicOff className="h-7 w-7" /> : <Mic className="h-7 w-7" />}
              </button>
              <h2 className="text-lg font-bold">
                {listening ? 'Sun raha hoon... Boliye!' : 'How can ATLAS help you today?'}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-atlas-muted">
                Tap the mic to speak in Roman Urdu or English, or type below.
              </p>
            </div>
          )}

          {messages.map((m) => (
            <div key={m.id} className={`flex gap-3 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              {m.role !== 'user' && (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  <Bot className="h-4 w-4" />
                </div>
              )}
              <div
                className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-gradient-to-r from-[#046A38] to-[#0FA958] font-medium text-white'
                    : 'border border-emerald-950/10 bg-emerald-50/40 dark:border-slate-800 dark:bg-atlas-secondary'
                }`}
              >
                <p className="whitespace-pre-wrap">{m.content}</p>
                {m.action_taken && (
                  <div className="mt-2.5 flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Done: {String(m.action_taken.title || m.action_taken.type)}
                  </div>
                )}
              </div>
              {m.role === 'user' && (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800 dark:bg-slate-800 dark:text-slate-200">
                  <UserIcon className="h-4 w-4" />
                </div>
              )}
            </div>
          ))}

          {sending && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-600" /> ATLAS is thinking...
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* Input & Speech-to-Text Mic Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="border-t border-emerald-950/10 p-4 dark:border-slate-800"
        >
          {listening && (
            <div className="mb-2 flex items-center gap-2 rounded-xl bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
              <span className="h-2 w-2 animate-ping rounded-full bg-rose-500" />
              Listening... Boliye, text mein convert ho kar send ho jayega.
            </div>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={toggleVoiceInput}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition ${
                listening
                  ? 'animate-pulse bg-rose-500 text-white shadow-md'
                  : 'border border-emerald-950/15 bg-white text-emerald-700 hover:bg-emerald-50 dark:border-slate-700 dark:bg-atlas-secondary dark:text-emerald-400'
              }`}
              title={listening ? 'Stop listening' : 'Speak to ATLAS (Speech-to-Text)'}
              aria-label="Toggle microphone"
            >
              {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Boliye ya likhein (English / Roman Urdu)..."
              className="atlas-input flex-1"
            />
            <button type="submit" disabled={sending || !input.trim()} className="atlas-btn-primary px-5">
              <Send className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteConversation}
        title="Delete Conversation"
        message={`Delete "${deleteTarget?.title}" and all its messages?`}
      />
    </div>
  );
};

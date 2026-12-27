import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Plus,
  Search,
  CheckCircle2,
  Circle,
  Edit3,
  Trash2,
  Calendar as CalendarIcon,
  Repeat,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { mutateWithOfflineSync, readCache, writeCache } from '@/lib/offlineSync';
import { getTodayISO } from '@/lib/utils';
import type { Task, TaskCategory, TaskPriority } from '@/types/database';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';

const CATEGORIES: TaskCategory[] = ['Personal', 'University', 'Business', 'Health', 'Islamic', 'Other'];
const PRIORITIES: TaskPriority[] = ['low', 'medium', 'high'];

export const TasksPage: React.FC = () => {
  const { user } = useAuth();
  const { success, info } = useToast();

  const cacheKey = `tasks-${user?.id || 'anon'}`;
  const [tasks, setTasks] = useState<Task[]>(() => readCache<Task[]>(cacheKey, []));
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('All');
  const [viewMode, setViewMode] = useState<'all' | 'daily' | 'weekly' | 'monthly'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);

  // Form fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [category, setCategory] = useState<TaskCategory>('Personal');
  const [dueDate, setDueDate] = useState(getTodayISO());
  const [dueTime, setDueTime] = useState('');
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrenceRule, setRecurrenceRule] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const today = getTodayISO();

  const loadTasks = async () => {
    if (!user?.id) return;
    const { data, error } = await supabase
      .from('tasks')
      .select('*')
      .eq('user_id', user.id)
      .order('status', { ascending: true })
      .order('due_date', { ascending: true });
    if (!error && data) {
      setTasks(data as Task[]);
      writeCache(cacheKey, data);
    }
  };

  useEffect(() => {
    loadTasks();
  }, [user?.id]);

  const openNew = () => {
    setEditing(null);
    setTitle('');
    setDescription('');
    setPriority('medium');
    setCategory('Personal');
    setDueDate(today);
    setDueTime('');
    setIsRecurring(false);
    setModalOpen(true);
  };

  const openEdit = (t: Task) => {
    setEditing(t);
    setTitle(t.title);
    setDescription(t.description);
    setPriority(t.priority);
    setCategory(t.category);
    setDueDate(t.due_date || '');
    setDueTime(t.due_time || '');
    setIsRecurring(t.is_recurring);
    setRecurrenceRule(t.recurrence_rule || 'daily');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const taskId = editing?.id || crypto.randomUUID();
    const nowISO = new Date().toISOString();
    const payload = {
      id: taskId,
      user_id: user.id,
      title: title.trim(),
      description: description.trim(),
      priority,
      category,
      due_date: dueDate || null,
      due_time: dueTime || null,
      is_recurring: isRecurring,
      recurrence_rule: isRecurring ? recurrenceRule : null,
    };

    const optimistic: Task = {
      ...payload,
      status: editing?.status || 'todo',
      reminder_at: editing?.reminder_at || null,
      completed_at: editing?.completed_at || null,
      created_at: editing?.created_at || nowISO,
      updated_at: nowISO,
    };

    const nextList = editing ? tasks.map((t) => (t.id === editing.id ? optimistic : t)) : [optimistic, ...tasks];
    setTasks(nextList);
    writeCache(cacheKey, nextList);
    setModalOpen(false);

    const { synced } = await mutateWithOfflineSync(
      editing
        ? { table: 'tasks', action: 'update', payload, match: { id: editing.id } }
        : { table: 'tasks', action: 'insert', payload }
    );

    if (synced) success(editing ? 'Task updated!' : 'Task created!');
    else info('Task saved offline — will sync automatically.');
  };

  const toggleComplete = async (t: Task) => {
    const nextStatus = t.status === 'completed' ? 'todo' : 'completed';
    const nextList = tasks.map((item) => (item.id === t.id ? { ...item, status: nextStatus as Task['status'] } : item));
    setTasks(nextList);
    writeCache(cacheKey, nextList);

    await mutateWithOfflineSync({
      table: 'tasks',
      action: 'update',
      payload: { status: nextStatus, completed_at: nextStatus === 'completed' ? new Date().toISOString() : null },
      match: { id: t.id },
    });
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const nextList = tasks.filter((t) => t.id !== deleteTarget.id);
    setTasks(nextList);
    writeCache(cacheKey, nextList);
    await mutateWithOfflineSync({ table: 'tasks', action: 'delete', match: { id: deleteTarget.id } });
    success('Task deleted.');
    setDeleteTarget(null);
  };

  const filtered = useMemo(() => {
    const nowDate = new Date();
    const weekLater = new Date(nowDate);
    weekLater.setDate(weekLater.getDate() + 7);
    const weekISO = weekLater.toISOString().slice(0, 10);
    const monthPrefix = today.slice(0, 7);

    return tasks.filter((t) => {
      if (catFilter !== 'All' && t.category !== catFilter) return false;
      if (search && !t.title.toLowerCase().includes(search.toLowerCase())) return false;
      if (viewMode === 'daily' && t.due_date !== today) return false;
      if (viewMode === 'weekly' && (!t.due_date || t.due_date < today || t.due_date > weekISO)) return false;
      if (viewMode === 'monthly' && (!t.due_date || !t.due_date.startsWith(monthPrefix))) return false;
      return true;
    });
  }, [tasks, catFilter, search, viewMode, today]);

  const priorityBadge = (p: TaskPriority) =>
    p === 'high'
      ? 'bg-rose-500/15 text-rose-400'
      : p === 'medium'
        ? 'bg-amber-500/15 text-amber-400'
        : 'bg-sky-500/15 text-sky-400';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">My Tasks</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-atlas-muted">
            {tasks.filter((t) => t.status !== 'completed').length} pending • {tasks.filter((t) => t.status === 'completed').length} completed
          </p>
        </div>
        <button onClick={openNew} className="atlas-btn-primary">
          <Plus className="h-4 w-4" /> Add Task
        </button>
      </div>

      {/* Filters */}
      <div className="atlas-card flex flex-wrap items-center gap-3 p-4">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks..."
            className="atlas-input pl-9"
          />
        </div>
        <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="atlas-input w-auto">
          <option value="All">All Categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <div className="flex rounded-xl border border-slate-200 p-1 dark:border-slate-800">
          {(['all', 'daily', 'weekly', 'monthly'] as const).map((v) => (
            <button
              key={v}
              onClick={() => setViewMode(v)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                viewMode === v ? 'bg-atlas-gold text-slate-950' : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {/* Task List */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title="No tasks found"
          description="Create your first task to organize your personal, university, business, and Islamic goals."
          actionLabel="Add Task"
          onAction={openNew}
        />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((task) => (
            <div
              key={task.id}
              className="atlas-card flex items-start justify-between gap-4 p-4 transition hover:border-atlas-gold/40"
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <button onClick={() => toggleComplete(task)} className="mt-0.5 shrink-0">
                  {task.status === 'completed' ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                  ) : (
                    <Circle className="h-5 w-5 text-slate-400 hover:text-atlas-gold" />
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <p className={`text-sm font-semibold ${task.status === 'completed' ? 'line-through opacity-50' : ''}`}>
                    {task.title}
                  </p>
                  {task.description && (
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-atlas-muted">{task.description}</p>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                    <span className={`rounded-full px-2 py-0.5 font-semibold uppercase ${priorityBadge(task.priority)}`}>
                      {task.priority}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium dark:bg-slate-800">
                      {task.category}
                    </span>
                    {task.due_date && (
                      <span className="flex items-center gap-1 text-slate-500 dark:text-atlas-muted">
                        <CalendarIcon className="h-3 w-3" /> {task.due_date} {task.due_time ? `• ${task.due_time.slice(0, 5)}` : ''}
                      </span>
                    )}
                    {task.is_recurring && (
                      <span className="flex items-center gap-1 text-atlas-gold">
                        <Repeat className="h-3 w-3" /> {task.recurrence_rule}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  onClick={() => openEdit(task)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-atlas-gold dark:hover:bg-slate-800"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setDeleteTarget(task)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Task Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Task' : 'New Task'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Task Title</label>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} className="atlas-input" placeholder="What needs to be done?" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Description</label>
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="atlas-input" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Priority</label>
              <select value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)} className="atlas-input">
                {PRIORITIES.map((p) => (
                  <option key={p} value={p} className="capitalize">
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Category</label>
              <select value={category} onChange={(e) => setCategory(e.target.value as TaskCategory)} className="atlas-input">
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Due Date</label>
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="atlas-input" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Due Time</label>
              <input type="time" value={dueTime} onChange={(e) => setDueTime(e.target.value)} className="atlas-input" />
            </div>
          </div>
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-xs font-medium">
              <input type="checkbox" checked={isRecurring} onChange={(e) => setIsRecurring(e.target.checked)} className="h-4 w-4 accent-atlas-gold" />
              Recurring Task
            </label>
            {isRecurring && (
              <select
                value={recurrenceRule}
                onChange={(e) => setRecurrenceRule(e.target.value as 'daily' | 'weekly' | 'monthly')}
                className="atlas-input w-auto py-1.5 text-xs"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            )}
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="atlas-btn-secondary">
              Cancel
            </button>
            <button type="submit" className="atlas-btn-primary">
              {editing ? 'Update Task' : 'Create Task'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Delete Task"
        message={`Are you sure you want to delete "${deleteTarget?.title}"?`}
      />
    </div>
  );
};

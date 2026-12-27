import { supabase, isSupabaseConfigured } from './supabase';

export interface QueuedOp {
  id: string;
  table: string;
  action: 'insert' | 'update' | 'upsert' | 'delete';
  payload?: Record<string, unknown>;
  match?: Record<string, unknown>;
  onConflict?: string;
  createdAt: number;
}

const QUEUE_KEY = 'atlas-offline-sync-queue';
const CACHE_PREFIX = 'atlas-cache-';

type SyncListener = (state: { online: boolean; pendingCount: number; syncing: boolean }) => void;
const listeners = new Set<SyncListener>();
let isSyncing = false;

function notify() {
  const state = {
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    pendingCount: getSyncQueue().length,
    syncing: isSyncing,
  };
  listeners.forEach((fn) => fn(state));
}

export function subscribeSyncState(listener: SyncListener): () => void {
  listeners.add(listener);
  listener({
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    pendingCount: getSyncQueue().length,
    syncing: isSyncing,
  });
  return () => listeners.delete(listener);
}

export function readCache<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${key}`);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeCache<T>(key: string, data: T): void {
  try {
    localStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function getSyncQueue(): QueuedOp[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as QueuedOp[]) : [];
  } catch {
    return [];
  }
}

function saveSyncQueue(queue: QueuedOp[]) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // Ignore quota errors
  }
  notify();
}

export function enqueueSyncOp(op: Omit<QueuedOp, 'id' | 'createdAt'>) {
  const queue = getSyncQueue();
  queue.push({
    ...op,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
  });
  saveSyncQueue(queue);
}

async function executeOp(op: QueuedOp): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    if (op.action === 'insert' && op.payload) {
      const { error } = await supabase.from(op.table).insert(op.payload);
      return !error;
    }
    if (op.action === 'upsert' && op.payload) {
      const { error } = await supabase
        .from(op.table)
        .upsert(op.payload, op.onConflict ? { onConflict: op.onConflict } : undefined);
      return !error;
    }
    if (op.action === 'update' && op.payload && op.match) {
      let query = supabase.from(op.table).update(op.payload);
      Object.entries(op.match).forEach(([k, v]) => {
        query = query.eq(k, v);
      });
      const { error } = await query;
      return !error;
    }
    if (op.action === 'delete' && op.match) {
      let query = supabase.from(op.table).delete();
      Object.entries(op.match).forEach(([k, v]) => {
        query = query.eq(k, v);
      });
      const { error } = await query;
      return !error;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Attempts to write to Supabase immediately if online; if offline or DB fails,
 * queues the mutation locally so it syncs automatically when back online.
 */
export async function mutateWithOfflineSync(
  op: Omit<QueuedOp, 'id' | 'createdAt'>
): Promise<{ synced: boolean }> {
  const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
  if (online && isSupabaseConfigured) {
    const ok = await executeOp({ ...op, id: 'direct', createdAt: Date.now() });
    if (ok) return { synced: true };
  }
  enqueueSyncOp(op);
  return { synced: false };
}

/**
 * Flushes all queued offline operations to Supabase in FIFO order.
 */
export async function flushSyncQueue(): Promise<number> {
  if (isSyncing || !isSupabaseConfigured) return 0;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 0;

  const queue = getSyncQueue();
  if (queue.length === 0) return 0;

  isSyncing = true;
  notify();

  const remaining: QueuedOp[] = [];
  let syncedCount = 0;

  for (const op of queue) {
    const ok = await executeOp(op);
    if (ok) {
      syncedCount++;
    } else {
      remaining.push(op);
    }
  }

  isSyncing = false;
  saveSyncQueue(remaining);
  return syncedCount;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    notify();
    flushSyncQueue();
  });
  window.addEventListener('offline', () => {
    notify();
  });
}

import React, { useEffect, useMemo, useState } from 'react';
import { StickyNote, Plus, Pin, Search, Trash2, Edit3, Paperclip } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { mutateWithOfflineSync, readCache, writeCache } from '@/lib/offlineSync';
import type { Note } from '@/types/database';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';

const PRESET_CATEGORIES = [
  'Study / Lectures',
  'Assignments',
  'Exam Prep',
  'Personal',
  'Ideas',
  'Business',
  'Islamic',
  'Grocery',
];

export const NotesPage: React.FC = () => {
  const { user } = useAuth();
  const { success, error: showError, info } = useToast();

  const cacheKey = `notes-${user?.id || 'anon'}`;
  const [notes, setNotes] = useState<Note[]>(() => readCache<Note[]>(cacheKey, []));
  const [search, setSearch] = useState('');
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<string>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Note | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Note | null>(null);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [categorySelect, setCategorySelect] = useState('Study / Lectures');
  const [customCategory, setCustomCategory] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const loadNotes = async () => {
    if (!user?.id) return;
    const { data, error } = await supabase
      .from('notes')
      .select('*')
      .eq('user_id', user.id)
      .order('is_pinned', { ascending: false })
      .order('updated_at', { ascending: false });
    if (!error && data) {
      setNotes(data as Note[]);
      writeCache(cacheKey, data);
    }
  };

  useEffect(() => {
    loadNotes();
  }, [user?.id]);

  // Dynamic list of all categories present in user's notes (including custom ones like "Grocery", "Gym", etc.)
  const availableFilterCategories = useMemo(() => {
    const set = new Set<string>(['All']);
    notes.forEach((n) => {
      if (n.category) set.add(n.category);
    });
    return Array.from(set);
  }, [notes]);

  const openNew = () => {
    setEditing(null);
    setTitle('');
    setContent('');
    setCategorySelect('Study / Lectures');
    setCustomCategory('');
    setTagsInput('');
    setFile(null);
    setModalOpen(true);
  };

  const openEdit = (n: Note) => {
    setEditing(n);
    setTitle(n.title);
    setContent(n.content);
    if (PRESET_CATEGORIES.includes(n.category)) {
      setCategorySelect(n.category);
      setCustomCategory('');
    } else {
      setCategorySelect('Other');
      setCustomCategory(n.category);
    }
    setTagsInput(n.tags.join(', '));
    setFile(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const finalCategory =
      categorySelect === 'Other' ? customCategory.trim() : categorySelect;
    if (!finalCategory) {
      showError('Please enter your custom category name (e.g. Grocery).');
      return;
    }

    setSaving(true);
    try {
      let attachmentUrl = editing?.attachment_url ?? null;
      if (file && navigator.onLine) {
        const path = `${user.id}/notes/${Date.now()}-${file.name}`;
        const { error: uploadErr } = await supabase.storage.from('atlas-files').upload(path, file);
        if (!uploadErr) attachmentUrl = path;
      }

      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const noteId = editing?.id || crypto.randomUUID();
      const nowISO = new Date().toISOString();
      const newNote: Note = {
        id: noteId,
        user_id: user.id,
        title: title.trim(),
        content,
        category: finalCategory,
        tags,
        is_pinned: editing?.is_pinned ?? false,
        attachment_url: attachmentUrl,
        created_at: editing?.created_at || nowISO,
        updated_at: nowISO,
      };

      const nextNotes = editing
        ? notes.map((n) => (n.id === editing.id ? newNote : n))
        : [newNote, ...notes];
      setNotes(nextNotes);
      writeCache(cacheKey, nextNotes);
      setModalOpen(false);

      const { synced } = await mutateWithOfflineSync(
        editing
          ? {
              table: 'notes',
              action: 'update',
              payload: { title: newNote.title, content: newNote.content, category: finalCategory, tags, attachment_url: attachmentUrl },
              match: { id: editing.id },
            }
          : {
              table: 'notes',
              action: 'insert',
              payload: {
                id: noteId,
                user_id: user.id,
                title: newNote.title,
                content: newNote.content,
                category: finalCategory,
                tags,
                is_pinned: false,
                attachment_url: attachmentUrl,
              },
            }
      );

      if (synced) success(editing ? 'Note updated!' : `Note saved under "${finalCategory}"!`);
      else info('Note saved offline — will sync automatically when connected.');
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to save note');
    } finally {
      setSaving(false);
    }
  };

  const togglePin = async (n: Note) => {
    const nextPinned = !n.is_pinned;
    const nextNotes = notes
      .map((item) => (item.id === n.id ? { ...item, is_pinned: nextPinned } : item))
      .sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned));
    setNotes(nextNotes);
    writeCache(cacheKey, nextNotes);
    await mutateWithOfflineSync({
      table: 'notes',
      action: 'update',
      payload: { is_pinned: nextPinned },
      match: { id: n.id },
    });
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const nextNotes = notes.filter((n) => n.id !== deleteTarget.id);
    setNotes(nextNotes);
    writeCache(cacheKey, nextNotes);
    await mutateWithOfflineSync({ table: 'notes', action: 'delete', match: { id: deleteTarget.id } });
    success('Note deleted.');
    setDeleteTarget(null);
  };

  const filtered = notes.filter((n) => {
    if (activeCategoryFilter !== 'All' && n.category !== activeCategoryFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      n.title.toLowerCase().includes(q) ||
      n.content.toLowerCase().includes(q) ||
      n.category.toLowerCase().includes(q) ||
      n.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Notes &amp; Knowledge Base</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-atlas-muted">
            Organize lectures, assignments, exam prep, grocery lists, and custom categories — works offline too.
          </p>
        </div>
        <button onClick={openNew} className="atlas-btn-primary">
          <Plus className="h-4 w-4" /> New Note
        </button>
      </div>

      {/* Search + Dynamic Category Filter Pills */}
      <div className="space-y-3">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notes, categories, or tags..."
            className="atlas-input pl-10"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {availableFilterCategories.map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveCategoryFilter(cat)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                activeCategoryFilter === cat
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'border border-emerald-950/15 bg-white text-slate-600 hover:bg-emerald-50 dark:border-slate-800 dark:bg-atlas-card dark:text-slate-300'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={StickyNote}
          title="No notes found"
          description="Create your first note with student, personal, or your own custom category."
          actionLabel="Create Note"
          onAction={openNew}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((n) => (
            <div key={n.id} className={`atlas-card flex flex-col justify-between p-5 ${n.is_pinned ? 'border-emerald-500/50' : ''}`}>
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-bold">{n.title}</h3>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => togglePin(n)}
                      className={`rounded-lg p-1 ${n.is_pinned ? 'text-emerald-600' : 'text-slate-400 hover:text-emerald-600'}`}
                      title="Pin note"
                    >
                      <Pin className="h-4 w-4" />
                    </button>
                    <button onClick={() => openEdit(n)} className="rounded-lg p-1 text-slate-400 hover:text-emerald-600">
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button onClick={() => setDeleteTarget(n)} className="rounded-lg p-1 text-slate-400 hover:text-rose-500">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <p className="mt-2 line-clamp-4 whitespace-pre-wrap text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {n.content}
                </p>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  {n.category}
                </span>
                {n.tags.map((tag) => (
                  <span key={tag} className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] dark:bg-slate-800">
                    #{tag}
                  </span>
                ))}
                {n.attachment_url && (
                  <span className="flex items-center gap-1 text-[10px] text-emerald-600">
                    <Paperclip className="h-3 w-3" /> Attachment
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Note' : 'New Note'} maxWidth="max-w-2xl">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Title</label>
              <input required value={title} onChange={(e) => setTitle(e.target.value)} className="atlas-input" placeholder="e.g. DSA Midterm Notes or Grocery List" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Category</label>
              <select value={categorySelect} onChange={(e) => setCategorySelect(e.target.value)} className="atlas-input">
                {PRESET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value="Other">Other (Custom Category...)</option>
              </select>
            </div>
          </div>

          {categorySelect === 'Other' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-emerald-700 dark:text-emerald-400">
                Custom Category Name
              </label>
              <input
                required
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                className="atlas-input border-emerald-500/50"
                placeholder="e.g. Grocery, Hostel, Gym, FYP..."
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium">Content</label>
            <textarea rows={7} required value={content} onChange={(e) => setContent(e.target.value)} className="atlas-input" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Tags (comma separated)</label>
              <input value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} className="atlas-input" placeholder="exam, chapter-3, shopping" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Attach File (optional)</label>
              <input type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} className="atlas-input py-2 text-xs" />
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setModalOpen(false)} className="atlas-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="atlas-btn-primary">
              {saving ? 'Saving...' : 'Save Note'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Delete Note"
        message={`Delete note "${deleteTarget?.title}"?`}
      />
    </div>
  );
};

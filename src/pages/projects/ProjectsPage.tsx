import React, { useEffect, useState } from 'react';
import { FolderKanban, Plus, Trash2, CheckCircle2, Circle, Flag, Calendar, Edit3, Briefcase } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { mutateWithOfflineSync, readCache, writeCache } from '@/lib/offlineSync';
import type { Client, Milestone, Project, ProjectTask } from '@/types/database';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';

export const ProjectsPage: React.FC = () => {
  const { user } = useAuth();
  const { success, error: showError } = useToast();

  const projCacheKey = `projects-${user?.id || 'anon'}`;
  const clientCacheKey = `clients-${user?.id || 'anon'}`;

  const [projects, setProjects] = useState<Project[]>(() => readCache<Project[]>(projCacheKey, []));
  const [clients, setClients] = useState<Client[]>(() => readCache<Client[]>(clientCacheKey, []));
  const [selected, setSelected] = useState<Project | null>(null);
  const [pTasks, setPTasks] = useState<ProjectTask[]>([]);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);

  // Project + Client form fields
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Business');
  const [status, setStatus] = useState<Project['status']>('active');
  const [startDate, setStartDate] = useState('');
  const [deadline, setDeadline] = useState('');
  const [progress, setProgress] = useState(0);
  const [notes, setNotes] = useState('');

  // Linked Client fields (two-way synced with Business & Clients)
  const [clientId, setClientId] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientCompany, setClientCompany] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientValue, setClientValue] = useState('');

  // Quick subtask / milestone
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newMilestoneTitle, setNewMilestoneTitle] = useState('');

  const loadProjects = async () => {
    if (!user?.id) return;
    const [pRes, cRes] = await Promise.all([
      supabase.from('projects').select('*').eq('user_id', user.id).order('updated_at', { ascending: false }),
      supabase.from('clients').select('*').eq('user_id', user.id).order('name', { ascending: true }),
    ]);
    if (!pRes.error && pRes.data) {
      const list = pRes.data as Project[];
      setProjects(list);
      writeCache(projCacheKey, list);
      if (selected) {
        setSelected(list.find((p) => p.id === selected.id) || null);
      }
    }
    if (!cRes.error && cRes.data) {
      setClients(cRes.data as Client[]);
      writeCache(clientCacheKey, cRes.data);
    }
  };

  useEffect(() => {
    loadProjects();
  }, [user?.id]);

  useEffect(() => {
    if (!selected) {
      setPTasks([]);
      setMilestones([]);
      return;
    }
    Promise.all([
      supabase.from('project_tasks').select('*').eq('project_id', selected.id).order('created_at', { ascending: true }),
      supabase.from('milestones').select('*').eq('project_id', selected.id).order('target_date', { ascending: true }),
    ]).then(([tRes, mRes]) => {
      if (!tRes.error && tRes.data) setPTasks(tRes.data as ProjectTask[]);
      if (!mRes.error && mRes.data) setMilestones(mRes.data as Milestone[]);
    });
  }, [selected?.id]);

  const openNewModal = () => {
    setEditingProject(null);
    setName('');
    setDescription('');
    setCategory('Business');
    setStatus('active');
    setStartDate('');
    setDeadline('');
    setProgress(0);
    setNotes('');
    setClientId('');
    setClientName('');
    setClientCompany('');
    setClientEmail('');
    setClientPhone('');
    setClientValue('');
    setModalOpen(true);
  };

  const openEditModal = (p: Project) => {
    setEditingProject(p);
    setName(p.name);
    setDescription(p.description);
    setCategory(p.category);
    setStatus(p.status);
    setStartDate(p.start_date || '');
    setDeadline(p.deadline || '');
    setProgress(p.progress);
    setNotes(p.notes);

    const linkedClient = clients.find((c) => c.id === p.client_id);
    if (linkedClient) {
      setClientId(linkedClient.id);
      setClientName(linkedClient.name);
      setClientCompany(linkedClient.company);
      setClientEmail(linkedClient.email);
      setClientPhone(linkedClient.phone);
      setClientValue(String(linkedClient.project_value || ''));
    } else {
      setClientId(p.client_id || '');
      setClientName('');
      setClientCompany('');
      setClientEmail('');
      setClientPhone('');
      setClientValue('');
    }
    setModalOpen(true);
  };

  const handleSelectExistingClient = (cid: string) => {
    setClientId(cid);
    const found = clients.find((c) => c.id === cid);
    if (found) {
      setClientName(found.name);
      setClientCompany(found.company);
      setClientEmail(found.email);
      setClientPhone(found.phone);
      setClientValue(String(found.project_value || ''));
    }
  };

  const recalcProgress = async (projectId: string, updatedTasks: ProjectTask[]) => {
    const pct =
      updatedTasks.length === 0
        ? 0
        : Math.round((updatedTasks.filter((t) => t.completed).length / updatedTasks.length) * 100);
    await mutateWithOfflineSync({ table: 'projects', action: 'update', payload: { progress: pct }, match: { id: projectId } });
    setProjects((prev) => prev.map((p) => (p.id === projectId ? { ...p, progress: pct } : p)));
    setSelected((prev) => (prev && prev.id === projectId ? { ...prev, progress: pct } : prev));
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const nowISO = new Date().toISOString();

    // Step 1: Sync Client (create or update in Business & Clients if client details provided)
    let resolvedClientId: string | null = clientId || null;
    const trimmedClientName = clientName.trim();

    if (trimmedClientName) {
      const existing =
        clients.find((c) => c.id === clientId) ||
        clients.find((c) => c.name.trim().toLowerCase() === trimmedClientName.toLowerCase());

      if (existing) {
        resolvedClientId = existing.id;
        const updatedClient: Client = {
          ...existing,
          name: trimmedClientName,
          company: clientCompany.trim() || existing.company,
          email: clientEmail.trim() || existing.email,
          phone: clientPhone.trim() || existing.phone,
          services: existing.services || name.trim(),
          project_value: clientValue !== '' ? Number(clientValue) : existing.project_value,
          updated_at: nowISO,
        };
        const nextClients = clients.map((c) => (c.id === existing.id ? updatedClient : c));
        setClients(nextClients);
        writeCache(clientCacheKey, nextClients);
        await mutateWithOfflineSync({
          table: 'clients',
          action: 'update',
          payload: {
            name: updatedClient.name,
            company: updatedClient.company,
            email: updatedClient.email,
            phone: updatedClient.phone,
            services: updatedClient.services,
            project_value: updatedClient.project_value,
          },
          match: { id: existing.id },
        });
      } else {
        const newCid = crypto.randomUUID();
        resolvedClientId = newCid;
        const newClient: Client = {
          id: newCid,
          user_id: user.id,
          name: trimmedClientName,
          email: clientEmail.trim(),
          phone: clientPhone.trim(),
          company: clientCompany.trim(),
          services: name.trim(),
          billing_type: 'one_time',
          project_value: Number(clientValue) || 0,
          amount_paid: 0,
          payment_status: 'pending',
          status: status === 'completed' ? 'completed' : 'active',
          follow_up_date: deadline || null,
          notes: `Synced from project "${name.trim()}"`,
          created_at: nowISO,
          updated_at: nowISO,
        };
        const nextClients = [newClient, ...clients];
        setClients(nextClients);
        writeCache(clientCacheKey, nextClients);
        await mutateWithOfflineSync({
          table: 'clients',
          action: 'insert',
          payload: {
            id: newCid,
            user_id: user.id,
            name: newClient.name,
            email: newClient.email,
            phone: newClient.phone,
            company: newClient.company,
            services: newClient.services,
            billing_type: newClient.billing_type,
            project_value: newClient.project_value,
            amount_paid: 0,
            payment_status: 'pending',
            status: newClient.status,
            follow_up_date: newClient.follow_up_date,
            notes: newClient.notes,
          },
        });
      }
    }

    // Step 2: Save or Update Project with linked client_id
    const projId = editingProject?.id || crypto.randomUUID();
    const savedProject: Project = {
      id: projId,
      user_id: user.id,
      client_id: resolvedClientId,
      name: name.trim(),
      description: description.trim(),
      category,
      status,
      start_date: startDate || null,
      deadline: deadline || null,
      progress: Number(progress) || 0,
      notes: notes.trim(),
      created_at: editingProject?.created_at || nowISO,
      updated_at: nowISO,
    };

    const nextProjects = editingProject
      ? projects.map((p) => (p.id === editingProject.id ? savedProject : p))
      : [savedProject, ...projects];
    setProjects(nextProjects);
    writeCache(projCacheKey, nextProjects);
    setSelected(savedProject);
    setModalOpen(false);

    const dbPayload = {
      id: projId,
      user_id: user.id,
      client_id: resolvedClientId,
      name: savedProject.name,
      description: savedProject.description,
      category: savedProject.category,
      status: savedProject.status,
      start_date: savedProject.start_date,
      deadline: savedProject.deadline,
      progress: savedProject.progress,
      notes: savedProject.notes,
    };

    await mutateWithOfflineSync(
      editingProject
        ? { table: 'projects', action: 'update', payload: dbPayload, match: { id: editingProject.id } }
        : { table: 'projects', action: 'insert', payload: dbPayload }
    );

    success(
      trimmedClientName
        ? `Project ${editingProject ? 'updated' : 'created'} & synced with client "${trimmedClientName}"!`
        : editingProject
          ? 'Project updated!'
          : 'Project created!'
    );
  };

  const addProjectTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selected || !newTaskTitle.trim()) return;
    const { data, error } = await supabase
      .from('project_tasks')
      .insert({ user_id: user.id, project_id: selected.id, title: newTaskTitle.trim() })
      .select()
      .single();
    if (error) showError(error.message);
    else if (data) {
      const next = [...pTasks, data as ProjectTask];
      setPTasks(next);
      setNewTaskTitle('');
      await recalcProgress(selected.id, next);
    }
  };

  const toggleProjectTask = async (pt: ProjectTask) => {
    const nextCompleted = !pt.completed;
    const { error } = await supabase.from('project_tasks').update({ completed: nextCompleted }).eq('id', pt.id);
    if (!error && selected) {
      const next = pTasks.map((t) => (t.id === pt.id ? { ...t, completed: nextCompleted } : t));
      setPTasks(next);
      await recalcProgress(selected.id, next);
    }
  };

  const addMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selected || !newMilestoneTitle.trim()) return;
    const { data, error } = await supabase
      .from('milestones')
      .insert({ user_id: user.id, project_id: selected.id, title: newMilestoneTitle.trim() })
      .select()
      .single();
    if (!error && data) {
      setMilestones((prev) => [...prev, data as Milestone]);
      setNewMilestoneTitle('');
    }
  };

  const toggleMilestone = async (m: Milestone) => {
    const { error } = await supabase.from('milestones').update({ completed: !m.completed }).eq('id', m.id);
    if (!error) setMilestones((prev) => prev.map((x) => (x.id === m.id ? { ...x, completed: !x.completed } : x)));
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const next = projects.filter((p) => p.id !== deleteTarget.id);
    setProjects(next);
    writeCache(projCacheKey, next);
    if (selected?.id === deleteTarget.id) setSelected(null);
    await mutateWithOfflineSync({ table: 'projects', action: 'delete', match: { id: deleteTarget.id } });
    success('Project deleted.');
    setDeleteTarget(null);
  };

  const getLinkedClient = (p: Project) => clients.find((c) => c.id === p.client_id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Projects</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-atlas-muted">
            Two-way synced with Business &amp; Clients — manage tasks, milestones, deadlines &amp; client details.
          </p>
        </div>
        <button onClick={openNewModal} className="atlas-btn-primary">
          <Plus className="h-4 w-4" /> New Project
        </button>
      </div>

      {projects.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No projects yet"
          description="Create a project or add a client in Business & Clients — both sync automatically."
          actionLabel="Create Project"
          onAction={openNewModal}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Project List */}
          <div className="space-y-3">
            {projects.map((p) => {
              const linked = getLinkedClient(p);
              return (
                <div
                  key={p.id}
                  onClick={() => setSelected(p)}
                  className={`atlas-card cursor-pointer p-4 transition ${
                    selected?.id === p.id ? 'border-emerald-500 ring-1 ring-emerald-500/40' : 'hover:border-emerald-500/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold">{p.name}</h3>
                      <span className="text-[11px] text-slate-500">
                        {p.category} • {p.status}
                      </span>
                    </div>
                    <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">{p.progress}%</span>
                  </div>
                  {linked && (
                    <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                      <Briefcase className="h-3 w-3" /> {linked.company || linked.name}
                    </p>
                  )}
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${p.progress}%` }} />
                  </div>
                  {p.deadline && (
                    <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-400">
                      <Calendar className="h-3 w-3" /> Due {p.deadline}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Selected Project Details */}
          <div className="lg:col-span-2">
            {!selected ? (
              <div className="atlas-card flex h-64 items-center justify-center p-6 text-sm text-slate-500">
                Select a project on the left to view, edit, or manage its tasks and milestones.
              </div>
            ) : (
              <div className="atlas-card space-y-6 p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold">{selected.name}</h2>
                    {selected.description && (
                      <p className="mt-1 text-sm text-slate-500 dark:text-atlas-muted">{selected.description}</p>
                    )}
                    {(() => {
                      const linked = getLinkedClient(selected);
                      return linked ? (
                        <div className="mt-2 inline-flex flex-wrap items-center gap-2 rounded-xl bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-800 dark:text-emerald-300">
                          <Briefcase className="h-3.5 w-3.5" />
                          <strong>Client:</strong> {linked.name}
                          {linked.company ? ` (${linked.company})` : ''}
                          {linked.email ? ` • ${linked.email}` : ''}
                        </div>
                      ) : null;
                    })()}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => openEditModal(selected)}
                      className="atlas-btn-secondary py-1.5 text-xs"
                    >
                      <Edit3 className="h-3.5 w-3.5" /> Edit
                    </button>
                    <button
                      onClick={() => setDeleteTarget(selected)}
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {selected.notes && (
                  <div className="rounded-xl bg-slate-50 p-3.5 text-xs whitespace-pre-wrap text-slate-600 dark:bg-atlas-secondary dark:text-slate-300">
                    {selected.notes}
                  </div>
                )}

                {/* Tasks */}
                <div>
                  <h3 className="mb-3 text-sm font-semibold">Project Tasks ({pTasks.filter((t) => t.completed).length}/{pTasks.length})</h3>
                  <form onSubmit={addProjectTask} className="mb-3 flex gap-2">
                    <input
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                      placeholder="Add a task to this project..."
                      className="atlas-input flex-1"
                    />
                    <button type="submit" className="atlas-btn-primary">Add</button>
                  </form>
                  <div className="space-y-2">
                    {pTasks.map((pt) => (
                      <button
                        key={pt.id}
                        onClick={() => toggleProjectTask(pt)}
                        className="flex w-full items-center gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5 text-left text-sm dark:bg-atlas-secondary"
                      >
                        {pt.completed ? <CheckCircle2 className="h-4 w-4 text-emerald-500" /> : <Circle className="h-4 w-4 text-slate-400" />}
                        <span className={pt.completed ? 'line-through opacity-50' : ''}>{pt.title}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Milestones */}
                <div>
                  <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                    <Flag className="h-4 w-4 text-emerald-600" /> Milestones
                  </h3>
                  <form onSubmit={addMilestone} className="mb-3 flex gap-2">
                    <input
                      value={newMilestoneTitle}
                      onChange={(e) => setNewMilestoneTitle(e.target.value)}
                      placeholder="Add a milestone..."
                      className="atlas-input flex-1"
                    />
                    <button type="submit" className="atlas-btn-secondary">Add</button>
                  </form>
                  <div className="space-y-2">
                    {milestones.map((m) => (
                      <button
                        key={m.id}
                        onClick={() => toggleMilestone(m)}
                        className="flex w-full items-center gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 text-left text-sm dark:border-slate-800"
                      >
                        {m.completed ? <CheckCircle2 className="h-4 w-4 text-emerald-500" /> : <Circle className="h-4 w-4 text-emerald-600" />}
                        <span className={m.completed ? 'line-through opacity-50' : ''}>{m.title}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create / Edit Project Modal with Full Client Sync Options */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingProject ? 'Edit Project' : 'Create Project'}
        subtitle="Any client details entered here automatically sync with Business & Clients."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveProject} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Project Name</label>
              <input required value={name} onChange={(e) => setName(e.target.value)} className="atlas-input" placeholder="e.g. Website SEO / Mobile App" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Category</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="atlas-input">
                <option>Business</option>
                <option>Website</option>
                <option>SEO</option>
                <option>Mobile App</option>
                <option>Design</option>
                <option>University</option>
                <option>Personal</option>
                <option>Other</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">Description</label>
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="atlas-input" />
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium">Status</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as Project['status'])} className="atlas-input">
                <option value="planning">Planning</option>
                <option value="active">Active</option>
                <option value="on_hold">On Hold</option>
                <option value="completed">Completed</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Start Date</label>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="atlas-input" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Deadline</label>
              <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="atlas-input" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Progress ({progress}%)</label>
              <input
                type="range"
                min={0}
                max={100}
                value={progress}
                onChange={(e) => setProgress(Number(e.target.value))}
                className="mt-2.5 w-full accent-emerald-600"
              />
            </div>
          </div>

          {/* Linked Client Details (Two-Way Synced with Business & Clients) */}
          <div className="space-y-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4">
            <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
              Linked Client Details (Auto-syncs to Business &amp; Clients)
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Pick Existing Client</label>
                <select
                  value={clientId}
                  onChange={(e) => handleSelectExistingClient(e.target.value)}
                  className="atlas-input"
                >
                  <option value="">-- New Client / None --</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.company ? `${c.company} (${c.name})` : c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Client Name</label>
                <input value={clientName} onChange={(e) => setClientName(e.target.value)} className="atlas-input" placeholder="e.g. Farooq Glass" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Company / Business</label>
                <input value={clientCompany} onChange={(e) => setClientCompany(e.target.value)} className="atlas-input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Project Value</label>
                <input type="number" min={0} value={clientValue} onChange={(e) => setClientValue(e.target.value)} className="atlas-input" placeholder="e.g. 25000" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Client Email</label>
                <input type="email" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} className="atlas-input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Client Phone</label>
                <input value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} className="atlas-input" />
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">Project Notes / Links / Deliverables</label>
            <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className="atlas-input" placeholder="Scope, links, credentials, deliverables..." />
          </div>

          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setModalOpen(false)} className="atlas-btn-secondary">Cancel</button>
            <button type="submit" className="atlas-btn-primary">
              {editingProject ? 'Save Changes' : 'Create Project'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Delete Project"
        message={`Delete "${deleteTarget?.name}" and all its tasks and milestones?`}
      />
    </div>
  );
};

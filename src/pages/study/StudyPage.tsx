import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Clock, BookOpen, CheckCircle2, Timer } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { getTodayISO } from '@/lib/utils';
import type { Assignment, StudySession, Subject } from '@/types/database';
import { Modal } from '@/components/ui/Modal';
import { FocusTimer } from '@/components/study/FocusTimer';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const StudyPage: React.FC = () => {
  const { user } = useAuth();
  const { success, error: showError } = useToast();

  const [tab, setTab] = useState<'focus' | 'timetable' | 'assignments' | 'sessions'>('focus');
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [sessions, setSessions] = useState<StudySession[]>([]);

  const [subModal, setSubModal] = useState(false);
  const [assModal, setAssModal] = useState(false);
  const [sesModal, setSesModal] = useState(false);

  // Subject form
  const [subName, setSubName] = useState('');
  const [subCode, setSubCode] = useState('');
  const [instructor, setInstructor] = useState('');
  const [schedDay, setSchedDay] = useState('Monday');
  const [schedTime, setSchedTime] = useState('09:00');
  const [room, setRoom] = useState('');

  // Assignment form
  const [assTitle, setAssTitle] = useState('');
  const [assSubjectId, setAssSubjectId] = useState('');
  const [assType, setAssType] = useState<Assignment['type']>('assignment');
  const [assDue, setAssDue] = useState(getTodayISO());

  // Session form
  const [sesTopic, setSesTopic] = useState('');
  const [sesSubjectId, setSesSubjectId] = useState('');
  const [sesDuration, setSesDuration] = useState(60);

  const loadStudy = async () => {
    if (!user?.id) return;
    const [sRes, aRes, ssRes] = await Promise.all([
      supabase.from('subjects').select('*').eq('user_id', user.id).order('schedule_time', { ascending: true }),
      supabase.from('assignments').select('*').eq('user_id', user.id).order('due_date', { ascending: true }),
      supabase.from('study_sessions').select('*').eq('user_id', user.id).order('session_date', { ascending: false }).limit(30),
    ]);
    if (sRes.data) setSubjects(sRes.data as Subject[]);
    if (aRes.data) setAssignments(aRes.data as Assignment[]);
    if (ssRes.data) setSessions(ssRes.data as StudySession[]);
  };

  useEffect(() => {
    loadStudy();
  }, [user?.id]);

  const addSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const { error } = await supabase.from('subjects').insert({
      user_id: user.id,
      name: subName.trim(),
      code: subCode.trim(),
      instructor: instructor.trim(),
      schedule_day: schedDay,
      schedule_time: schedTime,
      room: room.trim(),
    });
    if (error) showError(error.message);
    else {
      success('Subject added to timetable!');
      setSubName('');
      setSubCode('');
      setInstructor('');
      setRoom('');
      setSubModal(false);
      loadStudy();
    }
  };

  const addAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const { error } = await supabase.from('assignments').insert({
      user_id: user.id,
      subject_id: assSubjectId || null,
      title: assTitle.trim(),
      type: assType,
      due_date: assDue || null,
    });
    if (error) showError(error.message);
    else {
      success('Assignment/Exam added!');
      setAssTitle('');
      setAssModal(false);
      loadStudy();
    }
  };

  const addSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const { error } = await supabase.from('study_sessions').insert({
      user_id: user.id,
      subject_id: sesSubjectId || null,
      topic: sesTopic.trim(),
      duration_minutes: Math.max(5, sesDuration),
      session_date: getTodayISO(),
    });
    if (error) showError(error.message);
    else {
      success('Study session logged!');
      setSesTopic('');
      setSesModal(false);
      loadStudy();
    }
  };

  const toggleAssignmentStatus = async (a: Assignment) => {
    const next = a.status === 'submitted' ? 'pending' : 'submitted';
    const { error } = await supabase.from('assignments').update({ status: next }).eq('id', a.id);
    if (!error) setAssignments((prev) => prev.map((x) => (x.id === a.id ? { ...x, status: next } : x)));
  };

  const deleteSubject = async (id: string) => {
    await supabase.from('subjects').delete().eq('id', id);
    setSubjects((prev) => prev.filter((s) => s.id !== id));
  };

  const deleteAssignment = async (id: string) => {
    await supabase.from('assignments').delete().eq('id', id);
    setAssignments((prev) => prev.filter((a) => a.id !== id));
  };

  const handleFocusComplete = async (durationMinutes: number, topic: string, subjectId: string) => {
    if (!user) return;
    const { error } = await supabase.from('study_sessions').insert({
      user_id: user.id,
      subject_id: subjectId || null,
      topic,
      duration_minutes: Math.max(1, durationMinutes),
      session_date: getTodayISO(),
    });
    if (error) showError(error.message);
    else {
      success(`Focus session (${durationMinutes} min) complete & saved!`);
      loadStudy();
    }
  };

  const totalStudyMins = sessions.reduce((s, x) => s + x.duration_minutes, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Study Planner</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-atlas-muted">
            {subjects.length} subjects • {assignments.filter((a) => a.status !== 'submitted').length} pending deadlines •{' '}
            {Math.round((totalStudyMins / 60) * 10) / 10} hrs studied
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setSubModal(true)} className="atlas-btn-secondary">
            <Plus className="h-4 w-4" /> Subject
          </button>
          <button onClick={() => setAssModal(true)} className="atlas-btn-secondary">
            <Plus className="h-4 w-4" /> Assignment / Exam
          </button>
          <button onClick={() => setSesModal(true)} className="atlas-btn-primary">
            <Clock className="h-4 w-4" /> Log Study
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'focus' as const, label: 'Focus Counter', icon: Timer },
          { id: 'timetable' as const, label: 'Weekly Timetable' },
          { id: 'assignments' as const, label: 'Assignments & Exams' },
          { id: 'sessions' as const, label: 'Study Sessions' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              tab === t.id
                ? 'bg-gradient-to-r from-[#0284C7] to-[#2596FF] text-white shadow-sm'
                : 'border border-sky-950/10 bg-white text-slate-600 hover:border-sky-300 dark:border-sky-900/50 dark:bg-atlas-card dark:text-slate-300'
            }`}
          >
            {t.icon && <t.icon className="h-3.5 w-3.5" />}
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'focus' && (
        <FocusTimer subjects={subjects} onFocusComplete={handleFocusComplete} />
      )}

      {tab === 'timetable' && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {DAYS.map((day) => {
            const daySubs = subjects.filter((s) => s.schedule_day === day);
            return (
              <div key={day} className="atlas-card p-4">
                <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-atlas-gold">{day}</h3>
                {daySubs.length === 0 ? (
                  <p className="py-4 text-xs text-slate-500">No classes scheduled.</p>
                ) : (
                  <div className="space-y-2">
                    {daySubs.map((s) => (
                      <div key={s.id} className="flex items-start justify-between rounded-xl bg-slate-50 p-3 text-xs dark:bg-atlas-secondary">
                        <div>
                          <p className="font-bold">{s.name} {s.code && `(${s.code})`}</p>
                          <p className="mt-0.5 text-slate-500">
                            {s.schedule_time} {s.room && `• ${s.room}`} {s.instructor && `• ${s.instructor}`}
                          </p>
                        </div>
                        <button onClick={() => deleteSubject(s.id)} className="text-slate-400 hover:text-rose-500">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {tab === 'assignments' && (
        <div className="space-y-2.5">
          {assignments.length === 0 ? (
            <div className="atlas-card p-10 text-center text-sm text-slate-500">No assignments or exams added yet.</div>
          ) : (
            assignments.map((a) => {
              const sub = subjects.find((s) => s.id === a.subject_id);
              return (
                <div key={a.id} className="atlas-card flex items-center justify-between gap-4 p-4">
                  <button onClick={() => toggleAssignmentStatus(a)} className="flex flex-1 items-center gap-3 text-left">
                    <CheckCircle2 className={`h-5 w-5 ${a.status === 'submitted' ? 'text-sky-500' : 'text-slate-400'}`} />
                    <div>
                      <p className={`text-sm font-semibold ${a.status === 'submitted' ? 'line-through opacity-50' : ''}`}>
                        {a.title}
                      </p>
                      <p className="text-xs text-slate-500">
                        <span className="uppercase text-atlas-gold">{a.type}</span>
                        {sub ? ` • ${sub.name}` : ''} {a.due_date ? ` • Due ${a.due_date}` : ''}
                      </p>
                    </div>
                  </button>
                  <button onClick={() => deleteAssignment(a.id)} className="text-slate-400 hover:text-rose-500">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'sessions' && (
        <div className="space-y-2.5">
          {sessions.length === 0 ? (
            <div className="atlas-card p-10 text-center text-sm text-slate-500">No study sessions logged yet.</div>
          ) : (
            sessions.map((ss) => {
              const sub = subjects.find((s) => s.id === ss.subject_id);
              return (
                <div key={ss.id} className="atlas-card flex items-center justify-between p-4">
                  <div className="flex items-center gap-3">
                    <BookOpen className="h-5 w-5 text-atlas-gold" />
                    <div>
                      <p className="text-sm font-semibold">{ss.topic}</p>
                      <p className="text-xs text-slate-500">
                        {sub?.name || 'General'} • {ss.session_date}
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full bg-atlas-gold/15 px-3 py-1 text-xs font-bold text-atlas-gold">
                    {ss.duration_minutes} min
                  </span>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Modals */}
      <Modal open={subModal} onClose={() => setSubModal(false)} title="Add Subject">
        <form onSubmit={addSubject} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Subject Name</label>
              <input required value={subName} onChange={(e) => setSubName(e.target.value)} className="atlas-input" placeholder="Data Structures" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Course Code</label>
              <input value={subCode} onChange={(e) => setSubCode(e.target.value)} className="atlas-input" placeholder="CS-201" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Day</label>
              <select value={schedDay} onChange={(e) => setSchedDay(e.target.value)} className="atlas-input">
                {DAYS.map((d) => <option key={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Time</label>
              <input type="time" value={schedTime} onChange={(e) => setSchedTime(e.target.value)} className="atlas-input" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Instructor</label>
              <input value={instructor} onChange={(e) => setInstructor(e.target.value)} className="atlas-input" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Room</label>
              <input value={room} onChange={(e) => setRoom(e.target.value)} className="atlas-input" />
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setSubModal(false)} className="atlas-btn-secondary">Cancel</button>
            <button type="submit" className="atlas-btn-primary">Add Subject</button>
          </div>
        </form>
      </Modal>

      <Modal open={assModal} onClose={() => setAssModal(false)} title="Add Assignment or Exam">
        <form onSubmit={addAssignment} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Title</label>
            <input required value={assTitle} onChange={(e) => setAssTitle(e.target.value)} className="atlas-input" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Type</label>
              <select value={assType} onChange={(e) => setAssType(e.target.value as Assignment['type'])} className="atlas-input">
                <option value="assignment">Assignment</option>
                <option value="exam">Exam</option>
                <option value="quiz">Quiz</option>
                <option value="project">Project</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Due Date</label>
              <input type="date" value={assDue} onChange={(e) => setAssDue(e.target.value)} className="atlas-input" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Subject</label>
            <select value={assSubjectId} onChange={(e) => setAssSubjectId(e.target.value)} className="atlas-input">
              <option value="">General</option>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setAssModal(false)} className="atlas-btn-secondary">Cancel</button>
            <button type="submit" className="atlas-btn-primary">Save</button>
          </div>
        </form>
      </Modal>

      <Modal open={sesModal} onClose={() => setSesModal(false)} title="Log Study Session">
        <form onSubmit={addSession} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Topic Studied</label>
            <input required value={sesTopic} onChange={(e) => setSesTopic(e.target.value)} className="atlas-input" placeholder="Binary Trees & Graphs" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Duration (minutes)</label>
              <input type="number" min={5} required value={sesDuration} onChange={(e) => setSesDuration(Number(e.target.value))} className="atlas-input" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Subject</label>
              <select value={sesSubjectId} onChange={(e) => setSesSubjectId(e.target.value)} className="atlas-input">
                <option value="">General</option>
                {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setSesModal(false)} className="atlas-btn-secondary">Cancel</button>
            <button type="submit" className="atlas-btn-primary">Log Session</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

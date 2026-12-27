import React, { useEffect, useMemo, useState } from 'react';
import { Calendar as CalendarIcon, Plus, Bell, ChevronLeft, ChevronRight, Trash2, CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import type { CalendarEvent, Reminder } from '@/types/database';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

export const CalendarPage: React.FC = () => {
  const { user } = useAuth();
  const { success, error: showError, info } = useToast();

  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [eventModal, setEventModal] = useState(false);
  const [remModal, setRemModal] = useState(false);
  const [deleteEvent, setDeleteEvent] = useState<CalendarEvent | null>(null);

  // Event form
  const [evTitle, setEvTitle] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [evStart, setEvStart] = useState(`${new Date().toISOString().slice(0, 10)}T09:00`);
  const [evEnd, setEvEnd] = useState(`${new Date().toISOString().slice(0, 10)}T10:00`);
  const [evCategory, setEvCategory] = useState('Personal');

  // Reminder form
  const [remTitle, setRemTitle] = useState('');
  const [remAt, setRemAt] = useState(`${new Date().toISOString().slice(0, 10)}T18:00`);
  const [remCategory, setRemCategory] = useState('Personal');

  const loadAll = async () => {
    if (!user?.id) return;
    const [evRes, remRes] = await Promise.all([
      supabase.from('calendar_events').select('*').eq('user_id', user.id).order('start_time', { ascending: true }),
      supabase.from('reminders').select('*').eq('user_id', user.id).order('remind_at', { ascending: true }),
    ]);
    if (evRes.data) setEvents(evRes.data as CalendarEvent[]);
    if (remRes.data) setReminders(remRes.data as Reminder[]);
  };

  useEffect(() => {
    loadAll();
  }, [user?.id]);

  const requestPush = async () => {
    if (!('Notification' in window)) {
      info('Browser notifications are not supported in this browser.');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') success('Browser notifications enabled!');
    else info('Browser notification permission was not granted.');
  };

  const saveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const { error } = await supabase.from('calendar_events').insert({
      user_id: user.id,
      title: evTitle.trim(),
      description: evDesc.trim(),
      start_time: new Date(evStart).toISOString(),
      end_time: new Date(evEnd).toISOString(),
      category: evCategory,
    });
    if (error) showError(error.message);
    else {
      success('Event added to calendar!');
      setEvTitle('');
      setEvDesc('');
      setEventModal(false);
      loadAll();
    }
  };

  const saveReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const { error } = await supabase.from('reminders').insert({
      user_id: user.id,
      title: remTitle.trim(),
      remind_at: new Date(remAt).toISOString(),
      category: remCategory,
    });
    if (error) showError(error.message);
    else {
      success('Reminder created!');
      setRemTitle('');
      setRemModal(false);
      loadAll();
    }
  };

  const toggleReminder = async (r: Reminder) => {
    const { error } = await supabase.from('reminders').update({ is_completed: !r.is_completed }).eq('id', r.id);
    if (!error) setReminders((prev) => prev.map((x) => (x.id === r.id ? { ...x, is_completed: !x.is_completed } : x)));
  };

  const confirmDeleteEvent = async () => {
    if (!deleteEvent) return;
    const { error } = await supabase.from('calendar_events').delete().eq('id', deleteEvent.id);
    if (!error) {
      setEvents((prev) => prev.filter((e) => e.id !== deleteEvent.id));
      success('Event deleted.');
    }
    setDeleteEvent(null);
  };

  // Calendar grid generation
  const daysInGrid = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const totalDays = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ dateISO: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstDay; i++) cells.push({ dateISO: null, dayNum: null });
    for (let d = 1; d <= totalDays; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ dateISO: iso, dayNum: d });
    }
    return cells;
  }, [currentMonth]);

  const selectedDayEvents = events.filter((e) => e.start_time.slice(0, 10) === selectedDate);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Calendar &amp; Reminders</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-atlas-muted">
            Schedule classes, meetings, deadlines, and personal reminders.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={requestPush} className="atlas-btn-secondary">
            <Bell className="h-4 w-4" /> Browser Alerts
          </button>
          <button onClick={() => setRemModal(true)} className="atlas-btn-secondary">
            <Plus className="h-4 w-4" /> Reminder
          </button>
          <button onClick={() => setEventModal(true)} className="atlas-btn-primary">
            <Plus className="h-4 w-4" /> Add Event
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Monthly Grid */}
        <div className="atlas-card p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold">
              {currentMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
            </h2>
            <div className="flex gap-1">
              <button
                onClick={() => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1))}
                className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                onClick={() => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1))}
                className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-slate-400">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-2">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {daysInGrid.map((cell, idx) => {
              if (!cell.dateISO) return <div key={idx} className="h-14" />;
              const count = events.filter((e) => e.start_time.slice(0, 10) === cell.dateISO).length;
              const isSelected = cell.dateISO === selectedDate;
              return (
                <button
                  key={cell.dateISO}
                  onClick={() => setSelectedDate(cell.dateISO!)}
                  className={`flex h-14 flex-col items-center justify-center rounded-xl border text-xs font-semibold transition ${
                    isSelected
                      ? 'border-atlas-gold bg-atlas-gold/15 text-atlas-gold'
                      : 'border-slate-200/60 hover:border-atlas-gold/40 dark:border-slate-800'
                  }`}
                >
                  <span>{cell.dayNum}</span>
                  {count > 0 && (
                    <span className="mt-1 h-1.5 w-1.5 rounded-full bg-atlas-gold" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Day Schedule & Reminders */}
        <div className="space-y-4">
          <div className="atlas-card p-5">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <CalendarIcon className="h-4 w-4 text-atlas-gold" /> Schedule for {selectedDate}
            </h3>
            {selectedDayEvents.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">No events on this day.</p>
            ) : (
              <div className="space-y-2">
                {selectedDayEvents.map((ev) => (
                  <div key={ev.id} className="flex items-start justify-between rounded-xl bg-slate-50 p-3 text-xs dark:bg-atlas-secondary">
                    <div>
                      <p className="font-semibold">{ev.title}</p>
                      <p className="mt-0.5 text-slate-500">
                        {new Date(ev.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} –{' '}
                        {new Date(ev.end_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                    <button onClick={() => setDeleteEvent(ev)} className="text-slate-400 hover:text-rose-500">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="atlas-card p-5">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <Bell className="h-4 w-4 text-atlas-gold" /> Reminders
            </h3>
            {reminders.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">No reminders yet.</p>
            ) : (
              <div className="space-y-2">
                {reminders.slice(0, 8).map((r) => (
                  <button
                    key={r.id}
                    onClick={() => toggleReminder(r)}
                    className="flex w-full items-center gap-2.5 rounded-xl bg-slate-50 p-2.5 text-left text-xs dark:bg-atlas-secondary"
                  >
                    <CheckCircle2 className={`h-4 w-4 shrink-0 ${r.is_completed ? 'text-emerald-500' : 'text-slate-400'}`} />
                    <div className="min-w-0 flex-1">
                      <p className={`truncate font-semibold ${r.is_completed ? 'line-through opacity-50' : ''}`}>{r.title}</p>
                      <p className="text-[11px] text-slate-500">{new Date(r.remind_at).toLocaleString()}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Add Event Modal */}
      <Modal open={eventModal} onClose={() => setEventModal(false)} title="Add Calendar Event">
        <form onSubmit={saveEvent} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Event Title</label>
            <input required value={evTitle} onChange={(e) => setEvTitle(e.target.value)} className="atlas-input" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Description</label>
            <textarea rows={2} value={evDesc} onChange={(e) => setEvDesc(e.target.value)} className="atlas-input" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Start</label>
              <input type="datetime-local" required value={evStart} onChange={(e) => setEvStart(e.target.value)} className="atlas-input" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">End</label>
              <input type="datetime-local" required value={evEnd} onChange={(e) => setEvEnd(e.target.value)} className="atlas-input" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Category</label>
            <select value={evCategory} onChange={(e) => setEvCategory(e.target.value)} className="atlas-input">
              <option>Personal</option>
              <option>University</option>
              <option>Business</option>
              <option>Islamic</option>
              <option>Health</option>
            </select>
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setEventModal(false)} className="atlas-btn-secondary">Cancel</button>
            <button type="submit" className="atlas-btn-primary">Save Event</button>
          </div>
        </form>
      </Modal>

      {/* Add Reminder Modal */}
      <Modal open={remModal} onClose={() => setRemModal(false)} title="New Reminder">
        <form onSubmit={saveReminder} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Reminder Title</label>
            <input required value={remTitle} onChange={(e) => setRemTitle(e.target.value)} className="atlas-input" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Date &amp; Time</label>
            <input type="datetime-local" required value={remAt} onChange={(e) => setRemAt(e.target.value)} className="atlas-input" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Category</label>
            <select value={remCategory} onChange={(e) => setRemCategory(e.target.value)} className="atlas-input">
              <option>Personal</option>
              <option>Islamic</option>
              <option>Business</option>
              <option>University</option>
            </select>
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setRemModal(false)} className="atlas-btn-secondary">Cancel</button>
            <button type="submit" className="atlas-btn-primary">Save Reminder</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteEvent)}
        onClose={() => setDeleteEvent(null)}
        onConfirm={confirmDeleteEvent}
        title="Delete Event"
        message={`Delete "${deleteEvent?.title}" from your calendar?`}
      />
    </div>
  );
};

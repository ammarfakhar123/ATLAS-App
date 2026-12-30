import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Coffee,
  Flame,
  Volume2,
  VolumeX,
  BellRing,
  SkipForward,
  CheckCircle2,
} from 'lucide-react';
import type { Subject } from '@/types/database';

interface FocusTimerProps {
  subjects: Subject[];
  onFocusComplete: (durationMinutes: number, topic: string, subjectId: string) => void;
}

type TimerPhase = 'focus' | 'break';

interface SavedTimerState {
  phase: TimerPhase;
  focusMinutes: number;
  breakMinutes: number;
  secondsLeft: number;
  isRunning: boolean;
  endTime: number | null;
  completedRounds: number;
  topic: string;
  subjectId: string;
  autoStartBreak: boolean;
}

const STORAGE_KEY = 'atlas_study_focus_timer_v1';

const PRESETS = [
  { label: '25 / 5', focus: 25, brk: 5 },
  { label: '45 / 5', focus: 45, brk: 5 },
  { label: '60 / 5', focus: 60, brk: 5 },
  { label: '90 / 15', focus: 90, brk: 15 },
];

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const FocusTimer: React.FC<FocusTimerProps> = ({ subjects, onFocusComplete }) => {
  const loadInitial = (): SavedTimerState => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedTimerState;
        if (parsed.isRunning && parsed.endTime) {
          const remaining = Math.max(0, Math.ceil((parsed.endTime - Date.now()) / 1000));
          return { ...parsed, secondsLeft: remaining };
        }
        return parsed;
      }
    } catch {
      // ignore corrupt storage
    }
    return {
      phase: 'focus',
      focusMinutes: 60,
      breakMinutes: 5,
      secondsLeft: 60 * 60,
      isRunning: false,
      endTime: null,
      completedRounds: 0,
      topic: '',
      subjectId: '',
      autoStartBreak: true,
    };
  };

  const initial = useRef<SavedTimerState>(loadInitial()).current;

  const [phase, setPhase] = useState<TimerPhase>(initial.phase);
  const [focusMinutes, setFocusMinutes] = useState<number>(initial.focusMinutes);
  const [breakMinutes, setBreakMinutes] = useState<number>(initial.breakMinutes);
  const [secondsLeft, setSecondsLeft] = useState<number>(initial.secondsLeft);
  const [isRunning, setIsRunning] = useState<boolean>(initial.isRunning);
  const [endTime, setEndTime] = useState<number | null>(initial.endTime);
  const [completedRounds, setCompletedRounds] = useState<number>(initial.completedRounds);
  const [topic, setTopic] = useState<string>(initial.topic);
  const [subjectId, setSubjectId] = useState<string>(initial.subjectId);
  const [autoStartBreak, setAutoStartBreak] = useState<boolean>(initial.autoStartBreak);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [isRinging, setIsRinging] = useState<boolean>(false);
  const [alarmMessage, setAlarmMessage] = useState<string>('');

  const audioCtxRef = useRef<AudioContext | null>(null);
  const alarmIntervalRef = useRef<number | null>(null);
  const alarmStopTimeoutRef = useRef<number | null>(null);

  const totalPhaseSeconds = (phase === 'focus' ? focusMinutes : breakMinutes) * 60;
  const hasStarted = isRunning || secondsLeft < totalPhaseSeconds;

  // Persist timer state so navigating away doesn't lose progress
  useEffect(() => {
    const state: SavedTimerState = {
      phase,
      focusMinutes,
      breakMinutes,
      secondsLeft,
      isRunning,
      endTime,
      completedRounds,
      topic,
      subjectId,
      autoStartBreak,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [phase, focusMinutes, breakMinutes, secondsLeft, isRunning, endTime, completedRounds, topic, subjectId, autoStartBreak]);

  const getAudioContext = (): AudioContext | null => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  };

  const playChimeBurst = () => {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [880, 1108.73, 1318.51, 1760]; // A5 - C#6 - E6 - A6 bright alarm chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);

      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.32, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.45);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.48);
    });
  };

  const stopAlarm = () => {
    if (alarmIntervalRef.current) {
      window.clearInterval(alarmIntervalRef.current);
      alarmIntervalRef.current = null;
    }
    if (alarmStopTimeoutRef.current) {
      window.clearTimeout(alarmStopTimeoutRef.current);
      alarmStopTimeoutRef.current = null;
    }
    setIsRinging(false);
    setAlarmMessage('');
  };

  const triggerAlarm = (message: string) => {
    stopAlarm();
    setIsRinging(true);
    setAlarmMessage(message);

    if (soundEnabled) {
      playChimeBurst();
      alarmIntervalRef.current = window.setInterval(() => {
        playChimeBurst();
      }, 1400);
      // Auto-stop after 16 seconds if user doesn't tap Stop Alarm
      alarmStopTimeoutRef.current = window.setTimeout(() => {
        stopAlarm();
      }, 16000);
    }

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([400, 180, 400, 180, 600]);
      } catch {
        // ignore
      }
    }

    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification('ATLAS Focus Timer', {
          body: message,
          icon: '/atlas-logo.png',
        });
      } catch {
        // ignore
      }
    }
  };

  useEffect(() => {
    return () => {
      if (alarmIntervalRef.current) window.clearInterval(alarmIntervalRef.current);
      if (alarmStopTimeoutRef.current) window.clearTimeout(alarmStopTimeoutRef.current);
    };
  }, []);

  // Accurate drift-free countdown loop
  useEffect(() => {
    if (!isRunning || !endTime) return;

    const tick = () => {
      const remaining = Math.max(0, Math.ceil((endTime - Date.now()) / 1000));
      setSecondsLeft(remaining);

      if (remaining <= 0) {
        setIsRunning(false);
        setEndTime(null);

        if (phase === 'focus') {
          setCompletedRounds((r) => r + 1);
          onFocusComplete(focusMinutes, topic.trim() || `Focus Session (${focusMinutes} min)`, subjectId);
          triggerAlarm(`Focus time (${focusMinutes} min) complete! Ab ${breakMinutes} min ka break lein.`);

          // Switch to Break phase
          setPhase('break');
          const nextBreakSecs = breakMinutes * 60;
          setSecondsLeft(nextBreakSecs);
          if (autoStartBreak) {
            setIsRunning(true);
            setEndTime(Date.now() + nextBreakSecs * 1000);
          }
        } else {
          triggerAlarm(`Break (${breakMinutes} min) khatam! Agle ${focusMinutes} min Focus session ke liye ready ho jayein.`);
          setPhase('focus');
          setSecondsLeft(focusMinutes * 60);
        }
      }
    };

    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [isRunning, endTime, phase, focusMinutes, breakMinutes, autoStartBreak, topic, subjectId]);

  // Update browser tab title while running
  useEffect(() => {
    if (isRunning) {
      document.title = `${formatClock(secondsLeft)} • ${phase === 'focus' ? 'Focus' : 'Break'} | ATLAS`;
    } else {
      document.title = 'ATLAS — Personal AI Operating System';
    }
    return () => {
      document.title = 'ATLAS — Personal AI Operating System';
    };
  }, [isRunning, secondsLeft, phase]);

  const handleStartOrResume = () => {
    // Unlock audio context on user gesture so alarm always plays cleanly
    getAudioContext();
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
    stopAlarm();
    const secs = secondsLeft > 0 ? secondsLeft : totalPhaseSeconds;
    setSecondsLeft(secs);
    setEndTime(Date.now() + secs * 1000);
    setIsRunning(true);
  };

  const handlePause = () => {
    if (endTime) {
      setSecondsLeft(Math.max(0, Math.ceil((endTime - Date.now()) / 1000)));
    }
    setIsRunning(false);
    setEndTime(null);
  };

  const handleReset = () => {
    stopAlarm();
    setIsRunning(false);
    setEndTime(null);
    setSecondsLeft((phase === 'focus' ? focusMinutes : breakMinutes) * 60);
  };

  const handleSwitchPhase = (next: TimerPhase) => {
    stopAlarm();
    setIsRunning(false);
    setEndTime(null);
    setPhase(next);
    setSecondsLeft((next === 'focus' ? focusMinutes : breakMinutes) * 60);
  };

  const applyPreset = (fMins: number, bMins: number) => {
    stopAlarm();
    setIsRunning(false);
    setEndTime(null);
    setFocusMinutes(fMins);
    setBreakMinutes(bMins);
    setPhase('focus');
    setSecondsLeft(fMins * 60);
  };

  const handleFocusInputChange = (val: number) => {
    const clamped = Math.max(1, Math.min(240, val || 1));
    setFocusMinutes(clamped);
    if (!isRunning && phase === 'focus') {
      setSecondsLeft(clamped * 60);
    }
  };

  const handleBreakInputChange = (val: number) => {
    const clamped = Math.max(1, Math.min(60, val || 1));
    setBreakMinutes(clamped);
    if (!isRunning && phase === 'break') {
      setSecondsLeft(clamped * 60);
    }
  };

  const progressPct = totalPhaseSeconds > 0 ? Math.min(100, Math.max(0, ((totalPhaseSeconds - secondsLeft) / totalPhaseSeconds) * 100)) : 0;
  const radius = 104;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (progressPct / 100) * circumference;

  return (
    <div className="space-y-5">
      {/* Alarm Ringing Banner */}
      {isRinging && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-400/50 bg-gradient-to-r from-[#0284C7] via-[#2596FF] to-[#56C2FF] p-4 text-white shadow-glow animate-pulse">
          <div className="flex items-center gap-3">
            <BellRing className="h-6 w-6 shrink-0" />
            <div>
              <p className="text-sm font-bold">Time&apos;s Up!</p>
              <p className="text-xs text-white/95">{alarmMessage}</p>
            </div>
          </div>
          <button
            onClick={stopAlarm}
            className="rounded-xl bg-white px-4 py-2 text-xs font-bold text-[#0284C7] shadow-sm transition hover:bg-sky-50"
          >
            Stop Alarm
          </button>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Main Circular Counter Card */}
        <div className="atlas-card flex flex-col items-center justify-between p-6 lg:col-span-7">
          {/* Phase Switcher */}
          <div className="flex w-full items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-sky-50 p-1 dark:bg-atlas-secondary">
              <button
                onClick={() => handleSwitchPhase('focus')}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  phase === 'focus'
                    ? 'bg-gradient-to-r from-[#0284C7] to-[#2596FF] text-white shadow-sm'
                    : 'text-slate-600 hover:text-sky-700 dark:text-slate-300'
                }`}
              >
                <Flame className="h-3.5 w-3.5" /> Focus ({focusMinutes}m)
              </button>
              <button
                onClick={() => handleSwitchPhase('break')}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  phase === 'break'
                    ? 'bg-gradient-to-r from-indigo-600 to-sky-500 text-white shadow-sm'
                    : 'text-slate-600 hover:text-sky-700 dark:text-slate-300'
                }`}
              >
                <Coffee className="h-3.5 w-3.5" /> Break ({breakMinutes}m)
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  getAudioContext();
                  playChimeBurst();
                }}
                title="Test Alarm Sound"
                className="rounded-xl border border-sky-950/10 px-2.5 py-1.5 text-[11px] font-semibold text-sky-700 transition hover:bg-sky-50 dark:border-sky-800/70 dark:text-sky-300 dark:hover:bg-sky-950/60"
              >
                Test Alarm
              </button>
              <button
                type="button"
                onClick={() => setSoundEnabled((s) => !s)}
                title={soundEnabled ? 'Mute Alarm' : 'Unmute Alarm'}
                className="rounded-xl border border-sky-950/10 p-2 text-slate-600 transition hover:bg-sky-50 dark:border-sky-800/70 dark:text-slate-300 dark:hover:bg-sky-950/60"
              >
                {soundEnabled ? <Volume2 className="h-4 w-4 text-sky-600 dark:text-sky-400" /> : <VolumeX className="h-4 w-4 text-slate-400" />}
              </button>
            </div>
          </div>

          {/* Circular Progress Ring */}
          <div className="relative my-6 flex items-center justify-center">
            <svg className="h-60 w-60 -rotate-90 transform sm:h-64 sm:w-64" viewBox="0 0 240 240">
              <circle
                cx="120"
                cy="120"
                r={radius}
                stroke="currentColor"
                strokeWidth="12"
                fill="transparent"
                className="text-sky-100 dark:text-atlas-secondary"
              />
              <circle
                cx="120"
                cy="120"
                r={radius}
                stroke={phase === 'focus' ? 'url(#focusRingGrad)' : 'url(#breakRingGrad)'}
                strokeWidth="12"
                strokeLinecap="round"
                fill="transparent"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-all duration-500 ease-out"
              />
              <defs>
                <linearGradient id="focusRingGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#0284C7" />
                  <stop offset="55%" stopColor="#2596FF" />
                  <stop offset="100%" stopColor="#7DD3FC" />
                </linearGradient>
                <linearGradient id="breakRingGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#4F46E5" />
                  <stop offset="100%" stopColor="#38BDF8" />
                </linearGradient>
              </defs>
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span
                className={`mb-1 rounded-full px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                  phase === 'focus'
                    ? 'bg-sky-100 text-sky-700 dark:bg-sky-950/80 dark:text-sky-300'
                    : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300'
                }`}
              >
                {phase === 'focus' ? (isRunning ? 'Focusing...' : hasStarted ? 'Paused' : 'Ready to Focus') : isRunning ? 'Break Time' : 'Break Ready'}
              </span>
              <span className="font-mono text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-5xl">
                {formatClock(secondsLeft)}
              </span>
              <span className="mt-1.5 text-xs text-slate-500 dark:text-atlas-muted">
                {completedRounds} {completedRounds === 1 ? 'round' : 'rounds'} completed today
              </span>
            </div>
          </div>

          {/* Primary Controls: Start / Pause / Continue + Reset + Skip */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            {isRunning ? (
              <button
                onClick={handlePause}
                className="inline-flex min-h-[46px] min-w-[150px] items-center justify-center gap-2 rounded-2xl bg-amber-500 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-amber-600 active:scale-[0.97]"
              >
                <Pause className="h-4 w-4" /> Pause
              </button>
            ) : (
              <button
                onClick={handleStartOrResume}
                className="atlas-btn-primary min-h-[46px] min-w-[160px] px-6 py-3 text-sm font-bold"
              >
                <Play className="h-4 w-4" /> {hasStarted ? 'Continue' : phase === 'focus' ? 'Start Focus' : 'Start Break'}
              </button>
            )}

            <button onClick={handleReset} className="atlas-btn-secondary min-h-[46px] px-4" title="Reset Counter">
              <RotateCcw className="h-4 w-4" /> Reset
            </button>

            <button
              onClick={() => handleSwitchPhase(phase === 'focus' ? 'break' : 'focus')}
              className="atlas-btn-secondary min-h-[46px] px-4"
              title={phase === 'focus' ? 'Switch to Break' : 'Switch to Focus'}
            >
              <SkipForward className="h-4 w-4" /> {phase === 'focus' ? 'Break' : 'Focus'}
            </button>
          </div>
        </div>

        {/* Settings & Session Details Card */}
        <div className="atlas-card flex flex-col justify-between space-y-5 p-6 lg:col-span-5">
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Timer Settings</h3>
              <p className="text-xs text-slate-500 dark:text-atlas-muted">
                Apna Focus aur Break time set karein — complete hone par alarm bajega aur session auto-save hoga.
              </p>
            </div>

            {/* Quick Presets */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">Quick Presets (Focus / Break)</label>
              <div className="grid grid-cols-4 gap-2">
                {PRESETS.map((p) => {
                  const active = focusMinutes === p.focus && breakMinutes === p.brk;
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => applyPreset(p.focus, p.brk)}
                      className={`rounded-xl border px-2 py-2 text-xs font-bold transition ${
                        active
                          ? 'border-sky-500 bg-sky-50 text-sky-700 dark:border-sky-400 dark:bg-sky-950/60 dark:text-sky-300'
                          : 'border-sky-950/10 bg-white text-slate-600 hover:border-sky-300 dark:border-sky-900/50 dark:bg-atlas-secondary dark:text-slate-300'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Minutes Inputs */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Focus Duration (min)
                </label>
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={focusMinutes}
                  onChange={(e) => handleFocusInputChange(Number(e.target.value))}
                  className="atlas-input font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Break Duration (min)
                </label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={breakMinutes}
                  onChange={(e) => handleBreakInputChange(Number(e.target.value))}
                  className="atlas-input font-semibold"
                />
              </div>
            </div>

            {/* Optional Study Topic & Subject for Auto-Logging */}
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                What are you studying? (optional)
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Calculus Chapter 4, React Hooks..."
                className="atlas-input"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Subject (auto-logs to Study Sessions)
              </label>
              <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="atlas-input">
                <option value="">General Study</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Auto-start break toggle */}
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-sky-950/10 bg-sky-50/50 px-3.5 py-2.5 dark:border-sky-900/50 dark:bg-atlas-secondary">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                Auto-start Break after Focus ends
              </span>
              <input
                type="checkbox"
                checked={autoStartBreak}
                onChange={(e) => setAutoStartBreak(e.target.checked)}
                className="h-4 w-4 accent-sky-500"
              />
            </label>
          </div>

          <div className="flex items-center gap-2 rounded-xl bg-sky-50/80 px-3.5 py-2.5 text-xs text-sky-800 dark:bg-sky-950/40 dark:text-sky-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Focus complete hote hi Study Sessions mein automatically save ho jata hai.</span>
          </div>
        </div>
      </div>
    </div>
  );
};

import { useEffect, useState, useSyncExternalStore } from 'react';
import { mmss } from '../domain/util';
import { getState } from '../state/store';

/** Globale rusttimer: start automatisch na een voltooide set. */
type TimerState = { end: number; total: number; label: string; running: boolean; finished: boolean };
let ts: TimerState = { end: 0, total: 0, label: '', running: false, finished: false };
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());
let ac: AudioContext | null = null;

/** Moet vanuit een klik worden aangeroepen zodat geluid later mag afspelen. */
export function primeAudio() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!ac && AC) ac = new AC();
    void ac?.resume?.();
  } catch { /* geen audio */ }
}
export function startRest(sec: number, label: string) {
  ts = { end: Date.now() + sec * 1000, total: sec, label, running: true, finished: false };
  emit();
}
export function stopRest() { ts = { ...ts, running: false, finished: false }; emit(); }
const adjust = (d: number) => { ts = { ...ts, end: ts.end + d * 1000, total: Math.max(1, ts.total + d), finished: false }; emit(); };

function beep() {
  const s = getState().data.settings;
  if (s.sound && ac) {
    try {
      [0, 0.25].forEach((t) => {
        const o = ac!.createOscillator(), g = ac!.createGain();
        o.frequency.value = 880; g.gain.setValueAtTime(0.25, ac!.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.001, ac!.currentTime + t + 0.2);
        o.connect(g).connect(ac!.destination); o.start(ac!.currentTime + t); o.stop(ac!.currentTime + t + 0.22);
      });
    } catch { /* stil */ }
  }
  if (s.vibrate) try { navigator.vibrate?.([250, 120, 250]); } catch { /* niet ondersteund */ }
}

export function useRest() {
  return useSyncExternalStore((l) => { ls.add(l); return () => ls.delete(l); }, () => ts);
}

export function RestTimer() {
  const t = useRest();
  const [, force] = useState(0);
  useEffect(() => {
    if (!t.running) return;
    const i = setInterval(() => {
      force((x) => x + 1);
      const left = (ts.end - Date.now()) / 1000;
      if (left <= 0 && !ts.finished) { ts = { ...ts, finished: true }; emit(); beep(); }
      if (left < -30) stopRest();
    }, 250);
    return () => clearInterval(i);
  }, [t.running]);
  if (!t.running) return null;
  const left = Math.max(0, (t.end - Date.now()) / 1000);
  const pct = t.total ? Math.min(100, (1 - left / t.total) * 100) : 100;
  return (
    <div role="timer" aria-live="off" aria-label="Rusttimer"
      className={`fixed inset-x-0 bottom-[calc(68px+env(safe-area-inset-bottom))] z-40 mx-auto w-[min(560px,calc(100%-16px))] overflow-hidden rounded-2xl shadow-xl shadow-black/50 lg:bottom-4 ${t.finished ? 'bg-accent text-accent-ink' : 'bg-raised text-ink'}`}>
      <div className="h-1.5 bg-black/20"><div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${pct}%` }} /></div>
      <div className="flex items-center gap-2 px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="num font-display text-4xl font-semibold leading-none">{mmss(left)}</div>
          <div className={`truncate text-[13px] ${t.finished ? '' : 'text-mute'}`}>{t.finished ? 'Rust voorbij: tijd voor je volgende set' : t.label}</div>
        </div>
        <button type="button" onClick={() => adjust(-15)} aria-label="15 seconden minder" className="h-12 w-14 rounded-xl border border-current/30 font-semibold">−15</button>
        <button type="button" onClick={() => adjust(15)} aria-label="15 seconden meer" className="h-12 w-14 rounded-xl border border-current/30 font-semibold">+15</button>
        <button type="button" onClick={stopRest} className={`h-12 rounded-xl px-4 font-semibold ${t.finished ? 'bg-accent-ink text-accent' : 'bg-accent text-accent-ink'}`}>Overslaan</button>
      </div>
    </div>
  );
}

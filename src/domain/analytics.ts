import type { Exercise, Muscle, Session, SessionExercise, SetLog } from './types';
import { MUSCLES } from './types';
import { addDays, dayDiff, today, weekStart } from './util';

/** Geschatte 1RM volgens Epley. Alleen een schatting; boven ±12 herhalingen minder betrouwbaar. */
export const e1rm = (w: number, r: number) => (r > 0 ? w * (1 + r / 30) : 0);

export const isDoneWork = (s: SetLog) => s.kind === 'work' && s.done && s.reps != null && s.reps > 0 && s.weight != null;
export const workSets = (e: SessionExercise) => e.sets.filter(isDoneWork) as (SetLog & { weight: number; reps: number })[];

export const doneSessions = (sessions: Session[]) =>
  sessions.filter((s) => s.status === 'done' && !s.deleted).sort(bySessionTime);

export function bySessionTime(a: Session, b: Session) {
  return a.date === b.date ? a.startedAt - b.startedAt : a.date < b.date ? -1 : 1;
}

export const sessionVolume = (s: Session) =>
  s.exercises.reduce((a, e) => a + workSets(e).reduce((b, x) => b + x.weight * x.reps, 0), 0);
export const sessionWorkSets = (s: Session) => s.exercises.reduce((a, e) => a + workSets(e).length, 0);
export const sessionMinutes = (s: Session) => (s.endedAt && s.startedAt ? Math.max(0, (s.endedAt - s.startedAt) / 60000) : 0);

export interface ExercisePoint {
  date: string;
  sessionId: string;
  topWeight: number;
  topReps: number;
  totalReps: number;
  volume: number;
  e1rm: number;
  sets: { weight: number; reps: number; rir: number | null }[];
}

/** Prestaties van één oefening, chronologisch. Alternatieven tellen niet mee. */
export function exerciseHistory(sessions: Session[], exerciseId: string): ExercisePoint[] {
  const out: ExercisePoint[] = [];
  for (const s of doneSessions(sessions)) {
    for (const e of s.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      const ws = workSets(e);
      if (!ws.length) continue;
      const top = ws.reduce((a, b) => (b.weight > a.weight || (b.weight === a.weight && b.reps > a.reps) ? b : a));
      out.push({
        date: s.date, sessionId: s.id,
        topWeight: top.weight, topReps: top.reps,
        totalReps: ws.reduce((a, b) => a + b.reps, 0),
        volume: ws.reduce((a, b) => a + b.weight * b.reps, 0),
        e1rm: Math.max(...ws.map((x) => e1rm(x.weight, x.reps))),
        sets: ws.map((x) => ({ weight: x.weight, reps: x.reps, rir: x.rir })),
      });
    }
  }
  return out;
}

export type PrKind = 'gewicht' | 'e1rm' | 'herhalingen';
export interface PersonalRecord {
  exerciseId: string;
  kind: PrKind;
  value: number;
  weight: number;
  reps: number;
  date: string;
  sessionId: string;
  previous: number | null;
}

const prLabel: Record<PrKind, string> = { gewicht: 'Zwaarste gewicht', e1rm: 'Geschatte 1RM', herhalingen: 'Meeste herhalingen' };
export const prKindLabel = (k: PrKind) => prLabel[k];

/**
 * Alle records die ooit zijn gezet, chronologisch. De allereerste sessie van een oefening
 * telt niet als record (er was nog niets om te verbeteren).
 * - gewicht: zwaarste werkset
 * - e1rm: hoogste geschatte 1RM
 * - herhalingen: meeste herhalingen op het zwaarste gewicht dat je al eerder deed
 */
export function recordEvents(sessions: Session[], exercises: Record<string, Exercise>): PersonalRecord[] {
  const best: Record<string, { w: number; e: number; repsAt: Record<string, number> }> = {};
  const out: PersonalRecord[] = [];
  for (const s of doneSessions(sessions)) {
    for (const e of s.exercises) {
      const ws = workSets(e);
      if (!ws.length) continue;
      const assisted = !!exercises[e.exerciseId]?.assisted;
      const b = best[e.exerciseId];
      const topW = assisted ? Math.min(...ws.map((x) => x.weight)) : Math.max(...ws.map((x) => x.weight));
      const topSet = ws.filter((x) => x.weight === topW).sort((x, y) => y.reps - x.reps)[0];
      const topE = Math.max(...ws.map((x) => e1rm(x.weight, x.reps)));
      const eSet = ws.reduce((a, x) => (e1rm(x.weight, x.reps) > e1rm(a.weight, a.reps) ? x : a));
      if (!b) {
        const repsAt: Record<string, number> = {};
        for (const x of ws) repsAt[x.weight] = Math.max(repsAt[x.weight] ?? 0, x.reps);
        best[e.exerciseId] = { w: topW, e: topE, repsAt };
        continue;
      }
      const heavier = assisted ? topW < b.w : topW > b.w;
      if (heavier) out.push({ exerciseId: e.exerciseId, kind: 'gewicht', value: topW, weight: topW, reps: topSet.reps, date: s.date, sessionId: s.id, previous: b.w });
      if (!assisted && topE > b.e + 0.05) out.push({ exerciseId: e.exerciseId, kind: 'e1rm', value: topE, weight: eSet.weight, reps: eSet.reps, date: s.date, sessionId: s.id, previous: b.e });
      if (!heavier) {
        const prevReps = b.repsAt[topW];
        if (prevReps != null && topSet.reps > prevReps)
          out.push({ exerciseId: e.exerciseId, kind: 'herhalingen', value: topSet.reps, weight: topW, reps: topSet.reps, date: s.date, sessionId: s.id, previous: prevReps });
      }
      b.w = heavier ? topW : b.w;
      b.e = Math.max(b.e, topE);
      for (const x of ws) b.repsAt[x.weight] = Math.max(b.repsAt[x.weight] ?? 0, x.reps);
    }
  }
  return out;
}

/** Huidige records per oefening (laatste stand per soort). */
export function currentRecords(events: PersonalRecord[], exerciseId: string) {
  const out: Partial<Record<PrKind, PersonalRecord>> = {};
  for (const r of events) if (r.exerciseId === exerciseId) out[r.kind] = r;
  return out;
}

/**
 * Check tijdens de training: is deze set een nieuw record t.o.v. alle eerdere sessies
 * (en eerdere sets van vandaag)? Geeft een korte felicitatie of null.
 */
export function liveRecord(
  history: ExercisePoint[], todaySets: { weight: number; reps: number }[], set: { weight: number; reps: number }, assisted = false,
): string | null {
  if (!history.length) return null;
  const prev = [...history.flatMap((h) => h.sets), ...todaySets];
  const maxW = assisted ? Math.min(...prev.map((x) => x.weight)) : Math.max(...prev.map((x) => x.weight));
  if (assisted ? set.weight < maxW : set.weight > maxW) return `Nieuw gewichtsrecord: ${fmt(set.weight)} kg`;
  if (!assisted) {
    const maxE = Math.max(...prev.map((x) => e1rm(x.weight, x.reps)));
    if (e1rm(set.weight, set.reps) > maxE + 0.05) return `Nieuw record: geschatte 1RM ${fmt(e1rm(set.weight, set.reps))} kg`;
  }
  const sameW = prev.filter((x) => x.weight === set.weight);
  if (sameW.length && set.reps > Math.max(...sameW.map((x) => x.reps))) return `Nieuw record: ${set.reps} herhalingen met ${fmt(set.weight)} kg`;
  return null;
}
const fmt = (n: number) => new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 1 }).format(n);

/**
 * Werksets per spiergroep. De primaire spier telt 1 set, iedere secundaire spier 0,5,
 * zodat samengestelde oefeningen niet volledig meetellen voor elke betrokken spier.
 */
export function muscleSets(sessions: Session[], exercises: Record<string, Exercise>, from: string, to: string) {
  const m = Object.fromEntries(MUSCLES.map((k) => [k, { direct: 0, indirect: 0 }])) as Record<Muscle, { direct: number; indirect: number }>;
  for (const s of doneSessions(sessions)) {
    if (s.date < from || s.date > to) continue;
    for (const e of s.exercises) {
      const ex = exercises[e.exerciseId];
      if (!ex) continue;
      const n = workSets(e).length;
      m[ex.primary].direct += n;
      for (const sec of ex.secondary) m[sec].indirect += n * 0.5;
    }
  }
  return m;
}

/** Weken (ma–zo) met het aantal trainingen, van oud naar nieuw. */
export function weeks(sessions: Session[], count: number, ref = today()) {
  const done = doneSessions(sessions);
  const out: { start: string; sessions: number; volume: number; minutes: number }[] = [];
  const cur = weekStart(ref);
  for (let i = count - 1; i >= 0; i--) {
    const start = addDays(cur, -7 * i), end = addDays(start, 6);
    const ss = done.filter((s) => s.date >= start && s.date <= end);
    out.push({ start, sessions: ss.length, volume: ss.reduce((a, s) => a + sessionVolume(s), 0), minutes: ss.reduce((a, s) => a + sessionMinutes(s), 0) });
  }
  return out;
}

/** Consistentie: aaneengesloten reeks weken met het doel gehaald (huidige week telt mee zodra gehaald). */
export function consistency(sessions: Session[], goal: number, ref = today()) {
  const done = doneSessions(sessions);
  if (!done.length) return { streak: 0, hit: 0, total: 0, rate: 0 };
  const first = weekStart(done[0].date);
  const total = Math.floor(dayDiff(first, weekStart(ref)) / 7) + 1;
  const ws = weeks(sessions, total, ref);
  const hit = ws.filter((w) => w.sessions >= goal).length;
  let streak = 0;
  for (let i = ws.length - 1; i >= 0; i--) {
    if (ws[i].sessions >= goal) streak++;
    else if (i === ws.length - 1) continue; // lopende week nog niet af
    else break;
  }
  return { streak, hit, total, rate: total ? hit / total : 0 };
}

export type Period = '4w' | '8w' | '12w' | '6m' | 'all';
export const PERIOD_LABEL: Record<Period, string> = { '4w': '4 weken', '8w': '8 weken', '12w': '12 weken', '6m': '6 maanden', all: 'Alles' };
export function periodStart(p: Period, ref = today()): string {
  switch (p) {
    case '4w': return addDays(ref, -27);
    case '8w': return addDays(ref, -55);
    case '12w': return addDays(ref, -83);
    case '6m': { const d = new Date(); d.setMonth(d.getMonth() - 6); return addDays(ref, -Math.round((Date.now() - d.getTime()) / 864e5)); }
    default: return '0000-01-01';
  }
}

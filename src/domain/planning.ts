import type { AppData, Exercise, Location, Muscle, PlanId, PlanItem, Recovery, Session, SessionExercise, SessionPlanId, SetLog, Settings } from './types';
import { MUSCLES, MUSCLE_LABEL } from './types';
import { doneSessions, workSets } from './analytics';
import { suggest, warmups } from './progression';
import { fmt1, today, uid } from './util';
import { planItems } from './library';

const WORK_SET_SEC = 45;  // uitvoering van een werkset
const WARMUP_SEC = 75;    // opwarmset incl. korte pauze
const SETUP_SEC = 90;     // wisselen/instellen per oefening

export function estimateItemMinutes(it: Pick<PlanItem, 'sets' | 'restSec' | 'warmupSets'>, withWarmups = true) {
  return ((withWarmups ? it.warmupSets : 0) * WARMUP_SEC + it.sets * WORK_SET_SEC + Math.max(0, it.sets - 1) * it.restSec + it.restSec * 0.5 + SETUP_SEC) / 60;
}
export function estimateMinutes(items: Pick<PlanItem, 'sets' | 'restSec' | 'warmupSets'>[], withWarmups = true) {
  return items.reduce((a, it) => a + estimateItemMinutes(it, withWarmups), 0) + 5; // + algemene warming-up
}

/** Welke oefeningen vallen af om binnen de beschikbare tijd te blijven (laagste prioriteit, achteraan eerst). */
export function itemsToSkip(items: PlanItem[], minutes: number, withWarmups = true): string[] {
  const skip: string[] = [];
  const order = items.map((it, i) => ({ it, i })).sort((a, b) => a.it.priority - b.it.priority || b.i - a.i);
  let total = estimateMinutes(items, withWarmups);
  for (const { it } of order) {
    if (total <= minutes || items.length - skip.length <= 3) break;
    skip.push(it.id);
    total -= estimateItemMinutes(it, withWarmups);
  }
  return skip;
}

export interface Warning { level: 'info' | 'let-op' | 'hoog'; text: string }

/** Wekelijkse werksets per spier volgens het schema (primair 1, secundair 0,5). */
export function plannedMuscleSets(plans: { id: string; items: PlanItem[] }[], exercises: Record<string, Exercise>) {
  const m = Object.fromEntries(MUSCLES.map((k) => [k, 0])) as Record<Muscle, number>;
  const perSession: Record<string, Record<Muscle, number>> = {};
  for (const p of plans) {
    const ps = Object.fromEntries(MUSCLES.map((k) => [k, 0])) as Record<Muscle, number>;
    for (const it of p.items) {
      const ex = exercises[it.exerciseId];
      if (!ex) continue;
      m[ex.primary] += it.sets; ps[ex.primary] += it.sets;
      for (const s of ex.secondary) { m[s] += it.sets * 0.5; ps[s] += it.sets * 0.5; }
    }
    perSession[p.id] = ps;
  }
  return { week: m, perSession };
}

/** De actieve trainingen met de oefeningen voor de gekozen plek. */
export const activePlans = (data: AppData, loc: Location = data.settings.location) =>
  activePlanIds(data.settings).map((id) => ({ id, name: data.plans[id].name, items: planItems(data.plans[id], loc) }));

export function planWarnings(data: AppData, loc: Location = data.settings.location): Warning[] {
  const plans = activePlans(data, loc);
  const out: Warning[] = [];
  const { week, perSession } = plannedMuscleSets(plans, data.exercises);
  for (const k of MUSCLES) {
    if (week[k] > 22) out.push({ level: 'hoog', text: `${MUSCLE_LABEL[k]}: ${fmt1(week[k])} sets per week. Boven ±20 sets per week stijgt vooral de vermoeidheid, niet de groei.` });
    for (const p of plans) {
      const v = perSession[p.id][k];
      if (v > 11) out.push({ level: 'let-op', text: `${MUSCLE_LABEL[k]} krijgt in Training ${p.id} ${fmt1(v)} sets. Meer dan ±10 sets per spiergroep per training levert weinig extra op.` });
    }
  }
  for (const p of plans) {
    const sets = p.items.reduce((a, it) => a + it.sets, 0);
    if (sets > 25) out.push({ level: 'hoog', text: `Training ${p.id} heeft ${sets} werksets. Dat is veel voor één training; overweeg sets te schrappen.` });
    const min = estimateMinutes(p.items, data.settings.warmups);
    if (min > data.settings.availableMinutes + 5)
      out.push({ level: 'let-op', text: `Training ${p.id} duurt naar schatting ${Math.round(min)} minuten, langer dan je ${data.settings.availableMinutes} beschikbare minuten. Bij het starten kun je de training automatisch laten inkorten.` });
    if (p.items.some((it) => it.repMin > it.repMax)) out.push({ level: 'hoog', text: `Training ${p.id} bevat een oefening waarbij het minimum aantal herhalingen hoger is dan het maximum.` });
  }
  const groups: Muscle[] = ['borst', 'rug', 'schouders', 'quadriceps', 'hamstrings', 'bilspieren'];
  for (const k of groups) {
    const times = plans.filter((p) => perSession[p.id][k] >= 1).length;
    if (times < 2) out.push({ level: 'info', text: `${MUSCLE_LABEL[k]} wordt maar ${times}× per week getraind. Je doel is minimaal 2×.` });
  }
  return out;
}

/** Waarschuwingen vlak voor het starten van een training. */
export function readinessWarnings(sessions: Session[], recovery: Recovery | null, now = Date.now()): Warning[] {
  const out: Warning[] = [];
  const done = doneSessions(sessions);
  const last = done[done.length - 1];
  if (last) {
    const hours = (now - (last.endedAt || last.startedAt)) / 36e5;
    if (hours < 44) out.push({ level: 'let-op', text: `Je laatste training was ${hours < 24 ? `${Math.round(hours)} uur` : 'ruim een dag'} geleden. Voor full-body training is minimaal 48 uur herstel aanbevolen.` });
    const ws = last.exercises.flatMap((e) => workSets(e));
    const zero = ws.filter((s) => s.rir === 0).length;
    if (ws.length >= 6 && zero / ws.length >= 0.5) out.push({ level: 'let-op', text: 'Vorige training ging meer dan de helft van je sets tot falen (RIR 0). Dat geeft veel vermoeidheid; houd vandaag 1–2 herhalingen in reserve.' });
  }
  const recent = done.filter((s) => s.date >= isoDaysAgo(7)).length;
  if (recent >= 4) out.push({ level: 'hoog', text: `Je hebt de afgelopen 7 dagen al ${recent} keer getraind. Plan voldoende rust; spieren groeien tijdens herstel, niet tijdens de training.` });
  if (recovery) {
    if (recovery.sleep != null && recovery.sleep <= 2) out.push({ level: 'let-op', text: 'Je hebt slecht geslapen. Train vandaag op RIR 2 en ga niet voor nieuwe records.' });
    if (recovery.fatigue != null && recovery.fatigue >= 4) out.push({ level: 'let-op', text: 'Je voelt je erg vermoeid. Overweeg minder sets of een lichtere training.' });
    if (recovery.energy != null && recovery.energy <= 2) out.push({ level: 'info', text: 'Lage energie: een goede warming-up helpt. Houd het gewicht van vorige keer aan als het zwaar voelt.' });
  }
  return out;
}
function isoDaysAgo(n: number) { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

/** Vaste trainingen in de rotatie: A en B, plus C als die is ingeschakeld. */
export const activePlanIds = (s: Pick<Settings, 'useC'>): PlanId[] => (s.useC ? ['A', 'B', 'C'] : ['A', 'B']);

/** Volgende vaste training in de rotatie. Vrije extra trainingen tellen niet mee voor de volgorde. */
export function nextPlanId(sessions: Session[], settings: Pick<Settings, 'useC'>): PlanId {
  const order = activePlanIds(settings);
  const last = [...doneSessions(sessions)].reverse().find((s) => s.planId !== 'X');
  if (!last) return 'A';
  const i = order.indexOf(last.planId as PlanId);
  return i < 0 ? 'A' : order[(i + 1) % order.length];
}

export const sessionTitle = (s: { planId: SessionPlanId; planName: string; location?: Location }) =>
  (s.planId === 'X' ? `Extra training · ${s.planName}` : `Training ${s.planId} · ${s.planName}`) + (s.location === 'home' ? ' · thuis' : '');

/** Bouw een sessie-oefening: advies, opwarmsets en vooringevulde werksets. */
export function buildSessionExercise(ex: Exercise, it: Pick<PlanItem, 'id' | 'sets' | 'repMin' | 'repMax' | 'restSec' | 'warmupSets'>, sessions: Session[], settings: Settings, recovery: Recovery | null): SessionExercise {
  const sg = suggest({ exercise: ex, repMin: it.repMin, repMax: it.repMax, plannedSets: it.sets, sessions, settings, recoveryToday: recovery });
  // Vooringevuld met het gewicht van de vorige training: verhogen gebeurt pas na bevestiging.
  const w = sg.previousWeight;
  const wu = warmups(w, settings.warmups ? it.warmupSets : 0, ex, settings);
  const sets: SetLog[] = [
    ...wu.map((x) => ({ id: uid(), kind: 'warmup' as const, weight: x.weight, reps: x.reps, rir: null, done: false })),
    ...Array.from({ length: it.sets }, () => ({ id: uid(), kind: 'work' as const, weight: w, reps: sg.reps, rir: null, done: false })),
  ];
  return { id: uid(), exerciseId: ex.id, planItemId: it.id, plannedSets: it.sets, repMin: it.repMin, repMax: it.repMax, restSec: it.restSec, suggestion: sg, sets, note: '' };
}

/** Vrije extra training op basis van zelf gekozen oefeningen. */
export function createCustomSession(data: AppData, name: string, items: PlanItem[], recovery: Recovery | null, location: Location = data.settings.location): Session {
  const now = Date.now();
  const exs = items.filter((it) => data.exercises[it.exerciseId])
    .map((it) => buildSessionExercise(data.exercises[it.exerciseId], it, data.sessions, data.settings, recovery));
  return { id: uid(), planId: 'X', planName: name.trim() || 'Vrije training', date: today(), startedAt: now, endedAt: null, status: 'active', exercises: exs, note: '', recovery, current: 0, location, updatedAt: now };
}

/** Standaardinstellingen voor een oefening die aan een vrije training of schema wordt toegevoegd. */
export function defaultItem(ex: Exercise, s: Settings): PlanItem {
  const iso = ex.kind === 'isolation';
  return { id: uid(), exerciseId: ex.id, sets: iso ? 2 : 3, repMin: iso ? 10 : 8, repMax: iso ? 15 : 12, restSec: iso ? s.restIsolation : s.restCompound, warmupSets: iso ? 0 : 1, priority: iso ? 4 : 8 };
}

export function createSession(data: AppData, planId: PlanId, opts: { recovery: Recovery | null; skipIds: string[]; location?: Location }): Session {
  const plan = data.plans[planId];
  const location = opts.location ?? data.settings.location;
  const now = Date.now();
  const exs = planItems(plan, location)
    .filter((it) => !opts.skipIds.includes(it.id) && data.exercises[it.exerciseId])
    .map((it) => buildSessionExercise(data.exercises[it.exerciseId], it, data.sessions, data.settings, opts.recovery));
  return {
    id: uid(), planId, planName: plan.name, date: today(), startedAt: now, endedAt: null, status: 'active',
    exercises: exs, note: '', recovery: opts.recovery, current: 0, location, updatedAt: now,
  };
}

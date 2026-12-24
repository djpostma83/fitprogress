import type { AppData, Exercise, Muscle, Plan, PlanId, Session, SessionPlanId, SetLog, Settings, Template } from './types';
import { MUSCLES } from './types';
import { defaultData, defaultPlans, defaultSettings, withLibrary, upgradePlans, PLAN_VERSION } from './library';
import { recordEvents } from './analytics';
import { uid } from './util';

export const BACKUP_FORMAT = 'fitprogress-backup';
export const BACKUP_VERSION = 2;

export function buildBackup(data: AppData) {
  const sessions = data.sessions.filter((s) => !s.deleted && s.status === 'done');
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    settings: data.settings,
    plans: data.plans,
    templates: data.templates.list,
    exercises: data.exercises,
    sessions,
    // Afgeleid; bij import opnieuw berekend uit de sessies.
    personalRecords: recordEvents(sessions, data.exercises),
  };
}

export interface ImportCheck {
  ok: boolean;
  errors: string[];
  warnings: string[];
  data?: AppData;
  summary?: { sessions: number; exercises: number; from: string | null; to: string | null };
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const num = (x: unknown, d: number | null = null) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
const str = (x: unknown, d = '') => (typeof x === 'string' ? x : d);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const safeId = (x: unknown) => str(x).replace(/[^\w.~:@+-]/g, '').slice(0, 80);

function cleanSet(x: unknown): SetLog | null {
  if (!isObj(x)) return null;
  const w = num(x.weight), r = num(x.reps), rir = num(x.rir);
  if (w != null && (w < 0 || w > 1000)) return null;
  if (r != null && (r < 0 || r > 200)) return null;
  return { id: safeId(x.id) || uid(), kind: x.kind === 'warmup' ? 'warmup' : 'work', weight: w, reps: r == null ? null : Math.round(r), rir: rir == null ? null : Math.max(0, Math.min(10, Math.round(rir))), done: x.done !== false, doneAt: num(x.doneAt) ?? undefined };
}

function cleanSession(x: unknown, exercises: Record<string, Exercise>, errors: string[], i: number): Session | null {
  if (!isObj(x)) { errors.push(`Training ${i + 1} is geen geldig object.`); return null; }
  const date = str(x.date);
  if (!DATE.test(date)) { errors.push(`Training ${i + 1} heeft een ongeldige datum.`); return null; }
  const planId: SessionPlanId = x.planId === 'B' || x.planId === 'C' || x.planId === 'X' ? x.planId : 'A';
  if (!Array.isArray(x.exercises)) { errors.push(`Training ${i + 1} (${date}) heeft geen oefeningen.`); return null; }
  const exs = x.exercises.filter(isObj).filter((e) => exercises[str(e.exerciseId)]).map((e) => ({
    id: safeId(e.id) || uid(), exerciseId: str(e.exerciseId),
    planItemId: e.planItemId ? str(e.planItemId) : undefined,
    plannedSets: num(e.plannedSets, 3)!, repMin: num(e.repMin, 8)!, repMax: num(e.repMax, 12)!, restSec: num(e.restSec, 90)!,
    suggestion: isObj(e.suggestion) ? (e.suggestion as unknown as Session['exercises'][number]['suggestion']) : null,
    acceptedSuggestion: !!e.acceptedSuggestion,
    sets: Array.isArray(e.sets) ? e.sets.map(cleanSet).filter((s): s is SetLog => !!s) : [],
    note: str(e.note), skipped: !!e.skipped,
  }));
  const rec = isObj(x.recovery) ? { sleep: num(x.recovery.sleep), energy: num(x.recovery.energy), fatigue: num(x.recovery.fatigue) } : null;
  const startedAt = num(x.startedAt, 0)!;
  return {
    id: safeId(x.id) || uid(), planId, planName: str(x.planName, { A: 'Kracht', B: 'Hypertrofie', C: 'Full-body mix', X: 'Vrije training' }[planId]), date,
    startedAt, endedAt: num(x.endedAt), status: 'done', exercises: exs, note: str(x.note), recovery: rec,
    current: 0, updatedAt: num(x.updatedAt, Date.now())!, ...(x.location === 'home' ? { location: 'home' as const } : {}),
  };
}

function cleanExercise(x: unknown): Exercise | null {
  if (!isObj(x)) return null;
  const id = safeId(x.id), name = str(x.name).trim().slice(0, 80);
  if (!id || !name || !MUSCLES.includes(x.primary as Muscle)) return null;
  const eq = ['barbell', 'dumbbell', 'machine', 'cable', 'smith', 'bodyweight'].includes(str(x.equipment)) ? (x.equipment as Exercise['equipment']) : 'machine';
  return {
    id, name, primary: x.primary as Muscle,
    secondary: Array.isArray(x.secondary) ? (x.secondary.filter((m) => MUSCLES.includes(m as Muscle)) as Muscle[]) : [],
    equipment: eq, bodyPart: x.bodyPart === 'lower' ? 'lower' : 'upper', kind: x.kind === 'isolation' ? 'isolation' : 'compound',
    alternatives: Array.isArray(x.alternatives) ? x.alternatives.map(safeId).filter(Boolean) : [],
    cue: str(x.cue).slice(0, 400), increment: num(x.increment), assisted: !!x.assisted, custom: !!x.custom, hidden: !!x.hidden, updatedAt: num(x.updatedAt, 0)!,
  };
}

function cleanItems(raw: unknown[], exercises: Record<string, Exercise>) {
  return raw.filter(isObj).filter((it) => exercises[str(it.exerciseId)]).map((it) => ({
    id: safeId(it.id) || uid(), exerciseId: str(it.exerciseId),
    sets: Math.max(1, Math.min(10, num(it.sets, 3)!)), repMin: Math.max(1, num(it.repMin, 8)!), repMax: Math.max(1, num(it.repMax, 12)!),
    restSec: Math.max(15, Math.min(600, num(it.restSec, 90)!)), warmupSets: Math.max(0, Math.min(4, num(it.warmupSets, 0)!)), priority: num(it.priority, 5)!,
  }));
}

function cleanPlan(x: unknown, id: PlanId, exercises: Record<string, Exercise>): Plan | null {
  if (!isObj(x) || !Array.isArray(x.items)) return null;
  const items = cleanItems(x.items, exercises);
  const homeItems = Array.isArray(x.homeItems) ? cleanItems(x.homeItems, exercises) : defaultPlans()[id].homeItems;
  return { id, name: str(x.name, { A: 'Kracht', B: 'Hypertrofie', C: 'Full-body mix' }[id]), focus: str(x.focus), items, homeItems, updatedAt: num(x.updatedAt, Date.now())! };
}

/** Controleert een back-upbestand grondig voordat er iets wordt geïmporteerd. */
export function checkBackup(text: string): ImportCheck {
  const errors: string[] = [], warnings: string[] = [];
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, errors: ['Dit bestand is geen geldige JSON.'], warnings }; }
  if (!isObj(raw)) return { ok: false, errors: ['Onverwachte inhoud: geen FitProgress-back-up.'], warnings };
  // v1-back-up (eenvoudige HTML-versie) ondersteunen
  if (raw.app === 'FitProgress' && Array.isArray(raw.workouts)) {
    const d = defaultData();
    const sessions = convertV1Workouts(raw.workouts, d.exercises);
    return { ok: sessions.length > 0, errors: sessions.length ? [] : ['Geen trainingen gevonden in deze back-up.'], warnings: ['Back-up van FitProgress versie 1: alleen trainingen worden overgenomen.'], data: { ...d, sessions }, summary: summarize(sessions, d.exercises) };
  }
  if (raw.format !== BACKUP_FORMAT) return { ok: false, errors: ['Dit is geen FitProgress-back-up (kenmerk ontbreekt).'], warnings };
  if (num(raw.version, 0)! > BACKUP_VERSION) warnings.push('Deze back-up komt uit een nieuwere versie van FitProgress. Onbekende velden worden genegeerd.');

  const exercises: Record<string, Exercise> = {};
  if (isObj(raw.exercises)) for (const v of Object.values(raw.exercises)) { const e = cleanExercise(v); if (e) exercises[e.id] = e; }
  const allEx = withLibrary(exercises);
  const sessions: Session[] = [];
  if (!Array.isArray(raw.sessions)) errors.push('Trainingsgeschiedenis ontbreekt.');
  else raw.sessions.forEach((s, i) => { const c = cleanSession(s, allEx, warnings, i); if (c) sessions.push(c); });
  const defs = defaultPlans();
  const plans = {
    A: (isObj(raw.plans) && cleanPlan(raw.plans.A, 'A', allEx)) || (warnings.push('Schema A ontbrak of was ongeldig; standaardschema gebruikt.'), defs.A),
    B: (isObj(raw.plans) && cleanPlan(raw.plans.B, 'B', allEx)) || (warnings.push('Schema B ontbrak of was ongeldig; standaardschema gebruikt.'), defs.B),
    C: (isObj(raw.plans) && cleanPlan(raw.plans.C, 'C', allEx)) || defs.C,
  };
  const templates: Template[] = Array.isArray(raw.templates)
    ? raw.templates.filter(isObj).filter((t) => Array.isArray(t.items)).map((t) => ({ id: safeId(t.id) || uid(), name: str(t.name, 'Vrije training').slice(0, 60), items: cleanItems(t.items as unknown[], allEx), updatedAt: num(t.updatedAt, 0)! }))
    : [];
  const settings: Settings = { ...defaultSettings(), ...(isObj(raw.settings) ? (raw.settings as Partial<Settings>) : {}) };
  settings.steps = { ...defaultSettings().steps, ...(isObj(raw.settings) && isObj(raw.settings.steps) ? (raw.settings.steps as Settings['steps']) : {}) };
  for (const k of ['backupEveryDays', 'lastBackupAt', 'backupSnoozeUntil'] as const) if (typeof settings[k] !== 'number' || !Number.isFinite(settings[k]) || settings[k] < 0) settings[k] = defaultSettings()[k];
  if (!['beginner', 'gemiddeld', 'gevorderd'].includes(settings.level)) settings.level = 'gemiddeld';
  if (settings.location !== 'home') settings.location = 'gym';
  settings.askLocation = settings.askLocation !== false;
  settings.warmups = settings.warmups === true;
  const up = upgradePlans(plans, num(settings.planVersion, 0)!);
  settings.planVersion = PLAN_VERSION;
  return { ok: errors.length === 0, errors, warnings, data: { settings, plans: up.plans, templates: { list: templates, updatedAt: 0 }, exercises: allEx, sessions }, summary: summarize(sessions, allEx) };
}

function summarize(sessions: Session[], exercises: Record<string, Exercise>) {
  const ds = sessions.map((s) => s.date).sort();
  return { sessions: sessions.length, exercises: Object.values(exercises).filter((e) => e.custom).length, from: ds[0] ?? null, to: ds[ds.length - 1] ?? null };
}

/** Workouts uit FitProgress v1 (HTML-versie) omzetten naar sessies. */
export function convertV1Workouts(list: unknown[], exercises: Record<string, Exercise>): Session[] {
  const out: Session[] = [];
  for (const w of list) {
    if (!isObj(w) || !DATE.test(str(w.date)) || !Array.isArray(w.ex) || w.demo) continue;
    const planId: PlanId = w.type === 'B' ? 'B' : 'A';
    out.push({
      id: safeId(w.id) || uid(), planId, planName: planId === 'A' ? 'Kracht' : 'Hypertrofie', date: str(w.date),
      startedAt: num(w.start, 0)!, endedAt: num(w.end), status: 'done', note: str(w.notes), recovery: null, current: 0,
      updatedAt: num(w.u, Date.now())!,
      exercises: w.ex.filter(isObj).filter((e) => exercises[str(e.id)]).map((e) => {
        const sets = Array.isArray(e.sets) ? e.sets.filter(isObj) : [];
        return {
          id: uid(), exerciseId: str(e.id), plannedSets: sets.length, repMin: 0, repMax: 0, restSec: 90, suggestion: null, note: '',
          sets: sets.map((s) => ({ id: uid(), kind: 'work' as const, weight: num(s.w, 0), reps: num(s.r, 0), rir: num(s.rir), done: true })),
        };
      }),
    });
  }
  return out;
}

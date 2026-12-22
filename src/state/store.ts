import { useSyncExternalStore } from 'react';
import type { AppData, Exercise, Location, Plan, PlanId, PlanItem, Recovery, Session, Settings, Template } from '../domain/types';
import { defaultData, defaultPlans, withLibrary, upgradePlans, PLAN_VERSION } from '../domain/library';
import { createCustomSession, createSession } from '../domain/planning';
import { deepClone } from '../domain/util';
import { openLocalStore, type LocalStore } from '../data/db';
import { connectRemote, mergeRemote, type Remote, type SyncState } from '../data/sync';

/**
 * Centrale app-state. De UI leest via useApp() en wijzigt uitsluitend via de acties hieronder.
 * Elke actie schrijft direct naar IndexedDB (en, indien beschikbaar, naar de account-sync).
 */

export interface AppState {
  ready: boolean;
  data: AppData;
  persistent: boolean;
  sync: SyncState;
  saveError: string | null;
  lastSavedAt: number | null;
}

let state: AppState = { ready: false, data: defaultData(), persistent: false, sync: 'off', saveError: null, lastSavedAt: null };
const listeners = new Set<() => void>();
let local: LocalStore | null = null;
let remote: Remote | null = null;

const emit = () => listeners.forEach((l) => l());
const set = (patch: Partial<AppState>) => { state = { ...state, ...patch }; emit(); };
const setData = (patch: Partial<AppData>) => set({ data: { ...state.data, ...patch } });

export function useApp<T>(sel: (s: AppState) => T): T {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => sel(state));
}
export const getState = () => state;

async function persist(fn: (s: LocalStore) => Promise<void>) {
  if (!local) return;
  try {
    await fn(local);
    set({ saveError: null, lastSavedAt: Date.now() });
  } catch (e) {
    set({ saveError: 'Opslaan op dit apparaat is mislukt. Maak een back-up via Instellingen.' });
    console.error(e);
  }
}

export async function init(hotSession?: Session | null) {
  local = await openLocalStore();
  let data: AppData;
  try { data = await local.load(); } catch { data = defaultData(); }
  if (hotSession && !data.sessions.some((s) => s.id === hotSession.id && s.updatedAt >= hotSession.updatedAt)) {
    data.sessions = [...data.sessions.filter((s) => s.id !== hotSession.id), hotSession];
  }
  state = { ...state, ready: true, data, persistent: local.persistent };
  emit();
  // Schema's bijwerken naar de nieuwste versie (thuisversie, compounds als basis)
  const up = upgradePlans(data.plans, data.settings.planVersion);
  if (up.changed.length) { setData({ plans: up.plans }); persist((s) => s.putMeta('plans', up.plans)); }
  if (data.settings.planVersion < PLAN_VERSION) updateSettings({ planVersion: PLAN_VERSION });
  if (data.settings.syncAccount) startSync();
}

export async function startSync() {
  if (remote) return;
  set({ sync: 'connecting' });
  const r = await connectRemote();
  if (!r) { set({ sync: 'unavailable' }); return; }
  remote = r;
  r.onState((s) => set({ sync: s }));
  try {
    const timer = setTimeout(() => state.sync === 'connecting' && set({ sync: 'error' }), 12000);
    const { sure, data: rd } = await r.pull();
    clearTimeout(timer);
    const { data, toPush } = mergeRemote(state.data, rd, withLibrary);
    setData(data);
    await persist(async (s) => {
      await s.putMeta('settings', data.settings);
      await s.putMeta('plans', data.plans);
      await s.putMeta('templates', data.templates);
      await s.putMeta('exercises', data.exercises);
      await s.putSessions(data.sessions);
    });
    if (sure) {
      if (toPush.settings) r.pushSettings(data.settings);
      if (toPush.plans) r.pushPlans(data.plans);
      if (toPush.templates) r.pushTemplates(data.templates);
      if (toPush.exercises) r.pushExercises(customOrEdited(data.exercises));
      toPush.sessions.forEach((s) => r.pushSession(s));
    }
    set({ sync: 'ok' });
  } catch {
    set({ sync: 'error' });
  }
}

const customOrEdited = (ex: Record<string, Exercise>) => Object.fromEntries(Object.entries(ex).filter(([, e]) => e.custom || e.updatedAt));

/* ---------------- Instellingen, schema's, oefeningen ---------------- */

export function updateSettings(patch: Partial<Settings>) {
  const settings = { ...state.data.settings, ...patch, updatedAt: Date.now() };
  setData({ settings });
  persist((s) => s.putMeta('settings', settings));
  remote?.pushSettings(settings);
  if (patch.syncAccount === true) startSync();
}

export function savePlan(plan: Plan) {
  const plans = { ...state.data.plans, [plan.id]: { ...plan, updatedAt: Date.now() } };
  setData({ plans });
  persist((s) => s.putMeta('plans', plans));
  remote?.pushPlans(plans);
}

/** Zet de oefeningen van één plek terug naar de standaard; naam en de andere plek blijven. */
export function resetPlan(id: PlanId, loc: Location) {
  const d = defaultPlans()[id], p = state.data.plans[id];
  savePlan(loc === 'home' ? { ...p, homeItems: d.homeItems } : { ...p, items: d.items, focus: d.focus });
}

/* ---------------- Sjablonen voor vrije trainingen ---------------- */

function putTemplates(list: Template[]) {
  const templates = { list, updatedAt: Date.now() };
  setData({ templates });
  persist((s) => s.putMeta('templates', templates));
  remote?.pushTemplates(templates);
}
export function saveTemplate(name: string, items: PlanItem[], id?: string) {
  const t: Template = { id: id || 't' + Date.now().toString(36), name: name.trim() || 'Vrije training', items, updatedAt: Date.now() };
  const list = state.data.templates.list.some((x) => x.id === t.id) ? state.data.templates.list.map((x) => (x.id === t.id ? t : x)) : [...state.data.templates.list, t];
  putTemplates(list);
  return t;
}
export function deleteTemplate(id: string) { putTemplates(state.data.templates.list.filter((t) => t.id !== id)); }

export function saveExercise(ex: Exercise) {
  const exercises = { ...state.data.exercises, [ex.id]: { ...ex, updatedAt: Date.now() } };
  setData({ exercises });
  persist((s) => s.putMeta('exercises', exercises));
  remote?.pushExercises(customOrEdited(exercises));
}

/* ---------------- Trainingen ---------------- */

export const activeSession = (s: AppState) => s.data.sessions.find((x) => x.status === 'active' && !x.deleted) || null;

function putSession(sess: Session, immediate = true) {
  const s2 = { ...sess, updatedAt: Date.now() };
  const sessions = state.data.sessions.some((x) => x.id === s2.id)
    ? state.data.sessions.map((x) => (x.id === s2.id ? s2 : x))
    : [...state.data.sessions, s2];
  setData({ sessions });
  if (immediate) persist((s) => s.putSession(s2));
  else debouncedPersist(s2);
  remote?.pushSession(s2);
  return s2;
}
let dTimer: ReturnType<typeof setTimeout> | undefined;
function debouncedPersist(s2: Session) {
  clearTimeout(dTimer);
  dTimer = setTimeout(() => persist((s) => s.putSession(s2)), 400);
}

export function startSession(planId: PlanId, recovery: Recovery | null, skipIds: string[]) {
  const cur = activeSession(state);
  if (cur) return cur;
  return putSession(createSession(state.data, planId, { recovery, skipIds, location: state.data.settings.location }));
}

export function startCustomSession(name: string, items: PlanItem[], recovery: Recovery | null) {
  const cur = activeSession(state);
  if (cur) return cur;
  return putSession(createCustomSession(state.data, name, items, recovery));
}

/** Wijzig de actieve training. `immediate` = direct wegschrijven (bijv. na een voltooide set). */
export function updateActive(fn: (s: Session) => void, immediate = false) {
  const cur = activeSession(state);
  if (!cur) return;
  const copy = deepClone(cur);
  fn(copy);
  putSession(copy, immediate);
}

export function finishActive(note: string) {
  const cur = activeSession(state);
  if (!cur) return null;
  const copy = deepClone(cur);
  copy.status = 'done';
  copy.endedAt = Date.now();
  copy.note = note;
  // Sets die niet zijn afgevinkt worden niet bewaard als prestatie.
  copy.exercises = copy.exercises.map((e) => ({ ...e, sets: e.sets.filter((s) => s.done) }));
  return putSession(copy);
}

export function discardActive() {
  const cur = activeSession(state);
  if (cur) putSession({ ...cur, deleted: true, status: 'done' });
}

export function saveSession(sess: Session) { putSession(sess); }
export function deleteSession(id: string) {
  const s = state.data.sessions.find((x) => x.id === id);
  if (s) putSession({ ...s, deleted: true });
}

/* ---------------- Import / reset ---------------- */

export async function importData(incoming: AppData, mode: 'replace' | 'merge') {
  const now = Date.now();
  let data: AppData;
  if (mode === 'replace') {
    const removed = state.data.sessions.filter((s) => !incoming.sessions.some((n) => n.id === s.id)).map((s) => ({ ...s, deleted: true, updatedAt: now }));
    data = {
      settings: { ...incoming.settings, updatedAt: now },
      plans: { A: { ...incoming.plans.A, updatedAt: now }, B: { ...incoming.plans.B, updatedAt: now }, C: { ...incoming.plans.C, updatedAt: now } },
      templates: { list: incoming.templates.list, updatedAt: now },
      exercises: incoming.exercises,
      sessions: [...incoming.sessions.map((s) => ({ ...s, deleted: false, updatedAt: now })), ...removed],
    };
  } else {
    const ids = new Set(state.data.sessions.filter((s) => !s.deleted).map((s) => s.id));
    const tIds = new Set(state.data.templates.list.map((t) => t.id));
    data = { ...state.data, templates: { list: [...state.data.templates.list, ...incoming.templates.list.filter((t) => !tIds.has(t.id))], updatedAt: now }, exercises: { ...incoming.exercises, ...state.data.exercises }, sessions: [...state.data.sessions, ...incoming.sessions.filter((s) => !ids.has(s.id)).map((s) => ({ ...s, updatedAt: now }))] };
  }
  setData(data);
  await persist(async (s) => {
    await s.putMeta('settings', data.settings);
    await s.putMeta('plans', data.plans);
    await s.putMeta('templates', data.templates);
    await s.putMeta('exercises', data.exercises);
    await s.putSessions(data.sessions);
  });
  if (remote) {
    remote.pushSettings(data.settings);
    remote.pushPlans(data.plans);
    remote.pushTemplates(data.templates);
    remote.pushExercises(customOrEdited(data.exercises));
    data.sessions.forEach((s) => remote!.pushSession(s));
  }
}

export async function wipeAll() {
  const now = Date.now();
  const tomb = state.data.sessions.filter((s) => !s.deleted).map((s) => ({ ...s, deleted: true, updatedAt: now }));
  const fresh = defaultData();
  fresh.settings.updatedAt = now;
  fresh.plans.A.updatedAt = now; fresh.plans.B.updatedAt = now; fresh.plans.C.updatedAt = now;
  fresh.templates.updatedAt = now;
  await persist((s) => s.clear());
  setData({ ...fresh, sessions: tomb });
  await persist(async (s) => { await s.putSessions(tomb); });
  if (remote) {
    remote.pushSettings(fresh.settings);
    remote.pushPlans(fresh.plans);
    remote.pushTemplates(fresh.templates);
    remote.pushExercises({});
    tomb.forEach((s) => remote!.pushSession(s));
  }
}

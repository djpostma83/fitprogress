import type { AppData, Exercise, Plan, PlanId, Session, Settings, Template } from '../domain/types';
import { defaultPlans } from '../domain/library';
import { convertV1Workouts } from '../domain/backup';
import { defaultSettings } from '../domain/library';

/**
 * Optionele synchronisatie met de privé-opslag van je Claude-account.
 * Werkt alleen wanneer de app als Claude-artifact draait; elders (bijv. als
 * geïnstalleerde PWA op je eigen domein) blijft alles lokaal.
 *
 * Opbouw (één document per entiteit, last-writer-wins op updatedAt):
 *   data/users/<id>/settings, /plans, /exercises, /s-<sessionId>
 * Zo kan later eenvoudig een eigen server-sync worden toegevoegd met dezelfde regels.
 */

type Doc = { id: string; exists: boolean; data(): Record<string, unknown> | undefined };
type Col = {
  get(): Promise<{ docs: Doc[]; metadata?: { fromCache: boolean } }>;
  doc(id: string): { set(d: Record<string, unknown>): Promise<void>; delete(): Promise<void> };
};

export type SyncState = 'off' | 'connecting' | 'ok' | 'error' | 'unavailable';

export interface Remote {
  pull(): Promise<{ sure: boolean; data: Partial<AppData> & { sessions: Session[] } }>;
  pushSettings(s: Settings): void;
  pushPlans(p: Record<PlanId, Plan>): void;
  pushTemplates(t: { list: Template[]; updatedAt: number }): void;
  pushExercises(e: Record<string, Exercise>): void;
  pushSession(s: Session): void;
  onState(cb: (s: SyncState) => void): void;
}

declare global {
  interface Window { claude?: { use?: (name: string) => Promise<unknown>; hot?: { snapshot?: (fn: () => unknown) => void; ready?: (fn: (d: unknown) => void) => void; data?: unknown } } }
}

export async function connectRemote(): Promise<Remote | null> {
  const c = window.claude;
  if (!c?.use) return null;
  try {
    const [db, user] = (await Promise.all([c.use('db'), c.use('user')])) as [
      { collection(p: string): Col } | null, { id(): Promise<string | null> } | null,
    ];
    if (!db || !user) return null;
    const id = await user.id();
    if (!id) return null;
    return makeRemote(db.collection('data/users/' + id));
  } catch {
    return null;
  }
}

function makeRemote(col: Col): Remote {
  const queue: Record<string, Promise<void>> = {};
  const timers: Record<string, ReturnType<typeof setTimeout>> = {};
  let listener: (s: SyncState) => void = () => {};
  let pending = 0;
  const write = (docId: string, body: unknown, delay = 600) => {
    clearTimeout(timers[docId]);
    timers[docId] = setTimeout(() => {
      pending++;
      listener('connecting');
      queue[docId] = (queue[docId] || Promise.resolve())
        .then(() => col.doc(docId).set({ v: 2, body: JSON.parse(JSON.stringify(body)) }))
        .then(() => { pending--; if (!pending) listener('ok'); })
        .catch(() => { pending--; listener('error'); });
    }, delay);
  };
  return {
    onState(cb) { listener = cb; },
    async pull() {
      const snap = await col.get();
      const out: Partial<AppData> & { sessions: Session[] } = { sessions: [] };
      const legacy: unknown[] = [];
      for (const d of snap.docs) {
        const x = d.data();
        if (!x) continue;
        if (x.v === 2) {
          const body = x.body as never;
          if (d.id === 'settings') out.settings = body;
          else if (d.id === 'plans') out.plans = body;
          else if (d.id === 'templates') out.templates = body;
          else if (d.id === 'exercises') out.exercises = body;
          else if (d.id.startsWith('s-')) out.sessions.push(body);
        } else if (d.id.startsWith('w-')) legacy.push(x); // v1-workouts
      }
      if (legacy.length) {
        const have = new Set(out.sessions.map((s) => s.id));
        const { withLibrary } = await import('../domain/library');
        out.sessions.push(...convertV1Workouts(legacy, withLibrary(out.exercises || {})).filter((s) => !have.has(s.id)).map((s) => ({ ...s, updatedAt: 0 })));
      }
      return { sure: !snap.metadata?.fromCache, data: out };
    },
    pushSettings: (s) => write('settings', s),
    pushPlans: (p) => write('plans', p),
    pushTemplates: (t) => write('templates', t),
    pushExercises: (e) => write('exercises', e),
    pushSession: (s) => write('s-' + s.id, s, s.status === 'active' ? 1500 : 300),
  };
}

/** Samenvoegen: per entiteit wint de nieuwste updatedAt. Geeft ook terug wat naar de server moet. */
export function mergeRemote(local: AppData, remote: Partial<AppData> & { sessions: Session[] }, exercisesWithLib: (e: Record<string, Exercise>) => Record<string, Exercise>) {
  const toPush: { settings?: boolean; plans?: boolean; templates?: boolean; exercises?: boolean; sessions: Session[] } = { sessions: [] };
  const data: AppData = { ...local };
  if (remote.settings && (remote.settings.updatedAt || 0) > (local.settings.updatedAt || 0))
    data.settings = { ...defaultSettings(), ...remote.settings, steps: { ...defaultSettings().steps, ...remote.settings.steps } };
  else if ((local.settings.updatedAt || 0) > (remote.settings?.updatedAt || 0)) toPush.settings = true;

  // Per schema (A, B, C) wint de nieuwste versie.
  const plans = { ...defaultPlans(), ...local.plans };
  for (const id of ['A', 'B', 'C'] as PlanId[]) {
    const r = remote.plans?.[id], l = local.plans[id];
    if (r && (r.updatedAt || 0) > (l?.updatedAt || 0)) plans[id] = r;
    else if ((l?.updatedAt || 0) > (r?.updatedAt || 0)) toPush.plans = true;
  }
  data.plans = plans;
  if (remote.templates && (remote.templates.updatedAt || 0) > (local.templates.updatedAt || 0)) data.templates = remote.templates;
  else if ((local.templates.updatedAt || 0) > (remote.templates?.updatedAt || 0)) toPush.templates = true;

  if (remote.exercises) {
    const merged = { ...local.exercises };
    let changedLocal = false;
    for (const [id, e] of Object.entries(remote.exercises)) {
      if (!merged[id] || (e.updatedAt || 0) > (merged[id].updatedAt || 0)) merged[id] = e;
    }
    for (const [id, e] of Object.entries(local.exercises)) if ((e.updatedAt || 0) > (remote.exercises[id]?.updatedAt || 0)) changedLocal = true;
    data.exercises = exercisesWithLib(merged);
    if (changedLocal) toPush.exercises = true;
  } else if (Object.values(local.exercises).some((e) => e.updatedAt)) toPush.exercises = true;

  const map = new Map(local.sessions.map((s) => [s.id, s]));
  const rmap = new Map(remote.sessions.map((s) => [s.id, s]));
  for (const [id, r] of rmap) {
    const l = map.get(id);
    if (!l || (r.updatedAt || 0) > (l.updatedAt || 0)) map.set(id, r);
  }
  for (const [id, l] of map) {
    const r = rmap.get(id);
    if (!r || (l.updatedAt || 0) > (r.updatedAt || 0)) toPush.sessions.push(l);
  }
  data.sessions = [...map.values()];
  return { data, toPush };
}

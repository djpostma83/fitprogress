import { openDB, type IDBPDatabase } from 'idb';
import type { AppData, Exercise, Plan, PlanId, Session, Settings, Template } from '../domain/types';
import { defaultData, defaultPlans, defaultSettings, withLibrary } from '../domain/library';
import { convertV1Workouts } from '../domain/backup';

/**
 * Lokale opslag in IndexedDB. Als IndexedDB niet beschikbaar is (bijv. privémodus of een
 * afgeschermde omgeving) valt de app terug op geheugen, en meldt dat in de interface.
 */

const DB_NAME = 'fitprogress';
const DB_VERSION = 1;

type Meta = { settings: Settings; plans: Record<PlanId, Plan>; templates: { list: Template[]; updatedAt: number }; exercises: Record<string, Exercise>; migratedV1: boolean };

export interface LocalStore {
  persistent: boolean;
  load(): Promise<AppData>;
  putMeta<K extends keyof Meta>(key: K, value: Meta[K]): Promise<void>;
  putSession(s: Session): Promise<void>;
  putSessions(s: Session[]): Promise<void>;
  clear(): Promise<void>;
}

class IdbStore implements LocalStore {
  persistent = true;
  private db: IDBPDatabase;
  constructor(db: IDBPDatabase) { this.db = db; }
  async load(): Promise<AppData> {
    const d = defaultData();
    const [settings, plans, exercises, sessions, templates] = await Promise.all([
      this.db.get('meta', 'settings'), this.db.get('meta', 'plans'), this.db.get('meta', 'exercises'), this.db.getAll('sessions'), this.db.get('meta', 'templates'),
    ]);
    const data: AppData = {
      settings: settings ? { ...defaultSettings(), ...settings, steps: { ...defaultSettings().steps, ...(settings.steps || {}) } } : d.settings,
      plans: plans ? { ...defaultPlans(), ...plans } : d.plans,
      templates: templates?.list ? templates : d.templates,
      exercises: withLibrary(exercises || {}),
      sessions: sessions || [],
    };
    // Eenmalige migratie van FitProgress v1 (localStorage)
    if (!(await this.db.get('meta', 'migratedV1'))) {
      const legacy = readLegacy(data.exercises);
      if (legacy.length) {
        const known = new Set(data.sessions.map((s) => s.id));
        const add = legacy.filter((s) => !known.has(s.id));
        await this.putSessions(add);
        data.sessions.push(...add);
      }
      await this.db.put('meta', true, 'migratedV1');
    }
    return data;
  }
  async putMeta<K extends keyof Meta>(key: K, value: Meta[K]) { await this.db.put('meta', structuredClone(value), key); }
  async putSession(s: Session) { await this.db.put('sessions', structuredClone(s)); }
  async putSessions(list: Session[]) {
    const tx = this.db.transaction('sessions', 'readwrite');
    await Promise.all([...list.map((s) => tx.store.put(structuredClone(s))), tx.done]);
  }
  async clear() {
    const tx = this.db.transaction(['meta', 'sessions'], 'readwrite');
    await Promise.all([tx.objectStore('meta').clear(), tx.objectStore('sessions').clear(), tx.done]);
    await this.db.put('meta', true, 'migratedV1');
  }
}

class MemoryStore implements LocalStore {
  persistent = false;
  private data = defaultData();
  async load() { const legacy = readLegacy(this.data.exercises); return { ...this.data, sessions: legacy }; }
  async putMeta() {}
  async putSession() {}
  async putSessions() {}
  async clear() {}
}

function readLegacy(exercises: Record<string, Exercise>): Session[] {
  try {
    const raw = localStorage.getItem('fitprogress.v1');
    if (!raw) return [];
    const x = JSON.parse(raw);
    return Array.isArray(x?.workouts) ? convertV1Workouts(x.workouts, exercises) : [];
  } catch { return []; }
}

export async function openLocalStore(): Promise<LocalStore> {
  try {
    if (typeof indexedDB === 'undefined') throw new Error('geen IndexedDB');
    const db = await Promise.race([
      openDB(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
          if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'id' });
        },
      }),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000)),
    ]);
    try { await navigator.storage?.persist?.(); } catch { /* niet ondersteund */ }
    return new IdbStore(db);
  } catch {
    return new MemoryStore();
  }
}

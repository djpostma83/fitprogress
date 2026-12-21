import type { AppData } from './types';
import { doneSessions } from './analytics';

const DAY = 864e5;

/** Is het tijd om een back-up te maken? Pas na de eerste opgeslagen training, en nooit tijdens uitstel. */
export function backupDue(data: Pick<AppData, 'settings' | 'sessions'>, now = Date.now()): { due: boolean; days: number | null } {
  const s = data.settings;
  const done = doneSessions(data.sessions as AppData['sessions']);
  const days = s.lastBackupAt ? Math.floor((now - s.lastBackupAt) / DAY) : null;
  if (!s.backupEveryDays || !done.length || now < s.backupSnoozeUntil) return { due: false, days };
  // Zonder eerdere back-up telt de periode vanaf je eerste training.
  const from = s.lastBackupAt || Math.min(...done.map((x) => x.startedAt));
  return { due: now - from >= s.backupEveryDays * DAY, days };
}

export const snoozeUntil = (now = Date.now()) => now + 7 * DAY;

import type { AppData } from '../domain/types';
import { buildBackup } from '../domain/backup';
import { today } from '../domain/util';
import { updateSettings } from '../state/store';
import { toast } from '../components/ui';

type Downloads = { save(r: { filename: string; data: string }): Promise<unknown> };
let dl: Promise<Downloads | null> | null = null;
const downloads = () => (dl ??= (window.claude?.use?.('downloads') as Promise<Downloads> | undefined)?.catch(() => null) ?? Promise.resolve(null));

const markDone = () => updateSettings({ lastBackupAt: Date.now(), backupSnoozeUntil: 0 });
const json = (data: AppData) => JSON.stringify(buildBackup(data), null, 2);

/** Slaat een JSON-back-up op als bestand. Geeft true terug als dat lukte. */
export async function exportBackup(data: AppData): Promise<boolean> {
  const text = json(data);
  const filename = `fitprogress-backup-${today()}.json`;
  const d = await downloads();
  if (d) {
    try { await d.save({ filename, data: text }); markDone(); toast('Back-up opgeslagen', 'accent'); return true; }
    catch (e) { if ((e as { code?: string }).code === 'declined') return false; }
  }
  try {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    markDone(); toast('Back-up gedownload. Bewaar hem ook buiten je telefoon, bijv. in iCloud of Google Drive.', 'accent');
    return true;
  } catch { toast('Downloaden lukt hier niet. Gebruik "Kopiëren als tekst" bij Instellingen.', 'danger'); return false; }
}

export async function copyBackup(data: AppData): Promise<boolean> {
  try { await navigator.clipboard.writeText(json(data)); markDone(); toast('Back-up gekopieerd naar klembord', 'accent'); return true; }
  catch { toast('Kopiëren niet toegestaan in deze omgeving.', 'danger'); return false; }
}

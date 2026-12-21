/** PWA: service worker en installatieprompt. Faalt stil in omgevingen die dit niet toestaan (zoals een Claude-artifact). */
type BIP = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> };
let deferred: BIP | null = null;
const subs = new Set<() => void>();

export function setupPwa() {
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as BIP; subs.forEach((f) => f()); });
  addEventListener('appinstalled', () => { deferred = null; subs.forEach((f) => f()); });
  const sandboxed = (() => { try { return window.top !== window.self || location.protocol !== 'https:' && location.hostname !== 'localhost'; } catch { return true; } })();
  if (sandboxed || !('serviceWorker' in navigator) || import.meta.env.DEV) return;
  import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true })).catch(() => { /* geen offline-modus */ });
}
export const canInstall = () => !!deferred;
export const isStandalone = () => { try { return matchMedia('(display-mode: standalone)').matches; } catch { return false; } };
export const onInstallChange = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export async function install() { if (!deferred) return; await deferred.prompt(); deferred = null; subs.forEach((f) => f()); }

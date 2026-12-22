import { useEffect, useState } from 'react';
import { useApp, activeSession } from './state/store';
import { Dashboard } from './pages/Dashboard';
import { TrainPage } from './pages/Train';
import { SchemaPage } from './pages/Schema';
import { ProgressPage } from './pages/Progress';
import { SettingsPage } from './pages/Settings';
import { RestTimer } from './components/RestTimer';
import { ConfirmHost, ToastHost } from './components/ui';
import { Welcome } from './components/Welcome';
import { LocationPrompt } from './components/Location';

const TABS = [
  { id: 'dashboard', label: 'Dashboard', icon: 'M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10' },
  { id: 'train', label: 'Train', icon: 'M6 8v8M18 8v8M3 10v4M21 10v4M6 12h12' },
  { id: 'schema', label: 'Schema', icon: 'M5 4h14v16H5zM9 9h6M9 13h6M9 17h4' },
  { id: 'voortgang', label: 'Voortgang', icon: 'M4 19h16M6 16l4-5 3 3 5-7' },
  { id: 'instellingen', label: 'Instellingen', icon: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-1-3-2 .3-1.4-1.4L17 5l-3-1-1 2h-2l-1-2-3 1 .4 2L6 8.3 4 8 3 11l2 1v0l-2 1 1 3 2-.3 1.4 1.4L7 19l3 1 1-2h2l1 2 3-1-.4-2 1.4-1.4 2 .4 1-3z' },
] as const;
type TabId = (typeof TABS)[number]['id'];
const isTab = (h: string): h is TabId => TABS.some((t) => t.id === h);

export function App() {
  const ready = useApp((s) => s.ready);
  const active = useApp(activeSession);
  const [tab, setTab] = useState<TabId>(() => { const h = location.hash.slice(1); return isTab(h) ? h : 'dashboard'; });
  useEffect(() => {
    const f = () => { const h = location.hash.slice(1); setTab(isTab(h) ? h : 'dashboard'); scrollTo(0, 0); };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  const go = (h: string) => { if (location.hash.slice(1) === h) { setTab(h as TabId); scrollTo(0, 0); } else location.hash = h; };

  if (!ready) return <p className="p-6 text-mute">FitProgress wordt geladen…</p>;
  return (
    <div className="min-h-screen lg:pl-56">
      <aside className="fixed inset-y-0 left-0 hidden w-56 flex-col gap-1 border-r border-line bg-surface p-4 lg:flex">
        <Logo />
        <nav aria-label="Hoofdmenu" className="mt-6 flex flex-col gap-1">
          {TABS.map((t) => (
            <a key={t.id} href={`#${t.id}`} aria-current={tab === t.id ? 'page' : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-xl px-3 font-semibold ${tab === t.id ? 'bg-accent-soft text-accent' : 'text-mute hover:bg-surface2 hover:text-ink'}`}>
              <Icon d={t.icon} />{t.label}{t.id === 'train' && active && <span className="ml-auto h-2.5 w-2.5 rounded-full bg-accent" aria-label="training bezig" />}
            </a>
          ))}
        </nav>
      </aside>
      <header className="flex items-center justify-between px-4 pt-3 sm:px-6 lg:hidden"><Logo /></header>
      <main className="mx-auto max-w-5xl px-4 pb-48 sm:px-6 lg:pb-24">
        {tab === 'dashboard' && <Dashboard go={go} />}
        {tab === 'train' && <TrainPage go={go} />}
        {tab === 'schema' && <SchemaPage />}
        {tab === 'voortgang' && <ProgressPage />}
        {tab === 'instellingen' && <SettingsPage />}
      </main>
      <nav aria-label="Hoofdmenu" className="safe-b fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-surface/95 pt-1.5 backdrop-blur lg:hidden">
        {TABS.map((t) => (
          <a key={t.id} href={`#${t.id}`} aria-current={tab === t.id ? 'page' : undefined}
            className={`relative flex min-h-12 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${tab === t.id ? 'text-accent' : 'text-mute'}`}>
            <Icon d={t.icon} />{t.label}
            {t.id === 'train' && active && <span className="absolute right-[calc(50%-18px)] top-0.5 h-2 w-2 rounded-full bg-accent" />}
          </a>
        ))}
      </nav>
      <RestTimer />
      <Welcome />
      <LocationPrompt />
      <ToastHost />
      <ConfirmHost />
    </div>
  );
}

function Logo() {
  return <div className="font-display text-xl font-bold tracking-tight">Fit<span className="text-accent">Progress</span></div>;
}
function Icon({ d }: { d: string }) {
  return <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
}

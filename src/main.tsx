import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { init, getState, activeSession } from './state/store';
import { setupPwa } from './pwa';
import type { Session } from './domain/types';

// Bij een nieuwe versie van de pagina (in Claude) blijft een lopende training behouden.
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ active: activeSession(getState()) }));
const boot = (d: unknown) => {
  const active = (d as { active?: Session | null } | undefined)?.active ?? null;
  void init(active);
};
if (hot?.ready) hot.ready(boot); else boot(hot?.data);

setupPwa();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

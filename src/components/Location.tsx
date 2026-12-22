import { useEffect, useState } from 'react';
import type { Location } from '../domain/types';
import { LOCATION_LABEL } from '../domain/types';
import { useApp, activeSession, updateSettings } from '../state/store';
import { Modal } from './ui';

/** Wisselknop Sportschool / Thuis. */
export function LocationSwitch({ value, onChange, label = 'Waar train je?' }: { value?: Location; onChange?: (l: Location) => void; label?: string }) {
  const cur = useApp((s) => s.data.settings.location);
  const v = value ?? cur;
  const set = onChange ?? ((l: Location) => updateSettings({ location: l }));
  return (
    <div className="inline-flex rounded-xl bg-surface2 p-1" role="radiogroup" aria-label={label}>
      {(['gym', 'home'] as Location[]).map((l) => (
        <button key={l} type="button" role="radio" aria-checked={v === l} onClick={() => set(l)}
          className={`min-h-10 rounded-lg px-4 text-sm font-semibold transition ${v === l ? 'bg-accent text-bg' : 'text-mute hover:text-ink'}`}>
          {l === 'gym' ? '🏋️ ' : '🏠 '}{LOCATION_LABEL[l]}
        </button>
      ))}
    </div>
  );
}

let askedThisRun = false;

/** Vraagt bij het opstarten van de app waar je vandaag traint. */
export function LocationPrompt() {
  const ready = useApp((s) => s.ready);
  const st = useApp((s) => s.data.settings);
  const active = useApp(activeSession);
  const [open, setOpen] = useState(false);
  const [dontAsk, setDontAsk] = useState(false);
  const should = ready && st.onboarded && st.askLocation && !active;
  useEffect(() => { if (should && !askedThisRun) { askedThisRun = true; setOpen(true); } }, [should]);
  const pick = (l: Location) => { updateSettings({ location: l, ...(dontAsk ? { askLocation: false } : {}) }); setOpen(false); };
  return (
    <Modal open={open} onClose={() => setOpen(false)} title="Waar train je vandaag?">
      <p className="text-[15px] text-mute">De app kiest dan de juiste versie van je training. Je volgorde (A → B) en je voortgang per oefening lopen gewoon door.</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {(['gym', 'home'] as Location[]).map((l) => (
          <button key={l} type="button" onClick={() => pick(l)}
            className={`rounded-2xl border-2 p-4 text-left transition hover:border-accent ${st.location === l ? 'border-accent bg-accent-soft/40' : 'border-line bg-surface2'}`}>
            <span className="block text-3xl" aria-hidden>{l === 'gym' ? '🏋️' : '🏠'}</span>
            <b className="mt-1 block font-display text-xl">{LOCATION_LABEL[l]}</b>
            <span className="text-sm text-mute">{l === 'gym' ? 'Barbell-compounds + machines' : 'Rek, barbell, bank, dumbbells'}</span>
          </button>
        ))}
      </div>
      <label className="mt-4 flex min-h-11 items-center gap-3 text-[15px]">
        <input type="checkbox" checked={dontAsk} onChange={(e) => setDontAsk(e.target.checked)} className="h-5 w-5 accent-[var(--color-accent)]" />
        Niet meer vragen bij het opstarten
      </label>
    </Modal>
  );
}

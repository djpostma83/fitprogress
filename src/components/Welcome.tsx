import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Level } from '../domain/types';
import { LEVEL_LABEL } from '../domain/types';
import { useApp, updateSettings } from '../state/store';
import { estimateMinutes } from '../domain/planning';
import { Button, Segmented } from './ui';

/** Korte welkomstuitleg voor nieuwe gebruikers. Wordt één keer getoond en is terug te zien via Instellingen. */
let openListener: (() => void) | null = null;
export const showWelcome = () => openListener?.();

export function Welcome() {
  const ready = useApp((s) => s.ready);
  const settings = useApp((s) => s.data.settings);
  const plans = useApp((s) => s.data.plans);
  const hasSessions = useApp((s) => s.data.sessions.some((x) => !x.deleted));
  const [manual, setManual] = useState(false);
  const [step, setStep] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { openListener = () => { setStep(0); setManual(true); }; return () => { openListener = null; }; }, []);

  // Bestaande gebruikers (met trainingen) zien de uitleg niet automatisch.
  useEffect(() => { if (ready && !settings.onboarded && hasSessions) updateSettings({ onboarded: true }); }, [ready, settings.onboarded, hasSessions]);
  const open = manual || (ready && !settings.onboarded && !hasSessions);
  useEffect(() => { if (open) ref.current?.querySelector<HTMLElement>('h2')?.focus(); }, [open, step]);
  if (!open) return null;

  const close = () => { setManual(false); if (!settings.onboarded) updateSettings({ onboarded: true }); };
  const steps = [
    {
      title: 'Welkom bij FitProgress',
      body: (
        <>
          <p>Je persoonlijke coach en trainingslogboek voor <b>spiermassa en kracht</b>, met <b>twee full-body trainingen per week</b>.</p>
          <ul className="mt-4 space-y-3">
            <Point t="Je logt per set je gewicht en herhalingen">Met grote knoppen, zodat het tussen de sets door snel gaat.</Point>
            <Point t="Je krijgt elke training gewichtsadvies">De app zegt wanneer je zwaarder kunt en legt uit waarom.</Point>
            <Point t="Je ziet je vooruitgang">Grafieken per oefening, records en sets per spiergroep.</Point>
          </ul>
        </>
      ),
    },
    {
      title: 'Je schema en niveau',
      body: (
        <>
          <p>Je wisselt twee trainingen af, met minstens 48 uur rust ertussen. Bijvoorbeeld maandag en donderdag.</p>
          <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-xl bg-surface2 p-3"><b className="block text-base">Training A · Kracht</b>Zware basisoefeningen, 5–10 herhalingen, ±{Math.round(estimateMinutes(plans.A.items, settings.warmups))} min</div>
            <div className="rounded-xl bg-surface2 p-3"><b className="block text-base">Training B · Hypertrofie</b>Meer herhalingen en isolatiewerk, ±{Math.round(estimateMinutes(plans.B.items, settings.warmups))} min</div>
          </div>
          <p className="mt-4 mb-2 font-semibold">Wat is je trainingsniveau?</p>
          <Segmented label="Trainingsniveau" value={settings.level} onChange={(v: Level) => updateSettings({ level: v })} options={(Object.keys(LEVEL_LABEL) as Level[]).map((k) => ({ value: k, label: LEVEL_LABEL[k] }))} />
          <p className="mt-4 mb-2 font-semibold">Hoeveel tijd heb je per training?</p>
          <Segmented label="Trainingstijd" value={settings.availableMinutes} onChange={(v) => updateSettings({ availableMinutes: v })} options={[45, 60, 75, 90].map((m) => ({ value: m, label: `${m} min` }))} />
          <p className="mt-3 text-sm text-mute">Wil je vaker trainen? Zet onder <b>Schema</b> een derde vaste training (C) aan, of kies bij <b>Train</b> een vrije extra training.</p>
          <p className="mt-3 text-sm text-mute">Train je ook thuis? Elke training heeft een <b>sportschool</b>- en een <b>thuis</b>versie (rek, barbell, bank, dumbbells). Bij het opstarten vraagt de app waar je traint.</p>
          <p className="mt-2 text-sm text-mute">Alles is later aan te passen onder <b>Schema</b> en <b>Instellingen</b>: oefeningen, sets, herhalingen en rusttijden.</p>
        </>
      ),
    },
    {
      title: 'Zo werkt een training',
      body: (
        <ol className="space-y-3">
          <Point n={1} t="Tik op ‘Start training’">De app kiest automatisch A of B en vult je gewichten van vorige keer in.</Point>
          <Point n={2} t="Na elke set: ‘✓ Set voltooid’">Pas eventueel gewicht en herhalingen aan met − en +. RIR (hoeveel herhalingen je nog had gekund) is optioneel.</Point>
          <Point n={3} t="De rusttimer start vanzelf">Je hoort een signaal als je weer kunt. Overslaan mag altijd.</Point>
          <Point n={4} t="Advies om zwaarder te gaan?">Haal je bij alle sets de bovenkant van het bereik, dan stelt de app een hoger gewicht voor. Pas na een tik op ‘Gebruik’ wordt het ingevuld.</Point>
          <Point n={5} t="Apparaat bezet?">Kies bij de oefening een alternatief, bijvoorbeeld Leg Press in plaats van Squat.</Point>
        </ol>
      ),
    },
    {
      title: 'Jouw gegevens',
      body: (
        <>
          <ul className="space-y-3">
            <Point t="Privé en zonder account">Je trainingen worden privé bewaard op dit apparaat. Niemand anders kan ze zien, ook niet degene die je de link stuurde, en jij ziet ook niet die van anderen.</Point>
            <Point t="Maak af en toe een back-up">Via Instellingen → Back-up exporteren. Browsergegevens wissen of een nieuwe telefoon kan je gegevens anders laten verdwijnen.</Point>
            <Point t="Zet de app op je beginscherm">iPhone: Safari → Deel → ‘Zet op beginscherm’. Android: Chrome → menu → ‘App installeren’. Daarna werkt hij ook offline.</Point>
          </ul>
          <p className="mt-4 rounded-xl bg-accent-soft p-3 text-sm">Tip voor je eerste training: kies gewichten waarmee je nog 2–3 herhalingen over hebt. Vanaf de tweede keer rekent FitProgress het advies voor je uit.</p>
        </>
      ),
    },
  ];
  const last = step === steps.length - 1;

  return (
    <div className="fixed inset-0 z-[55] flex items-end justify-center bg-black/70 sm:items-center sm:p-4">
      <div ref={ref} role="dialog" aria-modal="true" aria-label="Welkom bij FitProgress" className="pop flex max-h-[94vh] w-full max-w-lg flex-col rounded-t-3xl bg-surface sm:rounded-3xl">
        <div className="flex items-center justify-between px-5 pt-5">
          <div className="flex gap-1.5" aria-label={`Stap ${step + 1} van ${steps.length}`}>
            {steps.map((_, i) => <span key={i} className={`h-1.5 rounded-full transition-all ${i === step ? 'w-8 bg-accent' : 'w-4 bg-raised'}`} />)}
          </div>
          <button type="button" onClick={close} className="min-h-11 px-2 text-sm font-semibold text-mute">Overslaan</button>
        </div>
        <div className="overflow-y-auto px-5 pb-4 pt-3 text-[15px] leading-relaxed">
          <h2 tabIndex={-1} className="mb-3 text-[28px] outline-none">{steps[step].title}</h2>
          {steps[step].body}
        </div>
        <div className="safe-b flex gap-2 border-t border-line px-5 pt-3">
          {step > 0 && <Button size="lg" onClick={() => setStep(step - 1)}>Vorige</Button>}
          <Button variant="primary" size="lg" className="flex-1" onClick={() => (last ? close() : setStep(step + 1))}>{last ? 'Aan de slag' : 'Volgende'}</Button>
        </div>
      </div>
    </div>
  );
}

function Point({ t, children, n }: { t: string; children: ReactNode; n?: number }) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-bold text-accent">{n ?? '✓'}</span>
      <span><b className="block">{t}</b><span className="text-mute">{children}</span></span>
    </li>
  );
}

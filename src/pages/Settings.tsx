import { useEffect, useRef, useState } from 'react';
import type { Equipment } from '../domain/types';
import { EQUIPMENT_LABEL, LEVEL_LABEL } from '../domain/types';
import { useApp, updateSettings, importData, wipeAll } from '../state/store';
import { checkBackup, type ImportCheck } from '../domain/backup';
import { exportBackup, copyBackup } from '../data/exportBackup';
import { fmtDate, today, ymd } from '../domain/util';
import { Button, Card, Field, Modal, NumberInput, SectionTitle, Segmented, confirmDialog, toast } from '../components/ui';
import { canInstall, install, isStandalone, onInstallChange } from '../pwa';
import { showWelcome } from '../components/Welcome';

export function SettingsPage() {
  const st = useApp((s) => s.data.settings);
  const data = useApp((s) => s.data);
  const persistent = useApp((s) => s.persistent);
  const sync = useApp((s) => s.sync);
  const lastSaved = useApp((s) => s.lastSavedAt);
  const saveError = useApp((s) => s.saveError);
  const [check, setCheck] = useState<ImportCheck | null>(null);
  const [installable, setInstallable] = useState(canInstall());
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => onInstallChange(() => setInstallable(canInstall())), []);

  const exportFile = () => exportBackup(data);
  const copy = () => copyBackup(data);
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) { toast('Bestand is te groot voor een FitProgress-back-up.', 'danger'); return; }
    setCheck(checkBackup(await f.text()));
    if (file.current) file.current.value = '';
  };
  const doImport = async (mode: 'replace' | 'merge') => {
    if (!check?.data) return;
    if (mode === 'replace' && !(await confirmDialog('Alle huidige gegevens (trainingen, schema’s en instellingen) worden overschreven door de back-up. Doorgaan?', 'Overschrijven', true))) return;
    await importData(check.data, mode);
    setCheck(null);
    toast(mode === 'replace' ? 'Back-up teruggezet' : 'Trainingen toegevoegd', 'accent');
  };

  const syncText: Record<typeof sync, string> = {
    off: 'Uit', connecting: 'Bezig met synchroniseren…', ok: 'Gesynchroniseerd', error: 'Synchronisatie mislukt; gegevens staan wel lokaal', unavailable: 'Niet beschikbaar in deze omgeving',
  };

  return (
    <div className="pt-4">
      <h1 className="text-3xl sm:text-4xl">Instellingen</h1>

      <SectionTitle>Training</SectionTitle>
      <Card className="space-y-5">
        <Field label="Trainingsniveau" hint="Bepaalt je doel-RIR (beginner 2–3, gemiddeld 1–2, gevorderd 0–2) en de toon van het advies.">
          <Segmented label="Trainingsniveau" value={st.level} onChange={(v) => updateSettings({ level: v })} options={Object.entries(LEVEL_LABEL).map(([value, label]) => ({ value: value as typeof st.level, label }))} />
        </Field>
        <Field label="Beschikbare trainingstijd" hint="Bij het starten wordt de training zo nodig ingekort; oefeningen met lage prioriteit vallen dan af.">
          <Segmented label="Trainingstijd" value={st.availableMinutes} onChange={(v) => updateSettings({ availableMinutes: v })} options={[45, 60, 75, 90, 105].map((m) => ({ value: m, label: `${m} min` }))} />
        </Field>
        <Field label="Trainingen per week (doel)">
          <Segmented label="Weekdoel" value={st.weeklyGoal} onChange={(v) => updateSettings({ weeklyGoal: v })} options={[1, 2, 3, 4].map((n) => ({ value: n, label: `${n}×` }))} />
        </Field>
        <Toggle label="Warming-upsets tonen" checked={st.warmups} onChange={(v) => updateSettings({ warmups: v })}
          hint="Uit: je begint direct met je werksets; warm zelf even op met een lege stang of licht gewicht. Aan: de app rekent per oefening opbouwsets voor je uit (vanaf je volgende training)." />
        <Toggle label="Bij het opstarten vragen: thuis of sportschool" checked={st.askLocation} onChange={(v) => updateSettings({ askLocation: v })}
          hint={`Nu ingesteld: ${st.location === 'home' ? 'thuis' : 'sportschool'}. Je kunt ook wisselen op het dashboard, bij Train en bij Schema.`} />
        <Toggle label="Training C in vaste rotatie (A → B → C)" checked={st.useC}
          onChange={(v) => updateSettings({ useC: v, weeklyGoal: v ? Math.max(3, st.weeklyGoal) : Math.min(2, st.weeklyGoal) })}
          hint="Voor 3 trainingen per week. Training C pas je aan onder Schema. Voor een losse extra training hoef je dit niet aan te zetten: kies dan bij Train voor ‘Extra training’." />
      </Card>

      <SectionTitle>Gewichtsverhogingen</SectionTitle>
      <Card className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Bovenlichaam (kg)" htmlFor="incU"><NumberInput id="incU" value={st.incUpper} min={0.5} max={20} step={0.25} onChange={(v) => updateSettings({ incUpper: v })} /></Field>
          <Field label="Onderlichaam (kg)" htmlFor="incL"><NumberInput id="incL" value={st.incLower} min={0.5} max={40} step={0.25} onChange={(v) => updateSettings({ incLower: v })} /></Field>
        </div>
        <div>
          <p className="text-sm font-semibold">Kleinste stap per apparaat (kg)</p>
          <p className="mb-2 text-[13px] text-mute">Adviezen worden hierop afgerond. Dumbbells gaan bij Basic-Fit meestal per 2 kg, machines per 2,5–5 kg. Per oefening kun je onder Schema een eigen verhoging instellen.</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {(Object.keys(EQUIPMENT_LABEL) as Equipment[]).map((k) => (
              <Field key={k} label={EQUIPMENT_LABEL[k]} htmlFor={`st-${k}`}><NumberInput id={`st-${k}`} value={st.steps[k]} min={0.25} max={20} step={0.25} onChange={(v) => updateSettings({ steps: { ...st.steps, [k]: v } })} /></Field>
            ))}
          </div>
        </div>
      </Card>

      <SectionTitle>Rusttimer</SectionTitle>
      <Card className="space-y-4">
        <p className="text-sm text-mute">Standaard voor nieuwe oefeningen. Per oefening stel je de rust in onder Schema of tijdens de training.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Samengesteld (sec)" htmlFor="rc"><NumberInput id="rc" value={st.restCompound} min={30} max={600} onChange={(v) => updateSettings({ restCompound: v })} /></Field>
          <Field label="Isolatie (sec)" htmlFor="ri"><NumberInput id="ri" value={st.restIsolation} min={30} max={600} onChange={(v) => updateSettings({ restIsolation: v })} /></Field>
        </div>
        <Toggle label="Geluid als de rust voorbij is" checked={st.sound} onChange={(v) => updateSettings({ sound: v })} />
        <Toggle label="Trillen als de rust voorbij is (indien ondersteund)" checked={st.vibrate} onChange={(v) => updateSettings({ vibrate: v })} />
      </Card>

      <SectionTitle>Opslag en back-up</SectionTitle>
      <Card className="space-y-4">
        <div className="rounded-xl bg-surface2 p-3 text-[15px]">
          <p><b>Op dit apparaat:</b> {persistent ? 'opgeslagen in IndexedDB; blijft bewaard na het sluiten van de browser.' : 'IndexedDB is hier niet beschikbaar; gegevens staan alleen in het geheugen.'}{lastSaved ? ` Laatst opgeslagen om ${new Date(lastSaved).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}.` : ''}</p>
          {saveError && <p className="mt-1 text-danger">{saveError}</p>}
          <p className="mt-2 text-warn">Let op: lokale opslag is geen volledige garantie tegen gegevensverlies. Browserdata wissen, een nieuwe telefoon of opslagbeperkingen kunnen gegevens verwijderen. Maak regelmatig een back-up.</p>
        </div>
        <Toggle label="Synchroniseren met mijn Claude-account (privé)" checked={st.syncAccount} onChange={(v) => updateSettings({ syncAccount: v })}
          hint={`Status: ${st.syncAccount ? syncText[sync] : 'uit'}. Werkt alleen als FitProgress in Claude wordt geopend; je gegevens zijn alleen voor jou zichtbaar.`} />
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={exportFile}>Back-up exporteren (JSON)</Button>
          <Button onClick={copy}>Kopiëren als tekst</Button>
          <Button onClick={() => file.current?.click()}>Back-up importeren</Button>
          <input ref={file} type="file" accept="application/json,.json" className="sr-only" aria-label="Back-upbestand kiezen" onChange={(e) => onFile(e.target.files?.[0])} />
        </div>
        <p className="text-[15px]">Laatste back-up: <b>{st.lastBackupAt ? backupAgo(st.lastBackupAt) : 'nog nooit'}</b></p>
        <Field label="Herinnering voor een back-up op het dashboard">
          <Segmented label="Back-upherinnering" value={st.backupEveryDays} onChange={(v) => updateSettings({ backupEveryDays: v, backupSnoozeUntil: 0 })}
            options={[{ value: 0, label: 'Uit' }, { value: 14, label: 'Elke 2 wk' }, { value: 28, label: 'Elke 4 wk' }, { value: 56, label: 'Elke 8 wk' }]} />
        </Field>
        <p className="text-[13px] text-mute">De back-up bevat je instellingen, schema’s, oefeningen, alle trainingen (gewichten, herhalingen, RIR, notities) en je persoonlijke records.</p>
      </Card>

      <SectionTitle>App</SectionTitle>
      <Card className="space-y-3">
        <Button onClick={showWelcome}>Uitleg opnieuw bekijken</Button>
        {isStandalone() ? <p className="text-accent">FitProgress draait als geïnstalleerde app.</p>
          : installable ? <Button variant="primary" onClick={install}>Installeer FitProgress op dit apparaat</Button>
          : <p className="text-[15px] text-mute">Installeren als app (PWA) kan zodra FitProgress op een eigen webadres staat. iPhone: Safari → Deel → “Zet op beginscherm”. Android: Chrome → menu → “App installeren”. Binnen Claude kun je de pagina als bladwijzer op je beginscherm zetten.</p>}
        <p className="text-sm text-mute">FitProgress versie 2.0 · {data.sessions.filter((s) => !s.deleted && s.status === 'done').length} trainingen opgeslagen{data.sessions.length ? ` · eerste op ${fmtDate([...data.sessions].filter((s) => !s.deleted).map((s) => s.date).sort()[0] ?? today())}` : ''}</p>
        <Button variant="danger" onClick={async () => { if (await confirmDialog('Alle trainingen, schema-aanpassingen en instellingen wissen? Dit kan niet ongedaan worden gemaakt. Maak eerst een back-up.', 'Alles wissen', true)) { await wipeAll(); toast('Alle gegevens gewist'); } }}>Alle gegevens wissen</Button>
      </Card>

      <Modal open={!!check} onClose={() => setCheck(null)} title="Back-up controleren"
        footer={check?.ok ? <><Button variant="ghost" onClick={() => setCheck(null)}>Annuleren</Button><Button onClick={() => doImport('merge')}>Alleen nieuwe trainingen toevoegen</Button><Button variant="primary" onClick={() => doImport('replace')}>Alles vervangen</Button></> : <Button onClick={() => setCheck(null)}>Sluiten</Button>}>
        {check && (
          <div className="space-y-3 text-[15px]">
            {check.ok ? <p className="text-accent">Het bestand is geldig.</p> : <p className="text-danger">Dit bestand kan niet worden geïmporteerd.</p>}
            {check.summary && <p>{check.summary.sessions} trainingen{check.summary.from ? ` van ${fmtDate(check.summary.from)} tot ${fmtDate(check.summary.to!)}` : ''}{check.summary.exercises ? `, ${check.summary.exercises} eigen oefeningen` : ''}.</p>}
            {check.errors.map((e, i) => <p key={i} className="text-danger">{e}</p>)}
            {check.warnings.slice(0, 6).map((w, i) => <p key={i} className="text-warn">{w}</p>)}
            {check.warnings.length > 6 && <p className="text-warn">… en {check.warnings.length - 6} andere meldingen.</p>}
            {check.ok && <p className="text-mute">“Alles vervangen” overschrijft je huidige gegevens (je krijgt eerst een bevestigingsvraag). “Alleen nieuwe trainingen toevoegen” laat je huidige schema en instellingen ongemoeid.</p>}
          </div>
        )}
      </Modal>
    </div>
  );
}

function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <div>
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
        <span className="text-[15px] font-semibold">{label}</span>
        <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
        <span aria-hidden className={`relative h-7 w-12 shrink-0 rounded-full transition peer-focus-visible:outline-3 peer-focus-visible:outline-accent ${checked ? 'bg-accent' : 'bg-raised'}`}>
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${checked ? 'left-6' : 'left-1'}`} />
        </span>
      </label>
      {hint && <p className="text-[13px] text-mute">{hint}</p>}
    </div>
  );
}

function backupAgo(at: number) {
  const d = Math.floor((Date.now() - at) / 864e5);
  return `${fmtDate(ymd(new Date(at)))} (${d === 0 ? 'vandaag' : d === 1 ? 'gisteren' : `${d} dagen geleden`})`;
}

import { useEffect, useMemo, useState } from 'react';
import type { AppData, Muscle, PlanId, PlanItem, Recovery, Session, SessionExercise, SetLog } from '../domain/types';
import { MUSCLES, MUSCLE_LABEL } from '../domain/types';
import { useApp, activeSession, startSession, startCustomSession, saveTemplate, deleteTemplate, updateActive, finishActive, discardActive, getState } from '../state/store';
import { activePlanIds, defaultItem, estimateMinutes, itemsToSkip, nextPlanId, readinessWarnings, buildSessionExercise, sessionTitle } from '../domain/planning';
import { stepFor, TARGET_RIR, warmups } from '../domain/progression';
import { exerciseHistory, liveRecord, recordEvents, sessionVolume, sessionWorkSets, workSets, prKindLabel } from '../domain/analytics';
import { deepClone, fmtDate, fmtKg, fmtNum, mmss, uid, fmtDuration } from '../domain/util';
import { Badge, Button, Card, Modal, Segmented, Stepper, confirmDialog, toast, inputCls } from '../components/ui';
import { primeAudio, startRest, stopRest } from '../components/RestTimer';
import { WarningList } from '../components/Warnings';
import { LocationSwitch } from '../components/Location';
import { availableAt, planItems } from '../domain/library';
import type { Location } from '../domain/types';

export function TrainPage({ go }: { go: (h: string) => void }) {
  const active = useApp(activeSession);
  const [finishedId, setFinishedId] = useState<string | null>(null);
  if (active) return <Workout session={active} onFinished={(id) => setFinishedId(id)} />;
  if (finishedId) return <Summary id={finishedId} onClose={() => { setFinishedId(null); go('dashboard'); }} />;
  return <StartScreen />;
}

/* ====================== Start ====================== */
const SCALE = [1, 2, 3, 4, 5];
type Choice = PlanId | 'X';
function StartScreen() {
  const data = useApp((s) => s.data);
  const rec = nextPlanId(data.sessions, data.settings);
  const ids = activePlanIds(data.settings);
  const [choice, setChoice] = useState<Choice>(rec);
  const [minutes, setMinutes] = useState(data.settings.availableMinutes);
  const [recovery, setRecovery] = useState<Recovery>({ sleep: null, energy: null, fatigue: null });
  const [shorten, setShorten] = useState(true);
  const [free, setFree] = useState<{ name: string; items: PlanItem[]; templateId?: string }>({ name: '', items: [] });
  const isFree = choice === 'X';
  const loc = data.settings.location;
  const items = isFree ? free.items : planItems(data.plans[choice], loc);
  const wu = data.settings.warmups;
  const est = estimateMinutes(items, wu);
  const over = !isFree && est > minutes + 3;
  const skip = over && shorten ? itemsToSkip(items, minutes, wu) : [];
  const estAfter = estimateMinutes(items.filter((i) => !skip.includes(i.id)), wu);
  const hasRec = recovery.sleep != null || recovery.energy != null || recovery.fatigue != null;
  const warnings = readinessWarnings(data.sessions, hasRec ? recovery : null);
  const start = () => {
    primeAudio();
    if (isFree) startCustomSession(free.name || 'Vrije training', free.items, hasRec ? recovery : null);
    else startSession(choice, hasRec ? recovery : null, skip);
    scrollTo(0, 0);
  };

  return (
    <div className="space-y-5 pt-4">
      <div>
        <h1 className="text-3xl sm:text-4xl">Training starten</h1>
        <p className="mt-1 text-mute">Aanbevolen: Training {rec}. Je vorige gewichten worden alvast ingevuld.</p>
        <div className="mt-3"><LocationSwitch /></div>
        {loc === 'home' && <p className="mt-2 text-sm text-mute">Thuisversie: alleen oefeningen met je rek, barbell, bank en dumbbells.</p>}
      </div>
      <div className={`grid gap-3 ${ids.length === 3 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'}`}>
        {ids.map((id) => {
          const p = data.plans[id];
          const pi = planItems(p, loc);
          return (
            <button key={id} type="button" onClick={() => setChoice(id)} aria-pressed={choice === id}
              className={`rounded-2xl border-2 p-4 text-left transition ${choice === id ? 'border-accent bg-accent-soft/40' : 'border-line bg-surface hover:border-mute'}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-2xl font-semibold">Training {id}</span>
                {id === rec && <Badge tone="accent">Aanbevolen</Badge>}
              </div>
              <div className="font-semibold">{p.name}</div>
              <p className="mt-1 text-sm text-mute">{pi.length} oefeningen · ±{Math.round(estimateMinutes(pi, wu))} min</p>
            </button>
          );
        })}
        <button type="button" onClick={() => setChoice('X')} aria-pressed={isFree}
          className={`rounded-2xl border-2 border-dashed p-4 text-left transition ${isFree ? 'border-accent bg-accent-soft/40' : 'border-line bg-surface hover:border-mute'}`}>
          <span className="font-display text-2xl font-semibold">Extra training</span>
          <div className="font-semibold">Vrij samenstellen</div>
          <p className="mt-1 text-sm text-mute">Kies zelf je oefeningen. Telt mee in je voortgang, de A/B-volgorde blijft gelijk.</p>
        </button>
      </div>

      {isFree ? <FreeBuilder data={data} loc={loc} value={free} onChange={setFree} /> : (
        <Card>
          <h2 className="text-lg">Beschikbare tijd vandaag</h2>
          <div className="mt-3"><Segmented label="Beschikbare tijd" value={minutes} onChange={setMinutes} options={[45, 60, 75, 90].map((m) => ({ value: m, label: `${m} min` }))} /></div>
          <p className="mt-3 text-sm text-mute">Geschatte duur: <b className="text-ink">±{Math.round(est)} min</b> inclusief {wu ? 'warming-upsets en ' : ''}rust.</p>
          {over && (
            <div className="mt-3 rounded-xl bg-surface2 p-3">
              <label className="flex items-start gap-3 text-[15px]">
                <input type="checkbox" checked={shorten} onChange={(e) => setShorten(e.target.checked)} className="mt-1 h-5 w-5 accent-[var(--color-accent)]" />
                <span>Inkorten tot ±{Math.round(estAfter)} min. {skip.length > 0 && <>Laat vandaag weg: <b>{skip.map((id) => data.exercises[items.find((i) => i.id === id)!.exerciseId]?.name).join(', ')}</b>.</>}</span>
              </label>
            </div>
          )}
        </Card>
      )}

      <Card>
        <div className="flex items-baseline justify-between gap-2"><h2 className="text-lg">Herstelcheck</h2><span className="text-sm text-mute">optioneel</span></div>
        <p className="mt-1 text-sm text-mute">Wordt voorzichtig meegenomen in je advies; je gewichtsadvies wordt er nooit zwaarder door.</p>
        {([['sleep', 'Slaapkwaliteit', 'slecht', 'uitstekend'], ['energy', 'Energieniveau', 'laag', 'hoog'], ['fatigue', 'Vermoeidheid', 'fris', 'erg moe']] as const).map(([k, l, lo, hi]) => (
          <div key={k} className="mt-4">
            <div className="mb-2 flex justify-between text-sm"><span className="font-semibold">{l}</span><span className="text-mute">1 = {lo} · 5 = {hi}</span></div>
            <div className="flex gap-2" role="radiogroup" aria-label={l}>
              {SCALE.map((n) => (
                <button key={n} type="button" role="radio" aria-checked={recovery[k] === n}
                  onClick={() => setRecovery({ ...recovery, [k]: recovery[k] === n ? null : n })}
                  className={`h-11 flex-1 rounded-xl border font-semibold ${recovery[k] === n ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface2'}`}>{n}</button>
              ))}
            </div>
          </div>
        ))}
      </Card>

      <WarningList warnings={warnings} />

      <Button variant="primary" size="xl" className="w-full" disabled={isFree && !free.items.length} onClick={start}>
        {isFree ? (free.items.length ? `Start extra training (${free.items.length} oefeningen)` : 'Kies eerst oefeningen') : `Start Training ${choice}`}
      </Button>
    </div>
  );
}

/** Samenstellen van een vrije extra training, met sjablonen om te hergebruiken. */
function FreeBuilder({ data, loc, value, onChange }: { data: AppData; loc: Location; value: { name: string; items: PlanItem[]; templateId?: string }; onChange: (v: { name: string; items: PlanItem[]; templateId?: string }) => void }) {
  const [muscle, setMuscle] = useState<Muscle | ''>('');
  const [pick, setPick] = useState('');
  const list = Object.values(data.exercises).filter((e) => !e.hidden && availableAt(e, loc) && (!muscle || e.primary === muscle || e.secondary.includes(muscle))).sort((a, b) => a.name.localeCompare(b.name));
  const set = (items: PlanItem[]) => onChange({ ...value, items });
  const patch = (i: number, p: Partial<PlanItem>) => set(value.items.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const add = (id: string) => { const ex = data.exercises[id]; if (ex) set([...value.items, defaultItem(ex, data.settings)]); setPick(''); };
  const templates = data.templates.list;
  const est = estimateMinutes(value.items, data.settings.warmups);
  const saveAsTemplate = () => {
    const t = saveTemplate(value.name || 'Vrije training', value.items, value.templateId);
    onChange({ ...value, name: t.name, templateId: t.id });
    toast(value.templateId ? 'Sjabloon bijgewerkt' : 'Opgeslagen als sjabloon', 'accent');
  };
  return (
    <Card className="space-y-4">
      {templates.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-semibold">Jouw sjablonen</p>
          <div className="flex flex-wrap gap-2">
            {templates.map((t) => (
              <span key={t.id} className={`flex items-center overflow-hidden rounded-xl border ${value.templateId === t.id ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface2'}`}>
                <button type="button" className="min-h-11 px-3 text-[15px] font-semibold" onClick={() => onChange({ name: t.name, items: deepClone(t.items).map((x) => ({ ...x, id: uid() })), templateId: t.id })}>{t.name}</button>
                <button type="button" aria-label={`Sjabloon ${t.name} verwijderen`} className="min-h-11 border-l border-line px-3 text-mute hover:text-danger"
                  onClick={async () => { if (await confirmDialog(`Sjabloon "${t.name}" verwijderen?`, 'Verwijderen', true)) { deleteTemplate(t.id); if (value.templateId === t.id) onChange({ ...value, templateId: undefined }); } }}>×</button>
              </span>
            ))}
          </div>
        </div>
      )}
      <label className="block">
        <span className="mb-1 block text-sm font-semibold">Naam (optioneel)</span>
        <input className={inputCls} value={value.name} maxLength={60} placeholder="Bijv. Armen & schouders" onChange={(e) => onChange({ ...value, name: e.target.value })} />
      </label>
      <div>
        <p className="mb-2 text-sm font-semibold">Oefening toevoegen</p>
        <div className="grid gap-2 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
          <select aria-label="Filter op spiergroep" className={inputCls} value={muscle} onChange={(e) => setMuscle(e.target.value as Muscle | '')}>
            <option value="">Alle spiergroepen</option>
            {MUSCLES.map((m) => <option key={m} value={m}>{MUSCLE_LABEL[m]}</option>)}
          </select>
          <select aria-label="Oefening kiezen" className={inputCls} value={pick} onChange={(e) => add(e.target.value)}>
            <option value="">Kies een oefening om toe te voegen…</option>
            {list.map((e) => <option key={e.id} value={e.id}>{e.name} · {MUSCLE_LABEL[e.primary]}</option>)}
          </select>
        </div>
      </div>
      {value.items.length === 0 ? <p className="text-sm text-mute">Nog geen oefeningen gekozen. Tip: een korte extra training van 3–5 oefeningen voor spiergroepen die je extra aandacht wilt geven, bijvoorbeeld armen, schouders of kuiten.</p> : (
        <ol className="space-y-2">
          {value.items.map((it, i) => (
            <li key={it.id} className="rounded-xl bg-surface2 p-3">
              <div className="flex items-start justify-between gap-2">
                <b className="min-w-0">{i + 1}. {data.exercises[it.exerciseId]?.name}</b>
                <div className="flex shrink-0 gap-1">
                  <button type="button" aria-label="Omhoog" disabled={i === 0} className="h-10 w-10 rounded-lg bg-bg disabled:opacity-30" onClick={() => { const a = [...value.items]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; set(a); }}>↑</button>
                  <button type="button" aria-label="Omlaag" disabled={i === value.items.length - 1} className="h-10 w-10 rounded-lg bg-bg disabled:opacity-30" onClick={() => { const a = [...value.items]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; set(a); }}>↓</button>
                  <button type="button" aria-label="Verwijderen" className="h-10 w-10 rounded-lg bg-bg text-danger" onClick={() => set(value.items.filter((_, j) => j !== i))}>×</button>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                <Mini label="Sets" value={it.sets} min={1} max={8} onChange={(v) => patch(i, { sets: v })} />
                <Mini label="Min. herh." value={it.repMin} min={1} max={it.repMax} onChange={(v) => patch(i, { repMin: v })} />
                <Mini label="Max. herh." value={it.repMax} min={it.repMin} max={30} onChange={(v) => patch(i, { repMax: v })} />
                <Mini label="Rust" value={it.restSec} min={30} max={300} step={15} fmt={mmss} onChange={(v) => patch(i, { restSec: v })} />
              </div>
            </li>
          ))}
        </ol>
      )}
      {value.items.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-mute">±{Math.round(est)} min · {value.items.reduce((a, i) => a + i.sets, 0)} werksets</span>
          <Button size="sm" onClick={saveAsTemplate}>{value.templateId ? 'Sjabloon bijwerken' : 'Opslaan als sjabloon'}</Button>
        </div>
      )}
    </Card>
  );
}

function Mini({ label, value, min, max, step = 1, fmt = String, onChange }: { label: string; value: number; min: number; max: number; step?: number; fmt?: (n: number) => string; onChange: (v: number) => void }) {
  return (
    <span className="flex items-center gap-1" role="group" aria-label={label}>
      <span className="mr-1 text-mute">{label}</span>
      <button type="button" aria-label={`${label} lager`} className="h-10 w-10 rounded-lg bg-bg font-semibold" onClick={() => onChange(Math.max(min, value - step))}>−</button>
      <span className="num w-10 text-center font-semibold">{fmt(value)}</span>
      <button type="button" aria-label={`${label} hoger`} className="h-10 w-10 rounded-lg bg-bg font-semibold" onClick={() => onChange(Math.min(max, value + step))}>+</button>
    </span>
  );
}

/* ====================== Actieve training ====================== */
function useNow(ms = 1000) {
  const [n, setN] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setN(Date.now()), ms); return () => clearInterval(i); }, [ms]);
  return n;
}

function Workout({ session, onFinished }: { session: Session; onFinished: (id: string) => void }) {
  const data = useApp((s) => s.data);
  const now = useNow();
  const [finishing, setFinishing] = useState(false);
  const [adding, setAdding] = useState(false);
  const idx = Math.min(session.current, session.exercises.length - 1);
  const ex = session.exercises[idx];
  const total = session.exercises.reduce((a, e) => a + (e.skipped ? 0 : e.sets.filter((s) => s.kind === 'work').length), 0);
  const done = session.exercises.reduce((a, e) => a + e.sets.filter((s) => s.kind === 'work' && s.done).length, 0);
  const goTo = (i: number) => { updateActive((s) => { s.current = i; }); scrollTo({ top: 0, behavior: 'smooth' }); };

  return (
    <div className="pt-3">
      <div className="sticky top-0 z-30 -mx-4 border-b border-line bg-bg/95 px-4 pb-3 pt-2 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate font-display text-xl font-semibold">{sessionTitle(session)}</div>
            <div className="num text-sm text-mute">{mmss((now - session.startedAt) / 1000)} bezig · {done}/{total} werksets</div>
          </div>
          <Button variant="secondary" onClick={() => setFinishing(true)}>Beëindigen</Button>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface2"><div className="h-full bg-accent transition-all" style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
        <nav aria-label="Oefeningen" className="scroll-x mt-3 flex gap-2">
          {session.exercises.map((e, i) => {
            const ws = e.sets.filter((s) => s.kind === 'work');
            const complete = ws.length > 0 && ws.every((s) => s.done);
            return (
              <button key={e.id} type="button" onClick={() => goTo(i)} aria-current={i === idx ? 'step' : undefined}
                className={`flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold ${i === idx ? 'border-accent bg-accent-soft text-accent' : complete ? 'border-transparent bg-surface2 text-accent' : e.skipped ? 'border-transparent bg-surface2 text-mute line-through' : 'border-line bg-surface text-ink'}`}>
                {complete ? '✓' : i + 1} <span className="max-w-[9rem] truncate">{data.exercises[e.exerciseId]?.name}</span>
              </button>
            );
          })}
          <button type="button" onClick={() => setAdding(true)} className="flex h-10 shrink-0 items-center rounded-full border border-dashed border-line px-3 text-sm font-semibold text-mute">+ Oefening</button>
        </nav>
      </div>

      {ex && <ExerciseLogger key={ex.id} data={data} session={session} index={idx} onNext={() => idx < session.exercises.length - 1 ? goTo(idx + 1) : setFinishing(true)} />}

      <div className="mt-4 flex gap-2">
        <Button className="flex-1" disabled={idx === 0} onClick={() => goTo(idx - 1)}>← Vorige</Button>
        <Button className="flex-1" disabled={idx >= session.exercises.length - 1} onClick={() => goTo(idx + 1)}>Volgende →</Button>
      </div>

      <AddExercise open={adding} onClose={() => setAdding(false)} data={data} loc={session.location ?? 'gym'} />
      <FinishModal open={finishing} onClose={() => setFinishing(false)} session={session} onFinished={onFinished} />
    </div>
  );
}

function ExerciseLogger({ data, session, index, onNext }: { data: AppData; session: Session; index: number; onNext: () => void }) {
  const se = session.exercises[index];
  const ex = data.exercises[se.exerciseId];
  const settings = data.settings;
  const [editing, setEditing] = useState<string | null>(null);
  const [why, setWhy] = useState(false);
  const [showNote, setShowNote] = useState(!!se.note);
  const [showCue, setShowCue] = useState(false);
  const history = useMemo(() => exerciseHistory(data.sessions, se.exerciseId), [data.sessions, se.exerciseId]);
  if (!ex) return <Card>Onbekende oefening.</Card>;
  const step = stepFor(ex, settings);
  const sg = se.suggestion;
  const warm = se.sets.filter((s) => s.kind === 'warmup');
  const work = se.sets.filter((s) => s.kind === 'work');
  const nextWork = work.find((s) => !s.done);
  const activeId = editing ?? nextWork?.id ?? null;
  const allDone = work.length > 0 && work.every((s) => s.done);
  const lastDate = history.length ? history[history.length - 1].date : null;
  const pendingWeights = work.filter((s) => !s.done).map((s) => s.weight);
  const suggestionApplied = sg?.weight != null && pendingWeights.length > 0 && pendingWeights.every((w) => w === sg.weight);
  const isLastExercise = index === session.exercises.length - 1;

  const mutate = (fn: (e: SessionExercise) => void, immediate = false) =>
    updateActive((s) => { fn(s.exercises[index]); }, immediate);

  const patchSet = (id: string, patch: Partial<SetLog>) => mutate((e) => {
    const s = e.sets.find((x) => x.id === id);
    if (s) Object.assign(s, patch);
  });

  const complete = (set: SetLog) => {
    primeAudio();
    if (set.reps == null || set.reps < 1) { toast('Vul het aantal herhalingen in.', 'danger'); return; }
    if (set.weight == null && ex.equipment !== 'bodyweight') { toast('Vul het gewicht in (0 mag ook).', 'danger'); return; }
    const weight = set.weight ?? 0;
    const today = work.filter((s) => s.done && s.id !== set.id && s.weight != null && s.reps != null).map((s) => ({ weight: s.weight!, reps: s.reps! }));
    const pr = set.kind === 'work' ? liveRecord(history, today, { weight, reps: set.reps }, !!ex.assisted) : null;
    mutate((e) => {
      const s = e.sets.find((x) => x.id === set.id)!;
      s.done = true; s.doneAt = Date.now(); s.weight = weight;
      if (s.kind === 'work') {
        // Gewicht doorzetten naar de volgende, nog niet gedane werksets.
        for (const n of e.sets) if (n.kind === 'work' && !n.done && n.id !== s.id) n.weight = weight;
      }
    }, true);
    setEditing(null);
    if (pr) toast(pr, 'accent');
    if (set.kind === 'work') {
      const remaining = work.filter((s) => !s.done && s.id !== set.id).length;
      if (remaining > 0) startRest(se.restSec, `Rust · ${ex.name} · nog ${remaining} ${remaining === 1 ? 'set' : 'sets'}`);
      else if (!isLastExercise) startRest(Math.max(60, Math.round(se.restSec * 0.75)), 'Rust · volgende oefening');
      else stopRest();
    }
  };

  const swap = async (newId: string) => {
    if (se.sets.some((s) => s.done)) { toast('Je hebt al sets gelogd voor deze oefening. Voeg een oefening toe in plaats van te wisselen.'); return; }
    const nex = data.exercises[newId];
    if (!nex) return;
    const built = buildSessionExercise(nex, { id: se.planItemId || uid(), sets: se.plannedSets, repMin: se.repMin, repMax: se.repMax, restSec: se.restSec, warmupSets: warm.length }, getState().data.sessions, settings, session.recovery);
    updateActive((s) => { s.exercises[index] = { ...built, note: se.note }; }, true);
    toast(`Gewisseld naar ${nex.name}. Prestaties worden apart bijgehouden.`);
  };

  const alts = ex.alternatives.map((id) => data.exercises[id]).filter((a) => a && !a.hidden && availableAt(a, session.location ?? 'gym'));

  return (
    <div className="mt-4 space-y-3">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm text-mute">Oefening {index + 1} van {session.exercises.length}</p>
            <h1 className="mt-0.5 text-[28px] sm:text-4xl">{ex.name}</h1>
          </div>
          <Badge tone="blue">{MUSCLE_LABEL[ex.primary]}</Badge>
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-surface2 p-2"><dt className="text-xs text-mute">Gepland</dt><dd className="num font-display text-xl font-semibold">{se.plannedSets} sets</dd></div>
          <div className="rounded-xl bg-surface2 p-2"><dt className="text-xs text-mute">Herhalingen</dt><dd className="num font-display text-xl font-semibold">{se.repMin}–{se.repMax}</dd></div>
          <div className="rounded-xl bg-surface2 p-2"><dt className="text-xs text-mute">Rust</dt><dd className="num font-display text-xl font-semibold">{mmss(se.restSec)}</dd></div>
        </dl>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          {alts.length > 0 && (
            <label className="flex items-center gap-2">
              <span className="text-mute">Apparaat bezet?</span>
              <select value="" onChange={(e) => e.target.value && swap(e.target.value)} className="min-h-10 rounded-xl border border-line bg-surface2 px-2 font-semibold">
                <option value="">Kies alternatief…</option>
                {alts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
          )}
          <button type="button" className="min-h-10 font-semibold text-blue" onClick={() => setShowCue(!showCue)} aria-expanded={showCue}>Uitvoering</button>
          <span className="text-mute">Doel-RIR {TARGET_RIR[settings.level]}</span>
        </div>
        {showCue && <p className="mt-2 text-[15px] text-mute">{ex.cue}</p>}
      </Card>

      <Card>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="text-sm text-mute">Vorige training{lastDate ? ` · ${fmtDate(lastDate)}` : ''}</p>
            <p className="num font-display text-2xl font-semibold">{sg?.previous || '—'}</p>
          </div>
          <div>
            <p className="text-sm text-mute">Advies voor vandaag</p>
            <p className="num font-display text-2xl font-semibold text-accent">{sg?.weight != null ? `${fmtKg(sg.weight)} × ${sg.reps}` : 'Kies startgewicht'}</p>
          </div>
        </div>
        {sg && (
          <div className="mt-3 rounded-xl bg-surface2 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">{sg.title}</p>
              <button type="button" className="min-h-10 text-sm font-semibold text-blue" onClick={() => setWhy(!why)} aria-expanded={why}>{why ? 'Verberg uitleg' : 'Waarom?'}</button>
            </div>
            {why && <p className="mt-1 text-[15px] text-mute">{sg.why}</p>}
            {sg.weight != null && sg.weight !== sg.previousWeight && !allDone && (
              suggestionApplied
                ? <p className="mt-2 text-sm text-accent">✓ Advies overgenomen: {fmtKg(sg.weight)}</p>
                : <Button variant="primary" className="mt-3 w-full" onClick={() => mutate((e) => {
                    e.acceptedSuggestion = true;
                    for (const s of e.sets) if (s.kind === 'work' && !s.done) s.weight = sg.weight;
                    const wu = warmups(sg.weight, e.sets.filter((s) => s.kind === 'warmup').length, ex, settings);
                    e.sets.filter((s) => s.kind === 'warmup').forEach((s, i) => { if (!s.done && wu[i]) s.weight = wu[i].weight; });
                  }, true)}>
                    Gebruik {fmtKg(sg.weight)} vandaag
                  </Button>
            )}
          </div>
        )}
      </Card>

      {warm.length > 0 && (
        <Card>
          <h2 className="mb-2 text-lg">Warming-upsets (kg) <span className="text-sm font-normal text-mute">tellen niet mee voor je voortgang</span></h2>
          <ul className="space-y-2">
            {warm.map((s, i) => (
              <li key={s.id} className="flex items-center gap-2">
                <span className="w-8 text-sm font-semibold text-mute">W{i + 1}</span>
                <div className="flex-1"><Stepper label={`Gewicht warming-up ${i + 1}`} value={s.weight} step={step} onChange={(v) => patchSet(s.id, { weight: v })} /></div>
                <span className="num w-12 text-center text-mute">× {s.reps}</span>
                <button type="button" aria-pressed={s.done} aria-label={`Warming-up ${i + 1} ${s.done ? 'ongedaan maken' : 'afvinken'}`}
                  onClick={() => (s.done ? patchSet(s.id, { done: false }) : mutate((e) => { const x = e.sets.find((y) => y.id === s.id)!; x.done = true; x.doneAt = Date.now(); x.weight = x.weight ?? 0; }, true))}
                  className={`h-12 w-12 shrink-0 rounded-xl border text-xl ${s.done ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-surface2'}`}>✓</button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <h2 className="mb-2 text-lg">Werksets</h2>
        <ol className="space-y-2">
          {work.map((s, i) => s.id === activeId
            ? <ActiveSet key={s.id} n={i + 1} set={s} step={step} assisted={!!ex.assisted}
                onChange={(p) => patchSet(s.id, p)} onDone={() => complete(s)}
                onUndo={s.done ? () => { patchSet(s.id, { done: false }); setEditing(null); } : undefined}
                onCancel={editing ? () => setEditing(null) : undefined} />
            : (
              <li key={s.id}>
                <button type="button" onClick={() => setEditing(s.id)}
                  className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left ${s.done ? 'bg-accent-soft/60' : 'bg-surface2 text-mute'}`}>
                  <span className="w-12 text-sm font-semibold">Set {i + 1}</span>
                  <span className="num flex-1 font-semibold">{s.weight != null ? fmtKg(s.weight) : '– kg'} × {s.reps ?? '–'}{s.rir != null && <span className="ml-2 text-sm font-normal text-mute">RIR {s.rir}</span>}</span>
                  <span className={s.done ? 'text-accent' : ''}>{s.done ? '✓ Bewerken' : 'Gepland'}</span>
                </button>
              </li>
            ))}
        </ol>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => mutate((e) => { const last = [...e.sets].reverse().find((x) => x.kind === 'work'); e.sets.push({ id: uid(), kind: 'work', weight: last?.weight ?? null, reps: last?.reps ?? e.repMin, rir: null, done: false }); }, true)}>+ Set</Button>
          {work.some((s) => !s.done) && <Button size="sm" onClick={() => mutate((e) => { const i = e.sets.map((x) => x.kind === 'work' && !x.done).lastIndexOf(true); if (i >= 0) e.sets.splice(i, 1); }, true)}>− Set</Button>}
          {settings.warmups && <Button size="sm" onClick={() => mutate((e) => { e.sets.unshift({ id: uid(), kind: 'warmup', weight: null, reps: 8, rir: null, done: false }); }, true)}>+ Warming-up</Button>}
          <Button size="sm" variant="ghost" onClick={() => setShowNote(!showNote)}>{showNote ? 'Verberg notitie' : 'Notitie'}</Button>
          {!allDone && !se.skipped && <Button size="sm" variant="ghost" onClick={() => { mutate((e) => { e.skipped = true; }, true); onNext(); }}>Overslaan</Button>}
          {se.skipped && <Button size="sm" variant="ghost" onClick={() => mutate((e) => { e.skipped = false; }, true)}>Toch doen</Button>}
        </div>
        <div className="mt-3 flex items-center gap-3 text-sm">
          <span className="text-mute">Rusttijd deze oefening</span>
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Rusttijd 15 seconden korter" className="h-10 w-10 rounded-lg bg-surface2 font-semibold" onClick={() => mutate((e) => { e.restSec = Math.max(15, e.restSec - 15); })}>−</button>
            <span className="num w-14 text-center font-semibold">{mmss(se.restSec)}</span>
            <button type="button" aria-label="Rusttijd 15 seconden langer" className="h-10 w-10 rounded-lg bg-surface2 font-semibold" onClick={() => mutate((e) => { e.restSec = Math.min(600, e.restSec + 15); })}>+</button>
          </div>
        </div>
        {showNote && (
          <label className="mt-3 block">
            <span className="mb-1 block text-sm font-semibold">Notitie bij {ex.name}</span>
            <textarea className={`${inputCls} min-h-20 py-2`} value={se.note} placeholder="Bijv. stoelhoogte 4, schouder voelde goed"
              onChange={(e) => mutate((x) => { x.note = e.target.value; })} />
          </label>
        )}
      </Card>

      {allDone && (
        <Button variant="primary" size="xl" className="w-full" onClick={onNext}>
          {isLastExercise ? 'Training afronden' : 'Volgende oefening →'}
        </Button>
      )}
    </div>
  );
}

function ActiveSet({ n, set, step, assisted, onChange, onDone, onUndo, onCancel }: {
  n: number; set: SetLog; step: number; assisted: boolean; onChange: (p: Partial<SetLog>) => void; onDone: () => void; onUndo?: () => void; onCancel?: () => void;
}) {
  return (
    <li className="rounded-2xl border-2 border-accent bg-bg p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="font-display text-lg font-semibold">Set {n}{set.done && <span className="ml-2 text-sm font-normal text-accent">voltooid</span>}</span>
        {onCancel && <button type="button" onClick={onCancel} className="min-h-10 px-2 text-sm text-mute">Sluiten</button>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><p className="mb-1 text-sm text-mute">{assisted ? 'Hulpgewicht (kg)' : 'Gewicht (kg)'}</p><Stepper big label={`Gewicht set ${n}`} value={set.weight} step={step} unit="kg" onChange={(v) => onChange({ weight: v })} /></div>
        <div><p className="mb-1 text-sm text-mute">Herhalingen</p><Stepper big label={`Herhalingen set ${n}`} value={set.reps} step={1} min={0} max={100} onChange={(v) => onChange({ reps: v == null ? null : Math.round(v) })} /></div>
      </div>
      <div className="mt-3">
        <p className="mb-1 text-sm text-mute">RIR: hoeveel herhalingen had je nog gekund? <span className="text-xs">(optioneel)</span></p>
        <div className="flex gap-1.5" role="radiogroup" aria-label={`RIR set ${n}`}>
          {[0, 1, 2, 3, 4].map((v) => (
            <button key={v} type="button" role="radio" aria-checked={set.rir === v} onClick={() => onChange({ rir: set.rir === v ? null : v })}
              className={`h-11 flex-1 rounded-xl border font-semibold ${set.rir === v ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface2'}`}>{v === 4 ? '4+' : v}</button>
          ))}
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        {onUndo && <Button size="lg" onClick={onUndo}>Ongedaan</Button>}
        <Button variant="primary" size="xl" className="flex-1" onClick={onDone}>{set.done ? '✓ Bijwerken' : '✓ Set voltooid'}</Button>
      </div>
    </li>
  );
}

function AddExercise({ open, onClose, data, loc }: { open: boolean; onClose: () => void; data: AppData; loc: Location }) {
  const [id, setId] = useState('');
  const list = Object.values(data.exercises).filter((e) => !e.hidden && availableAt(e, loc)).sort((a, b) => a.name.localeCompare(b.name));
  const add = () => {
    const ex = data.exercises[id];
    if (!ex) return;
    const iso = ex.kind === 'isolation';
    const built = buildSessionExercise(ex, { id: uid(), sets: iso ? 2 : 3, repMin: iso ? 10 : 8, repMax: iso ? 15 : 12, restSec: iso ? data.settings.restIsolation : data.settings.restCompound, warmupSets: 0 }, data.sessions, data.settings, null);
    updateActive((s) => { s.exercises.push(built); s.current = s.exercises.length - 1; }, true);
    onClose(); setId('');
  };
  return (
    <Modal open={open} onClose={onClose} title="Oefening toevoegen" footer={<><Button variant="ghost" onClick={onClose}>Annuleren</Button><Button variant="primary" disabled={!id} onClick={add}>Toevoegen</Button></>}>
      <p className="mb-3 text-sm text-mute">Alleen voor deze training. Pas je vaste schema aan onder Schema.</p>
      <select className={inputCls} value={id} onChange={(e) => setId(e.target.value)} aria-label="Oefening">
        <option value="">Kies een oefening…</option>
        {list.map((e) => <option key={e.id} value={e.id}>{e.name} · {MUSCLE_LABEL[e.primary]}</option>)}
      </select>
    </Modal>
  );
}

function FinishModal({ open, onClose, session, onFinished }: { open: boolean; onClose: () => void; session: Session; onFinished: (id: string) => void }) {
  const [note, setNote] = useState(session.note);
  const open_ = session.exercises.reduce((a, e) => a + (e.skipped ? 0 : e.sets.filter((s) => s.kind === 'work' && !s.done).length), 0);
  const doneSets = session.exercises.reduce((a, e) => a + workSets(e).length, 0);
  const save = () => {
    stopRest();
    const s = finishActive(note);
    if (s) { onFinished(s.id); scrollTo(0, 0); }
  };
  const discard = async () => {
    if (await confirmDialog('Training verwijderen? Alle sets van deze training gaan verloren.', 'Verwijderen', true)) { stopRest(); discardActive(); onClose(); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Training beëindigen"
      footer={<><Button variant="danger" onClick={discard}>Verwijderen</Button><Button variant="ghost" onClick={onClose}>Doorgaan</Button><Button variant="primary" disabled={!doneSets} onClick={save}>Opslaan</Button></>}>
      <p className="text-[15px]">{doneSets} werksets voltooid in {fmtDuration((Date.now() - session.startedAt) / 60000)}.{open_ > 0 && <> Er staan nog <b>{open_}</b> sets open; die worden niet opgeslagen.</>}</p>
      {!doneSets && <p className="mt-2 text-sm text-warn">Vink minimaal één werkset af om de training op te slaan.</p>}
      <label className="mt-4 block">
        <span className="mb-1 block text-sm font-semibold">Notitie bij deze training</span>
        <textarea className={`${inputCls} min-h-24 py-2`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Hoe ging het? Energie, pijntjes, drukte in de gym…" />
      </label>
    </Modal>
  );
}

/* ====================== Samenvatting ====================== */
function Summary({ id, onClose }: { id: string; onClose: () => void }) {
  const data = useApp((s) => s.data);
  const s = data.sessions.find((x) => x.id === id);
  const prs = useMemo(() => recordEvents(data.sessions, data.exercises).filter((r) => r.sessionId === id), [data, id]);
  if (!s) return null;
  const min = s.endedAt ? (s.endedAt - s.startedAt) / 60000 : 0;
  return (
    <div className="space-y-5 pt-4">
      <div>
        <p className="text-accent">Opgeslagen</p>
        <h1 className="text-3xl sm:text-4xl">Goed gedaan!</h1>
        <p className="mt-1 text-mute">{sessionTitle(s)} · {fmtDate(s.date)}</p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {[['Duur', fmtDuration(min)], ['Werksets', String(sessionWorkSets(s))], ['Volume', `${fmtNum(Math.round(sessionVolume(s)))} kg`]].map(([l, v]) => (
          <Card key={l} className="text-center"><p className="text-sm text-mute">{l}</p><p className="num font-display text-2xl font-semibold">{v}</p></Card>
        ))}
      </div>
      <Card>
        <h2 className="text-lg">Persoonlijke records</h2>
        {prs.length ? (
          <ul className="mt-2 space-y-2">{prs.map((r, i) => (
            <li key={i} className="flex flex-wrap justify-between gap-2 border-b border-line pb-2 last:border-0">
              <span><b>{data.exercises[r.exerciseId]?.name}</b> <span className="text-sm text-mute">{prKindLabel(r.kind)}</span></span>
              <span className="num text-accent">{r.kind === 'herhalingen' ? `${r.reps}× ${fmtKg(r.weight)}` : r.kind === 'e1rm' ? `±${fmtKg(Math.round(r.value * 10) / 10)}` : fmtKg(r.value)}</span>
            </li>))}
          </ul>
        ) : <p className="mt-1 text-mute">Geen nieuwe records deze keer. Consistent blijven trainen is wat telt.</p>}
      </Card>
      <Button variant="primary" size="lg" className="w-full" onClick={onClose}>Naar dashboard</Button>
    </div>
  );
}

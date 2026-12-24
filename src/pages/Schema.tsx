import { useState } from 'react';
import type { Equipment, Exercise, Muscle, Plan, PlanId, PlanItem } from '../domain/types';
import { EQUIPMENT_LABEL, MUSCLES, MUSCLE_LABEL } from '../domain/types';
import { useApp, savePlan, resetPlan, saveExercise } from '../state/store';
import { estimateItemMinutes, estimateMinutes, planWarnings } from '../domain/planning';
import { updateSettings } from '../state/store';
import { incrementFor } from '../domain/progression';
import { fmtKg, mmss, uid } from '../domain/util';
import { Badge, Button, Card, Field, Modal, NumberInput, SectionTitle, Segmented, confirmDialog, inputCls, toast } from '../components/ui';
import { WarningList } from '../components/Warnings';
import { LocationSwitch } from '../components/Location';
import { availableAt, planItems } from '../domain/library';
import type { Location } from '../domain/types';
import { LOCATION_LABEL } from '../domain/types';

export function SchemaPage() {
  const data = useApp((s) => s.data);
  const [pid, setPid] = useState<PlanId>('A');
  const [edit, setEdit] = useState<PlanItem | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [exEdit, setExEdit] = useState<Exercise | null>(null);
  const [q, setQ] = useState('');
  const [loc, setLoc] = useState<Location>(data.settings.location);
  const plan = data.plans[pid];
  const items = planItems(plan, loc);
  const wu = data.settings.warmups;
  const est = estimateMinutes(items, wu);
  const warnings = planWarnings(data, loc);

  const update = (next: PlanItem[], extra: Partial<Plan> = {}) => savePlan({ ...plan, ...extra, ...(loc === 'home' ? { homeItems: next } : { items: next }) });
  const move = (i: number, d: number) => {
    const next = [...items];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    update(next);
  };

  const lib = Object.values(data.exercises).filter((e) => !e.hidden && e.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => MUSCLES.indexOf(a.primary) - MUSCLES.indexOf(b.primary) || a.name.localeCompare(b.name));

  return (
    <div className="pt-4">
      <h1 className="text-3xl sm:text-4xl">Trainingsschema</h1>
      <p className="mt-1 max-w-2xl text-mute">Full-body trainingen die elkaar afwisselen: A en B, optioneel aangevuld met C. Elke training heeft een sportschool- en een thuisversie; je voortgang per oefening loopt over beide door. Alles is aan te passen: oefeningen, volgorde, sets, herhalingen, rust en warming-upsets.</p>

      <div className="mt-5 flex flex-wrap items-center gap-3"><LocationSwitch value={loc} onChange={setLoc} label="Schema voor" /><span className="text-sm text-mute">{loc === 'home' ? 'Je thuisversie: alleen rek, barbell, bank en dumbbells.' : 'Je sportschoolversie.'}</span></div>
      <div className="mt-3"><Segmented label="Kies training" value={pid} onChange={setPid} options={(['A', 'B', 'C'] as PlanId[]).map((id) => ({ value: id, label: `${id} · ${data.plans[id].name}${id === 'C' && !data.settings.useC ? ' (uit)' : ''}` }))} /></div>

      {pid === 'C' && (
        <Card className="mt-4">
          <label className="flex min-h-11 cursor-pointer items-start gap-3">
            <input type="checkbox" className="mt-1 h-5 w-5 accent-[var(--color-accent)]" checked={data.settings.useC}
              onChange={(e) => updateSettings({ useC: e.target.checked, weeklyGoal: e.target.checked ? Math.max(3, data.settings.weeklyGoal) : Math.min(2, data.settings.weeklyGoal) })} />
            <span><b className="block">Training C opnemen in mijn vaste schema</b><span className="text-sm text-mute">De app wisselt dan A → B → C en je weekdoel wordt 3 trainingen. Plan minstens 48 uur tussen trainingen, bijvoorbeeld maandag, woensdag en vrijdag. Alleen af en toe extra trainen? Kies dan bij Train voor een vrije extra training.</span></span>
          </label>
        </Card>
      )}

      <Card className="mt-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
          <Field label="Naam" htmlFor="pname"><input id="pname" className={inputCls} value={plan.name} onChange={(e) => update(items, { name: e.target.value.slice(0, 40) })} /></Field>
          <Field label="Focus" htmlFor="pfocus"><input id="pfocus" className={inputCls} value={plan.focus} onChange={(e) => update(items, { focus: e.target.value.slice(0, 200) })} /></Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <Badge tone={est > data.settings.availableMinutes + 5 ? 'warn' : 'accent'}>±{Math.round(est)} min (beschikbaar: {data.settings.availableMinutes})</Badge>
          <Badge>{items.length} oefeningen</Badge>
          <Badge>{items.reduce((a, i) => a + i.sets, 0)} werksets</Badge>
        </div>
      </Card>

      <ol className="mt-3 space-y-2">
        {items.map((it, i) => {
          const ex = data.exercises[it.exerciseId];
          return (
            <li key={it.id} className="rounded-2xl bg-surface p-3 sm:p-4">
              <div className="flex items-start gap-3">
                <span className="num mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface2 font-semibold">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><b className="text-[17px]">{ex?.name ?? 'Onbekend'}</b>{ex && <Badge tone="blue">{MUSCLE_LABEL[ex.primary]}</Badge>}{ex?.kind === 'isolation' && <Badge>isolatie</Badge>}</div>
                  <p className="num mt-0.5 text-sm text-mute">{it.sets} × {it.repMin}–{it.repMax} · rust {mmss(it.restSec)}{wu ? ` · ${it.warmupSets ? `${it.warmupSets} warming-up` : 'geen warming-up'}` : ''} · ±{Math.round(estimateItemMinutes(it, wu))} min</p>
                  {ex && ex.alternatives.length > 0 && <p className="mt-0.5 text-[13px] text-mute">Alternatieven: {ex.alternatives.map((a) => data.exercises[a]?.name).filter(Boolean).join(', ')}</p>}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5 pl-11">
                <Button size="sm" aria-label="Omhoog" disabled={i === 0} onClick={() => move(i, -1)}>↑</Button>
                <Button size="sm" aria-label="Omlaag" disabled={i === items.length - 1} onClick={() => move(i, 1)}>↓</Button>
                <Button size="sm" onClick={() => { setEdit({ ...it }); setIsNew(false); }}>Aanpassen</Button>
                <Button size="sm" variant="danger" onClick={async () => { if (await confirmDialog(`${ex?.name ?? 'Oefening'} uit Training ${pid} (${LOCATION_LABEL[loc].toLowerCase()}) verwijderen? Je eerdere prestaties blijven bewaard.`, 'Verwijderen', true)) update(items.filter((x) => x.id !== it.id)); }}>Verwijderen</Button>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => { setEdit({ id: uid(), exerciseId: '', sets: 3, repMin: 8, repMax: 12, restSec: 120, warmupSets: 0, priority: 5 }); setIsNew(true); }}>+ Oefening toevoegen</Button>
        <Button variant="ghost" onClick={async () => { if (await confirmDialog(`De ${LOCATION_LABEL[loc].toLowerCase()}versie van Training ${pid} terugzetten naar het standaardschema?`, 'Terugzetten')) resetPlan(pid, loc); }}>Standaardschema herstellen</Button>
      </div>

      <SectionTitle>Controle van je schema</SectionTitle>
      {warnings.length ? <WarningList warnings={warnings} /> : <Card><p className="text-accent">Je schema ziet er gebalanceerd uit: alle grote spiergroepen worden minimaal 2× per week getraind en de belasting is verantwoord.</p></Card>}

      <SectionTitle action={<Button size="sm" onClick={() => setExEdit({ id: 'c' + uid(), name: '', primary: 'borst', secondary: [], equipment: 'machine', bodyPart: 'upper', kind: 'compound', alternatives: [], cue: '', increment: null, custom: true, updatedAt: 0 })}>+ Eigen oefening</Button>}>Oefeningenbibliotheek</SectionTitle>
      <details className="rounded-2xl bg-surface p-3" open={q.length > 0}>
      <summary className="min-h-11 cursor-pointer content-center font-semibold">{Object.values(data.exercises).filter((e) => !e.hidden).length} oefeningen bekijken en aanpassen</summary>
      <input className={`${inputCls} my-3`} placeholder="Zoek oefening…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Zoek oefening" />
      <ul className="grid gap-2 sm:grid-cols-2">
        {lib.map((e) => (
          <li key={e.id}>
            <button type="button" onClick={() => setExEdit({ ...e })} className="flex min-h-14 w-full items-center justify-between gap-2 rounded-xl bg-surface2 px-3 py-2 text-left hover:bg-raised">
              <span className="min-w-0"><b className="block truncate">{e.name}</b><span className="text-[13px] text-mute">{MUSCLE_LABEL[e.primary]} · {EQUIPMENT_LABEL[e.equipment]} · +{fmtKg(incrementFor(e, data.settings))}</span></span>
              {e.custom && <Badge tone="accent">eigen</Badge>}
            </button>
          </li>
        ))}
      </ul>
      </details>

      {edit && <ItemEditor item={edit} isNew={isNew} loc={loc} onClose={() => setEdit(null)} onSave={(it) => {
        update(isNew ? [...items, it] : items.map((x) => (x.id === it.id ? it : x)));
        setEdit(null);
      }} />}
      {exEdit && <ExerciseEditor ex={exEdit} onClose={() => setExEdit(null)} />}
    </div>
  );
}

function ItemEditor({ item, isNew, loc, onClose, onSave }: { item: PlanItem; isNew: boolean; loc: Location; onClose: () => void; onSave: (it: PlanItem) => void }) {
  const data = useApp((s) => s.data);
  const [it, setIt] = useState(item);
  const ex = data.exercises[it.exerciseId];
  const valid = !!ex && it.repMin <= it.repMax && it.sets >= 1;
  const list = Object.values(data.exercises).filter((e) => (!e.hidden && availableAt(e, loc)) || e.id === item.exerciseId).sort((a, b) => MUSCLES.indexOf(a.primary) - MUSCLES.indexOf(b.primary) || a.name.localeCompare(b.name));
  return (
    <Modal open onClose={onClose} title={isNew ? 'Oefening toevoegen' : 'Oefening aanpassen'}
      footer={<><Button variant="ghost" onClick={onClose}>Annuleren</Button><Button variant="primary" disabled={!valid} onClick={() => onSave(it)}>Opslaan</Button></>}>
      <div className="space-y-4">
        <Field label="Oefening" htmlFor="iex">
          <select id="iex" className={inputCls} value={it.exerciseId} onChange={(e) => {
            const nx = data.exercises[e.target.value];
            setIt({ ...it, exerciseId: e.target.value, ...(isNew && nx ? { restSec: nx.kind === 'compound' ? data.settings.restCompound : data.settings.restIsolation, warmupSets: nx.kind === 'compound' ? 2 : 0, priority: nx.kind === 'compound' ? 8 : 4 } : {}) });
          }}>
            <option value="">Kies…</option>
            {MUSCLES.map((m) => (
              <optgroup key={m} label={MUSCLE_LABEL[m]}>
                {list.filter((e) => e.primary === m).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </optgroup>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Sets" htmlFor="isets"><NumberInput id="isets" value={it.sets} min={1} max={10} onChange={(v) => setIt({ ...it, sets: v })} /></Field>
          <Field label="Min. herh." htmlFor="imin"><NumberInput id="imin" value={it.repMin} min={1} max={50} onChange={(v) => setIt({ ...it, repMin: v })} /></Field>
          <Field label="Max. herh." htmlFor="imax"><NumberInput id="imax" value={it.repMax} min={1} max={50} onChange={(v) => setIt({ ...it, repMax: v })} /></Field>
        </div>
        {it.repMin > it.repMax && <p className="text-sm text-danger">Het minimum mag niet hoger zijn dan het maximum.</p>}
        <Field label="Rusttijd tussen sets" hint="Kracht (≤6 herh.): 2–3 min · Hypertrofie: 1,5–2 min · Isolatie: 1–1,5 min">
          <Segmented label="Rusttijd" value={it.restSec} onChange={(v) => setIt({ ...it, restSec: v })} options={[60, 75, 90, 120, 150, 180, 240].map((s) => ({ value: s, label: mmss(s) }))} />
        </Field>
        {data.settings.warmups && (<Field label="Warming-upsets" hint="Worden automatisch berekend op basis van je werkgewicht en tellen niet mee in je voortgang.">
          <Segmented label="Warming-upsets" value={it.warmupSets} onChange={(v) => setIt({ ...it, warmupSets: v })} options={[0, 1, 2, 3, 4].map((n) => ({ value: n, label: String(n) }))} />
        </Field>)}
        <Field label="Prioriteit bij tijdgebrek" hint="Bij weinig tijd vallen oefeningen met de laagste prioriteit als eerste af.">
          <Segmented label="Prioriteit" value={it.priority <= 4 ? 3 : it.priority <= 7 ? 6 : 9} onChange={(v) => setIt({ ...it, priority: v })} options={[{ value: 3, label: 'Laag' }, { value: 6, label: 'Middel' }, { value: 9, label: 'Hoog' }]} />
        </Field>
      </div>
    </Modal>
  );
}

function ExerciseEditor({ ex: initial, onClose }: { ex: Exercise; onClose: () => void }) {
  const data = useApp((s) => s.data);
  const [ex, setEx] = useState(initial);
  const usedIn = (['A', 'B', 'C'] as PlanId[]).filter((p) => [...data.plans[p].items, ...planItems(data.plans[p], 'home')].some((i) => i.exerciseId === ex.id));
  const others = Object.values(data.exercises).filter((e) => e.id !== ex.id && !e.hidden).sort((a, b) => (b.primary === ex.primary ? 1 : 0) - (a.primary === ex.primary ? 1 : 0) || a.name.localeCompare(b.name));
  const valid = ex.name.trim().length >= 2;
  const save = () => {
    // Alternatieven wederzijds koppelen
    const prev = new Set(initial.alternatives);
    saveExercise({ ...ex, name: ex.name.trim() });
    for (const id of ex.alternatives) if (!prev.has(id)) { const o = data.exercises[id]; if (o && !o.alternatives.includes(ex.id)) saveExercise({ ...o, alternatives: [...o.alternatives, ex.id] }); }
    toast('Oefening opgeslagen');
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={ex.custom && !data.exercises[ex.id] ? 'Eigen oefening' : ex.name}
      footer={<>
        {ex.custom && data.exercises[ex.id] && usedIn.length === 0 && <Button variant="danger" onClick={async () => { if (await confirmDialog('Deze oefening verbergen uit de bibliotheek? Gelogde prestaties blijven bewaard.', 'Verbergen', true)) { saveExercise({ ...initial, hidden: true }); toast('Oefening verwijderd uit de bibliotheek'); onClose(); } }}>Verwijderen</Button>}
        <Button variant="ghost" onClick={onClose}>Annuleren</Button><Button variant="primary" disabled={!valid} onClick={save}>Opslaan</Button>
      </>}>
      <div className="space-y-4">
        <Field label="Naam" htmlFor="exn"><input id="exn" className={inputCls} value={ex.name} maxLength={80} onChange={(e) => setEx({ ...ex, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Primaire spiergroep" htmlFor="exp"><select id="exp" className={inputCls} value={ex.primary} onChange={(e) => setEx({ ...ex, primary: e.target.value as Muscle, secondary: ex.secondary.filter((s) => s !== e.target.value) })}>{MUSCLES.map((m) => <option key={m} value={m}>{MUSCLE_LABEL[m]}</option>)}</select></Field>
          <Field label="Apparaat" htmlFor="exq"><select id="exq" className={inputCls} value={ex.equipment} onChange={(e) => setEx({ ...ex, equipment: e.target.value as Equipment })}>{Object.entries(EQUIPMENT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        </div>
        <Field label="Secundaire spiergroepen" hint="Tellen voor de helft mee in je wekelijkse sets.">
          <div className="flex flex-wrap gap-2">{MUSCLES.filter((m) => m !== ex.primary).map((m) => (
            <label key={m} className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm ${ex.secondary.includes(m) ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface2'}`}>
              <input type="checkbox" className="sr-only" checked={ex.secondary.includes(m)} onChange={(e) => setEx({ ...ex, secondary: e.target.checked ? [...ex.secondary, m] : ex.secondary.filter((x) => x !== m) })} />{MUSCLE_LABEL[m]}
            </label>))}</div>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type"><Segmented label="Type" value={ex.kind} onChange={(v) => setEx({ ...ex, kind: v })} options={[{ value: 'compound', label: 'Samengesteld' }, { value: 'isolation', label: 'Isolatie' }]} /></Field>
          <Field label="Lichaamsdeel"><Segmented label="Lichaamsdeel" value={ex.bodyPart} onChange={(v) => setEx({ ...ex, bodyPart: v })} options={[{ value: 'upper', label: 'Boven' }, { value: 'lower', label: 'Onder' }]} /></Field>
        </div>
        <Field label="Eigen gewichtsverhoging (kg)" htmlFor="exi" hint={`Leeg = standaard (${ex.bodyPart === 'lower' ? data.settings.incLower : data.settings.incUpper} kg voor ${ex.bodyPart === 'lower' ? 'onderlichaam' : 'bovenlichaam'}), afgerond op de kleinste stap van dit apparaat.`}>
          <input id="exi" inputMode="decimal" className={inputCls} value={ex.increment ?? ''} placeholder="standaard" onChange={(e) => { const n = Number(e.target.value.replace(',', '.')); setEx({ ...ex, increment: e.target.value.trim() === '' || !Number.isFinite(n) || n <= 0 ? null : Math.min(50, n) }); }} />
        </Field>
        <label className="flex items-center gap-3 text-[15px]"><input type="checkbox" className="h-5 w-5 accent-[var(--color-accent)]" checked={!!ex.assisted} onChange={(e) => setEx({ ...ex, assisted: e.target.checked })} />Assisted-machine (minder gewicht = zwaarder)</label>
        <Field label="Alternatieven bij een bezet apparaat" hint="Kies oefeningen met hetzelfde bewegingspatroon. Prestaties worden per oefening apart bijgehouden.">
          <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-line p-2">
            {others.map((o) => (
              <label key={o.id} className="flex min-h-10 items-center gap-3 rounded-lg px-2 text-sm hover:bg-surface2">
                <input type="checkbox" className="h-5 w-5 accent-[var(--color-accent)]" checked={ex.alternatives.includes(o.id)} onChange={(e) => setEx({ ...ex, alternatives: e.target.checked ? [...ex.alternatives, o.id] : ex.alternatives.filter((x) => x !== o.id) })} />
                <span className="flex-1">{o.name}</span><span className="text-xs text-mute">{MUSCLE_LABEL[o.primary]}</span>
              </label>
            ))}
          </div>
        </Field>
        <Field label="Uitvoeringstip" htmlFor="exc"><textarea id="exc" className={`${inputCls} min-h-20 py-2`} value={ex.cue ?? ''} maxLength={400} onChange={(e) => setEx({ ...ex, cue: e.target.value })} /></Field>
        {usedIn.length > 0 && <p className="text-sm text-mute">Gebruikt in Training {usedIn.join(' en ')}.</p>}
      </div>
    </Modal>
  );
}

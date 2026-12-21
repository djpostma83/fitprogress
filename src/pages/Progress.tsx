import { useMemo, useState } from 'react';
import type { AppData, Session, SetLog } from '../domain/types';
import { MUSCLES, MUSCLE_LABEL } from '../domain/types';
import { useApp, saveSession, deleteSession } from '../state/store';
import { currentRecords, doneSessions, exerciseHistory, muscleSets, periodStart, PERIOD_LABEL, prKindLabel, recordEvents, sessionMinutes, sessionVolume, sessionWorkSets, weeks, workSets, type Period } from '../domain/analytics';
import { sessionTitle } from '../domain/planning';
import { dayDiff, deepClone, fmt1, fmtDate, fmtDateLong, fmtDuration, fmtKg, fmtNum, fmtShort, today, uid } from '../domain/util';
import { Badge, Button, Card, Empty, Modal, Segmented, Stepper, confirmDialog, inputCls, toast } from '../components/ui';
import { TrendChart, WeekBars } from '../components/Charts';

type Tab = 'oefening' | 'overzicht' | 'geschiedenis';

export function ProgressPage() {
  const [tab, setTab] = useState<Tab>('oefening');
  const [period, setPeriod] = useState<Period>('8w');
  return (
    <div className="pt-4">
      <h1 className="text-3xl sm:text-4xl">Voortgang</h1>
      <div className="mt-4"><Segmented label="Onderdeel" value={tab} onChange={setTab} options={[{ value: 'oefening', label: 'Per oefening' }, { value: 'overzicht', label: 'Overzicht' }, { value: 'geschiedenis', label: 'Geschiedenis' }]} /></div>
      {tab !== 'geschiedenis' && (
        <div className="scroll-x mt-3 flex gap-2" role="radiogroup" aria-label="Periode">
          {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => (
            <button key={p} type="button" role="radio" aria-checked={period === p} onClick={() => setPeriod(p)}
              className={`h-10 shrink-0 rounded-full border px-4 text-sm font-semibold ${period === p ? 'border-blue bg-blue/15 text-blue' : 'border-line text-mute'}`}>{PERIOD_LABEL[p]}</button>
          ))}
        </div>
      )}
      {tab === 'oefening' && <PerExercise period={period} />}
      {tab === 'overzicht' && <Overview period={period} />}
      {tab === 'geschiedenis' && <History />}
    </div>
  );
}

/* ------------------ Per oefening ------------------ */
function PerExercise({ period }: { period: Period }) {
  const data = useApp((s) => s.data);
  const ids = useMemo(() => {
    const count: Record<string, number> = {};
    for (const s of doneSessions(data.sessions)) for (const e of s.exercises) if (workSets(e).length) count[e.exerciseId] = (count[e.exerciseId] || 0) + 1;
    return Object.keys(count).filter((id) => data.exercises[id]).sort((a, b) => count[b] - count[a]);
  }, [data]);
  const [sel, setSel] = useState<string | null>(null);
  const id = sel && ids.includes(sel) ? sel : ids[0];
  const all = useMemo(() => (id ? exerciseHistory(data.sessions, id) : []), [data.sessions, id]);
  const recs = useMemo(() => recordEvents(data.sessions, data.exercises), [data]);
  if (!id) return <div className="mt-5"><Empty title="Nog geen gegevens">Sla je eerste training op; daarna zie je hier per oefening je ontwikkeling.</Empty></div>;
  const from = periodStart(period);
  const pts = all.filter((p) => p.date >= from);
  const ex = data.exercises[id];
  const cur = currentRecords(recs, id);
  const exRecs = recs.filter((r) => r.exerciseId === id).reverse();
  const first = pts[0], last = pts[pts.length - 1];
  const chg = (a?: number, b?: number) => (a && b ? ((b - a) / a) * 100 : null);
  const e1chg = chg(first?.e1rm, last?.e1rm);
  const bestW = all.length ? (ex.assisted ? Math.min(...all.map((p) => p.topWeight)) : Math.max(...all.map((p) => p.topWeight))) : null;

  return (
    <div className="mt-4 space-y-4">
      <label className="block">
        <span className="mb-1 block text-sm font-semibold">Oefening</span>
        <select className={inputCls} value={id} onChange={(e) => setSel(e.target.value)}>
          {ids.map((x) => <option key={x} value={x}>{data.exercises[x].name}</option>)}
        </select>
      </label>
      <p className="text-[13px] text-mute">Alternatieve oefeningen (bijv. Leg Press i.p.v. Squat) hebben hun eigen grafiek; gewichten van verschillende apparaten worden niet met elkaar vergeleken.</p>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card><p className="text-sm text-mute">Laatste topset</p><p className="num font-display text-2xl font-semibold">{last ? `${fmtKg(last.topWeight)} × ${last.topReps}` : '–'}</p></Card>
        <Card><p className="text-sm text-mute">Zwaarste ooit</p><p className="num font-display text-2xl font-semibold">{fmtKg(bestW)}</p></Card>
        <Card><p className="text-sm text-mute">Geschatte 1RM*</p><p className="num font-display text-2xl font-semibold">{last ? `±${fmtKg(Math.round(last.e1rm))}` : '–'}</p></Card>
        <Card><p className="text-sm text-mute">Verandering 1RM*</p><p className={`num font-display text-2xl font-semibold ${e1chg && e1chg > 0 ? 'text-accent' : ''}`}>{e1chg == null || pts.length < 2 ? '–' : `${e1chg > 0 ? '+' : ''}${fmt1(e1chg)}%`}</p></Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card><h2 className="text-lg">Gebruikt gewicht</h2><p className="text-xs text-mute">Zwaarste werkset per training</p><TrendChart label="Gewicht" data={pts.map((p) => ({ date: p.date, v: p.topWeight }))} dataKey="v" unit="kg" /></Card>
        <Card><h2 className="text-lg">Herhalingen</h2><p className="text-xs text-mute">Totaal aantal herhalingen in werksets</p><TrendChart label="Herhalingen" data={pts.map((p) => ({ date: p.date, v: p.totalReps }))} dataKey="v" unit="herh." color="#5ab0ff" /></Card>
        <Card><h2 className="text-lg">Trainingsvolume</h2><p className="text-xs text-mute">Gewicht × herhalingen van alle werksets</p><TrendChart label="Volume" data={pts.map((p) => ({ date: p.date, v: Math.round(p.volume) }))} dataKey="v" unit="kg" color="#ffb547" /></Card>
        <Card><h2 className="text-lg">Geschatte 1RM*</h2><p className="text-xs text-mute">*Schatting (formule van Epley) op basis van je beste set. Geen echte maximale poging.</p><TrendChart label="Geschatte 1RM" data={pts.map((p) => ({ date: p.date, v: Math.round(p.e1rm * 10) / 10 }))} dataKey="v" unit="kg" /></Card>
      </div>

      <Card>
        <h2 className="text-lg">Persoonlijke records</h2>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {(['gewicht', 'e1rm', 'herhalingen'] as const).map((k) => {
            const r = cur[k];
            return (
              <div key={k} className="rounded-xl bg-surface2 p-3">
                <p className="text-sm text-mute">{prKindLabel(k)}{k === 'e1rm' && '*'}</p>
                <p className="num font-display text-xl font-semibold">{r ? (k === 'herhalingen' ? `${r.reps}× ${fmtKg(r.weight)}` : k === 'e1rm' ? `±${fmtKg(Math.round(r.value))}` : fmtKg(r.value)) : '–'}</p>
                <p className="text-[13px] text-mute">{r ? fmtDate(r.date) : 'Nog geen record'}</p>
              </div>
            );
          })}
        </div>
        {exRecs.length > 0 && (
          <details className="mt-3">
            <summary className="min-h-10 cursor-pointer text-sm font-semibold text-blue">Alle {exRecs.length} records</summary>
            <ul className="mt-2 space-y-1 text-sm">{exRecs.map((r, i) => <li key={i} className="flex justify-between gap-2"><span>{fmtShort(r.date)} · {prKindLabel(r.kind)}</span><span className="num">{r.kind === 'herhalingen' ? `${r.reps}× ${fmtKg(r.weight)}` : `${fmtKg(Math.round(r.value * 10) / 10)}`}</span></li>)}</ul>
          </details>
        )}
      </Card>

      <Card>
        <h2 className="mb-2 text-lg">Alle trainingen met deze oefening</h2>
        <div className="scroll-x">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-mute"><th className="py-1.5 pr-3 font-semibold">Datum</th><th className="py-1.5 pr-3 font-semibold">Werksets</th><th className="py-1.5 font-semibold">1RM*</th></tr></thead>
            <tbody>{[...all].reverse().map((p) => (
              <tr key={p.sessionId} className="border-t border-line"><td className="py-1.5 pr-3 whitespace-nowrap">{fmtShort(p.date)}</td><td className="num py-1.5 pr-3">{p.sets.map((s) => `${fmtNum(s.weight)}×${s.reps}${s.rir != null ? `@${s.rir}` : ''}`).join(', ')}</td><td className="num py-1.5">±{fmtNum(Math.round(p.e1rm))}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ------------------ Overzicht ------------------ */
function Overview({ period }: { period: Period }) {
  const data = useApp((s) => s.data);
  const done = doneSessions(data.sessions);
  if (!done.length) return <div className="mt-5"><Empty title="Nog geen trainingen">Na je eerste training zie je hier je consistentie, volume en sets per spiergroep.</Empty></div>;
  const from = periodStart(period);
  const start = from < done[0].date ? done[0].date : from;
  const nWeeks = Math.max(1, Math.min(104, Math.floor(dayDiff(start, today()) / 7) + 1));
  const ws = weeks(data.sessions, nWeeks).map((w) => ({ ...w, volume: Math.round(w.volume), minutes: Math.round(w.minutes) }));
  const ms = muscleSets(data.sessions, data.exercises, start, today());
  const inPeriod = done.filter((s) => s.date >= start);
  const hit = ws.filter((w) => w.sessions >= data.settings.weeklyGoal).length;
  return (
    <div className="mt-4 space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card><p className="text-sm text-mute">Trainingen</p><p className="num font-display text-3xl font-semibold">{inPeriod.length}</p></Card>
        <Card><p className="text-sm text-mute">Weekdoel gehaald</p><p className="num font-display text-3xl font-semibold">{hit}/{ws.length}</p></Card>
        <Card><p className="text-sm text-mute">Gem. duur</p><p className="num font-display text-3xl font-semibold">{inPeriod.length ? fmtDuration(inPeriod.reduce((a, s) => a + sessionMinutes(s), 0) / inPeriod.length) : '–'}</p></Card>
        <Card><p className="text-sm text-mute">Totaal volume</p><p className="num font-display text-3xl font-semibold">{fmtNum(Math.round(inPeriod.reduce((a, s) => a + sessionVolume(s), 0) / 1000))} t</p></Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><h2 className="text-lg">Trainingsconsistentie</h2><p className="text-xs text-mute">Trainingen per week · groen = doel van {data.settings.weeklyGoal} gehaald</p><WeekBars label="Trainingen" data={ws} dataKey="sessions" unit="" goal={data.settings.weeklyGoal} /></Card>
        <Card><h2 className="text-lg">Volume per week</h2><p className="text-xs text-mute">Gewicht × herhalingen (kg)</p><WeekBars label="Volume" data={ws} dataKey="volume" unit="kg" color="#ffb547" /></Card>
      </div>
      <Card>
        <h2 className="text-lg">Gemiddelde werksets per spiergroep per week</h2>
        <p className="mb-3 text-xs text-mute">Direct = hoofdspier van de oefening; indirect telt voor 0,5. Richtlijn voor groei: ±6–20 sets per week.</p>
        <div className="space-y-2">
          {MUSCLES.map((m) => {
            const d = ms[m].direct / ws.length, ind = ms[m].indirect / ws.length, max = 20;
            return (
              <div key={m} className="grid grid-cols-[6.5rem_minmax(0,1fr)_4.5rem] items-center gap-3 text-sm sm:grid-cols-[8rem_minmax(0,1fr)_6rem]">
                <span>{MUSCLE_LABEL[m]}</span>
                <div className="relative h-5 overflow-hidden rounded-md bg-surface2">
                  <div className="absolute inset-y-0 left-0 bg-accent" style={{ width: `${Math.min(100, (d / max) * 100)}%` }} />
                  <div className="absolute inset-y-0 bg-accent/35" style={{ left: `${Math.min(100, (d / max) * 100)}%`, width: `${Math.min(100, (ind / max) * 100)}%` }} />
                </div>
                <span className="num text-right"><b>{fmt1(d)}</b>{ind > 0 && <span className="text-mute"> +{fmt1(ind)}</span>}</span>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

/* ------------------ Geschiedenis ------------------ */
function History() {
  const data = useApp((s) => s.data);
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'A' | 'B' | 'C' | 'X'>('all');
  const recs = useMemo(() => recordEvents(data.sessions, data.exercises), [data]);
  const list = doneSessions(data.sessions).reverse().filter((s) => filter === 'all' || s.planId === filter);
  const sel = data.sessions.find((s) => s.id === open);
  return (
    <div className="mt-4 space-y-3">
      <Segmented label="Filter" value={filter} onChange={setFilter} options={[{ value: 'all' as const, label: 'Alle' }, { value: 'A' as const, label: 'A' }, { value: 'B' as const, label: 'B' }, ...(data.settings.useC || data.sessions.some((s) => s.planId === 'C') ? [{ value: 'C' as const, label: 'C' }] : []), { value: 'X' as const, label: 'Extra' }]} />
      {!list.length && <Empty title="Nog geen trainingen opgeslagen" />}
      <ul className="space-y-2">
        {list.map((s) => {
          const n = recs.filter((r) => r.sessionId === s.id).length;
          return (
            <li key={s.id}>
              <button type="button" onClick={() => setOpen(s.id)} className="w-full rounded-2xl bg-surface p-4 text-left hover:bg-surface2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <b>{fmtDate(s.date)} · {s.planId === 'X' ? `Extra: ${s.planName}` : `Training ${s.planId}`}</b>
                  <span className="flex gap-1.5">{n > 0 && <Badge tone="accent">{n} record{n > 1 ? 's' : ''}</Badge>}<Badge>{fmtDuration(sessionMinutes(s))}</Badge></span>
                </div>
                <p className="mt-1 text-sm text-mute">{s.exercises.filter((e) => workSets(e).length).map((e) => data.exercises[e.exerciseId]?.name).join(' · ')}</p>
                <p className="num mt-1 text-sm text-mute">{sessionWorkSets(s)} werksets · {fmtNum(Math.round(sessionVolume(s)))} kg volume</p>
              </button>
            </li>
          );
        })}
      </ul>
      {sel && <SessionDetail key={sel.id} session={sel} data={data} onClose={() => setOpen(null)} />}
    </div>
  );
}

function SessionDetail({ session, data, onClose }: { session: Session; data: AppData; onClose: () => void }) {
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState<Session>(() => deepClone(session));
  const recs = recordEvents(data.sessions, data.exercises).filter((r) => r.sessionId === session.id);
  const s = edit ? draft : session;
  const patchSet = (ei: number, si: number, p: Partial<SetLog>) => setDraft((d) => { const c = deepClone(d); Object.assign(c.exercises[ei].sets[si], p); return c; });
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(draft.date) && draft.date <= today();
  const save = () => {
    const clean = deepClone(draft);
    clean.exercises = clean.exercises.map((e) => ({ ...e, sets: e.sets.filter((x) => x.reps != null && x.reps > 0).map((x) => ({ ...x, done: true, weight: x.weight ?? 0 })) })).filter((e) => e.sets.length);
    saveSession(clean);
    toast('Training bijgewerkt');
    setEdit(false);
  };
  return (
    <Modal open onClose={onClose} title={sessionTitle(s)}
      footer={edit
        ? <><Button variant="ghost" onClick={() => { setDraft(deepClone(session)); setEdit(false); }}>Annuleren</Button><Button variant="primary" disabled={!valid} onClick={save}>Wijzigingen opslaan</Button></>
        : <><Button variant="danger" onClick={async () => { if (await confirmDialog('Deze training definitief verwijderen?', 'Verwijderen', true)) { deleteSession(session.id); onClose(); } }}>Verwijderen</Button><Button onClick={() => setEdit(true)}>Corrigeren</Button><Button variant="primary" onClick={onClose}>Sluiten</Button></>}>
      {edit ? (
        <label className="mb-3 block"><span className="mb-1 block text-sm font-semibold">Datum</span><input type="date" className={inputCls} value={draft.date} max={today()} onChange={(e) => setDraft({ ...draft, date: e.target.value })} /></label>
      ) : (
        <p className="text-mute">{fmtDateLong(s.date)} · {fmtDuration(sessionMinutes(s))} · {sessionWorkSets(s)} werksets · {fmtNum(Math.round(sessionVolume(s)))} kg</p>
      )}
      {!edit && s.recovery && <p className="mt-1 text-sm text-mute">Herstel: slaap {s.recovery.sleep ?? '–'}/5 · energie {s.recovery.energy ?? '–'}/5 · vermoeidheid {s.recovery.fatigue ?? '–'}/5</p>}
      <div className="mt-3 space-y-3">
        {s.exercises.map((e, ei) => {
          const ex = data.exercises[e.exerciseId];
          const exPr = recs.filter((r) => r.exerciseId === e.exerciseId);
          if (!edit && !e.sets.length) return null;
          return (
            <div key={e.id} className="rounded-xl bg-surface2 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b>{ex?.name ?? e.exerciseId}</b>
                {exPr.length > 0 && !edit && <Badge tone="accent">{exPr.map((r) => prKindLabel(r.kind)).join(' · ')}</Badge>}
                {edit && <Button size="sm" variant="danger" onClick={() => setDraft((d) => ({ ...d, exercises: d.exercises.filter((_, i) => i !== ei) }))}>Oefening verwijderen</Button>}
              </div>
              {!edit ? (
                <ul className="num mt-1 text-[15px]">
                  {e.sets.map((x, i) => <li key={x.id} className={x.kind === 'warmup' ? 'text-mute' : ''}>{x.kind === 'warmup' ? 'Warming-up' : `Set ${e.sets.filter((y, j) => y.kind === 'work' && j <= i).length}`}: {fmtKg(x.weight)} × {x.reps}{x.rir != null && <span className="text-mute"> · RIR {x.rir}</span>}</li>)}
                </ul>
              ) : (
                <div className="mt-2 space-y-3">
                  {e.sets.map((x, si) => (
                    <div key={x.id} className="rounded-lg bg-bg p-2">
                      <div className="mb-2 flex items-center justify-between gap-2 text-sm">
                        <button type="button" className="min-h-10 rounded-lg bg-surface2 px-3 font-semibold" onClick={() => patchSet(ei, si, { kind: x.kind === 'work' ? 'warmup' : 'work' })}>{x.kind === 'work' ? 'Werkset' : 'Warming-up'}</button>
                        <select aria-label="RIR" className="min-h-10 rounded-lg border border-line bg-surface2 px-2" value={x.rir ?? ''} onChange={(ev) => patchSet(ei, si, { rir: ev.target.value === '' ? null : Number(ev.target.value) })}>
                          <option value="">RIR –</option>{[0, 1, 2, 3, 4].map((v) => <option key={v} value={v}>RIR {v}</option>)}
                        </select>
                        <button type="button" aria-label="Set verwijderen" className="min-h-10 px-2 text-danger" onClick={() => setDraft((d) => { const c = deepClone(d); c.exercises[ei].sets.splice(si, 1); return c; })}>Verwijder</button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Stepper label="Gewicht (kg)" value={x.weight} step={data.settings.steps[ex?.equipment ?? 'machine']} onChange={(v) => patchSet(ei, si, { weight: v })} />
                        <Stepper label="Herhalingen" value={x.reps} step={1} max={100} onChange={(v) => patchSet(ei, si, { reps: v == null ? null : Math.round(v) })} />
                      </div>
                    </div>
                  ))}
                  <Button size="sm" onClick={() => setDraft((d) => { const c = deepClone(d); const last = c.exercises[ei].sets[c.exercises[ei].sets.length - 1]; c.exercises[ei].sets.push({ id: uid(), kind: 'work', weight: last?.weight ?? null, reps: last?.reps ?? 8, rir: null, done: true }); return c; })}>+ Set</Button>
                  <textarea aria-label="Notitie oefening" className={`${inputCls} min-h-16 py-2`} placeholder="Notitie bij deze oefening" value={e.note} onChange={(ev) => setDraft((d) => { const c = deepClone(d); c.exercises[ei].note = ev.target.value; return c; })} />
                </div>
              )}
              {!edit && e.note && <p className="mt-1 text-sm text-mute">Notitie: {e.note}</p>}
            </div>
          );
        })}
      </div>
      {edit
        ? <label className="mt-3 block"><span className="mb-1 block text-sm font-semibold">Notitie bij training</span><textarea className={`${inputCls} min-h-20 py-2`} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} /></label>
        : s.note && <p className="mt-3 rounded-xl bg-surface2 p-3 text-[15px]"><b>Notitie:</b> {s.note}</p>}
    </Modal>
  );
}


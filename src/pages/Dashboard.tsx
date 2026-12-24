import { useMemo } from 'react';
import { MUSCLES, MUSCLE_LABEL } from '../domain/types';
import { useApp, activeSession, startSession } from '../state/store';
import { consistency, doneSessions, exerciseHistory, muscleSets, recordEvents, sessionMinutes, sessionVolume, sessionWorkSets, weeks, prKindLabel } from '../domain/analytics';
import { activePlans as plansFor, activePlanIds, estimateMinutes, itemsToSkip, nextPlanId, plannedMuscleSets, readinessWarnings, sessionTitle } from '../domain/planning';
import { addDays, dayDiff, fmt1, fmtDate, fmtDuration, fmtKg, fmtNum, fmtShort, today, weekStart } from '../domain/util';
import { Badge, Button, Card, SectionTitle } from '../components/ui';
import { primeAudio } from '../components/RestTimer';
import { WarningList } from '../components/Warnings';
import { backupDue, snoozeUntil } from '../domain/reminder';
import { exportBackup } from '../data/exportBackup';
import { updateSettings } from '../state/store';
import { LocationSwitch } from '../components/Location';
import { planItems } from '../domain/library';

export function Dashboard({ go }: { go: (h: string) => void }) {
  const data = useApp((s) => s.data);
  const active = useApp(activeSession);
  const done = useMemo(() => doneSessions(data.sessions), [data.sessions]);
  const next = nextPlanId(data.sessions, data.settings);
  const activePlans = plansFor(data);
  const plan = data.plans[next];
  const items = planItems(plan, data.settings.location);
  const skip = itemsToSkip(items, data.settings.availableMinutes, data.settings.warmups);
  const est = estimateMinutes(items.filter((i) => !skip.includes(i.id)), data.settings.warmups);
  const last = done[done.length - 1];
  const ws = weekStart(today());
  const week = done.filter((s) => s.date >= ws);
  const cons = consistency(data.sessions, data.settings.weeklyGoal);
  const recs = useMemo(() => recordEvents(data.sessions, data.exercises), [data.sessions, data.exercises]);
  const ms = muscleSets(data.sessions, data.exercises, ws, addDays(ws, 6));
  const planned = plannedMuscleSets(activePlans, data.exercises).week;
  const warnings = readinessWarnings(data.sessions, null).filter((w) => w.level !== 'info');
  const hours = last ? (Date.now() - (last.endedAt || last.startedAt)) / 36e5 : null;

  // Belangrijkste oefeningen: samengestelde oefeningen uit het schema met minstens 2 metingen
  const keyLifts = useMemo(() => {
    const ids = [...new Set(activePlanIds(data.settings).flatMap((p) => [...data.plans[p].items, ...planItems(data.plans[p], 'home')]).map((i) => i.exerciseId))].filter((id) => data.exercises[id]?.kind === 'compound');
    const from = addDays(today(), -55);
    return ids.map((id) => ({ id, h: exerciseHistory(data.sessions, id) })).filter((x) => x.h.length >= 1).map(({ id, h }) => {
      const recent = h.filter((p) => p.date >= from);
      const base = recent[0] ?? h[h.length - 1];
      const cur = h[h.length - 1];
      return { id, cur, change: base.e1rm ? ((cur.e1rm - base.e1rm) / base.e1rm) * 100 : 0, n: h.length };
    }).slice(0, 6);
  }, [data]);

  const quickStart = () => { primeAudio(); startSession(next, null, skip); go('train'); };

  return (
    <div className="pt-4">
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-accent-soft to-surface p-5 sm:p-7">
        <p className="text-sm font-semibold text-accent">{active ? 'Training bezig' : 'Volgende training'}</p>
        <h1 className="mt-1 text-[34px] sm:text-5xl">{active ? sessionTitle(active) : `Training ${next} · ${plan.name}`}</h1>
        <p className="mt-2 max-w-2xl text-mute">
          {active ? 'Ga verder waar je gebleven was. Al je sets zijn bewaard.'
            : `${data.settings.location === 'home' ? 'Thuis · ' : ''}${items.length - skip.length} oefeningen · ±${Math.round(est)} min. ${hours == null ? 'Je eerste training: kies gewichten met 2–3 herhalingen in reserve.' : hours < 44 ? `Laatste training ${Math.round(hours)} uur geleden; idealiter wacht je nog ${Math.max(1, Math.round(48 - hours))} uur.` : `Laatste training ${fmtDate(last!.date)}. Je bent hersteld.`}`}
        </p>
        {!active && <div className="mt-4"><LocationSwitch /></div>}
        <div className="mt-5 flex flex-wrap gap-2">
          {active
            ? <Button variant="primary" size="xl" onClick={() => go('train')}>Verder met training</Button>
            : <>
                <Button variant="primary" size="xl" onClick={quickStart}>Start Training {next}</Button>
                <Button size="xl" onClick={() => go('train')}>Andere training of herstelcheck</Button>
              </>}
        </div>
        {skip.length > 0 && !active && <p className="mt-3 text-sm text-mute">Ingekort tot je {data.settings.availableMinutes} minuten; zonder {skip.length} oefening(en) met lage prioriteit.</p>}
      </section>

      {!active && <BackupReminder />}

      {!active && warnings.length > 0 && <div className="mt-4"><WarningList warnings={warnings} /></div>}

      <SectionTitle>Deze week</SectionTitle>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Trainingen" value={`${week.length} / ${data.settings.weeklyGoal}`} sub={week.length >= data.settings.weeklyGoal ? 'Weekdoel gehaald' : `Nog ${data.settings.weeklyGoal - week.length} gepland`} accent={week.length >= data.settings.weeklyGoal} />
        <Stat label="Trainingsduur" value={fmtDuration(week.reduce((a, s) => a + sessionMinutes(s), 0))} />
        <Stat label="Volume" value={`${fmtNum(Math.round(week.reduce((a, s) => a + sessionVolume(s), 0)))} kg`} sub="gewicht × herhalingen" />
        <Stat label="Werksets" value={String(week.reduce((a, s) => a + sessionWorkSets(s), 0))} />
      </div>

      <SectionTitle action={<Button size="sm" variant="ghost" onClick={() => go('voortgang')}>Alle grafieken →</Button>}>Mijn vooruitgang</SectionTitle>
      {done.length === 0 ? (
        <Card><p className="text-mute">Hier verschijnen je krachtontwikkeling, consistentie en records zodra je je eerste training hebt opgeslagen.</p></Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-3">
          <Card>
            <h3 className="text-lg">Consistentie</h3>
            <p className="num mt-2 font-display text-4xl font-semibold">{cons.streak} <span className="text-lg text-mute">{cons.streak === 1 ? 'week' : 'weken'} op rij</span></p>
            <p className="mt-1 text-sm text-mute">Weekdoel ({data.settings.weeklyGoal}×) gehaald in {cons.hit} van {cons.total} weken.</p>
            <div className="mt-3 flex items-end gap-1" aria-label="Trainingen per week, laatste 12 weken">
              {weeks(data.sessions, 12).map((w) => (
                <div key={w.start} title={`Week van ${fmtShort(w.start)}: ${w.sessions}`} className={`flex-1 rounded-sm ${w.sessions >= data.settings.weeklyGoal ? 'bg-accent' : w.sessions ? 'bg-blue/60' : 'bg-surface2'}`} style={{ height: `${10 + Math.min(3, w.sessions) * 12}px` }} />
              ))}
            </div>
            <p className="mt-1 text-xs text-mute">Laatste 12 weken · groen = doel gehaald</p>
          </Card>
          <Card className="lg:col-span-2">
            <h3 className="text-lg">Geschatte kracht (1RM, laatste 8 weken)</h3>
            <p className="text-xs text-mute">Schatting op basis van gewicht en herhalingen (Epley), geen echte maximale poging.</p>
            <ul className="mt-2 divide-y divide-line">
              {keyLifts.map((k) => (
                <li key={k.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 truncate font-semibold">{data.exercises[k.id]?.name}</span>
                  <span className="num shrink-0 text-right text-sm">
                    <span className="text-mute">{fmtKg(k.cur.topWeight)} × {k.cur.topReps} · </span>
                    <b>±{fmtKg(Math.round(k.cur.e1rm))}</b>
                    {k.n > 1 && <span className={`ml-2 ${k.change > 0 ? 'text-accent' : 'text-mute'}`}>{k.change > 0 ? '+' : ''}{fmt1(k.change)}%</span>}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
          <Card className="lg:col-span-3">
            <h3 className="text-lg">Recente persoonlijke records</h3>
            {recs.length ? (
              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {[...recs].reverse().slice(0, 6).map((r, i) => (
                  <li key={i} className="flex justify-between gap-2 rounded-xl bg-surface2 px-3 py-2 text-sm">
                    <span className="min-w-0"><b className="block truncate">{data.exercises[r.exerciseId]?.name}</b><span className="text-mute">{prKindLabel(r.kind)} · {fmtShort(r.date)}</span></span>
                    <span className="num shrink-0 self-center font-semibold text-accent">{r.kind === 'herhalingen' ? `${r.reps}× ${fmtKg(r.weight)}` : r.kind === 'e1rm' ? `±${fmtKg(Math.round(r.value))}` : fmtKg(r.value)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-1 text-sm text-mute">Nog geen records. Vanaf je tweede training per oefening worden verbeteringen automatisch herkend.</p>}
          </Card>
        </div>
      )}

      <SectionTitle>Spiergroepen deze week</SectionTitle>
      <Card>
        <p className="mb-3 text-sm text-mute">Directe werksets (oefening met deze spier als hoofdspier) plus indirecte sets, die voor de helft meetellen. Het streepje is wat je schema per week plant.</p>
        <div className="space-y-2.5">
          {MUSCLES.map((m) => {
            const v = ms[m], max = 16;
            return (
              <div key={m} className="grid grid-cols-[6.5rem_minmax(0,1fr)_4.5rem] items-center gap-3 text-sm sm:grid-cols-[8rem_minmax(0,1fr)_6rem]">
                <span>{MUSCLE_LABEL[m]}</span>
                <div className="relative h-5 overflow-hidden rounded-md bg-surface2">
                  <div className="absolute inset-y-0 left-0 bg-accent" style={{ width: `${Math.min(100, (v.direct / max) * 100)}%` }} />
                  <div className="absolute inset-y-0 bg-accent/35" style={{ left: `${Math.min(100, (v.direct / max) * 100)}%`, width: `${Math.min(100, (v.indirect / max) * 100)}%` }} />
                  <div className="absolute inset-y-0 w-0.5 bg-ink/70" style={{ left: `${Math.min(99, (planned[m] / max) * 100)}%` }} title={`Gepland: ${fmt1(planned[m])}`} />
                </div>
                <span className="num text-right"><b>{fmt1(v.direct)}</b>{v.indirect > 0 && <span className="text-mute"> +{fmt1(v.indirect)}</span>}</span>
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-3 text-xs text-mute"><span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-accent" />direct</span><span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-accent/35" />indirect (×0,5)</span><span><i className="mr-1 inline-block h-2.5 w-0.5 bg-ink/70" />gepland per week</span></div>
      </Card>

      {last && (
        <>
          <SectionTitle>Laatste training</SectionTitle>
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><b>{sessionTitle(last)}</b><p className="text-sm text-mute">{fmtDate(last.date)} · {dayDiff(last.date, today()) === 0 ? 'vandaag' : `${dayDiff(last.date, today())} dagen geleden`} · {fmtDuration(sessionMinutes(last))}</p></div>
              <Badge>{sessionWorkSets(last)} werksets</Badge>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <Card>
      <p className="text-sm text-mute">{label}</p>
      <p className={`num mt-1 font-display text-3xl font-semibold ${accent ? 'text-accent' : ''}`}>{value}</p>
      {sub && <p className="text-[13px] text-mute">{sub}</p>}
    </Card>
  );
}

function BackupReminder() {
  const data = useApp((s) => s.data);
  const { due, days } = backupDue(data);
  if (!due) return null;
  return (
    <section className="mt-4 rounded-2xl border border-warn/40 bg-surface p-4 sm:p-5" aria-label="Back-upherinnering">
      <h2 className="font-display text-xl font-semibold">Tijd voor een back-up</h2>
      <p className="mt-1 text-[15px] text-mute">
        {days == null ? 'Je hebt nog nooit een back-up gemaakt.' : `Je laatste back-up is ${days} dagen oud.`} Je trainingen staan alleen op dit apparaat.
        Sla het bestand daarna op in iCloud Drive of Google Drive, of mail het naar jezelf.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => exportBackup(data)}>Back-up maken</Button>
        <Button variant="ghost" onClick={() => updateSettings({ backupSnoozeUntil: snoozeUntil() })}>Over een week</Button>
      </div>
    </section>
  );
}

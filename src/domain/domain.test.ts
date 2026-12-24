import { backupDue } from './reminder';
import { availableAt, defaultPlans, planItems, upgradePlans, HOME_EQUIPMENT } from './library';
import { describe, expect, it } from 'vitest';
import { defaultData } from './library';
import { suggest, warmups, incrementFor } from './progression';
import { muscleSets, recordEvents, consistency } from './analytics';
import { buildBackup, checkBackup } from './backup';
import { estimateMinutes, itemsToSkip, createSession, createCustomSession, planWarnings, nextPlanId, defaultItem } from './planning';
import type { Recovery, Session } from './types';

const D = defaultData();
let n = 0;
function sess(date: string, exerciseId: string, sets: [number, number, number?][], opts: { planned?: number; recovery?: Recovery } = {}): Session {
  return {
    id: 's' + ++n, planId: 'A', planName: 'Kracht', date, startedAt: n, endedAt: n + 3600_000, status: 'done', note: '', current: 0, updatedAt: 1,
    recovery: opts.recovery ?? null,
    exercises: [{ id: 'e' + n, exerciseId, plannedSets: opts.planned ?? sets.length, repMin: 8, repMax: 10, restSec: 120, suggestion: null, note: '',
      sets: sets.map(([w, r, rir], i) => ({ id: `x${n}${i}`, kind: 'work', weight: w, reps: r, rir: rir ?? null, done: true })) }],
  };
}
const bench = D.exercises.bench;
const args = (sessions: Session[], recoveryToday: Recovery | null = null) => ({ exercise: bench, repMin: 8, repMax: 10, plannedSets: 3, sessions, settings: D.settings, recoveryToday });

describe('progressive overload', () => {
  it('voorbeeld uit de briefing: 3×10 met 60 kg → 62,5 kg', () => {
    const s = suggest(args([sess('2026-12-01', 'bench', [[60, 10], [60, 10], [60, 10]])]));
    expect(s.rule).toBe('increase');
    expect(s.weight).toBe(62.5);
    expect(s.title).toContain('Goed gedaan');
    expect(s.why).toContain('60 kg');
  });
  it('doel niet gehaald → gewicht gelijk houden', () => {
    const s = suggest(args([sess('2026-12-01', 'bench', [[60, 10], [60, 9], [60, 8]])]));
    expect(s.rule).toBe('hold');
    expect(s.weight).toBe(60);
    expect(s.reps).toBe(9);
  });
  it('één keer onder minimum → houden; twee keer → verlagen', () => {
    const one = suggest(args([sess('2026-12-01', 'bench', [[60, 8], [60, 7], [60, 6]])]));
    expect(one.rule).toBe('hold');
    const two = suggest(args([sess('2026-12-01', 'bench', [[60, 8], [60, 7], [60, 6]]), sess('2026-12-04', 'bench', [[60, 7], [60, 6], [60, 6]])]));
    expect(two.rule).toBe('decrease');
    expect(two.weight).toBe(52.5);
  });
  it('slecht herstel bij herhaald missen → herstel beoordelen i.p.v. verlagen', () => {
    const r = { sleep: 2, energy: 3, fatigue: 3 };
    const s = suggest(args([sess('2026-12-01', 'bench', [[60, 7], [60, 6], [60, 6]]), sess('2026-12-04', 'bench', [[60, 7], [60, 6], [60, 6]], { recovery: r })]));
    expect(s.rule).toBe('recover');
    expect(s.weight).toBe(60);
  });
  it('onderlichaam standaard +5 kg, dumbbells afgerond op 2 kg', () => {
    expect(incrementFor(D.exercises.squat, D.settings)).toBe(5);
    expect(incrementFor(D.exercises.dbbench, D.settings)).toBe(2); // 2,5 → afgerond op dumbbellstap 2
    expect(incrementFor({ ...D.exercises.dbbench, increment: 2 }, D.settings)).toBe(2);
  });
  it('niet alle geplande sets gedaan → geen verhoging', () => {
    const s = suggest(args([sess('2026-12-01', 'bench', [[60, 10], [60, 10]], { planned: 3 })]));
    expect(s.rule).toBe('hold');
  });
  it('alternatieven worden niet met elkaar vergeleken', () => {
    const s = suggest({ ...args([sess('2026-12-01', 'chestpress', [[80, 10], [80, 10], [80, 10]])]) });
    expect(s.rule).toBe('start');
  });
  it('herstel vandaag slecht → verhoging blijft, met voorzichtige toelichting', () => {
    const s = suggest(args([sess('2026-12-01', 'bench', [[60, 10], [60, 10], [60, 10]])], { sleep: 1, energy: null, fatigue: null }));
    expect(s.rule).toBe('increase');
    expect(s.why).toContain('herstelcheck');
  });
});

describe('analyse', () => {
  it('samengestelde oefeningen tellen niet volledig mee voor secundaire spieren', () => {
    const m = muscleSets([sess('2026-12-01', 'bench', [[60, 10], [60, 10], [60, 10]])], D.exercises, '2026-12-01', '2026-12-07');
    expect(m.borst.direct).toBe(3);
    expect(m.triceps.indirect).toBe(1.5);
    expect(m.triceps.direct).toBe(0);
  });
  it('records worden herkend met datum', () => {
    const r = recordEvents([sess('2026-12-01', 'bench', [[60, 8]]), sess('2026-12-04', 'bench', [[62.5, 8]])], D.exercises);
    expect(r.find((x) => x.kind === 'gewicht')?.date).toBe('2026-12-04');
  });
  it('consistentie telt weken met het doel', () => {
    const c = consistency([sess('2026-12-07', 'bench', [[60, 8]]), sess('2026-12-10', 'bench', [[60, 8]])], 2, '2026-12-13');
    expect(c.hit).toBe(1);
    expect(c.streak).toBe(1);
  });
});

describe('planning', () => {
  it('opwarmsets op basis van werkgewicht, barbell minimaal 20 kg', () => {
    expect(warmups(100, 3, D.exercises.squat, D.settings).map((w) => w.weight)).toEqual([45, 65, 85]);
    expect(warmups(30, 2, D.exercises.squat, D.settings)[0].weight).toBe(20);
  });
  it('standaardschema past ongeveer in 60–75 minuten en kan inkorten', () => {
    expect(estimateMinutes(D.plans.A.items)).toBeLessThan(80);
    const skip = itemsToSkip(D.plans.A.items, 45);
    expect(skip.length).toBeGreaterThan(0);
    expect(D.plans.A.items.find((i) => i.id === skip[0])?.priority).toBeLessThanOrEqual(4);
  });
  it('standaardschema geeft geen hoge-belastingswaarschuwing', () => {
    expect(planWarnings(D).filter((w) => w.level === 'hoog')).toEqual([]);
  });
  it('nieuwe sessie vult vorig gewicht in, niet automatisch het verhoogde', () => {
    const data = { ...D, sessions: [sess('2026-12-01', 'bench', [[60, 8], [60, 8], [60, 8]])] };
    data.sessions[0].exercises[0].repMin = 5;
    const s = createSession({ ...data, settings: { ...data.settings, warmups: true } }, 'A', { recovery: null, skipIds: [] });
    const b = s.exercises.find((e) => e.exerciseId === 'bench')!;
    expect(b.suggestion?.rule).toBe('increase');
    expect(b.suggestion?.weight).toBe(62.5);
    expect(b.sets.filter((x) => x.kind === 'work').every((x) => x.weight === 60)).toBe(true);
    expect(b.sets.filter((x) => x.kind === 'warmup').length).toBe(2);
  });
  it('warming-upsets staan standaard uit: geen opwarmsets en kortere duur', () => {
    expect(D.settings.warmups).toBe(false);
    const s = createSession(D, 'A', { recovery: null, skipIds: [] });
    expect(s.exercises.flatMap((e) => e.sets).some((x) => x.kind === 'warmup')).toBe(false);
    expect(estimateMinutes(D.plans.A.items, false)).toBeLessThan(estimateMinutes(D.plans.A.items, true));
  });
});

describe('back-up', () => {
  it('export → controle → import is verliesvrij', () => {
    const data = { ...D, sessions: [sess('2026-12-01', 'bench', [[60, 10, 2]])] };
    const c = checkBackup(JSON.stringify(buildBackup(data)));
    expect(c.ok).toBe(true);
    expect(c.data?.sessions[0].exercises[0].sets[0]).toMatchObject({ weight: 60, reps: 10, rir: 2 });
  });
  it('ongeldige bestanden worden geweigerd', () => {
    expect(checkBackup('geen json').ok).toBe(false);
    expect(checkBackup('{"foo":1}').ok).toBe(false);
  });
  it('v1-back-up wordt herkend', () => {
    const c = checkBackup(JSON.stringify({ app: 'FitProgress', version: 1, workouts: [{ id: 'abc', date: '2026-12-01', type: 'A', ex: [{ id: 'bench', sets: [{ w: 60, r: 8, rir: 1 }] }] }] }));
    expect(c.ok).toBe(true);
    expect(c.data?.sessions).toHaveLength(1);
  });
});

describe('extra trainingen', () => {
  const withPlan = (s: Session, planId: Session['planId']) => ({ ...s, planId });
  it('rotatie A → B, en A → B → C als C aan staat', () => {
    const a = withPlan(sess('2026-12-01', 'bench', [[60, 8]]), 'A');
    const b = withPlan(sess('2026-12-03', 'bench', [[60, 8]]), 'B');
    expect(nextPlanId([a], { useC: false })).toBe('B');
    expect(nextPlanId([a, b], { useC: false })).toBe('A');
    expect(nextPlanId([a, b], { useC: true })).toBe('C');
  });
  it('vrije extra training verstoort de volgorde niet', () => {
    const a = withPlan(sess('2026-12-01', 'bench', [[60, 8]]), 'A');
    const x = withPlan(sess('2026-12-02', 'dbcurl', [[12, 12]]), 'X');
    expect(nextPlanId([a, x], { useC: false })).toBe('B');
  });
  it('vrije training krijgt ook advies op basis van eerdere prestaties', () => {
    const data = { ...D, sessions: [sess('2026-12-01', 'bench', [[60, 10], [60, 10], [60, 10]])] };
    const item = { ...defaultItem(D.exercises.bench, D.settings), repMin: 8, repMax: 10, sets: 3 };
    const s = createCustomSession(data, 'Borst extra', [item], null);
    expect(s.planId).toBe('X');
    expect(s.planName).toBe('Borst extra');
    expect(s.exercises[0].suggestion?.weight).toBe(62.5);
  });
  it('A + B + C samen geeft geen hoge-belastingswaarschuwing', () => {
    expect(planWarnings({ ...D, settings: { ...D.settings, useC: true } }).filter((w) => w.level === 'hoog')).toEqual([]);
    expect(estimateMinutes(D.plans.C.items)).toBeLessThan(76);
  });
  it('sjablonen en Training C gaan mee in de back-up', () => {
    const data = { ...D, templates: { list: [{ id: 't1', name: 'Armen', items: [defaultItem(D.exercises.dbcurl, D.settings)], updatedAt: 1 }], updatedAt: 1 } };
    const c = checkBackup(JSON.stringify(buildBackup(data)));
    expect(c.data?.templates.list[0].name).toBe('Armen');
    expect(c.data?.plans.C.items.length).toBe(D.plans.C.items.length);
  });
});

describe('back-upherinnering', () => {
  const DAY = 864e5;
  const s1 = sess('2026-11-01', 'bench', [[60, 8]]);
  const t0 = s1.startedAt;
  it('niet zonder trainingen, wel na 4 weken zonder back-up', () => {
    expect(backupDue({ settings: D.settings, sessions: [] }, t0 + 100 * DAY).due).toBe(false);
    expect(backupDue({ settings: D.settings, sessions: [s1] }, t0 + 27 * DAY).due).toBe(false);
    expect(backupDue({ settings: D.settings, sessions: [s1] }, t0 + 29 * DAY)).toEqual({ due: true, days: null });
  });
  it('telt vanaf de laatste back-up, respecteert uitstel en "uit"', () => {
    const st = { ...D.settings, lastBackupAt: t0 + 20 * DAY };
    expect(backupDue({ settings: st, sessions: [s1] }, t0 + 40 * DAY).due).toBe(false);
    expect(backupDue({ settings: st, sessions: [s1] }, t0 + 50 * DAY)).toEqual({ due: true, days: 30 });
    expect(backupDue({ settings: { ...st, backupSnoozeUntil: t0 + 55 * DAY }, sessions: [s1] }, t0 + 50 * DAY).due).toBe(false);
    expect(backupDue({ settings: { ...st, backupEveryDays: 0 }, sessions: [s1] }, t0 + 99 * DAY).due).toBe(false);
  });
});

describe('thuis en sportschool', () => {
  const plans = defaultPlans();
  it('thuisversies bevatten alleen rek/barbell/bank/dumbbells en de gekozen compounds', () => {
    for (const p of Object.values(plans)) for (const it of p.homeItems) expect(HOME_EQUIPMENT).toContain(D.exercises[it.exerciseId].equipment);
    const homeIds = new Set(Object.values(plans).flatMap((p) => p.homeItems.map((i) => i.exerciseId)));
    for (const id of ['squat', 'rdl', 'bench', 'bbohp', 'bbrow']) expect(homeIds.has(id)).toBe(true);
    expect(homeIds.has('deadlift')).toBe(false);
  });
  it('sportschool begint met barbell-compounds; machines alleen voor isolatie', () => {
    for (const p of Object.values(plans)) {
      expect(D.exercises[p.items[0].exerciseId].kind).toBe('compound');
      expect(p.items.filter((i) => ['machine', 'smith'].includes(D.exercises[i.exerciseId].equipment) && D.exercises[i.exerciseId].kind === 'compound').length).toBeLessThanOrEqual(1);
    }
    expect(plans.A.items.map((i) => i.exerciseId)).toContain('bbohp');
  });
  it('sessie op locatie: thuis krijgt thuisoefeningen en een titel met "thuis"', () => {
    const s = createSession(D, 'B', { recovery: null, skipIds: [], location: 'home' });
    expect(s.location).toBe('home');
    expect(s.exercises.map((e) => e.exerciseId)).toEqual(plans.B.homeItems.map((i) => i.exerciseId));
    expect(s.exercises.every((e) => availableAt(D.exercises[e.exerciseId], 'home'))).toBe(true);
  });
  it('voortgang loopt door tussen thuis en sportschool (zelfde oefening)', () => {
    const data = { ...D, sessions: [sess('2026-12-01', 'squat', [[80, 8], [80, 8], [80, 8]])] };
    const s = createSession(data, 'A', { recovery: null, skipIds: [], location: 'home' });
    expect(s.exercises.find((e) => e.exerciseId === 'squat')!.suggestion?.previousWeight).toBe(80);
  });
  it('upgrade: ongewijzigde oude schema\'s worden compound-schema\'s, aangepaste blijven', () => {
    const old = (ids: string, id: 'A' | 'B' | 'C') => ({ id, name: 'x', focus: '', updatedAt: 1, items: ids.split(',').map((e, i) => ({ id: 'o' + i, exerciseId: e, sets: 3, repMin: 8, repMax: 12, restSec: 90, warmupSets: 0, priority: 5 })) }) as unknown as typeof plans.A;
    const input = { A: old('squat,bench,cablerow,rdl,shouldermachine,dbcurl,pushdown,calf', 'A'), B: old('legpress,bench', 'B'), C: old('hacksquat,dbbench,dbrow,hipthrust,ohp,lyingcurl,facepull,cablecurl', 'C') };
    const up = upgradePlans(input, 0, 5);
    expect(up.plans.A.items.map((i) => i.exerciseId)).toEqual(plans.A.items.map((i) => i.exerciseId));
    expect(up.plans.B.items.map((i) => i.exerciseId)).toEqual(['legpress', 'bench']);
    expect(up.plans.B.homeItems.length).toBeGreaterThan(0);
    expect(planItems(input.B, 'home').length).toBeGreaterThan(0);
    expect(upgradePlans(up.plans, 2).changed).toEqual([]);
  });
  it('thuisschema\'s passen binnen 75 minuten en geven geen hoge belasting', () => {
    for (const p of Object.values(plans)) { expect(estimateMinutes(p.items)).toBeLessThan(76); expect(estimateMinutes(p.homeItems)).toBeLessThan(76); }
    expect(planWarnings({ ...D, settings: { ...D.settings, location: 'home', useC: true } }).filter((w) => w.level === 'hoog')).toEqual([]);
  });
});

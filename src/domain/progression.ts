import type { Exercise, Level, Recovery, Session, Settings, Suggestion } from './types';
import { doneSessions, workSets } from './analytics';
import { fmtNum } from './util';

/**
 * Regelgebaseerd progressive-overload-advies (dubbele progressie).
 *
 * Regel 1  Alle geplande werksets op of boven de bovenkant van het bereik  → gewicht omhoog.
 * Regel 2  Alle sets binnen het bereik, nog niet overal de bovenkant      → zelfde gewicht, meer herhalingen.
 * Regel 3  Eén training onder het minimum                                  → zelfde gewicht, minimum halen.
 * Regel 4  Twee of meer trainingen op rij onder het minimum                → ±10% lichter,
 *          of eerst herstel beoordelen als slaap/energie/vermoeidheid slecht waren.
 *
 * RIR en de herstelcheck worden alleen gebruikt om de uitleg te nuanceren; ze veranderen de
 * regel nooit naar een zwaarder advies. Het advies wordt nooit automatisch toegepast:
 * de gebruiker bevestigt het zelf in het trainingsscherm.
 */

export const TARGET_RIR: Record<Level, string> = { beginner: '2–3', gemiddeld: '1–2', gevorderd: '0–2' };

export function stepFor(ex: Exercise, s: Settings) {
  return s.steps[ex.equipment] || 2.5;
}

/** Verhoging voor deze oefening, afgerond op wat het apparaat kan. */
export function incrementFor(ex: Exercise, s: Settings) {
  const base = ex.increment != null && ex.increment > 0 ? ex.increment : ex.bodyPart === 'lower' ? s.incLower : s.incUpper;
  const step = stepFor(ex, s);
  return Math.max(step, roundToStep(base, step));
}

export const roundToStep = (w: number, step: number, mode: 'near' | 'down' | 'up' = 'near') => {
  const q = w / step;
  const r = mode === 'down' ? Math.floor(q + 1e-9) : mode === 'up' ? Math.ceil(q - 1e-9) : Math.round(q);
  return Math.max(0, Math.round(r * step * 100) / 100);
};

export const poorRecovery = (r: Recovery | null | undefined) =>
  !!r && ((r.sleep != null && r.sleep <= 2) || (r.energy != null && r.energy <= 2) || (r.fatigue != null && r.fatigue >= 4));

export function describeSets(sets: { weight: number; reps: number }[]) {
  if (!sets.length) return '';
  const same = sets.every((s) => s.weight === sets[0].weight);
  return same
    ? `${fmtNum(sets[0].weight)} kg × ${sets.map((s) => s.reps).join(', ')}`
    : sets.map((s) => `${fmtNum(s.weight)}×${s.reps}`).join(', ');
}

interface Entry { session: Session; plannedSets: number; sets: { weight: number; reps: number; rir: number | null }[] }

function entries(sessions: Session[], exerciseId: string): Entry[] {
  const out: Entry[] = [];
  for (const s of doneSessions(sessions).reverse()) {
    for (const e of s.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      const ws = workSets(e);
      if (ws.length) out.push({ session: s, plannedSets: e.plannedSets, sets: ws.map((x) => ({ weight: x.weight, reps: x.reps, rir: x.rir })) });
    }
  }
  return out; // nieuwste eerst
}

export interface SuggestInput {
  exercise: Exercise;
  repMin: number;
  repMax: number;
  plannedSets: number;
  sessions: Session[];
  settings: Settings;
  recoveryToday?: Recovery | null;
}

export function suggest({ exercise: ex, repMin, repMax, plannedSets, sessions, settings, recoveryToday }: SuggestInput): Suggestion {
  const hist = entries(sessions, ex.id);
  const rirTxt = TARGET_RIR[settings.level];
  if (!hist.length) {
    return {
      rule: 'start', weight: null, reps: repMin, previous: null, previousWeight: null,
      title: 'Nieuwe oefening: kies een startgewicht',
      why: `Je hebt deze oefening nog niet gelogd. Kies een gewicht waarmee je ${repMin}–${repMax} herhalingen haalt met nog ${rirTxt === '0–2' ? '1–2' : rirTxt} herhalingen in reserve (RIR). Vanaf de volgende training rekent FitProgress het advies voor je uit.`,
    };
  }
  const last = hist[0];
  const assisted = !!ex.assisted;
  const W = assisted ? Math.min(...last.sets.map((s) => s.weight)) : Math.max(...last.sets.map((s) => s.weight));
  const atW = last.sets.filter((s) => s.weight === W);
  const minR = Math.min(...atW.map((s) => s.reps));
  const rirs = last.sets.map((s) => s.rir).filter((x): x is number => x != null);
  const avgRir = rirs.length ? rirs.reduce((a, b) => a + b, 0) / rirs.length : null;
  const previous = describeSets(last.sets);
  const step = stepFor(ex, settings);
  const inc = incrementFor(ex, settings);
  const planned = Math.max(1, Math.min(plannedSets, last.plannedSets || plannedSets));
  const recNote = poorRecovery(recoveryToday)
    ? ' Je herstelcheck van vandaag is minder goed: twijfel je, houd dan het gewicht van vorige keer aan en train op RIR 2. De verhoging loopt niet weg.'
    : '';
  const base = { previous, previousWeight: W };

  // Regel 1: bovenkant gehaald bij alle geplande sets
  if (atW.length >= planned && atW.every((s) => s.reps >= repMax)) {
    const nw = roundToStep(assisted ? Math.max(0, W - inc) : W + inc, step);
    const incSrc = ex.increment ? 'eigen verhoging voor deze oefening' : ex.bodyPart === 'lower' ? 'standaard voor onderlichaam' : 'standaard voor bovenlichaam';
    let why = `Vorige training haalde je bij ${atW.length === 1 ? 'je set' : `alle ${atW.length} sets`} minimaal ${repMax} herhalingen met ${fmtNum(W)} kg, de bovenkant van je doel (${repMin}–${repMax}). `
      + (assisted
        ? `Bij deze machine betekent minder hulp meer zwaarte: ga naar ${fmtNum(nw)} kg hulp (−${fmtNum(inc)} kg).`
        : `Volgende stap: ${fmtNum(nw)} kg (+${fmtNum(inc)} kg, ${incSrc}${inc !== (ex.bodyPart === 'lower' ? settings.incLower : settings.incUpper) && !ex.increment ? `, afgerond op de kleinste stap van ${fmtNum(step)} kg voor dit apparaat` : ''}).`)
      + ` Begin rond ${repMin} herhalingen en bouw weer op.`;
    if (avgRir != null && avgRir >= 3) why += ` Je gaf gemiddeld RIR ${fmtNum(Math.round(avgRir * 10) / 10)} aan: er zat nog ruim reserve in.`;
    else if (avgRir != null && avgRir < 0.5) why += ' Je zat wel tegen je limiet aan (RIR 0). Lukt de nieuwe stap niet netjes, blijf dan nog één training op het oude gewicht.';
    return { ...base, rule: 'increase', weight: nw, reps: repMin, title: `Goed gedaan! Probeer ${fmtNum(nw)} kg`, why: why + recNote };
  }

  // Regel 2: binnen het bereik
  if (minR >= repMin) {
    const target = Math.min(repMax, minR + 1);
    let why = `Je zit binnen je doelbereik (${repMin}–${repMax}), maar haalde nog niet bij alle ${planned} sets ${repMax} herhalingen. Blijf op ${fmtNum(W)} kg en probeer per set één herhaling meer (doel: ${target}). Haal je bij alle sets ${repMax}, dan adviseert de app een verhoging.`;
    if (atW.length < planned) why = `Vorige keer deed je ${atW.length} van de ${planned} geplande sets op ${fmtNum(W)} kg. Blijf op dit gewicht en maak alle sets af voordat je verhoogt.`;
    if (avgRir != null && avgRir >= 3) why += ` Je gaf RIR ${fmtNum(Math.round(avgRir))} aan: ga dichter naar je grens (RIR ${rirTxt}) voor een sterkere prikkel.`;
    return { ...base, rule: 'hold', weight: W, reps: target, title: `Houd ${fmtNum(W)} kg aan, mik op ${target} herhalingen`, why: why + recNote };
  }

  // Regel 3/4: onder het minimum
  let streak = 0;
  const poorDays: string[] = [];
  for (const h of hist) {
    const hw = assisted ? Math.min(...h.sets.map((s) => s.weight)) : Math.max(...h.sets.map((s) => s.weight));
    const hmin = Math.min(...h.sets.filter((s) => s.weight === hw).map((s) => s.reps));
    const sameOrHeavier = assisted ? hw <= W : hw >= W;
    if (hmin < repMin && sameOrHeavier) {
      streak++;
      if (poorRecovery(h.session.recovery)) poorDays.push(h.session.date);
    } else break;
  }
  if (streak >= 2) {
    if (poorDays.length || poorRecovery(recoveryToday)) {
      return {
        ...base, rule: 'recover', weight: W, reps: repMin, title: 'Beoordeel eerst je herstel',
        why: `${streak} trainingen op rij haalde je niet het minimum van ${repMin} herhalingen met ${fmtNum(W)} kg. Je gaf toen ook een minder goed herstel aan (slaap, energie of vermoeidheid). Houd ${fmtNum(W)} kg aan, train op RIR 2 en kijk eerst naar slaap, voeding en stress. Blijft het daarna lastig, verlaag dan het gewicht met ±10%.`,
      };
    }
    const nw = roundToStep(assisted ? W * 1.1 : W * 0.9, step, assisted ? 'up' : 'down');
    return {
      ...base, rule: 'decrease', weight: nw, reps: repMin + 1, title: `Verlaag naar ${fmtNum(nw)} kg`,
      why: `${streak} trainingen op rij haalde je niet het minimum van ${repMin} herhalingen met ${fmtNum(W)} kg. Ga ±10% ${assisted ? 'meer hulp' : 'lichter'} naar ${fmtNum(nw)} kg, train met strakke techniek en bouw opnieuw op. Controleer ook je herstel: slaap, voeding en stress.`,
    };
  }
  return {
    ...base, rule: 'hold', weight: W, reps: repMin, title: `Houd ${fmtNum(W)} kg aan, haal minimaal ${repMin}`,
    why: `Vorige keer haalde je bij een set ${minR} herhalingen, onder je minimum van ${repMin}. Blijf op ${fmtNum(W)} kg en probeer bij alle sets minstens ${repMin} te halen. Lukt dat de volgende training weer niet, dan adviseert de app om het gewicht te verlagen of je herstel te beoordelen.${recNote}`,
  };
}

/** Opwarmsets op basis van het werkgewicht. Tellen niet mee voor volume en progressie. */
export function warmups(workWeight: number | null, count: number, ex: Exercise, s: Settings): { weight: number | null; reps: number }[] {
  if (count <= 0) return [];
  const schemes: Record<number, [number, number][]> = {
    1: [[0.6, 8]],
    2: [[0.5, 8], [0.75, 4]],
    3: [[0.45, 8], [0.65, 5], [0.85, 3]],
    4: [[0.4, 10], [0.55, 6], [0.7, 4], [0.85, 2]],
  };
  const sch = schemes[Math.min(4, count)];
  const step = stepFor(ex, s);
  const min = ex.equipment === 'barbell' ? 20 : 0;
  return sch.map(([f, r]) => ({
    weight: workWeight == null || ex.assisted ? null : Math.max(min, roundToStep(workWeight * f, step)),
    reps: r,
  }));
}

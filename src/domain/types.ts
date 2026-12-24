// Kernmodel van FitProgress. Alle entiteiten hebben een id en updatedAt,
// zodat ze later eenvoudig met een server te synchroniseren zijn
// (last-writer-wins per entiteit, verwijderen via `deleted`).

export type Muscle =
  | 'borst' | 'rug' | 'schouders' | 'biceps' | 'triceps'
  | 'quadriceps' | 'hamstrings' | 'bilspieren' | 'kuiten' | 'buikspieren';

export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'smith' | 'bodyweight';
/** Waar je traint: in de sportschool of thuis. */
export type Location = 'gym' | 'home';
export const LOCATION_LABEL: Record<Location, string> = { gym: 'Sportschool', home: 'Thuis' };
export type BodyPart = 'upper' | 'lower';
export type Kind = 'compound' | 'isolation';
export type Level = 'beginner' | 'gemiddeld' | 'gevorderd';
export type PlanId = 'A' | 'B' | 'C';
/** 'X' = vrije extra training (geen vast schema). */
export type SessionPlanId = PlanId | 'X';

export interface Exercise {
  id: string;
  name: string;
  primary: Muscle;
  secondary: Muscle[];
  equipment: Equipment;
  bodyPart: BodyPart;
  kind: Kind;
  /** Ids van oefeningen met (zoveel mogelijk) hetzelfde bewegingspatroon. */
  alternatives: string[];
  cue?: string;
  /** Eigen gewichtsverhoging in kg; leeg = standaard uit instellingen. */
  increment?: number | null;
  /** Bij assisted-machines betekent minder gewicht méér zwaarte. */
  assisted?: boolean;
  custom?: boolean;
  /** Verwijderde eigen oefening: verborgen, maar geschiedenis blijft leesbaar. */
  hidden?: boolean;
  updatedAt: number;
}

export interface PlanItem {
  id: string;
  exerciseId: string;
  sets: number;
  repMin: number;
  repMax: number;
  restSec: number;
  warmupSets: number;
  /** Lager = eerder weglaten bij tijdgebrek. */
  priority: number;
}

export interface Plan {
  id: PlanId;
  name: string;
  focus: string;
  /** Oefeningen in de sportschool. */
  items: PlanItem[];
  /** Oefeningen thuis (squat rek, barbell, bank, dumbbells). */
  homeItems: PlanItem[];
  updatedAt: number;
}

export interface Settings {
  level: Level;
  availableMinutes: number;
  weeklyGoal: number;
  incUpper: number;
  incLower: number;
  /** Kleinste beschikbare gewichtsstap per apparaattype (afronding). */
  steps: Record<Equipment, number>;
  restCompound: number;
  restIsolation: number;
  sound: boolean;
  vibrate: boolean;
  syncAccount: boolean;
  /** Training C meenemen in de vaste rotatie (A → B → C). */
  useC: boolean;
  /** Warming-upsets per oefening tonen en meetellen. */
  warmups: boolean;
  /** Laatst gekozen trainingsplek. */
  location: Location;
  /** Bij het opstarten vragen waar je traint. */
  askLocation: boolean;
  /** Versie van de standaardschema's waarnaar al is bijgewerkt. */
  planVersion: number;
  /** Herinnering voor een back-up: om de hoeveel dagen (0 = uit). */
  backupEveryDays: number;
  /** Moment van de laatste export (ms), 0 = nog nooit. */
  lastBackupAt: number;
  /** Herinnering uitgesteld tot (ms). */
  backupSnoozeUntil: number;
  /** Welkomstuitleg gezien. */
  onboarded: boolean;
  updatedAt: number;
}

export type SetKind = 'warmup' | 'work';

export interface SetLog {
  id: string;
  kind: SetKind;
  weight: number | null;
  reps: number | null;
  rir: number | null;
  done: boolean;
  doneAt?: number;
}

export type RuleType = 'start' | 'increase' | 'hold' | 'decrease' | 'recover';

/** Het advies wordt los van de prestatie bewaard. */
export interface Suggestion {
  rule: RuleType;
  weight: number | null;
  reps: number;
  title: string;
  why: string;
  previous: string | null;
  previousWeight: number | null;
}

export interface SessionExercise {
  id: string;
  exerciseId: string;
  planItemId?: string;
  plannedSets: number;
  repMin: number;
  repMax: number;
  restSec: number;
  suggestion: Suggestion | null;
  /** Gebruiker heeft het voorgestelde gewicht bevestigd. */
  acceptedSuggestion?: boolean;
  sets: SetLog[];
  note: string;
  skipped?: boolean;
}

export interface Recovery {
  sleep: number | null;    // 1 (slecht) – 5 (uitstekend)
  energy: number | null;   // 1 (laag) – 5 (hoog)
  fatigue: number | null;  // 1 (fris) – 5 (zeer vermoeid)
}

export interface Session {
  id: string;
  planId: SessionPlanId;
  planName: string;
  date: string; // YYYY-MM-DD (lokale datum)
  startedAt: number;
  endedAt: number | null;
  status: 'active' | 'done';
  exercises: SessionExercise[];
  note: string;
  recovery: Recovery | null;
  current: number; // index van de oefening die open staat
  /** Waar de training plaatsvond (ontbreekt bij oudere trainingen = sportschool). */
  location?: Location;
  updatedAt: number;
  deleted?: boolean;
}

/** Opgeslagen vrije training om later te hergebruiken. */
export interface Template {
  id: string;
  name: string;
  items: PlanItem[];
  updatedAt: number;
}

export interface AppData {
  settings: Settings;
  plans: Record<PlanId, Plan>;
  templates: { list: Template[]; updatedAt: number };
  exercises: Record<string, Exercise>;
  sessions: Session[];
}

export const MUSCLES: Muscle[] = [
  'borst', 'rug', 'schouders', 'biceps', 'triceps',
  'quadriceps', 'hamstrings', 'bilspieren', 'kuiten', 'buikspieren',
];

export const MUSCLE_LABEL: Record<Muscle, string> = {
  borst: 'Borst', rug: 'Rug', schouders: 'Schouders', biceps: 'Biceps', triceps: 'Triceps',
  quadriceps: 'Quadriceps', hamstrings: 'Hamstrings', bilspieren: 'Bilspieren',
  kuiten: 'Kuiten', buikspieren: 'Buikspieren',
};

export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  barbell: 'Barbell', dumbbell: 'Dumbbells', machine: 'Machine', cable: 'Kabel',
  smith: 'Smith machine', bodyweight: 'Lichaamsgewicht',
};

export const LEVEL_LABEL: Record<Level, string> = {
  beginner: 'Beginner', gemiddeld: 'Gemiddeld', gevorderd: 'Gevorderd',
};

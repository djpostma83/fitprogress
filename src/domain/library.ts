import type { AppData, BodyPart, Equipment, Exercise, Kind, Muscle, Plan, PlanItem, Settings } from './types';

// Ids zijn gelijk aan die van FitProgress v1, zodat oude trainingen blijven kloppen.
type Def = [id: string, name: string, primary: Muscle, secondary: Muscle[], eq: Equipment, part: BodyPart, kind: Kind, cue: string, extra?: Partial<Exercise>];

const DEFS: Def[] = [
  // Squat-patroon
  ['squat', 'Barbell Back Squat', 'quadriceps', ['bilspieren', 'buikspieren'], 'barbell', 'lower', 'compound', 'Borst omhoog, knieën in lijn met je tenen, zak tot minimaal parallel. Adem in en span je romp aan vóór elke herhaling.'],
  ['legpress', 'Leg Press', 'quadriceps', ['bilspieren'], 'machine', 'lower', 'compound', 'Voeten op heupbreedte, onderrug blijft tegen het kussen. Zak tot ±90° kniehoek en strek niet volledig op slot.'],
  ['hacksquat', 'Hack Squat', 'quadriceps', ['bilspieren'], 'machine', 'lower', 'compound', 'Rug tegen het kussen, voeten midden op de plaat, diep zakken met gecontroleerd tempo.'],
  ['smithsquat', 'Smith Machine Squat', 'quadriceps', ['bilspieren'], 'smith', 'lower', 'compound', 'Voeten iets vóór de stang, gecontroleerd zakken tot parallel, krachtig omhoog.'],
  // Horizontaal duwen
  ['bench', 'Barbell Bench Press', 'borst', ['triceps', 'schouders'], 'barbell', 'upper', 'compound', 'Schouderbladen naar achter en omlaag, voeten stevig op de grond. Stang zakt naar onderkant borst, ellebogen ±45°.'],
  ['chestpress', 'Chest Press Machine', 'borst', ['triceps', 'schouders'], 'machine', 'upper', 'compound', 'Handgrepen op borsthoogte, schouderbladen tegen de rugleuning, 2 seconden terug.'],
  ['dbbench', 'Dumbbell Bench Press', 'borst', ['triceps', 'schouders'], 'dumbbell', 'upper', 'compound', 'Diepe stretch onderin, dumbbells boven de borst samenbrengen. Gewicht = per dumbbell.'],
  ['smithbench', 'Smith Machine Bench Press', 'borst', ['triceps', 'schouders'], 'smith', 'upper', 'compound', 'Bank zo plaatsen dat de stang op de onderkant van je borst landt. Gecontroleerd zakken.'],
  // Schuin duwen
  ['incdb', 'Incline Dumbbell Press', 'borst', ['schouders', 'triceps'], 'dumbbell', 'upper', 'compound', 'Bank op 30°, dumbbells zakken tot naast de borst. Gewicht = per dumbbell.'],
  ['incsmith', 'Incline Smith Press', 'borst', ['schouders', 'triceps'], 'smith', 'upper', 'compound', 'Bank op 30°, stang zakt naar je bovenborst.'],
  ['incmachine', 'Incline Chest Press Machine', 'borst', ['schouders', 'triceps'], 'machine', 'upper', 'compound', 'Handgrepen net onder schouderhoogte, schouderbladen tegen de leuning.'],
  // Horizontaal trekken
  ['cablerow', 'Seated Cable Row', 'rug', ['biceps'], 'cable', 'upper', 'compound', 'Rechte rug, trek de handgreep naar je navel en knijp je schouderbladen samen. Niet zwaaien met je romp.'],
  ['rowmachine', 'Seated Row Machine', 'rug', ['biceps'], 'machine', 'upper', 'compound', 'Borst tegen het kussen, ellebogen langs je lichaam naar achter.'],
  ['dbrow', 'One-Arm Dumbbell Row', 'rug', ['biceps'], 'dumbbell', 'upper', 'compound', 'Knie en hand op de bank, trek de dumbbell richting je heup.'],
  // Verticaal trekken
  ['pulldown', 'Lat Pulldown', 'rug', ['biceps'], 'cable', 'upper', 'compound', 'Iets breder dan schouderbreedte, trek naar je bovenborst, ellebogen richting je heupen.'],
  ['pulldownalt', 'Lat Pulldown Machine (plate/selectorized)', 'rug', ['biceps'], 'machine', 'upper', 'compound', 'Dijen stevig onder het kussen, trek de handgrepen naar je bovenborst.'],
  ['assistpull', 'Assisted Pull-up', 'rug', ['biceps'], 'machine', 'upper', 'compound', 'Let op: het gewicht is hulp. Minder gewicht = zwaarder. Volledig uithangen onderin.', { assisted: true }],
  ['pullup', 'Pull-up', 'rug', ['biceps'], 'bodyweight', 'upper', 'compound', 'Noteer extra gewicht (0 = lichaamsgewicht). Volledig uithangen, borst naar de stang.'],
  // Heup-scharnier
  ['rdl', 'Romanian Deadlift', 'hamstrings', ['bilspieren', 'rug'], 'barbell', 'lower', 'compound', 'Lichte kniebuiging, heupen naar achter, stang langs je benen. Stop zodra je rug wil krommen.'],
  ['dbrdl', 'Dumbbell Romanian Deadlift', 'hamstrings', ['bilspieren', 'rug'], 'dumbbell', 'lower', 'compound', 'Dumbbells dicht langs je benen, heupen naar achter, voel de stretch in je hamstrings.'],
  ['smithrdl', 'Smith Machine RDL', 'hamstrings', ['bilspieren', 'rug'], 'smith', 'lower', 'compound', 'Sta iets achter de stang zodat hij langs je benen glijdt; neutrale rug.'],
  // Verticaal duwen
  ['shouldermachine', 'Shoulder Press Machine', 'schouders', ['triceps'], 'machine', 'upper', 'compound', 'Handgrepen op schouderhoogte, onderrug tegen de leuning.'],
  ['ohp', 'Seated Dumbbell Shoulder Press', 'schouders', ['triceps'], 'dumbbell', 'upper', 'compound', 'Rugleuning bijna rechtop, dumbbells tot oorhoogte zakken. Gewicht = per dumbbell.'],
  ['smithohp', 'Smith Machine Shoulder Press', 'schouders', ['triceps'], 'smith', 'upper', 'compound', 'Bank rechtop, stang zakt tot kinhoogte.'],
  // Biceps
  ['dbcurl', 'Dumbbell Biceps Curl', 'biceps', [], 'dumbbell', 'upper', 'isolation', 'Ellebogen stil naast je lichaam, draai je pols naar buiten tijdens het omhoog komen.'],
  ['cablecurl', 'Cable Biceps Curl', 'biceps', [], 'cable', 'upper', 'isolation', 'Constante spanning, geen zwaai vanuit je rug.'],
  ['bicepsmachine', 'Biceps Curl Machine', 'biceps', [], 'machine', 'upper', 'isolation', 'Ellebogen op het kussen in lijn met het draaipunt.'],
  // Triceps
  ['pushdown', 'Cable Triceps Pushdown', 'triceps', [], 'cable', 'upper', 'isolation', 'Ellebogen tegen je zij, alleen je onderarmen bewegen.'],
  ['ohtri', 'Overhead Cable Triceps Extension', 'triceps', [], 'cable', 'upper', 'isolation', 'Ellebogen naast je hoofd, volledige stretch achter je hoofd.'],
  ['tricepsmachine', 'Triceps Extension Machine', 'triceps', [], 'machine', 'upper', 'isolation', 'Ellebogen op het kussen, volledig strekken.'],
  // Hamstring-curl
  ['legcurl', 'Seated Leg Curl', 'hamstrings', [], 'machine', 'lower', 'isolation', 'Bovenbeenkussen stevig vast, 2–3 seconden terug.'],
  ['lyingcurl', 'Lying Leg Curl', 'hamstrings', [], 'machine', 'lower', 'isolation', 'Heupen op het kussen houden, volledig buigen.'],
  // Lateral raise
  ['latraise', 'Dumbbell Lateral Raise', 'schouders', [], 'dumbbell', 'upper', 'isolation', 'Leid met je ellebogen, niet zwaaien, langzaam zakken. Gewicht = per dumbbell.'],
  ['cablelatraise', 'Cable Lateral Raise', 'schouders', [], 'cable', 'upper', 'isolation', 'Kabel achter je lichaam, arm licht gebogen, til tot schouderhoogte.'],
  ['latraisemachine', 'Lateral Raise Machine', 'schouders', [], 'machine', 'upper', 'isolation', 'Ellebogen tegen de kussens, til tot schouderhoogte.'],
  // Kuiten
  ['calf', 'Standing Calf Raise (Smith)', 'kuiten', [], 'smith', 'lower', 'isolation', 'Voorvoeten op een step, 1 seconde pauze onderin en bovenin.'],
  ['lpcalf', 'Calf Press op Leg Press', 'kuiten', [], 'machine', 'lower', 'isolation', 'Alleen je voorvoeten op de plaat, volledige bewegingsuitslag.'],
  ['seatedcalf', 'Seated Calf Raise', 'kuiten', [], 'machine', 'lower', 'isolation', 'Kussen op je knieën, diepe stretch onderin.'],
  // Buik
  ['cablecrunch', 'Cable Crunch', 'buikspieren', [], 'cable', 'upper', 'isolation', 'Op je knieën, rol je ribben naar je bekken; je heupen bewegen niet.'],
  ['abmachine', 'Ab Crunch Machine', 'buikspieren', [], 'machine', 'upper', 'isolation', 'Langzaam, adem uit tijdens het indraaien.'],
  // Overige (v1 en extra)
  ['legext', 'Leg Extension', 'quadriceps', [], 'machine', 'lower', 'isolation', '1 seconde vasthouden bovenin, 2–3 seconden zakken.'],
  ['hipthrust', 'Smith Machine Hip Thrust', 'bilspieren', ['hamstrings'], 'smith', 'lower', 'compound', 'Bovenrug op de bank, kin naar je borst, knijp je billen bovenin 1 seconde aan.'],
  ['bbhipthrust', 'Barbell Hip Thrust', 'bilspieren', ['hamstrings'], 'barbell', 'lower', 'compound', 'Gebruik een pad op de stang, scheenbenen verticaal bovenin.'],
  ['facepull', 'Face Pull', 'schouders', ['rug'], 'cable', 'upper', 'isolation', 'Touw op ooghoogte, trek naar je gezicht en draai je handen naar buiten.'],
  ['reversefly', 'Reverse Fly Machine', 'schouders', ['rug'], 'machine', 'upper', 'isolation', 'Armen licht gebogen, open tot in lijn met je lichaam.'],
  ['lpcalf2', 'Calf Raise Machine', 'kuiten', [], 'machine', 'lower', 'isolation', 'Volledige bewegingsuitslag, pauze onderin.'],
];

/** Groepen met hetzelfde bewegingspatroon; elke oefening krijgt de andere leden als alternatief. */
const GROUPS: string[][] = [
  ['squat', 'legpress', 'hacksquat', 'smithsquat'],
  ['bench', 'chestpress', 'dbbench', 'smithbench'],
  ['incdb', 'incsmith', 'incmachine', 'chestpress'],
  ['cablerow', 'rowmachine', 'dbrow'],
  ['pulldown', 'assistpull', 'pullup', 'pulldownalt'],
  ['rdl', 'dbrdl', 'smithrdl'],
  ['shouldermachine', 'ohp', 'smithohp'],
  ['dbcurl', 'cablecurl', 'bicepsmachine'],
  ['pushdown', 'ohtri', 'tricepsmachine'],
  ['legcurl', 'lyingcurl'],
  ['latraise', 'cablelatraise', 'latraisemachine'],
  ['calf', 'lpcalf', 'seatedcalf', 'lpcalf2'],
  ['cablecrunch', 'abmachine'],
  ['hipthrust', 'bbhipthrust'],
  ['facepull', 'reversefly'],
];

export function defaultExercises(now = 0): Record<string, Exercise> {
  const out: Record<string, Exercise> = {};
  for (const [id, name, primary, secondary, equipment, bodyPart, kind, cue, extra] of DEFS) {
    out[id] = { id, name, primary, secondary, equipment, bodyPart, kind, cue, alternatives: [], increment: null, updatedAt: now, ...extra };
  }
  for (const g of GROUPS) for (const id of g) {
    const e = out[id];
    if (e) e.alternatives = [...new Set([...e.alternatives, ...g.filter((x) => x !== id)])];
  }
  return out;
}

let n = 0;
const item = (exerciseId: string, sets: number, repMin: number, repMax: number, restSec: number, warmupSets: number, priority: number): PlanItem =>
  ({ id: `p${++n}`, exerciseId, sets, repMin, repMax, restSec, warmupSets, priority });

/**
 * De schema's uit de briefing, met één optimalisatie: Training A krijgt 2 sets
 * calf raises, zodat ook de kuiten twee keer per week een prikkel krijgen.
 * Buikspieren worden in A indirect getraind (squat en RDL) en in B direct.
 */
export function defaultPlans(now = 0): Record<'A' | 'B' | 'C', Plan> {
  n = 0;
  return {
    A: {
      id: 'A', name: 'Kracht', updatedAt: now,
      focus: 'Zware basisoefeningen in lage herhalingsbereiken met lange rust. Bouwt vooral kracht op.',
      items: [
        item('squat', 3, 5, 8, 150, 3, 10),
        item('bench', 3, 5, 8, 150, 2, 10),
        item('cablerow', 3, 6, 10, 150, 1, 9),
        item('rdl', 2, 8, 10, 120, 1, 8),
        item('shouldermachine', 2, 8, 12, 120, 1, 7),
        item('dbcurl', 2, 10, 15, 75, 0, 4),
        item('pushdown', 2, 10, 15, 75, 0, 4),
        item('calf', 2, 10, 15, 60, 0, 3),
      ],
    },
    B: {
      id: 'B', name: 'Hypertrofie', updatedAt: now,
      focus: 'Meer herhalingen en isolatiewerk met kortere rust. Richt zich vooral op spiergroei.',
      items: [
        item('legpress', 3, 8, 12, 150, 2, 10),
        item('pulldown', 3, 8, 12, 120, 1, 9),
        item('incdb', 3, 8, 12, 120, 2, 9),
        item('legcurl', 2, 10, 15, 90, 0, 6),
        item('latraise', 2, 12, 15, 60, 0, 5),
        item('calf', 3, 10, 15, 60, 0, 4),
        item('cablecrunch', 2, 12, 15, 60, 0, 3),
      ],
    },
    C: {
      id: 'C', name: 'Full-body mix', updatedAt: now,
      focus: 'Optionele derde training: andere varianten in een gemiddeld herhalingsbereik, voor extra volume zonder de zwaarste belasting.',
      items: [
        item('hacksquat', 3, 6, 10, 150, 2, 10),
        item('dbbench', 3, 8, 12, 120, 1, 9),
        item('dbrow', 3, 8, 12, 120, 0, 9),
        item('hipthrust', 3, 8, 12, 120, 1, 7),
        item('ohp', 2, 8, 12, 120, 1, 7),
        item('lyingcurl', 2, 10, 15, 75, 0, 5),
        item('facepull', 2, 12, 15, 60, 0, 4),
        item('cablecurl', 2, 10, 15, 60, 0, 3),
      ],
    },
  };
}

export function defaultSettings(now = 0): Settings {
  return {
    level: 'gemiddeld',
    availableMinutes: 75,
    weeklyGoal: 2,
    incUpper: 2.5,
    incLower: 5,
    steps: { barbell: 2.5, dumbbell: 2, machine: 2.5, cable: 2.5, smith: 2.5, bodyweight: 2.5 },
    restCompound: 150,
    restIsolation: 75,
    sound: true,
    vibrate: true,
    syncAccount: true,
    onboarded: false,
    useC: false,
    backupEveryDays: 28,
    lastBackupAt: 0,
    backupSnoozeUntil: 0,
    updatedAt: now,
  };
}

export function defaultData(): AppData {
  return { settings: defaultSettings(), plans: defaultPlans(), templates: { list: [], updatedAt: 0 }, exercises: defaultExercises(), sessions: [] };
}

/** Oude/aangepaste data aanvullen met oefeningen die later aan de bibliotheek zijn toegevoegd. */
export function withLibrary(ex: Record<string, Exercise>): Record<string, Exercise> {
  const base = defaultExercises();
  return { ...base, ...ex };
}

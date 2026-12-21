export const pad = (n: number) => String(n).padStart(2, '0');

/** Lokale datum als YYYY-MM-DD (nooit via toISOString: dat is UTC). */
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => ymd(new Date());
export const parseDate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
export const addDays = (s: string, n: number) => {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
export const dayDiff = (a: string, b: string) => Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 864e5);
/** Maandag van de week waarin de datum valt. */
export const weekStart = (s: string) => {
  const d = parseDate(s);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return ymd(d);
};

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const nf = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 2 });
const nf1 = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 1 });
export const fmtNum = (n: number) => nf.format(n);
export const fmt1 = (n: number) => nf1.format(n);
export const fmtKg = (n: number | null | undefined) => (n == null ? '–' : `${nf.format(n)} kg`);
export const fmtDate = (s: string) =>
  parseDate(s).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' });
export const fmtDateLong = (s: string) =>
  parseDate(s).toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const fmtShort = (s: string) => parseDate(s).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
export const mmss = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
};
export const fmtDuration = (min: number) =>
  min >= 60 ? `${Math.floor(min / 60)} u ${pad(Math.round(min % 60))} min` : `${Math.round(min)} min`;

/** Leest een getal met komma of punt; leeg of ongeldig = null. */
export const parseNum = (v: string): number | null => {
  const t = v.trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
export const roundTo = (n: number, step: number) => (step > 0 ? Math.round(n / step) * step : n);
export const deepClone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

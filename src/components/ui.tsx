import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { fmtNum, parseNum } from '../domain/util';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const vcls: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink hover:brightness-110 border-accent',
  secondary: 'bg-surface2 text-ink border-line hover:border-mute',
  ghost: 'bg-transparent text-ink border-transparent hover:bg-surface2',
  danger: 'bg-transparent text-danger border-line hover:border-danger',
};

export function Button({ variant = 'secondary', size = 'md', className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  const s = { sm: 'min-h-10 px-3 text-sm', md: 'min-h-11 px-4 text-[15px]', lg: 'min-h-13 px-5 text-base', xl: 'min-h-16 px-6 text-lg' }[size];
  return <button type="button" {...p} className={`inline-flex items-center justify-center gap-2 rounded-xl border font-semibold transition disabled:opacity-40 disabled:pointer-events-none ${vcls[variant]} ${s} ${className}`} />;
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl bg-surface p-4 sm:p-5 ${className}`}>{children}</div>;
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="mb-3 mt-8 flex items-end justify-between gap-3"><h2 className="text-xl sm:text-2xl">{children}</h2>{action}</div>;
}

export function Badge({ children, tone = 'default' }: { children: ReactNode; tone?: 'default' | 'accent' | 'warn' | 'danger' | 'blue' }) {
  const t = { default: 'bg-surface2 text-mute', accent: 'bg-accent-soft text-accent', warn: 'bg-warn/15 text-warn', danger: 'bg-danger/15 text-danger', blue: 'bg-blue/15 text-blue' }[tone];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[13px] font-semibold ${t}`}>{children}</span>;
}

export function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button key={String(o.value)} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}
          className={`min-h-11 rounded-xl border px-4 text-[15px] font-semibold transition ${o.value === value ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface2 text-ink hover:border-mute'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Getalinvoer met grote −/+ knoppen; accepteert komma's. */
export function Stepper({ value, onChange, step, min = 0, max = 1000, label, unit, id, big }: {
  value: number | null; onChange: (v: number | null) => void; step: number; min?: number; max?: number; label: string; unit?: string; id?: string; big?: boolean;
}) {
  const [text, setText] = useState(value == null ? '' : fmtNum(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(value == null ? '' : fmtNum(value)); }, [value]);
  const bump = (d: number) => {
    const base = value ?? 0;
    const n = Math.min(max, Math.max(min, Math.round((base + d) * 100) / 100));
    onChange(n);
  };
  const h = big ? 'h-14' : 'h-12';
  return (
    <div className="flex items-stretch gap-1.5" role="group" aria-label={label}>
      <button type="button" aria-label={`${label} verlagen`} onClick={() => bump(-step)} className={`${h} w-12 shrink-0 rounded-xl border border-line bg-surface2 text-2xl font-semibold active:bg-raised`}>−</button>
      <label className="relative flex-1">
        <span className="sr-only">{label}</span>
        <input id={id} inputMode="decimal" value={text}
          onFocus={(e) => { focused.current = true; e.target.select(); }}
          onBlur={() => { focused.current = false; setText(value == null ? '' : fmtNum(value)); }}
          onChange={(e) => {
            setText(e.target.value);
            const n = parseNum(e.target.value);
            if (e.target.value.trim() === '') onChange(null);
            else if (n != null && n >= min && n <= max) onChange(n);
          }}
          className={`${h} num w-full rounded-xl border border-line bg-bg text-center ${big ? 'text-2xl' : 'text-xl'} font-semibold text-ink focus:border-accent outline-none`} />
        {unit && big && <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-mute">{unit}</span>}
      </label>
      <button type="button" aria-label={`${label} verhogen`} onClick={() => bump(step)} className={`${h} w-12 shrink-0 rounded-xl border border-line bg-surface2 text-2xl font-semibold active:bg-raised`}>+</button>
    </div>
  );
}

export function Field({ label, children, hint, htmlFor }: { label: string; children: ReactNode; hint?: ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-semibold text-ink">{label}</label>
      {children}
      {hint && <p className="text-[13px] text-mute">{hint}</p>}
    </div>
  );
}

export const inputCls = 'min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-ink outline-none focus:border-accent';

export function NumberInput({ value, onChange, min, max, id, step = 1 }: { value: number | null; onChange: (v: number) => void; min: number; max: number; id?: string; step?: number }) {
  const [t, setT] = useState(value == null ? '' : fmtNum(value));
  useEffect(() => setT(value == null ? '' : fmtNum(value)), [value]);
  return (
    <input id={id} inputMode="decimal" value={t} className={`${inputCls} num`}
      onChange={(e) => setT(e.target.value)}
      onBlur={() => {
        const n = parseNum(t);
        if (n == null || n < min || n > max) { setT(value == null ? '' : fmtNum(value)); return; }
        const r = Math.round(n / step) * step;
        onChange(Math.round(r * 100) / 100);
      }} />
  );
}

export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', k);
    setTimeout(() => ref.current?.querySelector<HTMLElement>('input,select,textarea,button')?.focus(), 30);
    return () => { removeEventListener('keydown', k); prev?.focus?.(); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className="pop flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-3xl bg-surface sm:rounded-3xl">
        <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-5">
          <h2 className="text-xl">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Sluiten" className="h-11 w-11 rounded-xl text-2xl text-mute hover:bg-surface2">×</button>
        </div>
        <div className="overflow-y-auto px-5 pb-4">{children}</div>
        {footer && <div className="safe-b flex flex-wrap justify-end gap-2 border-t border-line px-5 pt-3">{footer}</div>}
      </div>
    </div>
  );
}

/* ---------- Bevestigingsdialoog als promise ---------- */
type Ask = { text: string; ok: string; danger?: boolean; resolve: (v: boolean) => void };
let askListener: ((a: Ask | null) => void) | null = null;
export function confirmDialog(text: string, ok = 'OK', danger = false) {
  return new Promise<boolean>((resolve) => askListener ? askListener({ text, ok, danger, resolve }) : resolve(false));
}
export function ConfirmHost() {
  const [a, setA] = useState<Ask | null>(null);
  useEffect(() => { askListener = setA; return () => { askListener = null; }; }, []);
  const done = (v: boolean) => { a?.resolve(v); setA(null); };
  return (
    <Modal open={!!a} onClose={() => done(false)} title="Bevestigen" footer={<><Button variant="ghost" onClick={() => done(false)}>Annuleren</Button><Button variant={a?.danger ? 'danger' : 'primary'} onClick={() => done(true)}>{a?.ok}</Button></>}>
      <p className="text-[15px]">{a?.text}</p>
    </Modal>
  );
}

/* ---------- Toasts ---------- */
type T = { id: number; text: string; tone: 'accent' | 'default' | 'danger' };
let toastListener: ((t: T) => void) | null = null;
let tid = 0;
export function toast(text: string, tone: T['tone'] = 'default') { toastListener?.({ id: ++tid, text, tone }); }
export function ToastHost() {
  const [items, setItems] = useState<T[]>([]);
  useEffect(() => {
    toastListener = (t) => { setItems((x) => [...x, t]); setTimeout(() => setItems((x) => x.filter((y) => y.id !== t.id)), 3800); };
    return () => { toastListener = null; };
  }, []);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-3">
      {items.map((t) => (
        <div key={t.id} className={`pop rounded-2xl px-4 py-3 text-[15px] font-semibold shadow-lg shadow-black/40 ${t.tone === 'accent' ? 'bg-accent text-accent-ink' : t.tone === 'danger' ? 'bg-danger text-black' : 'bg-raised text-ink'}`}>{t.text}</div>
      ))}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-line p-6 text-center"><p className="font-semibold">{title}</p>{children && <div className="mt-1 text-sm text-mute">{children}</div>}</div>;
}

import type { Warning } from '../domain/planning';

const tone: Record<Warning['level'], string> = {
  hoog: 'border-danger/50 bg-danger/10',
  'let-op': 'border-warn/40 bg-warn/10',
  info: 'border-line bg-surface',
};
const label: Record<Warning['level'], string> = { hoog: 'Hoge belasting', 'let-op': 'Let op', info: 'Tip' };

export function WarningList({ warnings }: { warnings: Warning[] }) {
  if (!warnings.length) return null;
  return (
    <ul className="space-y-2">
      {warnings.map((w, i) => (
        <li key={i} className={`rounded-xl border p-3 text-[15px] ${tone[w.level]}`}>
          <span className={`mr-1 font-semibold ${w.level === 'hoog' ? 'text-danger' : w.level === 'let-op' ? 'text-warn' : 'text-blue'}`}>{label[w.level]}:</span>
          {w.text}
        </li>
      ))}
    </ul>
  );
}

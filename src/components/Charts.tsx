import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmtShort } from '../domain/util';

const nf = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 1 });
const tooltipStyle = { background: '#223040', border: '1px solid #263444', borderRadius: 12, color: '#e9eef3', fontSize: 14 };

export function TrendChart({ data, dataKey, unit, color = '#3ee08f', height = 200, label }: {
  data: { date: string; [k: string]: number | string }[]; dataKey: string; unit: string; color?: string; height?: number; label: string;
}) {
  if (data.length === 0) return <p className="py-8 text-center text-sm text-mute">Geen gegevens in deze periode.</p>;
  return (
    <div style={{ height }} role="img" aria-label={`${label}: ${data.map((d) => `${fmtShort(d.date)} ${nf.format(Number(d[dataKey]))} ${unit}`).join(', ')}`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 12, bottom: 0, left: -8 }}>
          <CartesianGrid stroke="#263444" vertical={false} />
          <XAxis dataKey="date" tickFormatter={fmtShort} tickLine={false} axisLine={false} minTickGap={24} />
          <YAxis tickLine={false} axisLine={false} width={44} domain={['auto', 'auto']} tickFormatter={(v) => nf.format(v)} />
          <Tooltip contentStyle={tooltipStyle} labelFormatter={(d) => fmtShort(String(d))} formatter={(v) => [`${nf.format(Number(v))} ${unit}`, label]} />
          <Line type="monotone" dataKey={dataKey} stroke={color} strokeWidth={2.5} dot={{ r: 3.5, fill: '#0b1016', stroke: color, strokeWidth: 2 }} activeDot={{ r: 6 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function WeekBars({ data, dataKey, unit, color = '#5ab0ff', height = 180, label, goal }: {
  data: { start: string; [k: string]: number | string }[]; dataKey: string; unit: string; color?: string; height?: number; label: string; goal?: number;
}) {
  return (
    <div style={{ height }} role="img" aria-label={`${label} per week`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 8, bottom: 0, left: -8 }}>
          <CartesianGrid stroke="#263444" vertical={false} />
          <XAxis dataKey="start" tickFormatter={fmtShort} tickLine={false} axisLine={false} minTickGap={16} />
          <YAxis tickLine={false} axisLine={false} width={44} allowDecimals={false} tickFormatter={(v) => nf.format(v)} />
          <Tooltip cursor={{ fill: '#1a2531' }} contentStyle={tooltipStyle} labelFormatter={(d) => `Week van ${fmtShort(String(d))}`} formatter={(v) => [`${nf.format(Number(v))} ${unit}`, label]} />
          <Bar dataKey={dataKey} fill={color} radius={[6, 6, 0, 0]} isAnimationActive={false}
            shape={goal != null ? ((p: unknown) => { const q = p as { x: number; y: number; width: number; height: number; payload: Record<string, number> }; return <rect x={q.x} y={q.y} width={q.width} height={q.height} rx={6} fill={q.payload[dataKey] >= goal ? '#3ee08f' : color} />; }) : undefined} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

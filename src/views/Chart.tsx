// A table's Chart view (Dec 18, 2026, the tables round): bars, a line or a donut of how many pages there are per value of a
// column, or the sum / average of a number column. Drawn as plain SVG with the theme's colors, no chart library. Math in baseTime.ts.
import { useState } from 'react';
import { niceSteps, type ChartType } from './baseTime';

const PALETTE = ['var(--blue)', 'var(--green)', 'var(--peach)', 'var(--mauve)', 'var(--teal)', 'var(--yellow)', 'var(--pink)', 'var(--sky)', 'var(--red)', 'var(--lavender)'];
const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });

export default function Chart({ type, data, what, onPick }: {
  type: ChartType; data: { label: string; value: number; color?: string }[]; what: string; onPick?(label: string): void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  if (!data.length) return <div className="emptytree">Nothing to chart yet. Pick a column under "By" that your pages have.</div>;
  const color = (i: number) => data[i].color ?? PALETTE[i % PALETTE.length];
  const total = data.reduce((a, b) => a + b.value, 0);

  if (type === 'donut') {
    const R = 110, r = 66, cx = 140, cy = 140;
    let a0 = -Math.PI / 2;
    const arcs = data.map((d, i) => {
      const share = total ? d.value / total : 0;
      const a1 = a0 + share * Math.PI * 2;
      const big = a1 - a0 > Math.PI ? 1 : 0;
      const p = (rad: number, a: number) => `${cx + rad * Math.cos(a)} ${cy + rad * Math.sin(a)}`;
      // A whole circle can't be one arc: draw it as two halves.
      const path = share >= 0.9999
        ? `M ${p(R, -Math.PI / 2)} A ${R} ${R} 0 1 1 ${p(R, Math.PI / 2)} A ${R} ${R} 0 1 1 ${p(R, -Math.PI / 2)} M ${p(r, -Math.PI / 2)} A ${r} ${r} 0 1 0 ${p(r, Math.PI / 2)} A ${r} ${r} 0 1 0 ${p(r, -Math.PI / 2)} Z`
        : `M ${p(R, a0)} A ${R} ${R} 0 ${big} 1 ${p(R, a1)} L ${p(r, a1)} A ${r} ${r} 0 ${big} 0 ${p(r, a0)} Z`;
      a0 = a1;
      return { path, share, i };
    });
    const h = hover ?? -1;
    const d0 = (path: string, i: number) => {
      return <path key={i} d={path} style={{ fill: color(i), opacity: hover === null || hover === i ? 1 : 0.4 }} fillRule="evenodd"
        onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => onPick?.(data[i].label)}><title>{`${data[i].label}: ${fmt(data[i].value)}`}</title></path>;
    };

    return (
      <div className="chart donut">
        <svg viewBox="0 0 280 280" role="img" aria-label={`${what} by value`}>
          {arcs.map(({ path, i }) => d0(path, i))}
          <text x="140" y="134" className="chbig">{fmt(h >= 0 ? data[h].value : total)}</text>
          <text x="140" y="158" className="chsmall">{h >= 0 ? data[h].label : what}</text>
        </svg>
        <ul className="chlegend">
          {data.map((d, i) => (
            <li key={d.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => onPick?.(d.label)}>
              <span className="chdot" style={{ background: color(i) }} />{d.label}<b>{fmt(d.value)}</b><span className="muted">{total ? Math.round((d.value / total) * 100) : 0}%</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  // Bars and line share the same frame: values up the side, labels along the bottom.
  const W = Math.max(560, data.length * (type === 'line' ? 48 : 64)), H = 300, L = 48, B = 56, T = 16, Rr = 16;
  const steps = niceSteps(Math.max(...data.map((d) => d.value)));
  const top = steps[steps.length - 1] || 1;
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const slot = (W - L - Rr) / data.length;
  const xMid = (i: number) => L + slot * i + slot / 2;
  const tilt = data.some((d) => d.label.length > 9) && slot < 90;
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} style={{ minWidth: Math.min(W, 1400) }} role="img" aria-label={`${what} by value`}>
        {steps.map((s) => <g key={s}><line x1={L} x2={W - Rr} y1={y(s)} y2={y(s)} className="chgrid" /><text x={L - 8} y={y(s) + 4} className="chaxis">{fmt(s)}</text></g>)}
        {type === 'bar' && data.map((d, i) => {
          const w = Math.min(56, slot * 0.66);
          return <rect key={d.label} x={xMid(i) - w / 2} y={y(d.value)} width={w} height={Math.max(0, H - B - y(d.value))} rx={4}
            style={{ fill: color(i), opacity: hover === null || hover === i ? 1 : 0.55 }} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => onPick?.(d.label)}>
            <title>{`${d.label}: ${fmt(d.value)}`}</title></rect>;
        })}
        {type === 'line' && <>
          <polyline points={data.map((d, i) => `${xMid(i)},${y(d.value)}`).join(' ')} className="chline" />
          {data.map((d, i) => <circle key={d.label} cx={xMid(i)} cy={y(d.value)} r={hover === i ? 6 : 4} className="chpoint"
            onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}><title>{`${d.label}: ${fmt(d.value)}`}</title></circle>)}
        </>}
        {hover !== null && <text x={xMid(hover)} y={y(data[hover].value) - 8} className="chvalue">{fmt(data[hover].value)}</text>}
        {data.map((d, i) => (
          <text key={d.label} className="chaxis chx" x={xMid(i)} y={H - B + 18} transform={tilt ? `rotate(-30 ${xMid(i)} ${H - B + 18})` : undefined}
            style={{ textAnchor: tilt ? 'end' : 'middle' }}>{d.label.length > 18 ? d.label.slice(0, 17) + '…' : d.label}</text>
        ))}
      </svg>
    </div>
  );
}

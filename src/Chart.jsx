import { useMemo } from 'react';
import { PMAG } from './lib.js';

const CH = { w: 400, h: 250, pl: 38, pr: 10, pt: 12, pb: 30, latMin: 15, latMax: 56 };

export default function Chart({ data, model, cmp, tick }) {
  const MAXAGE = data.times[data.times.length - 1];
  const cx = a => CH.pl + (MAXAGE - a) / MAXAGE * (CH.w - CH.pl - CH.pr);
  const cy = l => CH.pt + (CH.latMax - l) / (CH.latMax - CH.latMin) * (CH.h - CH.pt - CH.pb);

  const staticBody = useMemo(() => {
    const F = Object.entries(data.seamount_meta);
    const curves = Object.entries(data.models).map(([key, M]) => {
      let d = "";
      for (let i = data.times.length - 1; i >= 0; i--)
        d += (d ? "L" : "M") + cx(data.times[i]).toFixed(1) + "," + cy(M.hotspot[i][0]).toFixed(1) + " ";
      const sel = key === model, isCmp = key === cmp;
      return <path key={key} d={d} fill="none" stroke={M.color}
        strokeWidth={sel ? 2.8 : isCmp ? 1.8 : 1.1} opacity={sel ? 1 : isCmp ? .85 : .22}
        strokeDasharray={isCmp ? "5 3" : undefined} />;
    });
    return (
      <g>
        {[20, 30, 40, 50].map(la => <g key={la}>
          <line x1={CH.pl} y1={cy(la)} x2={CH.w - CH.pr} y2={cy(la)} stroke="#16202e" />
          <text x={CH.pl - 5} y={cy(la) + 3} textAnchor="end" fontSize="9" fill="#4a5a6c" fontFamily="IBM Plex Mono">{la}</text>
        </g>)}
        {[80, 60, 40, 20, 0].map(a => <text key={a} x={cx(a)} y={CH.h - 9} textAnchor="middle" fontSize="9" fill="#4a5a6c" fontFamily="IBM Plex Mono">{a}</text>)}
        <text x={(CH.pl + CH.w - CH.pr) / 2} y={CH.h + 1} textAnchor="middle" fontSize="8" fill="#3d4b5a" fontFamily="IBM Plex Mono">Ma ago</text>
        <line x1={cx(47.5)} y1={CH.pt} x2={cx(47.5)} y2={CH.h - CH.pb} stroke="#2b3a4d" strokeDasharray="2 3" />
        <text x={cx(47.5)} y={CH.pt + 8} textAnchor="middle" fontSize="8" fill="#6a7c8f" fontFamily="IBM Plex Mono">bend</text>
        {F.map(([n, m]) => <circle key={n} cx={cx(m.age)} cy={cy(m.present[0])} r="2" fill="#33465b" />)}
        {curves}
        {PMAG.map(([n, age, lat, e]) => {
          const x = cx(age);
          return <g key={n} stroke="#f0713f" strokeWidth="1.2" opacity=".9">
            <line x1={x} y1={cy(lat - e)} x2={x} y2={cy(lat + e)} />
            <line x1={x - 3} y1={cy(lat + e)} x2={x + 3} y2={cy(lat + e)} />
            <line x1={x - 3} y1={cy(lat - e)} x2={x + 3} y2={cy(lat - e)} />
            <rect x={x - 3} y={cy(lat) - 3} width="6" height="6" fill="#ffb37a" strokeWidth="1" />
          </g>;
        })}
      </g>);
  }, [data, model, cmp]);

  const tx = tick ? cx(tick.tau) : cx(40);
  const ty = tick ? cy(Math.max(CH.latMin, Math.min(CH.latMax, tick.hsLat))) : cy(20);
  return (
    <svg viewBox={`0 0 ${CH.w} ${CH.h}`} role="img" aria-label="Chart of hotspot paleolatitude versus age">
      {staticBody}
      <line x1={tx} x2={tx} y1={CH.pt} y2={CH.h - CH.pb} stroke="#ff7a2f" opacity=".7" />
      <circle cx={tx} cy={ty} r="4.5" fill="#ffd36b" stroke="#ff7a2f" strokeWidth="1.5" />
    </svg>);
}

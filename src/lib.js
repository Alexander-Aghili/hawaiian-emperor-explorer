export const nlon = l => (l > 0 ? l - 360 : l);
const D2R = Math.PI / 180, RE = 6371;

export function gcKm(la1, lo1, la2, lo2) {
  const dLa = (la2 - la1) * D2R, dLo = (lo2 - lo1) * D2R;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * D2R) * Math.cos(la2 * D2R) * Math.sin(dLo / 2) ** 2;
  return 2 * RE * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function bearing(la1, lo1, la2, lo2) {
  const y = Math.sin((lo2 - lo1) * D2R) * Math.cos(la2 * D2R);
  const x = Math.cos(la1 * D2R) * Math.sin(la2 * D2R) - Math.sin(la1 * D2R) * Math.cos(la2 * D2R) * Math.cos((lo2 - lo1) * D2R);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}
const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
export const compass = b => COMPASS[Math.round(b / 22.5) % 16];
export const fmt = (x, d = 1) => x.toFixed(d);

export function lifeF(s) { return Math.max(0.15, 0.28 + 0.72 * Math.exp(-s / 20)); }
export function stageOf(f, s) { const islandDur = 5 + f.imp * 7; return s < 0.3 ? "erupting" : s < islandDur ? "island" : s < 29 ? "atoll" : "seamount"; }
export const STYLE = {
  erupting: { fill: "#ff6a2f", stroke: "#ffe08a" },
  island: { fill: "#5aa85f", stroke: "#2f6b3a" },
  atoll: { fill: "#bfe6ec", stroke: "#6fa9b8" },
  seamount: { fill: "#4f7d9e", stroke: "#2b4a5e" },
};
export const STAGE_TXT = { erupting: "#ffb37a", island: "#8fd39a", atoll: "#bfe6ec", seamount: "#8fb2c8" };

const CUSTOM = {
  "Hawaiʻi (Kīlauea)": [[0, 1], [.55, .75], [.9, .2], [.8, -.45], [.35, -.9], [-.35, -.95], [-.85, -.5], [-.95, .15], [-.6, .72]],
  "Maui": [[-1.05, .15], [-.85, .5], [-.55, .45], [-.4, .15], [-.15, .28], [.15, .55], [.6, .6], [1, .15], [.95, -.35], [.5, -.7], [.1, -.4], [-.15, -.2], [-.4, -.28], [-.7, -.45], [-.95, -.2]],
  "Oʻahu": [[-.3, .95], [.35, .75], [.7, .15], [.5, -.4], [.18, -.35], [0, -.7], [-.55, -.8], [-.75, -.2], [-.6, .4]],
  "Kauaʻi": [[0, 1], [.65, .7], [.95, .05], [.7, -.65], [.05, -.98], [-.65, -.7], [-.98, -.05], [-.7, .68]],
  "Molokaʻi": [[-1.15, .14], [-.7, .2], [-.32, .2], [-.26, .44], [-.12, .44], [-.06, .2], [.4, .22], [.9, .26], [1.15, .06], [.88, -.22], [.3, -.36], [-.3, -.36], [-.72, -.3], [-1.1, -.12]],
};
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; }
export function blobShape(f) {
  if (CUSTOM[f.n]) return CUSTOM[f.n];
  const seed = hash(f.n), n = 9, pts = [], rot = seed * Math.PI * 2, asp = 0.8 + hash(f.n + "a") * 0.5;
  for (let j = 0; j < n; j++) {
    const a = j / n * Math.PI * 2, rr = 0.72 + 0.4 * Math.abs(Math.sin(a * 2 + seed * 6.28) + Math.cos(a * 3 + seed * 3));
    let x = Math.cos(a) * rr * asp, y = Math.sin(a) * rr;
    const c = Math.cos(rot), s = Math.sin(rot);
    pts.push([x * c - y * s, x * s + y * c]);
  }
  return pts;
}
export function smoothPath(pts) {
  const n = pts.length;
  let d = `M ${((pts[n - 1][0] + pts[0][0]) / 2).toFixed(1)},${((pts[n - 1][1] + pts[0][1]) / 2).toFixed(1)} `;
  for (let i = 0; i < n; i++) {
    const nx = (pts[i][0] + pts[(i + 1) % n][0]) / 2, ny = (pts[i][1] + pts[(i + 1) % n][1]) / 2;
    d += `Q ${pts[i][0].toFixed(1)},${pts[i][1].toFixed(1)} ${nx.toFixed(1)},${ny.toFixed(1)} `;
  }
  return d + "Z";
}

export const PMAG = [["Detroit", 76, 34.4, 5], ["Suiko", 61, 27, 5], ["Nintoku", 56, 26, 5.6], ["Kōko", 49, 21, 5.5], ["Midway", 28, 19.4, 3]];

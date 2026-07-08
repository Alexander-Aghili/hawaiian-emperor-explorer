import L from 'leaflet';
import { nlon, gcKm, bearing, compass, lifeF, stageOf, STYLE, blobShape, smoothPath } from './lib.js';

const SVGNS = "http://www.w3.org/2000/svg";

export class Engine {
  constructor(DATA, LAYERS, mapEl, blobEl) {
    this.DATA = DATA; this.LAYERS = LAYERS;
    this.MAXAGE = DATA.times[DATA.times.length - 1];
    this.F = Object.entries(DATA.seamount_meta).map(([n, m]) => ({
      n, t: m.type, lat: m.present[0], lon: m.present[1], clon: nlon(m.present[1]),
      age: m.age, imp: m.imp, maxKm: m.maxKm, shape: null,
    }));
    this.F.forEach(f => { f.shape = blobShape(f); });
    this.byAge = [...this.F].sort((a, b) => a.age - b.age);
    this.model = DATA.default || Object.keys(DATA.models)[0];
    this.cmp = "none";
    this.tg = { coast: !!LAYERS, bounds: !!LAYERS, trail: true, vect: true, track: true, labels: false };
    this.base = "ghost"; this.selected = null; this.tau = 40; this.playing = false; this.speed = 1;
    this.layerKey = ""; this.paths = {}; this.drift = { speed: 0, north: 0 };
    this.onTick = null; this.onSelect = null; this.onPlayEnd = null;

    this.map = L.map(mapEl, { worldCopyJump: false, zoomControl: true, renderer: L.canvas() }).setView([34, -176], 3);
    this.baseTiles = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager_nolabels/{z}/{x}/{y}{r}.png',
      { subdomains: 'abcd', maxZoom: 9, minZoom: 2, noWrap: false, attribution: '© OpenStreetMap © CARTO · plate model © EarthByte' }).addTo(this.map);
    this.coastGroup = L.layerGroup().addTo(this.map);
    this.boundGroup = L.layerGroup().addTo(this.map);
    this.trailLine = L.polyline([], { color: "#ff9d5c", weight: 1.6, opacity: .55, dashArray: "2 5", interactive: false }).addTo(this.map);
    this.cmpTrail = L.polyline([], { color: "#fff", weight: 1.2, opacity: .35, dashArray: "2 5", interactive: false }).addTo(this.map);
    this.trackLine = L.polyline([], { color: "#ff9d5c", weight: 2, opacity: .5, dashArray: "1 6", interactive: false }).addTo(this.map);
    this.cmpTrack = L.polyline([], { color: "#ffffff", weight: 1.4, opacity: .4, dashArray: "4 5", interactive: false }).addTo(this.map);
    this.halo = L.marker([19.4, -155.3], { icon: L.divIcon({ className: '', html: '<div class="hs-halo" style="width:78px;height:78px"></div>', iconSize: [78, 78] }), interactive: false, zIndexOffset: -100 }).addTo(this.map);
    this.hsCore = L.circleMarker([19.4, -155.3], { radius: 7, fillColor: "#ff7a2f", color: "#ffd36b", weight: 2, fillOpacity: .95, interactive: false }).addTo(this.map);
    this.cmpHalo = L.marker([19.4, -155.3], { icon: L.divIcon({ className: '', html: '<div class="hs-halo2" style="width:26px;height:26px"></div>', iconSize: [26, 26] }), interactive: false, opacity: 0 }).addTo(this.map);

    this.blobSVG = blobEl;
    while (this.blobSVG.firstChild) this.blobSVG.removeChild(this.blobSVG.firstChild);
    this.cmpG = document.createElementNS(SVGNS, 'g'); this.blobSVG.appendChild(this.cmpG);
    this.F.forEach(f => {
      const p = document.createElementNS(SVGNS, 'path');
      p.setAttribute('class', 'blob');
      p.addEventListener('click', () => { this.selected = f; this.onSelect && this.onSelect(f); this.render(); });
      p.style.display = 'none';
      const tt = document.createElementNS(SVGNS, 'title'); tt.textContent = f.n; p.appendChild(tt);
      this.blobSVG.appendChild(p); this.paths[f.n] = p;
    });
    this.arrowG = document.createElementNS(SVGNS, 'g'); this.blobSVG.appendChild(this.arrowG);
    this.labelG = document.createElementNS(SVGNS, 'g'); this.blobSVG.appendChild(this.labelG);
    this._onMove = () => { if (!this._dead) this.render(); };
    this.map.on('move zoom viewreset moveend zoomend', this._onMove);
    this._onResize = () => this.map.invalidateSize();
    window.addEventListener('resize', this._onResize);

    this.fitAll();
    this._settle = setTimeout(() => { if (!this._dead) { this.map.invalidateSize(); this.fitAll(); this.render(); } }, 200);
    this._last = performance.now();
    this._raf = requestAnimationFrame(t => this._loop(t));
  }

  destroy() {
    this._dead = true;
    clearTimeout(this._settle);
    cancelAnimationFrame(this._raf);
    window.removeEventListener('resize', this._onResize);
    this.map.off('move zoom viewreset moveend zoomend', this._onMove);
    this.map.remove();
  }
  fitAll() { this.map.fitBounds([[18, -198], [55, -152]], { padding: [20, 20] }); }

  _loop(now) {
    if (this._dead) return;
    const dt = (now - this._last) / 1000; this._last = now;
    if (this.playing) {
      this.tau -= dt * (this.MAXAGE / 50) * this.speed;
      if (this.tau <= 0) { this.tau = 0; this.playing = false; this.onPlayEnd && this.onPlayEnd(); }
      this.render();
    }
    this._raf = requestAnimationFrame(t => this._loop(t));
  }

  sample(t, modelKey) {
    const T = this.DATA.times, M = this.DATA.models[modelKey || this.model];
    let i = Math.floor(t); if (i < 0) i = 0; if (i >= T.length - 1) i = T.length - 2;
    const fr = t - T[i], pos = {};
    for (const s of this.F) {
      if (s.age < t) { pos[s.n] = null; continue; }
      const arr = M.positions[s.n];
      if (!arr) { pos[s.n] = null; continue; }
      const a = arr[i], b = arr[i + 1];
      if (a && b) pos[s.n] = [a[0] + (b[0] - a[0]) * fr, a[1] + (b[1] - a[1]) * fr];
      else pos[s.n] = a || b || null;
    }
    const h0 = M.hotspot[i], h1 = M.hotspot[i + 1];
    return { pos, hs: [h0[0] + (h1[0] - h0[0]) * fr, h0[1] + (h1[1] - h0[1]) * fr] };
  }

  trackAtAge(pos, age) {
    const pts = this.F.filter(s => pos[s.n]).map(s => ({ age: s.age, p: pos[s.n] })).sort((a, b) => a.age - b.age);
    if (!pts.length) return null;
    if (age <= pts[0].age) return pts[0].p;
    if (age >= pts[pts.length - 1].age) return pts[pts.length - 1].p;
    for (let i = 0; i < pts.length - 1; i++)
      if (age >= pts[i].age && age <= pts[i + 1].age) {
        const f = (age - pts[i].age) / (pts[i + 1].age - pts[i].age);
        return [pts[i].p[0] + (pts[i + 1].p[0] - pts[i].p[0]) * f, pts[i].p[1] + (pts[i + 1].p[1] - pts[i].p[1]) * f];
      }
    return pts[pts.length - 1].p;
  }

  plateSpeed(t) {
    if (this.DATA.chain) {
      const ch = this.DATA.chain, i = Math.max(0, Math.min(ch.length - 2, Math.round(t)));
      const lo = Math.max(0, i - 1), hi = Math.min(ch.length - 1, i + 2);
      let d = 0; for (let j = lo; j < hi; j++) d += gcKm(ch[j][0], ch[j][1], ch[j + 1][0], ch[j + 1][1]);
      return d / (hi - lo) / 10;
    }
    const byAge = this.byAge;
    let i = 0; for (; i < byAge.length - 1; i++) if (t >= byAge[i].age && t <= byAge[i + 1].age) break;
    i = Math.max(0, Math.min(byAge.length - 2, i));
    const lo = Math.max(0, i - 1), hi = Math.min(byAge.length - 1, i + 2);
    let d = 0; for (let j = lo; j < hi; j++) d += gcKm(byAge[j].lat, byAge[j].clon, byAge[j + 1].lat, byAge[j + 1].clon);
    return d / Math.max(0.5, byAge[hi].age - byAge[lo].age) / 10;
  }

  hotspotDrift(t) {
    const hs = this.DATA.models[this.model].hotspot, i = Math.max(0, Math.min(hs.length - 1, Math.round(t)));
    const j = Math.min(hs.length - 1, i + 3);
    if (j === i) return { speed: 0, north: 0 };
    return { speed: gcKm(hs[i][0], hs[i][1], hs[j][0], hs[j][1]) / (j - i) / 10, north: (hs[i][0] - hs[j][0]) / (j - i) };
  }

  layerSet(key) {
    if (!this.LAYERS) return null;
    let m = this.LAYERS.models[key];
    if (m && m.alias) m = this.LAYERS.models[m.alias];
    return m || null;
  }

  renderMapLayers() {
    if (!this.LAYERS) { this.coastGroup.clearLayers(); this.boundGroup.clearLayers(); return; }
    const snap = Math.max(0, Math.min(85, Math.round(this.tau / this.LAYERS.step) * this.LAYERS.step));
    const key = this.model + ":" + snap + ":" + this.tg.coast + ":" + this.tg.bounds;
    if (key === this.layerKey) return;
    this.layerKey = key;
    this.coastGroup.clearLayers(); this.boundGroup.clearLayers();
    const set = this.layerSet(this.model); if (!set) return;
    if (this.tg.coast && set.coast && set.coast[snap]) {
      for (const line of set.coast[snap])
        this.coastGroup.addLayer(L.polyline(line, { color: "#4d6b60", weight: 1.1, opacity: .85, interactive: false }));
    }
    if (this.tg.bounds && set.bounds && set.bounds[snap]) {
      const sty = {
        sub: { color: "#ff6178", weight: 2, opacity: .8 },
        rid: { color: "#ffd36b", weight: 1.6, opacity: .75 },
        oth: { color: "#6b7f94", weight: 1, opacity: .5 },
      };
      for (const seg of set.bounds[snap])
        this.boundGroup.addLayer(L.polyline(seg.p, { ...(sty[seg.k] || sty.oth), interactive: false }));
    }
  }

  updateBasemap() {
    let op = 1;
    if (this.base === "off") op = 0;
    else if (this.base === "ghost" && this.LAYERS) op = this.tau < 1 ? 1 - (this.tau * 0.82) : 0.18;
    this.baseTiles.setOpacity(op);
  }

  arrowSVG(x, y, ux, uy, len, color, label) {
    const tx = x + ux * len, ty = y + uy * len, ang = Math.atan2(uy, ux);
    return `<line x1="${x}" y1="${y}" x2="${tx}" y2="${ty}" stroke="${color}" stroke-width="3" stroke-linecap="round" opacity=".92"/>` +
      `<path d="M ${tx},${ty} L ${tx - 12 * Math.cos(ang - .4)},${ty - 12 * Math.sin(ang - .4)} L ${tx - 12 * Math.cos(ang + .4)},${ty - 12 * Math.sin(ang + .4)} Z" fill="${color}"/>` +
      `<text x="${x + ux * (len + 15)}" y="${y + uy * (len + 15) + 3}" font-family="IBM Plex Mono" font-size="10" fill="${color}" text-anchor="middle">${label}</text>`;
  }

  redrawBlobs(S) {
    const size = this.map.getSize();
    this.blobSVG.setAttribute('viewBox', `0 0 ${size.x} ${size.y}`);
    const tau = this.tau;
    let born = 0, labels = "";
    for (const f of this.F) {
      const p = this.paths[f.n], pos = S.pos[f.n];
      if (f.age < tau || !pos) { p.style.display = 'none'; continue; }
      born++;
      const s = f.age - tau, st = stageOf(f, s);
      const cp = this.map.latLngToContainerPoint([pos[0], pos[1]]);
      let r = (4 + f.maxKm * 0.18) * lifeF(s); if (r < 3) r = 3;
      const scr = f.shape.map(v => [cp.x + v[0] * r, cp.y - v[1] * r]);
      p.setAttribute('d', smoothPath(scr));
      const sty = STYLE[st];
      p.setAttribute('fill', sty.fill);
      p.setAttribute('fill-opacity', st === 'atoll' ? 0.7 : 0.92);
      p.setAttribute('stroke', this.selected === f ? '#fff' : sty.stroke);
      p.setAttribute('stroke-width', this.selected === f ? 2 : 1);
      p.style.display = '';
      if (this.tg.labels && f.imp >= 0.7)
        labels += `<text x="${cp.x + r + 4}" y="${cp.y + 3}" font-family="IBM Plex Mono" font-size="9" fill="#8fa5ba" paint-order="stroke" stroke="rgba(10,15,22,.8)" stroke-width="2.5">${f.n}</text>`;
    }
    this.labelG.innerHTML = labels;
    const trk = [...this.F].filter(f => S.pos[f.n]).sort((a, b) => a.age - b.age).map(f => S.pos[f.n]);
    this.trackLine.setLatLngs(this.tg.track ? trk : []);
    this.halo.setLatLng(S.hs); this.hsCore.setLatLng(S.hs);
    if (this.tg.trail) {
      const M = this.DATA.models[this.model];
      this.trailLine.setLatLngs(M.hotspot);
      this.trailLine.setStyle({ color: M.color, opacity: .5 });
    } else this.trailLine.setLatLngs([]);

    let cmpSvg = "";
    if (this.cmp !== "none" && this.DATA.models[this.cmp]) {
      const C = this.sample(tau, this.cmp), col = this.DATA.models[this.cmp].color;
      for (const f of this.F) {
        const pos = C.pos[f.n]; if (f.age < tau || !pos) continue;
        const cp = this.map.latLngToContainerPoint([pos[0], pos[1]]);
        const r = Math.max(3, (4 + f.maxKm * 0.18) * lifeF(f.age - tau) * 0.9);
        cmpSvg += `<circle cx="${cp.x}" cy="${cp.y}" r="${r.toFixed(1)}" fill="none" stroke="${col}" stroke-width="1.4" stroke-dasharray="3 2" opacity=".85"/>`;
      }
      this.cmpHalo.setLatLng(C.hs); this.cmpHalo.setOpacity(1);
      this.cmpTrack.setLatLngs(this.tg.track ? [...this.F].filter(f => C.pos[f.n]).sort((a, b) => a.age - b.age).map(f => C.pos[f.n]) : []);
      this.cmpTrack.setStyle({ color: col });
      if (this.tg.trail) { this.cmpTrail.setLatLngs(this.DATA.models[this.cmp].hotspot); this.cmpTrail.setStyle({ color: col, opacity: .35 }); }
      else this.cmpTrail.setLatLngs([]);
    } else { this.cmpHalo.setOpacity(0); this.cmpTrack.setLatLngs([]); this.cmpTrail.setLatLngs([]); }
    this.cmpG.innerHTML = cmpSvg;

    let svg = "";
    const dr = this.hotspotDrift(tau);
    if (this.tg.vect) {
      const older = this.trackAtAge(S.pos, Math.min(this.MAXAGE, tau + 4)) || S.hs;
      const h = this.map.latLngToContainerPoint(S.hs), o = this.map.latLngToContainerPoint(older);
      let dx = o.x - h.x, dy = o.y - h.y;
      const mag = Math.hypot(dx, dy) || 1; dx /= mag; dy /= mag;
      svg = this.arrowSVG(h.x, h.y, dx, dy, Math.min(94, this.plateSpeed(tau) * 5.5), "#ffd36b", "plate");
      if (dr.speed > 0.35) {
        const sy = dr.north > 0 ? -1 : 1;
        svg += this.arrowSVG(h.x, h.y, 0, sy, Math.min(94, dr.speed * 5.5), "#7fe3d4", "hotspot");
      }
    }
    this.arrowG.innerHTML = svg;
    this.drift = dr;
    return born;
  }

  render() {
    this.renderMapLayers();
    this.updateBasemap();
    const S = this.sample(this.tau);
    const born = this.redrawBlobs(S);
    const tau = this.tau;
    const vent = this.byAge.reduce((p, c) => Math.abs(c.age - tau) < Math.abs(p.age - tau) ? c : p, this.byAge[0]);
    const older = this.trackAtAge(S.pos, Math.min(this.MAXAGE, tau + 4)) || S.hs;
    const az = bearing(S.hs[0], S.hs[1], older[0], older[1]);
    this.onTick && this.onTick({
      tau, born, total: this.F.length, hsLat: S.hs[0],
      vent: tau < 0.6 ? "Kīlauea / Kamaʻehuʻakanaloa" : vent.n,
      plate: `${compass(az)} · ~${this.plateSpeed(tau).toFixed(1)} cm/yr`,
      drift: this.drift.speed < 0.35 ? "stationary" : `${this.drift.north > 0 ? 'N' : 'S'} · ~${this.drift.speed.toFixed(1)} cm/yr`,
    });
  }
}

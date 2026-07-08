import { useState, useEffect, useRef, useCallback } from 'react';
import { Engine } from './Engine.js';
import Chart from './Chart.jsx';
import { fmt, stageOf, STYLE, STAGE_TXT } from './lib.js';

function SelPanel({ sel, tau, onClear }) {
  if (!sel) return <div className="sel-empty">Click any volcano on the map.</div>;
  const born = sel.age >= tau, s = sel.age - tau, st = born ? stageOf(sel, s) : null;
  return (
    <div>
      <div className="sel-name">{sel.n}</div>
      <div className="sel-type">{sel.t}</div>
      {born && <span className="stage-tag" style={{ background: STYLE[st].fill + "22", color: STAGE_TXT[st] }}>{st}</span>}
      <div className="rows" style={{ marginTop: 11 }}>
        <span className="k">Present age</span><span className="v">{fmt(sel.age, 1)} Ma</span>
        <span className="k">Today at</span><span className="v">{sel.lat.toFixed(1)}°N, {Math.abs(sel.lon).toFixed(1)}°{sel.lon > 0 ? "E" : "W"}</span>
      </div>
      {born
        ? <div className="age-badge"><div className="lab">Age at this moment</div><div className="val">{fmt(Math.max(0, s), 2)} Myr</div></div>
        : <div className="age-badge unborn"><div className="lab">Not yet formed</div><div className="val">erupts in {fmt(tau - sel.age, 2)} Myr</div></div>}
      <button className="clear-sel" onClick={onClear}>clear selection</button>
    </div>);
}

const TOGGLES = [
  ["coast", "palaeo coastlines"], ["bounds", "plate boundaries"],
  ["trail", "hotspot drift trail"], ["vect", "motion vectors"],
  ["track", "chain track"], ["labels", "labels"],
];
const LIFECYCLE = [["erupting", "var(--erupt)"], ["island", "var(--island)"], ["atoll", "var(--atoll)"], ["drowned", "var(--smt)"]];
const PRESETS = [["85 Ma", 85], ["Bend", 47.5], ["Midway", 28], ["Today", 0]];
const SPEEDS = [0.5, 1, 2, 4];

function Explorer({ data, layers }) {
  const mapEl = useRef(null), blobEl = useRef(null), engRef = useRef(null);
  const [tick, setTick] = useState(null);
  const [model, setModel] = useState(data.default || Object.keys(data.models)[0]);
  const [cmp, setCmp] = useState("none");
  const [tg, setTg] = useState({ coast: !!layers, bounds: !!layers, trail: true, vect: true, track: true, labels: false });
  const [base, setBase] = useState("ghost");
  const [sel, setSel] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const MAXAGE = data.times[data.times.length - 1];

  useEffect(() => {
    const e = new Engine(data, layers, mapEl.current, blobEl.current);
    engRef.current = e;
    e.onTick = setTick;
    e.onSelect = setSel;
    e.onPlayEnd = () => setPlaying(false);
    e.render();
    if (!window.matchMedia('(prefers-reduced-motion:reduce)').matches) setPlaying(true);
    return () => { engRef.current = null; e.destroy(); };
  }, []);

  const sync = fn => { const e = engRef.current; if (e) { fn(e); e.layerKey = ""; e.render(); } };
  useEffect(() => { sync(e => { e.model = model; }); if (cmp === model) setCmp("none"); }, [model]);
  useEffect(() => { sync(e => { e.cmp = cmp; }); }, [cmp]);
  useEffect(() => { sync(e => { e.tg = tg; }); }, [tg]);
  useEffect(() => { sync(e => { e.base = base; }); }, [base]);
  useEffect(() => { sync(e => { e.selected = sel; }); }, [sel]);
  useEffect(() => {
    const e = engRef.current; if (!e) return;
    e.speed = speed;
    if (playing && e.tau <= 0.01) e.tau = e.MAXAGE;
    e.playing = playing;
  }, [playing, speed]);

  const setTau = useCallback(t => {
    const e = engRef.current; if (!e) return;
    e.tau = Math.max(0, Math.min(e.MAXAGE, t));
    e.render();
  }, []);
  const jump = t => { setPlaying(false); setTau(t); };

  useEffect(() => {
    const onKey = e => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if (e.code === 'Space') { e.preventDefault(); setPlaying(p => !p); }
      if (e.code === 'ArrowLeft') { setPlaying(false); setTau(engRef.current.tau + 0.5); }
      if (e.code === 'ArrowRight') { setPlaying(false); setTau(engRef.current.tau - 0.5); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setTau]);

  const tau = tick ? tick.tau : 40;
  const models = data.models;
  const src = data.meta && data.meta.source;

  return (
    <div className="app">
      <header>
        <div className="brand">
          <h1>Hawaiian–Emperor — GPlates-driven reconstruction</h1>
          <div className="sub">rotation models &amp; palaeo-geography · earthbyte data</div>
        </div>
      </header>
      <main>
        <div className="map-cell">
          <div className="map-el" ref={mapEl}></div>
          <svg className="blob-layer" ref={blobEl}></svg>
          <button className="recenter" onClick={() => engRef.current && engRef.current.fitAll()}>recenter</button>
        </div>
        <div className="side">
          <div className="card readout">
            <h2>Timeframe</h2>
            <div className="big"><span className="num">{fmt(tau, 1)}</span><span className="unit">Ma ago</span></div>
            <div className="rows">
              <span className="k">Active vent</span><span className="v">{tick ? tick.vent : "—"}</span>
              <span className="k">Plate motion</span><span className="v">{tick ? tick.plate : "—"}</span>
              <span className="k">Hotspot drift</span><span className="v">{tick ? tick.drift : "—"}</span>
              <span className="k">Hotspot lat</span><span className="v">{tick ? fmt(tick.hsLat, 1) + "°N" : "—"}</span>
              <span className="k">Volcanoes</span><span className="v">{tick ? tick.born + " / " + tick.total : "—"}</span>
            </div>
          </div>
          <div className="card">
            <h2>Model &amp; source</h2>
            <select className="model" value={model} onChange={e => setModel(e.target.value)} aria-label="Select model">
              {Object.entries(models).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
            </select>
            <div className="cmp-row">
              <label htmlFor="cmpSel">compare</label>
              <select id="cmpSel" className="model" value={cmp}
                onChange={e => setCmp(e.target.value === model ? "none" : e.target.value)} aria-label="Comparison model">
                <option value="none">— nothing —</option>
                {Object.entries(models).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
              </select>
            </div>
            {src && <div className="src"><a href={src} target="_blank" rel="noopener noreferrer">source data ↗</a></div>}
          </div>
          <div className="card">
            <h2>Map layers</h2>
            <div className="layers">
              {TOGGLES.map(([k, label]) => {
                const disabled = (k === 'coast' || k === 'bounds') && !layers;
                return (
                  <label key={k} className={"tog" + ((!tg[k] || disabled) ? " off" : "")}>
                    <input type="checkbox" checked={tg[k]} disabled={disabled}
                      onChange={e => setTg({ ...tg, [k]: e.target.checked })} />{label}
                  </label>);
              })}
            </div>
            <div className="base-row"><span className="lab">modern basemap</span>
              <select className="model" style={{ flex: 1 }} value={base} onChange={e => setBase(e.target.value)}>
                <option value="ghost">ghost when in the past</option>
                <option value="full">always full</option>
                <option value="off">hidden</option>
              </select>
            </div>
            <div className="bound-key">
              <span className="item" style={{ color: "var(--trench)" }}><span className="sw"></span>trench</span>
              <span className="item" style={{ color: "var(--ridge)" }}><span className="sw"></span>ridge</span>
              <span className="item" style={{ color: "var(--bound)" }}><span className="sw"></span>other boundary</span>
              <span className="item" style={{ color: "var(--coast)" }}><span className="sw"></span>palaeo-coast</span>
            </div>
          </div>
          <div className="card">
            <h2>Selected volcano</h2>
            <SelPanel sel={sel} tau={tau} onClear={() => setSel(null)} />
          </div>
          <div className="card">
            <h2>Life cycle</h2>
            <div className="lifecycle">
              {LIFECYCLE.map(([t, c]) => <span key={t} className="lc"><span className="b" style={{ background: c }}></span>{t}</span>)}
            </div>
          </div>
          <div className="card chart-wrap">
            <h2>Hotspot paleolatitude vs age</h2>
            <Chart data={data} model={model} cmp={cmp} tick={tick} />
            <div className="legend">
              {Object.entries(models).map(([k, m]) =>
                <span key={k} className="item" style={{ color: m.color }}>
                  <span className="sw"></span>{(k === model ? "▶ " : "") + m.label.split("—")[0].trim()}
                </span>)}
              <span className="item" style={{ color: "#ffb37a" }}><span className="sw c"></span>measured (±)</span>
              <span className="item" style={{ color: "#33465b" }}><span className="sw d"></span>seamount lat today</span>
            </div>
          </div>
        </div>
      </main>
      <div className="transport">
        <button className="play" onClick={() => setPlaying(p => !p)} aria-label={playing ? "Pause" : "Play"}>
          <svg viewBox="0 0 24 24" fill="currentColor">
            {playing ? <path d="M6 5h4v14H6zM14 5h4v14h-4z" /> : <path d="M8 5v14l11-7z" />}
          </svg>
        </button>
        <div className="track">
          <input type="range" className="scrub" min="0" max={MAXAGE} step="0.1" value={(MAXAGE - tau).toFixed(1)}
            onChange={e => { setPlaying(false); setTau(MAXAGE - parseFloat(e.target.value)); }} aria-label="Time scrubber" />
          <div className="scaleline">
            {[85, 60, 40, 20, 0].map(a => <span key={a} className="tick" style={{ left: ((MAXAGE - a) / MAXAGE * 100) + "%" }}>{a}</span>)}
          </div>
        </div>
        <div className="presets">
          {PRESETS.map(([t, a]) => <button key={t} className="preset" onClick={() => jump(a)}>{t}</button>)}
        </div>
        <button className="speed" onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])}>{speed}×</button>
      </div>
    </div>);
}

export default function App() {
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    Promise.all([
      fetch('reconstruction.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }),
      fetch('maplayers.json').then(r => r.ok ? r.json() : null).catch(() => null),
    ]).then(([d, l]) => setState({ status: "ready", data: d, layers: l }))
      .catch(err => setState({ status: "error", message: err.message }));
  }, []);
  if (state.status === "loading")
    return <div className="overlay"><div className="box"><h3>Loading reconstruction…</h3><p>Reading reconstruction.json</p></div></div>;
  if (state.status === "error")
    return <div className="overlay"><div className="box"><h3>Couldn't load data</h3>
      <p>Couldn't load <code>reconstruction.json</code> — run <code>reconstruct.py</code> (writes into <code>public/</code>), then restart. ({state.message})</p>
    </div></div>;
  return <Explorer data={state.data} layers={state.layers} />;
}

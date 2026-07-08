# hawaiian-emperor-explorer

Interactive reconstruction of the Hawaiian–Emperor seamount chain, 85 Ma → today, driven by published plate-rotation models (React + Leaflet + pyGPlates).

## Run

```bash
npm install
npm run dev
```

The app renders two pregenerated files in `public/`: `reconstruction.json` (seamount palaeo-positions + hotspot track per model, 1-Myr steps) and `maplayers.json` (palaeo-coastlines + plate boundaries, 5-Myr steps).

## Regenerate the data

Requires Python with `pygplates`, plus the EarthByte model packages under `Data/` (not committed — see `MODELS` in `reconstruct.py` for expected paths, sourced from [EarthByte data collections](https://www.earthbyte.org/category/resources/data-models/)).

```bash
venv/bin/python reconstruct.py             # everything
venv/bin/python reconstruct.py --no-layers # skip coastlines/boundaries (fast)
```

## Models

| key | source |
|---|---|
| `muller2019` | Müller et al. 2019 (Tectonics), mantle reference frame |
| `muller2022` | Müller et al. 2022 (Solid Earth), optimised mantle frame v1.2.4 |
| `fixedhs` | analytic fixed-hotspot end-member, fit to the chain itself |

To add or remove a model, edit the `MODELS` dict in `reconstruct.py` — one entry per model. `kind: "gplates"` entries point at a `.rot` file (plus optional `coast`/`topo` files for map layers); `kind: "fixed"` computes the fixed-hotspot end-member and can borrow another model's map layers via `layers_from`. Rerun the script and the app picks the new model up automatically.

## How the hotspot track is derived

`hotspot(t) = R_plate(t) · C(t)`: interpolate the present-day chain at age t, rotate that point back to time t with the model's Pacific-plate rotation. `C(a)` is parameterised by along-track distance with isotonic-regressed ages and a 3-Myr smoothing kernel, so sub-Myr age scatter between simultaneously active vents doesn't masquerade as plume motion.

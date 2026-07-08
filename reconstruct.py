#!/usr/bin/env python3
import csv
import json
import math
import os
import sys

import pygplates

HERE = os.path.dirname(os.path.abspath(__file__))
CSV = os.path.join(HERE, "seamounts.csv")
OUT_RECON = os.path.join(HERE, "public", "reconstruction.json")
OUT_LAYERS = os.path.join(HERE, "public", "maplayers.json")

M19 = os.path.join(HERE, "Data/Muller2019/SimplifiedFiles")
M22 = os.path.join(HERE, "Data/Muller2022/Muller_etal_2022_SE_1Ga_Opt_PlateMotionModel_v1.2.4")

PACIFIC = 901
TIMES = list(range(0, 86))
LAYER_TIMES = list(range(0, 86, 5))
WIN_LAT = (-5.0, 72.0)
WIN_LON = (-262.0, -98.0)
KERNEL_MYR = 3.0

MODELS = {
    "muller2019": {
        "kind": "gplates",
        "rot": os.path.join(M19, "Muller_etal_2019_CombinedRotations.rot"),
        "coast": os.path.join(M19, "Muller_etal_2019_Global_Coastlines.gpmlz"),
        "topo": [os.path.join(M19, "Muller_etal_2019_PlateBoundaries_DeformingNetworks.gpmlz")],
        "label": "Müller et al. 2019 — mantle frame",
        "cite": "Müller et al. (2019), Tectonics 38. EarthByte.",
        "color": "#54c2a0",
    },
    "muller2022": {
        "kind": "gplates",
        "rot": os.path.join(M22, "optimisation/1000_0_rotfile_MantleOptimised.rot"),
        "coast": os.path.join(M22, "shapes_coastlines_Merdith_et_al.gpmlz"),
        "topo": [os.path.join(M22, "250-0_plate_boundaries.gpml"),
                 os.path.join(M22, "TopologyBuildingBlocks.gpml")],
        "label": "Müller et al. 2022 — optimised mantle frame",
        "cite": "Müller et al. (2022), Solid Earth 13, v1.2.4. EarthByte.",
        "color": "#b48ce8",
    },
    "fixedhs": {
        "kind": "fixed",
        "layers_from": "muller2019",
        "label": "Fixed hotspot — chain-fit end-member",
        "cite": "Wilson 1963 / Morgan 1971 end-member, fit to the chain's age-position data.",
        "color": "#e8b84a",
    },
}

DEFAULT_MODEL = "muller2019"


def nlon(lon):
    return lon - 360.0 if lon > 0 else lon


def gc_deg(la1, lo1, la2, lo2):
    dla = math.radians(la2 - la1)
    dlo = math.radians(lo2 - lo1)
    h = (math.sin(dla / 2) ** 2
         + math.cos(math.radians(la1)) * math.cos(math.radians(la2)) * math.sin(dlo / 2) ** 2)
    return math.degrees(2 * math.asin(min(1.0, math.sqrt(h))))


def load_seamounts():
    with open(CSV, newline="", encoding="utf-8") as f:
        return [{"name": r["name"], "lat": float(r["lat"]), "lon": float(r["lon"]),
                 "age": float(r["age"]), "type": r["type"],
                 "imp": float(r["imp"]), "maxKm": float(r["maxKm"])}
                for r in csv.DictReader(f)]


def isotonic(values):
    blocks = [[v, 1.0] for v in values]
    i = 0
    while i < len(blocks) - 1:
        if blocks[i][0] > blocks[i + 1][0]:
            m = (blocks[i][0] * blocks[i][1] + blocks[i + 1][0] * blocks[i + 1][1]) \
                / (blocks[i][1] + blocks[i + 1][1])
            blocks[i:i + 2] = [[m, blocks[i][1] + blocks[i + 1][1]]]
            i = max(0, i - 1)
        else:
            i += 1
    out = []
    for m, w in blocks:
        out.extend([m] * int(w))
    return out


def build_chain_curve(seamounts):
    pts = [{"lat": s["lat"], "clon": nlon(s["lon"])} for s in seamounts]
    s_cum = [0.0]
    for a, b in zip(pts, pts[1:]):
        s_cum.append(s_cum[-1] + gc_deg(a["lat"], a["clon"], b["lat"], b["clon"]))
    ages = isotonic([s["age"] for s in seamounts])
    oldest = ages[-1]

    def s_raw(a):
        a = max(ages[0], min(oldest, a))
        for j in range(len(ages) - 1):
            if ages[j] <= a <= ages[j + 1]:
                da = ages[j + 1] - ages[j]
                f = (a - ages[j]) / da if da > 0 else 1.0
                return s_cum[j] + (s_cum[j + 1] - s_cum[j]) * f
        return s_cum[-1]

    def s_smooth(a):
        num = den = 0.0
        n = 16
        for k in range(-n, n + 1):
            x = k / n
            wt = 1.0 - abs(x)
            num += wt * s_raw(max(0.0, a + x * KERNEL_MYR))
            den += wt
        return num / den

    def C(a):
        s = s_smooth(max(0.0, min(oldest, a)))
        for j in range(len(s_cum) - 1):
            if s <= s_cum[j + 1]:
                ds = s_cum[j + 1] - s_cum[j]
                f = (s - s_cum[j]) / ds if ds > 0 else 0.0
                return (pts[j]["lat"] + (pts[j + 1]["lat"] - pts[j]["lat"]) * f,
                        pts[j]["clon"] + (pts[j + 1]["clon"] - pts[j]["clon"]) * f)
        return (pts[-1]["lat"], pts[-1]["clon"])

    return C, oldest


def xyz(lat, lon):
    la, lo = math.radians(lat), math.radians(lon)
    return (math.cos(la) * math.cos(lo), math.cos(la) * math.sin(lo), math.sin(la))


def great_circle_rotation(from_lat, from_lon, to_lat, to_lon):
    a, b = xyz(from_lat, from_lon), xyz(to_lat, to_lon)
    cx = (a[1] * b[2] - a[2] * b[1],
          a[2] * b[0] - a[0] * b[2],
          a[0] * b[1] - a[1] * b[0])
    n = math.sqrt(cx[0] ** 2 + cx[1] ** 2 + cx[2] ** 2)
    dot = max(-1.0, min(1.0, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))
    if n < 1e-12:
        return pygplates.FiniteRotation(pygplates.PointOnSphere(90, 0), 0.0)
    pole = pygplates.PointOnSphere((cx[0] / n, cx[1] / n, cx[2] / n))
    return pygplates.FiniteRotation(pole, math.acos(dot))


def rotations_gplates(cfg, C, oldest):
    rot = pygplates.RotationModel(cfg["rot"])
    return [rot.get_rotation(float(t), PACIFIC, anchor_plate_id=0) for t in TIMES]


def rotations_fixed(cfg, C, oldest):
    hs_lat, hs_lon = C(0)
    return [great_circle_rotation(*C(min(t, oldest)), hs_lat, hs_lon) for t in TIMES]


ROTATIONS = {"gplates": rotations_gplates, "fixed": rotations_fixed}


def reconstruct_model(seamounts, C, oldest, cfg):
    rots = ROTATIONS[cfg["kind"]](cfg, C, oldest)
    positions = {s["name"]: [] for s in seamounts}
    hotspot = []
    for t, R in zip(TIMES, rots):
        for s in seamounts:
            la, lo = (R * pygplates.PointOnSphere(s["lat"], s["lon"])).to_lat_lon()
            positions[s["name"]].append([round(la, 3), round(nlon(lo), 3)])
        cla, clo = C(min(t, oldest))
        hla, hlo = (R * pygplates.PointOnSphere(cla, clo)).to_lat_lon()
        hotspot.append([round(hla, 3), round(nlon(hlo), 3)])
    return positions, hotspot


def simplify(pts, tol):
    if len(pts) < 3:
        return pts
    (x1, y1), (x2, y2) = pts[0], pts[-1]
    dx, dy = x2 - x1, y2 - y1
    L2 = dx * dx + dy * dy
    imax, dmax = 0, -1.0
    for i in range(1, len(pts) - 1):
        px, py = pts[i]
        if L2 < 1e-12:
            d = math.hypot(px - x1, py - y1)
        else:
            u = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / L2))
            d = math.hypot(px - (x1 + u * dx), py - (y1 + u * dy))
        if d > dmax:
            imax, dmax = i, d
    if dmax <= tol:
        return [pts[0], pts[-1]]
    return simplify(pts[:imax + 1], tol)[:-1] + simplify(pts[imax:], tol)


def clip_and_split(latlons):
    out, cur = [], []
    prev_clon = None
    for la, lo in latlons:
        clo = nlon(lo)
        inside = WIN_LAT[0] <= la <= WIN_LAT[1] and WIN_LON[0] <= clo <= WIN_LON[1]
        jump = prev_clon is not None and abs(clo - prev_clon) > 90
        if inside and not jump:
            cur.append((la, clo))
        else:
            if len(cur) > 1:
                out.append(cur)
            cur = [(la, clo)] if inside else []
        prev_clon = clo if inside else None
    if len(cur) > 1:
        out.append(cur)
    return out


def rnd(pts):
    return [[round(la, 2), round(lo, 2)] for la, lo in pts]


def clipped_lines(geometries, tol, min_pts):
    out = []
    for g in geometries:
        try:
            latlons = g.to_lat_lon_list()
        except AttributeError:
            continue
        for part in clip_and_split(latlons):
            s = simplify(part, tol)
            if len(s) >= min_pts:
                out.append(s)
    return out


def layer_coastlines(cfg, rot, t):
    recon = []
    pygplates.reconstruct(cfg["coast"], rot, recon, float(t))
    lines = clipped_lines((rg.get_reconstructed_geometry() for rg in recon), 0.12, 3)
    return [rnd(s) for s in lines]


BOUNDARY_KIND = {
    "gpml:SubductionZone": "sub",
    "gpml:MidOceanRidge": "rid",
}


def layer_boundaries(cfg, rot, t):
    resolved = []
    pygplates.resolve_topologies(cfg["topo"], rot, resolved, float(t))
    out = []
    for rt in resolved:
        try:
            subs = rt.get_boundary_sub_segments()
        except AttributeError:
            continue
        for ss in subs:
            kind = BOUNDARY_KIND.get(
                ss.get_feature().get_feature_type().to_qualified_string(), "oth")
            lines = clipped_lines([ss.get_resolved_geometry()], 0.15, 2)
            out.extend({"k": kind, "p": rnd(s)} for s in lines)
    return out


def dedupe_boundaries(segs):
    seen, out = set(), []
    for s in segs:
        p = s["p"]
        a, b = tuple(p[0]), tuple(p[-1])
        key = (s["k"], min(a, b), max(a, b), len(p))
        if key not in seen:
            seen.add(key)
            out.append(s)
    return out


def build_layers(model_keys):
    layers = {"step": 5, "times": LAYER_TIMES,
              "window": {"lat": WIN_LAT, "lon": WIN_LON}, "models": {}}
    for key in model_keys:
        cfg = MODELS[key]
        if "coast" not in cfg:
            continue
        rot = pygplates.RotationModel(cfg["rot"])
        coast, bounds = {}, {}
        for t in LAYER_TIMES:
            coast[str(t)] = layer_coastlines(cfg, rot, t)
            try:
                bounds[str(t)] = dedupe_boundaries(layer_boundaries(cfg, rot, t))
            except Exception as e:
                print("   !! boundaries failed for %s @ %d Ma: %s" % (key, t, e))
                bounds[str(t)] = []
            print("   %s @ %2d Ma: %d coast, %d boundary segments"
                  % (key, t, len(coast[str(t)]), len(bounds[str(t)])))
        layers["models"][key] = {"coast": coast, "bounds": bounds}
    for key in model_keys:
        src = MODELS[key].get("layers_from")
        if src and src in layers["models"]:
            layers["models"][key] = {"alias": src}
    return layers


def model_available(key, cfg):
    if cfg["kind"] != "gplates":
        return True
    if os.path.exists(cfg["rot"]):
        return True
    print("!! skipping %s -- rotation file not found: %s" % (key, cfg["rot"]))
    return False


def main():
    do_layers = "--no-layers" not in sys.argv
    seamounts = load_seamounts()
    C, oldest = build_chain_curve(seamounts)

    out = {
        "meta": {
            "generated_by": "reconstruct.py (pyGPlates %s)" % pygplates.__version__,
            "times_step_myr": 1,
            "source": "https://www.earthbyte.org/category/resources/data-models/",
        },
        "times": TIMES,
        "chain": [[round(la, 3), round(lo, 3)]
                  for la, lo in (C(min(t, oldest)) for t in TIMES)],
        "seamount_meta": {
            s["name"]: {"age": s["age"], "present": [s["lat"], s["lon"]],
                        "type": s["type"], "imp": s["imp"], "maxKm": s["maxKm"]}
            for s in seamounts
        },
        "models": {},
    }

    for key, cfg in MODELS.items():
        if not model_available(key, cfg):
            continue
        print("Reconstructing %s ..." % key)
        positions, hotspot = reconstruct_model(seamounts, C, oldest, cfg)
        out["models"][key] = {
            "label": cfg["label"], "cite": cfg["cite"], "color": cfg["color"],
            "positions": positions, "hotspot": hotspot,
        }

    if not out["models"]:
        sys.exit("No models reconstructed (check rotation-file paths in MODELS).")
    out["default"] = DEFAULT_MODEL if DEFAULT_MODEL in out["models"] else next(iter(out["models"]))

    with open(OUT_RECON, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print("Wrote %s  (%d models, %d seamounts, %d timesteps)"
          % (OUT_RECON, len(out["models"]), len(seamounts), len(TIMES)))

    if do_layers:
        print("Building map layers ...")
        layers = build_layers(list(out["models"].keys()))
        with open(OUT_LAYERS, "w", encoding="utf-8") as f:
            json.dump(layers, f, ensure_ascii=False, separators=(",", ":"))
        print("Wrote %s  (%.1f MB)" % (OUT_LAYERS, os.path.getsize(OUT_LAYERS) / 1e6))


if __name__ == "__main__":
    main()

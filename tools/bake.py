"""Bake tools/cache/* into compact runtime files in public/data/.

    python tools/bake.py

Outputs (all in local metres, see geo.py):
  meta.json            grids, bounds, file layout, spires, counts
  (binary payloads are base64 inside JSON: {"encoding":"base64","data":...})
  terrain_inner.json   Uint16 elevation (dm above 150 m ASL), 10 m grid over the detail zone
  terrain_outer.json   same, 30 m grid out to Downtown
  ground_inner.png     painted ground (roads, sidewalks, parks, water) for the inner grid
  ground_outer.png     same for the outer grid
  buildings.json       packed building footprints + heights (layout in meta.json)
  names.json           building names
  roads.json           named street centrelines (for the HUD) and 3D bridge decks
  trees.json           Int16 x,z (0.25 m) + Uint8 size per tree
"""
import glob
import hashlib
import json
import math
import os
import random
import re
import base64
import struct

import numpy as np
import pyarrow.parquet as pq
import shapely
import shapely.wkb as wkb
from PIL import Image, ImageDraw
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import substring

import custom_buildings as cb
import geo
import landmarks

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "cache")
OUT = os.path.join(HERE, "..", "public", "data")

WORLD_LL = (-80.03, -79.915, 40.418, 40.472)
INNER_MARGIN = 300.0
DETAIL_BUFFER = 150.0
INNER_DX, OUTER_DX = 10.0, 30.0
INNER_RES, OUTER_RES = 1.25, 7.5  # metres per ground-texture pixel
H_BASE, H_SCALE = 150.0, 0.1  # Uint16 terrain encoding
DOWNTOWN_X = -3200.0

random.seed(7)
rng = np.random.default_rng(7)


# --------------------------------------------------------------------------- terrain
class DEM:
    """Mosaic of Terrarium z15 tiles with bilinear sampling by lon/lat."""

    def __init__(self, z=15):
        tiles = {}
        for p in glob.glob(os.path.join(CACHE, "terrain", f"{z}_*_*.png")):
            _, x, y = os.path.basename(p)[:-4].split("_")
            tiles[(int(x), int(y))] = p
        xs = sorted({k[0] for k in tiles}); ys = sorted({k[1] for k in tiles})
        self.x0, self.y0, self.z = xs[0], ys[0], z
        W = (xs[-1] - xs[0] + 1) * 256; H = (ys[-1] - ys[0] + 1) * 256
        self.h = np.zeros((H, W), np.float32)
        for (x, y), p in tiles.items():
            a = np.asarray(Image.open(p).convert("RGB")).astype(np.float32)
            e = a[:, :, 0] * 256 + a[:, :, 1] + a[:, :, 2] / 256 - 32768
            self.h[(y - self.y0) * 256:(y - self.y0 + 1) * 256, (x - self.x0) * 256:(x - self.x0 + 1) * 256] = e

    def sample(self, lon, lat):
        n = 2 ** self.z
        px = (np.asarray(lon) + 180) / 360 * n * 256 - self.x0 * 256 - 0.5
        lat_r = np.radians(np.asarray(lat))
        py = (1 - np.arcsinh(np.tan(lat_r)) / math.pi) / 2 * n * 256 - self.y0 * 256 - 0.5
        x0 = np.clip(np.floor(px).astype(int), 0, self.h.shape[1] - 2)
        y0 = np.clip(np.floor(py).astype(int), 0, self.h.shape[0] - 2)
        fx = np.clip(px - x0, 0, 1); fy = np.clip(py - y0, 0, 1)
        h = self.h
        return (h[y0, x0] * (1 - fx) * (1 - fy) + h[y0, x0 + 1] * fx * (1 - fy)
                + h[y0 + 1, x0] * (1 - fx) * fy + h[y0 + 1, x0 + 1] * fx * fy)


class Grid:
    """Regular height grid; height_at() matches the client mesh triangulation exactly."""

    def __init__(self, x0, z0, dx, nx, nz):
        self.x0, self.z0, self.dx, self.nx, self.nz = x0, z0, dx, nx, nz
        self.h = None

    @property
    def x1(self):
        return self.x0 + (self.nx - 1) * self.dx

    @property
    def z1(self):
        return self.z0 + (self.nz - 1) * self.dx

    def fill(self, dem):
        xs = self.x0 + np.arange(self.nx) * self.dx
        zs = self.z0 + np.arange(self.nz) * self.dx
        X, Z = np.meshgrid(xs, zs)
        lon, lat = geo.unproject(X, Z)
        h = dem.sample(lon, lat)
        # quantise exactly as stored so bake-side sampling == client-side sampling
        q = np.clip(np.round((h - H_BASE) / H_SCALE), 0, 65535).astype(np.uint16)
        self.q = q
        self.h = q.astype(np.float64) * H_SCALE + H_BASE - geo.Y_OFFSET

    def contains(self, x, z):
        return self.x0 <= x <= self.x1 and self.z0 <= z <= self.z1

    def height_at(self, x, z):
        fx = (np.clip(x, self.x0, self.x1) - self.x0) / self.dx
        fz = (np.clip(z, self.z0, self.z1) - self.z0) / self.dx
        i = min(int(fx), self.nx - 2); j = min(int(fz), self.nz - 2)
        u = fx - i; v = fz - j
        h = self.h
        a, b, c, d = h[j, i], h[j, i + 1], h[j + 1, i], h[j + 1, i + 1]
        if u >= v:  # triangle a, b, d
            return a + u * (b - a) + v * (d - b)
        return a + v * (c - a) + u * (d - c)  # triangle a, c, d

    def meta(self, file):
        return dict(file=file, x0=self.x0, z0=self.z0, dx=self.dx, nx=self.nx, nz=self.nz,
                    base=H_BASE - geo.Y_OFFSET, scale=H_SCALE)


def write_b64json(path, data: bytes):
    """Binary payloads ship as base64 inside JSON so any static host (incl. strict ones) serves them."""
    with open(path, "w") as fh:
        json.dump({"encoding": "base64", "bytes": len(data), "data": base64.b64encode(data).decode()}, fh)


def ground(x, z):
    if INNER.contains(x, z):
        return INNER.height_at(x, z)
    return OUTER.height_at(x, z)


# --------------------------------------------------------------------------- geometry utils
def to_local(g):
    return shapely.transform(g, lambda xy: np.stack(geo.project(xy[:, 0], xy[:, 1]), 1))


def load(name, cols=None):
    return pq.read_table(os.path.join(CACHE, name + ".parquet"), columns=cols)


def polys(g):
    if g is None or g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g]
    if isinstance(g, MultiPolygon):
        return list(g.geoms)
    if hasattr(g, "geoms"):
        return [p for gg in g.geoms for p in polys(gg)]
    return []


def lines(g):
    if g is None or g.is_empty:
        return []
    if isinstance(g, LineString):
        return [g]
    if hasattr(g, "geoms"):
        return [l for gg in g.geoms for l in lines(gg)]
    return []


def hcolor(s):
    s = s.strip().lstrip("#")
    if re.fullmatch(r"[0-9a-fA-F]{6}", s):
        return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))
    return None


def h01(key):
    return int(hashlib.md5(str(key).encode()).hexdigest()[:8], 16) / 0xFFFFFFFF


# --------------------------------------------------------------------------- painter
class Painter:
    def __init__(self, grid, res, base):
        self.g, self.res = grid, res
        w = int(round((grid.x1 - grid.x0) / res)); h = int(round((grid.z1 - grid.z0) / res))
        self.img = Image.new("RGB", (w, h), base)
        self.d = ImageDraw.Draw(self.img)
        self.clip = box(grid.x0, grid.z0, grid.x1, grid.z1)

    def px(self, coords):
        r, x0, z0 = self.res, self.g.x0, self.g.z0
        return [((x - x0) / r, (z - z0) / r) for x, z in coords]

    def poly(self, g, color):
        for p in polys(g.intersection(self.clip) if not self.clip.contains(g) else g):
            if p.area < (self.res * self.res) * 0.3:
                continue
            ext = self.px(p.exterior.coords)
            if not p.interiors:
                self.d.polygon(ext, fill=color)
                continue
            xs = [a for a, _ in ext]; ys = [b for _, b in ext]
            bx0, by0 = int(max(0, min(xs))), int(max(0, min(ys)))
            bx1, by1 = int(min(self.img.width, max(xs) + 2)), int(min(self.img.height, max(ys) + 2))
            if bx1 <= bx0 or by1 <= by0:
                continue
            m = Image.new("L", (bx1 - bx0, by1 - by0), 0)
            md = ImageDraw.Draw(m)
            md.polygon([(a - bx0, b - by0) for a, b in ext], fill=255)
            for hole in p.interiors:
                md.polygon([(a - bx0, b - by0) for a, b in self.px(hole.coords)], fill=0)
            self.img.paste(color, (bx0, by0, bx1, by1), m)

    def line(self, g, width_m, color, dash=None):
        w = max(1, int(round(width_m / self.res)))
        for l in lines(g):
            pts = self.px(l.coords)
            if dash:
                self._dashed(l, w, color, dash)
                continue
            self.d.line(pts, fill=color, width=w)
            if w >= 3:
                r = w / 2 - 0.3
                for x, y in pts:
                    self.d.ellipse([x - r, y - r, x + r, y + r], fill=color)

    def _dashed(self, l, w, color, dash):
        on, off = dash
        L = l.length; s = 0.0
        while s < L:
            seg = substring(l, s, min(L, s + on))
            if isinstance(seg, LineString):
                self.d.line(self.px(seg.coords), fill=color, width=w)
            s += on + off

    def save(self, path, colors=96):
        q = self.img.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        q.save(path, optimize=True)
        return self.img


C = dict(
    base=(104, 120, 80), park=(96, 134, 70), forest=(56, 90, 44), shrub=(88, 110, 62),
    barren=(128, 118, 98), grass=(92, 140, 66), pitch=(80, 146, 66), track=(160, 84, 64),
    garden=(100, 138, 72), cemetery=(96, 124, 82), developed=(112, 112, 104),
    parking=(92, 92, 96), plaza=(176, 170, 156), water=(48, 84, 122), pool=(80, 160, 196),
    sidewalk=(166, 162, 152), asphalt=(62, 62, 66), highway=(72, 72, 76), line=(176, 150, 64),
    footway=(176, 170, 160), path=(150, 134, 104), steps=(140, 140, 138), rail=(98, 86, 76),
    building=(72, 72, 74), stream=(60, 100, 130),
)
FOREST_SET = {C["forest"]}
GREEN_SET = {C["park"], C["grass"], C["garden"], C["cemetery"]}

ROAD_W = dict(motorway=16, trunk=14, primary=13, secondary=11, tertiary=9, residential=7,
              unclassified=6, living_street=6, service=4, unknown=5)
SIDEWALK_CLASSES = {"primary", "secondary", "tertiary", "residential", "unclassified", "living_street"}
FOOT_W = dict(footway=2.2, path=1.8, pedestrian=4, steps=2.2, cycleway=2.2, track=3, bridleway=2)


def flag_pieces(line, flags):
    """Split a segment into (subline, is_bridge, is_tunnel) by Overture road_flags ranges."""
    cuts = {0.0, 1.0}
    for f in flags or []:
        b = f.get("between") or [0.0, 1.0]
        cuts.update(b)
    cuts = sorted(c for c in cuts if 0 <= c <= 1)
    out = []
    for a, b in zip(cuts, cuts[1:]):
        if b - a < 1e-6:
            continue
        mid = (a + b) / 2
        vals = set()
        for f in flags or []:
            r = f.get("between") or [0.0, 1.0]
            if r[0] <= mid <= r[1]:
                vals.update(f["values"])
        sub = substring(line, a, b, normalized=True)
        if isinstance(sub, LineString) and sub.length > 0.01:
            out.append((sub, "is_bridge" in vals, "is_tunnel" in vals))
    return out


# --------------------------------------------------------------------------- main
def main():
    global INNER, OUTER
    os.makedirs(OUT, exist_ok=True)
    landmarks  # noqa: B018  overrides registered on import

    outline_ll = json.load(open(os.path.join(HERE, "outline.json")))
    outline = Polygon([geo.project(lon, lat) for lon, lat in outline_ll])
    detail = outline.buffer(DETAIL_BUFFER)

    W, E, S, N = WORLD_LL
    wx0, wz1 = geo.project(W, S); wx1, wz0 = geo.project(E, N)
    ox0 = math.floor(wx0 / OUTER_DX) * OUTER_DX; oz0 = math.floor(wz0 / OUTER_DX) * OUTER_DX
    OUTER = Grid(ox0, oz0, OUTER_DX, int((wx1 - ox0) // OUTER_DX) + 1, int((wz1 - oz0) // OUTER_DX) + 1)
    bx0, bz0, bx1, bz1 = outline.bounds
    # inner grid aligned to the outer grid so both meshes share edge vertices
    ix0 = math.floor((bx0 - INNER_MARGIN - ox0) / OUTER_DX) * OUTER_DX + ox0
    iz0 = math.floor((bz0 - INNER_MARGIN - oz0) / OUTER_DX) * OUTER_DX + oz0
    ix1 = math.ceil((bx1 + INNER_MARGIN - ox0) / OUTER_DX) * OUTER_DX + ox0
    iz1 = math.ceil((bz1 + INNER_MARGIN - oz0) / OUTER_DX) * OUTER_DX + oz0
    INNER = Grid(ix0, iz0, INNER_DX, int((ix1 - ix0) / INNER_DX) + 1, int((iz1 - iz0) / INNER_DX) + 1)

    dem = DEM()
    OUTER.fill(dem); INNER.fill(dem)
    print("grids", OUTER.nx, OUTER.nz, INNER.nx, INNER.nz)

    # ---------------- ground paint
    P_in = Painter(INNER, INNER_RES, C["base"])
    P_out = Painter(OUTER, OUTER_RES, C["base"])
    painters = [P_in, P_out]

    lu = load("land_use", ["class", "subtype", "geometry"])
    lc = load("land_cover", ["subtype", "geometry"])
    wt = load("water", ["class", "subtype", "geometry"])
    inf = load("infra", ["class", "subtype", "geometry"])
    lu_rows = [(c, s, to_local(wkb.loads(g))) for c, s, g in zip(*[lu.column(k).to_pylist() for k in ("class", "subtype", "geometry")])]
    lu_rows = [r for r in lu_rows if r[2].geom_type in ("Polygon", "MultiPolygon")]
    lu_rows.sort(key=lambda r: -r[2].area)

    def paint_poly(g, col):
        for p in painters:
            p.poly(g, col)

    for c, s, g in lu_rows:
        if s in ("park", "protected") or c in ("park", "nature_reserve", "golf_course", "recreation_ground"):
            paint_poly(g, C["park"])
        elif s == "developed" or c in ("commercial", "retail", "industrial", "brownfield", "construction"):
            paint_poly(g, C["developed"])
    for s, g in zip(*[lc.column(k).to_pylist() for k in ("subtype", "geometry")]):
        if s in ("forest", "shrub", "barren"):
            paint_poly(to_local(wkb.loads(g)), C[s])
    for c, s, g in lu_rows:
        if c in ("grass", "village_green", "meadow", "fairway", "green", "tee", "dog_park", "playground", "flowerbed"):
            paint_poly(g, C["grass"])
        elif c in ("garden", "allotments", "plant_nursery"):
            paint_poly(g, C["garden"])
        elif c in ("pitch", "stadium"):
            paint_poly(g, C["pitch"])
        elif c == "track":
            paint_poly(g, C["track"])
        elif c in ("cemetery", "grave_yard"):
            paint_poly(g, C["cemetery"])
        elif s == "pedestrian" or c in ("plaza", "pedestrian"):
            paint_poly(g, C["plaza"])
    for c, s, g in zip(*[inf.column(k).to_pylist() for k in ("class", "subtype", "geometry")]):
        if c == "parking":
            gg = to_local(wkb.loads(g))
            if gg.geom_type in ("Polygon", "MultiPolygon"):
                paint_poly(gg, C["parking"])
    for c, s, g in zip(*[wt.column(k).to_pylist() for k in ("class", "subtype", "geometry")]):
        gg = to_local(wkb.loads(g))
        if gg.geom_type in ("Polygon", "MultiPolygon"):
            paint_poly(gg, C["pool"] if c in ("swimming_pool", "reflecting_pool") else C["water"])
        elif s in ("stream", "canal") and gg.geom_type.endswith("LineString"):
            P_in.line(gg, 2.5, C["stream"])

    # ---------------- roads
    rd = load("roads", ["id", "names", "subtype", "class", "road_flags", "geometry"])
    segs = []
    for rid, nm, sub, cls, flags, g in zip(*[rd.column(k).to_pylist() for k in ("id", "names", "subtype", "class", "road_flags", "geometry")]):
        line = to_local(wkb.loads(g))
        segs.append((rid, nm and nm.get("primary"), sub, cls, flags, line))

    ground_pieces = []  # (line, cls, sub)
    bridges = []
    named_lines = {}
    for rid, nm, sub, cls, flags, line in segs:
        if line.geom_type != "LineString":
            continue
        for piece, is_bridge, is_tunnel in flag_pieces(line, flags):
            if is_tunnel:
                continue
            if is_bridge:
                bridges.append((piece, cls, sub))
            else:
                ground_pieces.append((piece, cls, sub))
        if nm and sub == "road" and cls not in FOOT_W and INNER.contains(*line.coords[0]):
            named_lines.setdefault(nm, []).append(line)

    order = ["service", "unknown", "unclassified", "living_street", "residential", "tertiary", "secondary", "primary", "trunk", "motorway"]
    road_pieces = [p for p in ground_pieces if p[2] == "road" and p[1] in ROAD_W]
    road_pieces.sort(key=lambda p: order.index(p[1]) if p[1] in order else 0)
    for p in painters:
        for line, cls, sub in road_pieces:
            if cls in SIDEWALK_CLASSES:
                p.line(line, ROAD_W[cls] + 4.4, C["sidewalk"])
    for p in painters:
        for line, cls, sub in road_pieces:
            p.line(line, ROAD_W[cls], C["highway"] if cls in ("motorway", "trunk") else C["asphalt"])
    for line, cls, sub in road_pieces:
        if cls in ("primary", "secondary", "trunk"):
            P_in.line(line, 0.6, C["line"])
        elif cls in ("tertiary", "residential"):
            P_in.line(line, 0.6, (150, 146, 136), dash=(3, 6))
    for p in painters:
        for line, cls, sub in ground_pieces:
            if sub == "road" and cls in FOOT_W:
                col = C["path"] if cls in ("path", "track", "bridleway") else C["steps"] if cls == "steps" else C["footway"]
                p.line(line, FOOT_W[cls], col)
            elif sub == "rail":
                p.line(line, 4.0, C["rail"])
                if p is P_in:
                    p.line(line, 0.4, (60, 56, 54))

    # ---------------- buildings
    bt = load("buildings", ["id", "names", "height", "num_floors", "class", "facade_color", "has_parts", "geometry"])
    pt = load("parts", ["building_id", "names", "height", "min_height", "num_floors", "geometry"])
    parts_by = {}
    for bid, pn, h, mh, f, g in zip(*[pt.column(k).to_pylist() for k in ("building_id", "names", "height", "min_height", "num_floors", "geometry")]):
        parts_by.setdefault(bid, []).append((h, mh, f, to_local(wkb.loads(g)), pn and pn.get("primary")))

    recs = []  # dicts
    names = []
    name_idx = {}
    spires = []
    HOUSE = {"house", "detached", "semidetached_house", "terrace", "residential", "cabin"}
    PALETTE = {
        0: [(158, 84, 62), (176, 128, 92), (196, 164, 124), (150, 104, 80), (186, 150, 112), (140, 76, 58), (204, 184, 150)],
        1: [(196, 184, 160), (184, 172, 150)],
        2: [(200, 196, 182), (168, 180, 190), (192, 170, 140), (150, 162, 140), (204, 204, 208), (164, 124, 104), (180, 150, 150)],
        3: [(110, 130, 150), (92, 112, 132), (140, 150, 162), (120, 122, 126)],
        4: [(172, 170, 162), (152, 152, 150), (186, 180, 168)],
        5: [(176, 214, 206)],
        6: [(160, 160, 154)],
    }
    NAMED_TINT = {
        "U.S. Steel Tower": (98, 62, 46), "One PPG Place": (58, 66, 82), "Gulf Tower": (190, 178, 158),
        "Grant Building": (196, 186, 166), "Koppers Tower": (196, 182, 156), "BNY Mellon Center": (130, 132, 138),
    }
    DOWNTOWN_STONE = {"Gulf Tower", "Grant Building", "Koppers Tower", "Frick Building", "Union Trust Building",
                      "Arrott Building", "Commonwealth Building", "William Penn Place", "Allegheny County Courthouse"}

    def add_rec(ring_polys, bottom, top, mat, color, roof, nm):
        if nm:
            if nm not in name_idx:
                name_idx[nm] = len(names); names.append(nm)
            ni = name_idx[nm]
        else:
            ni = -1
        for poly in ring_polys:  # one record per shell so holes stay with their shell
            recs.append(dict(polys=[poly], bottom=bottom, top=top, mat=mat, color=color, roof=roof, name=ni))

    n_detail = 0
    for bid, nmd, h, f, cls, fc, hp, g in zip(*[bt.column(k).to_pylist() for k in ("id", "names", "height", "num_floors", "class", "facade_color", "has_parts", "geometry")]):
        G = to_local(wkb.loads(g))
        if not G.is_valid:
            G = G.buffer(0)
        nm = nmd and nmd.get("primary")
        c = G.centroid
        if nm is None:
            nm = landmarks.name_fix(c.x, c.y, G.area)
        if not OUTER.contains(c.x, c.y):
            continue
        in_detail = detail.contains(c)
        area = G.area
        if area < (8 if in_detail else 50):
            continue
        tol = 0.3 if in_detail else 1.0
        S_ = G.simplify(tol, preserve_topology=True)
        pp = polys(S_)
        if not pp:
            continue
        coords = [pt_ for p in pp for pt_ in p.exterior.coords]
        gs = [ground(x, z) for x, z in coords[::max(1, len(coords) // 24)]] + [ground(c.x, c.y)]
        gmin, gmean = min(gs), float(np.mean(gs))
        if cb.is_custom(nm):
            crecs, csp = cb.build(nm, G, gmin, gmean, with_spires=True, parts=parts_by.get(bid))
            for r in crecs:
                add_rec([r["poly"].simplify(0.2, preserve_topology=True)], r["bottom"], r["top"], r["mat"], r["color"], r["roof"], nm)
            spires.extend(csp)
            n_detail += in_detail
            for p in painters:
                for q in pp:
                    p.poly(q, C["building"])
            continue
        height = geo.resolve_height(nm, h, f, cls, area)
        downtown = c.x < DOWNTOWN_X
        # material
        if cls in ("glasshouse", "greenhouse") or (nm or "").startswith("Phipps"):
            mat = 5
        elif cls == "parking" or (nm or "").endswith("Garage"):
            mat = 6
        elif nm in landmarks.STONE or nm in DOWNTOWN_STONE:
            mat = 1
        elif downtown and height >= 45:
            mat = 3
        elif cls in ("hospital",) or (cls == "office" and height > 30):
            mat = 4
        elif cls in HOUSE or (cls is None and area < 250 and height <= 12):
            mat = 2
        elif cls == "university":
            mat = 4 if h01(bid) < 0.3 else 0
        else:
            mat = 0
        color = None
        if fc:
            color = hcolor(fc)
        if nm in NAMED_TINT:
            color = NAMED_TINT[nm]
        if nm in cb.STYLE:
            mat, color = cb.STYLE[nm]["mat"], cb.STYLE[nm]["color"]
        if color is None:
            pal = PALETTE[mat]
            if mat == 0 and c.x > 500 and c.y > 0 and c.y < 600:  # CMU campus: buff brick
                color = (188, 158, 112)
            else:
                color = pal[int(h01(bid + "c") * len(pal)) % len(pal)]
        # gabled houses
        roof = 0
        if mat == 2 and area < 400 and height <= 14 and len(pp) == 1:
            mrr = pp[0].minimum_rotated_rectangle
            if mrr.area > 0 and pp[0].area / mrr.area > 0.82:
                roof = 1
                rc = list(mrr.exterior.coords)[:4]
                # start the ring on a long edge
                e0 = math.dist(rc[0], rc[1]); e1 = math.dist(rc[1], rc[2])
                if e1 > e0:
                    rc = rc[1:] + rc[:1]
                pp = [Polygon(rc)]
        if not in_detail:
            out_pp = []
            for p in pp:
                mrr = p.minimum_rotated_rectangle
                out_pp.append(mrr if mrr.area > 0 and p.area / mrr.area > 0.78 else Polygon(p.exterior))
            pp = out_pp
        parts = parts_by.get(bid) if hp else None
        if parts:
            parts_area = sum(p[3].area for p in parts)
            for ph, pmh, pf, pg, _pn in parts:
                phh = ph if ph else (pf * 3.6 + 1.5 if pf else (8 if nm == "Litchfield Towers Complex" else height))
                bottom = gmean + (pmh or 0) if pmh else gmin - 1.0
                add_rec(polys(pg.simplify(0.2, preserve_topology=True)), bottom, gmean + phh, mat, color, 0, nm)
            if parts_area > 0.6 * area:
                n_detail += in_detail
                continue
        add_rec(pp, gmin - 1.0, gmean + height, mat, color, roof, nm)
        n_detail += in_detail
        if nm in landmarks.SPIRES:
            top, mode = landmarks.SPIRES[nm]
            mrr = pp[0].minimum_rotated_rectangle
            rc = list(mrr.exterior.coords)[:4]
            if mode == "center":
                spires.append(dict(x=c.x, z=c.y, y0=gmean + height - 2, side=8, tower=gmean + top * 0.55, top=gmean + top))
            else:
                # twin towers at the short side facing south (Fifth Avenue)
                edges = [(rc[i], rc[(i + 1) % 4]) for i in range(4)]
                edges.sort(key=lambda e: math.dist(*e))
                short = edges[:2]
                a, b = max(short, key=lambda e: e[0][1] + e[1][1])
                for t in (0.18, 0.82):
                    x = a[0] + (b[0] - a[0]) * t; z = a[1] + (b[1] - a[1]) * t
                    # pull 4 m inward toward the centroid
                    vx, vz = c.x - x, c.y - z; L = math.hypot(vx, vz) or 1
                    spires.append(dict(x=x + vx / L * 4, z=z + vz / L * 4, y0=gmean + height - 2, side=7,
                                       tower=gmean + top * 0.55, top=gmean + top))
        for p in painters:
            for q in pp:
                p.poly(q, C["building"])
    print("buildings", len(recs), "detail", n_detail, "names", len(names))

    # pack buildings
    ring_counts, ring_lens, coords = [], [], []
    bottoms, tops, mats, roofs, cols, nidx = [], [], [], [], [], []
    for r in recs:
        rings = []
        for p in r["polys"]:
            rings.append(list(p.exterior.coords)[:-1])
            rings.extend(list(h.coords)[:-1] for h in p.interiors)
        rings = [rg for rg in rings if len(rg) >= 3]
        if not rings:
            continue
        # one record per polygon so holes stay attached to their shell
        ring_counts.append(len(rings))
        for rg in rings:
            ring_lens.append(len(rg))
            for x, z in rg:
                coords.extend((int(round(x * 4)), int(round(z * 4))))
        bottoms.append(r["bottom"]); tops.append(r["top"]); mats.append(r["mat"]); roofs.append(r["roof"])
        cols.extend(r["color"]); nidx.append(r["name"])
    nb = len(bottoms)
    arrays = [
        ("ringCount", np.array(ring_counts, np.uint8)),
        ("ringLen", np.array(ring_lens, np.uint16)),
        ("coords", np.array(coords, np.int16)),
        ("bottom", np.array(bottoms, np.float32)),
        ("top", np.array(tops, np.float32)),
        ("mat", np.array(mats, np.uint8)),
        ("roof", np.array(roofs, np.uint8)),
        ("color", np.array(cols, np.uint8)),
        ("name", np.array(nidx, np.int16)),
    ]
    layout = {}
    blob = bytearray()
    for k, a in arrays:
        blob += b"\0" * ((-len(blob)) % 4)
        layout[k] = dict(offset=len(blob), length=int(a.size), type=a.dtype.name)
        blob += a.tobytes()
    write_b64json(os.path.join(OUT, "buildings.json"), bytes(blob))
    json.dump(names, open(os.path.join(OUT, "names.json"), "w"), separators=(",", ":"))

    # ---------------- bridges (3D decks)
    bridge_out = []
    for line, cls, sub in bridges:
        if sub == "rail":
            w = 5.0
        elif cls in FOOT_W:
            w = FOOT_W[cls] + 1
        else:
            w = ROAD_W.get(cls, 6) + (3 if cls in SIDEWALK_CLASSES else 1)
        L = line.length
        n = max(2, int(math.ceil(L / 8)) + 1)
        pts = [line.interpolate(i / (n - 1), normalized=True) for i in range(n)]
        dist = np.array([i * L / (n - 1) for i in range(n)])
        gnd = np.array([ground(p.x, p.y) for p in pts])
        ys = geo.bridge_deck(dist, gnd)
        bridge_out.append(dict(w=round(w, 1), rail=sub == "rail", foot=cls in FOOT_W,
                               pts=[[round(p.x, 1), round(p.y, 1), round(float(y), 2)] for p, y in zip(pts, ys)]))
    street_names = sorted(named_lines)
    street_lines = []
    for i, nm in enumerate(street_names):
        for l in named_lines[nm]:
            s = l.simplify(2.0)
            street_lines.append([i] + [round(v, 1) for xy in s.coords for v in xy])
    json.dump(dict(streets=street_names, lines=street_lines, bridges=bridge_out),
              open(os.path.join(OUT, "roads.json"), "w"), separators=(",", ":"))
    print("bridges", len(bridge_out), "street lines", len(street_lines))

    # ---------------- forest cleanup: the land-cover forest is coarse and blankets the city.
    # Wherever buildings or streets are within ~20 m, forest becomes ordinary yard/lawn.
    from PIL import ImageFilter
    for P in painters:
        im = np.asarray(P.img).copy()
        urban = np.zeros(im.shape[:2], bool)
        for col in (C["building"], C["asphalt"], C["sidewalk"], C["highway"]):
            urban |= np.all(im == col, axis=2)
        k = max(1, int(round(5.0 / P.res)))  # work at ~5 m pixels
        small = Image.fromarray((urban * 255).astype(np.uint8)).resize(
            (max(1, im.shape[1] // k), max(1, im.shape[0] // k)), Image.BOX)
        rad = max(1, int(round(20.0 / (k * P.res))))
        small = small.point(lambda v: 255 if v > 0 else 0).filter(ImageFilter.MaxFilter(2 * rad + 1))
        near = np.asarray(small.resize((im.shape[1], im.shape[0]), Image.NEAREST)) > 0
        forest = np.all(im == C["forest"], axis=2)
        im[forest & near] = C["base"]
        P.img = Image.fromarray(im); P.d = ImageDraw.Draw(P.img)

    # ---------------- trees from painted ground
    def tree_pts(P, density_forest, density_green, skip_inner=False):
        im = np.asarray(P.img)
        g = P.g
        area = (g.x1 - g.x0) * (g.z1 - g.z0)
        n = int(area / density_forest)
        xs = rng.uniform(g.x0, g.x1, n); zs = rng.uniform(g.z0, g.z1, n)
        ix = np.clip(((xs - g.x0) / P.res).astype(int), 0, im.shape[1] - 1)
        iz = np.clip(((zs - g.z0) / P.res).astype(int), 0, im.shape[0] - 1)
        px = im[iz, ix]
        f = np.all(px == C["forest"], axis=1)
        gr = np.zeros(n, bool)
        for col in GREEN_SET:
            gr |= np.all(px == col, axis=1)
        base = np.all(px == C["base"], axis=1)  # yards: occasional street/yard tree
        u = rng.uniform(0, 1, n)
        keep = f | (gr & (u < density_forest / density_green)) | (base & (u < density_forest / (density_green * 1.5)))
        if skip_inner:
            keep &= ~((xs > INNER.x0) & (xs < INNER.x1) & (zs > INNER.z0) & (zs < INNER.z1))
        return xs[keep], zs[keep]

    tx1, tz1 = tree_pts(P_in, 110, 1400)
    tx2, tz2 = tree_pts(P_out, 700, 8000, skip_inner=True)
    tx = np.concatenate([tx1, tx2]); tz = np.concatenate([tz1, tz2])
    size = rng.integers(0, 256, len(tx)).astype(np.uint8)
    write_b64json(os.path.join(OUT, "trees.json"),
                  np.stack([np.round(tx * 4), np.round(tz * 4)], 1).astype(np.int16).tobytes() + size.tobytes())
    print("trees", len(tx))

    # ---------------- terrain files
    # Outer vertices well inside the inner grid are pushed down so the inner mesh wins.
    oq = OUTER.q.astype(np.int32).copy()
    xs = OUTER.x0 + np.arange(OUTER.nx) * OUTER.dx; zs = OUTER.z0 + np.arange(OUTER.nz) * OUTER.dx
    mx = (xs > INNER.x0 + 1) & (xs < INNER.x1 - 1); mz = (zs > INNER.z0 + 1) & (zs < INNER.z1 - 1)
    oq[np.ix_(mz, mx)] -= 80
    OUTER.q = np.clip(oq, 0, 65535).astype(np.uint16)
    write_b64json(os.path.join(OUT, "terrain_outer.json"), OUTER.q.tobytes())
    write_b64json(os.path.join(OUT, "terrain_inner.json"), INNER.q.tobytes())
    P_in.save(os.path.join(OUT, "ground_inner.png"))
    P_out.save(os.path.join(OUT, "ground_outer.png"))

    meta = dict(
        origin=dict(lon=geo.LON0, lat=geo.LAT0, mPerDegLon=geo.M_PER_DEG_LON, mPerDegLat=geo.M_PER_DEG_LAT, yOffset=geo.Y_OFFSET),
        inner=INNER.meta("terrain_inner.json") | dict(texture="ground_inner.png"),
        outer=OUTER.meta("terrain_outer.json") | dict(texture="ground_outer.png"),
        buildings=dict(file="buildings.json", count=nb, layout=layout, coordScale=0.25),
        trees=dict(file="trees.json", count=int(len(tx))),
        outline=[[round(x, 1), round(z, 1)] for x, z in outline.exterior.coords],
        spires=[{k: round(v, 2) for k, v in s.items()} for s in spires],
        waterY=round(216.5 - geo.Y_OFFSET, 2),
    )
    json.dump(meta, open(os.path.join(OUT, "meta.json"), "w"), indent=1)
    for f in sorted(os.listdir(OUT)):
        print(f"  {f:20s} {os.path.getsize(os.path.join(OUT, f)) / 1024:8.0f} KB")


if __name__ == "__main__":
    main()

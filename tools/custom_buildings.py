"""Hand-modelled massing for landmarks whose plain extrusion looks wrong.

Each builder gets the footprint (local metres, x east / z south), the lowest and mean
ground height under it, and returns records:
    dict(poly=Polygon, bottom=y, top=y, mat=int, color=(r,g,b), roof=flags)
Coordinates follow the real footprint, so volumes stay on their true outlines.
"""
import math

from shapely import affinity
from shapely.geometry import MultiPolygon, Polygon

# facade materials (must match src/world/buildGeometry.js / src/render/textures.js)
BRICK, STONE, SIDING, GLASS, CONCRETE, GLASSHOUSE, PARKING = range(7)
(BRUTALIST, GOTHIC, CHAPEL, CLASSICAL, ARENA, ARENA_DRUM, FINS, GLASS_CLEAR, PLAIN_STONE, BLACK_GLASS,
 TOWER, BOARD, HORNBOSTEL, RENAISSANCE, ZINC) = range(7, 22)

# roof flags
GABLE, STEEP, CAP_BOTTOM, DOME, GREEN, HIP, PEAK = 1, 2, 4, 8, 16, 32, 64
# HIP: terracotta hipped roof inset from the walls; PEAK: hip rises to (nearly) a point

LIMESTONE = (214, 206, 188)

# Facade/colour corrections for buildings that keep their data massing.
STYLE = {
    "Cathedral of Learning": dict(mat=GOTHIC, color=LIMESTONE),
    "Mervis Hall": dict(mat=BLACK_GLASS, color=(255, 255, 255)),
    "Stephen Foster Memorial": dict(mat=GOTHIC, color=LIMESTONE),
    "Wesley W. Posvar Hall": dict(mat=BRUTALIST, color=(208, 200, 184)),
    "Benedum Hall": dict(mat=BRUTALIST, color=(196, 190, 178)),
    # Carnegie Mellon: Hornbostel's buff "factory" brick with terra-cotta trim (textures carry true colour)
    **{n: dict(mat=HORNBOSTEL, color=(255, 255, 255)) for n in (
        "Baker Hall", "Porter Hall", "Doherty Hall", "College of Fine Arts", "Hamburg Hall", "Posner Hall",
        "Hall of the Arts", "Cyert Hall", "Warner Hall", "Smith Hall", "Newell-Simon Hall", "Purnell Center for the Arts",
        "Cohon University Center", "Scott Hall", "Roberts Engineering Hall", "ANSYS Hall", "Scaife Hall",
        "Facilities Management Services Building", "TCS Hall", "Collaborative Innovation Center")},
    "Margaret Morrison Carnegie Hall": dict(mat=HORNBOSTEL, color=(246, 236, 224)),  # variegated brick
    "Wean Hall": dict(mat=BRUTALIST, color=(188, 186, 180)),
    "Hunt Library": dict(mat=GLASS, color=(214, 220, 226)),  # 1961 aluminium-and-glass box
    "Gates Center for Computer Science": dict(mat=ZINC, color=(255, 255, 255)),
    "Hillman Center for Future Generation Technologies": dict(mat=ZINC, color=(255, 255, 255)),
    "Tepper School of Business": dict(mat=GLASS, color=(226, 232, 236)),
    "Mellon Institute": dict(mat=CLASSICAL, color=LIMESTONE),  # 62 monolithic limestone columns
}


def polys(g):
    if g is None or g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g]
    if isinstance(g, MultiPolygon):
        return list(g.geoms)
    return [p for gg in getattr(g, "geoms", []) for p in polys(gg)]


def _frame(G):
    """Oriented frame of the footprint's min rotated rectangle.

    Returns (corners, edges) with corners ordered around the rectangle.
    """
    rc = list(G.minimum_rotated_rectangle.exterior.coords)[:4]
    return rc


def _rec(poly, bottom, top, mat, color, roof=0):
    return dict(poly=poly, bottom=bottom, top=top, mat=mat, color=color, roof=roof)


def _corner_frame(G, want):
    """Corner of the mrr most in direction `want` (dx, dz) and unit vectors along its two edges."""
    rc = _frame(G)
    i = max(range(4), key=lambda k: rc[k][0] * want[0] + rc[k][1] * want[1])
    c = rc[i]
    a, b = rc[(i - 1) % 4], rc[(i + 1) % 4]

    def unit(p):
        dx, dz = p[0] - c[0], p[1] - c[1]
        L = math.hypot(dx, dz)
        return (dx / L, dz / L), L

    return c, unit(a), unit(b)


def _quad(c, u, v, u0, u1, v0, v1):
    P = lambda s, t: (c[0] + u[0] * s + v[0] * t, c[1] + u[1] * s + v[1] * t)
    return Polygon([P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)])


def _rot_quad(c, u, v, u0, u1, v0, v1, deg, pivot):
    """_quad rotated by `deg` about the (u, v) point `pivot`."""
    q = _quad(c, u, v, u0, u1, v0, v1)
    px, pz = c[0] + u[0] * pivot[0] + v[0] * pivot[1], c[1] + u[1] * pivot[0] + v[1] * pivot[1]
    return affinity.rotate(q, deg, origin=(px, pz))


# Hillman's 2025 entry addition (GBBN): glass volumes "stacked like books" up to level 3, ~15 m,
# with a green roof terrace on top. Each book: (u0, u1, v0, v1, rotation deg, height m).
# u runs west along Forbes from the NE corner, v south along Schenley Drive.
HILLMAN_BOOKS = [(0.0, 30.0, 0.0, 24.0, 0.0, 5.0),
                 (-3.0, 30.0, 1.5, 22.0, 6.0, 4.8),
                 (2.5, 34.0, -4.0, 25.0, -5.0, 5.0)]
HILLMAN_CREAM = (226, 222, 210)


def hillman(G, gmin, gmean):
    c, (u, Lu), (v, Lv) = _corner_frame(G, (1, -1))
    k = min(1.0, Lu * 0.5 / 36, Lv * 0.45 / 30)  # shrink on small test footprints
    out = []
    # the original 1968 block keeps its fins and wraps behind the books: only the plaza corner is cut,
    # and the books run several metres into the old mass so the two read as one building
    carve = _quad(c, u, v, -1, 24 * k, -1, 18 * k)
    core = G.difference(carve)
    for p in polys(core):
        out.append(_rec(p, gmin - 1, gmean + 19.5, FINS, HILLMAN_CREAM))
    for p in polys(core.buffer(-16, join_style=2)):
        out.append(_rec(p, gmean + 19.5, gmean + 24, FINS, HILLMAN_CREAM))
    y = gmin - 1
    pivot = (16 * k, 12 * k)
    for i, (u0, u1, v0, v1, deg, h) in enumerate(HILLMAN_BOOKS):
        book = _rot_quad(c, u, v, u0 * k, u1 * k, v0 * k, v1 * k, deg, pivot)
        y1 = (gmean if i == 0 else y) + h - 0.9
        tint = (196, 214, 228) if i == 0 else (210, 228, 240)
        out.append(_rec(book, y, y1, GLASS_CLEAR, tint, CAP_BOTTOM if i else 0))
        # white "cover" slab on top of each book, a touch larger so the edges read
        top_roof = GREEN if i == len(HILLMAN_BOOKS) - 1 else 0
        out.append(_rec(book.buffer(0.6, join_style=2), y1, y1 + 0.9, PLAIN_STONE, (246, 244, 238), CAP_BOTTOM | top_roof))
        y = y1 + 0.9
    return out


def posvar(G, gmin, gmean):
    # Brutalist: recessed ground floor, upper floors stepping outward over it.
    col, top = STYLE["Wesley W. Posvar Hall"]["color"], gmean + 24
    tiers = [(G.buffer(-3.5, join_style=2), gmin - 1, gmean + 5.4, 0),
             (G.buffer(-1.6, join_style=2), gmean + 5.4, gmean + 9.6, CAP_BOTTOM),
             (G, gmean + 9.6, top, CAP_BOTTOM)]
    return [_rec(p, b, t, BRUTALIST, col, r) for g, b, t, r in tiers for p in polys(g)]


def petersen(G, gmin, gmean):
    # Concourse ring (precast + glass), oval arena drum with ribbed metal, shallow domed roof,
    # and the tall colonnade wing on the straight north-east side.
    rc = _frame(G)
    cx = sum(p[0] for p in rc) / 4
    cz = sum(p[1] for p in rc) / 4
    edges = [(rc[i], rc[(i + 1) % 4]) for i in range(4)]

    def mid(e):
        return ((e[0][0] + e[1][0]) / 2, (e[0][1] + e[1][1]) / 2)

    ne = max(edges, key=lambda e: (mid(e)[0] - cx) - (mid(e)[1] - cz))
    m = mid(ne)
    nx, nz = m[0] - cx, m[1] - cz
    L = math.hypot(nx, nz)
    nx, nz = nx / L, nz / L
    half_depth = L  # centre to NE face
    half_len = math.dist(*ne) / 2
    out = [_rec(p, gmin - 1, gmean + 15, ARENA, (204, 186, 168)) for p in polys(G)]
    # wing: band along the NE face
    tx, tz = -nz, nx
    wing = Polygon([(m[0] + tx * s * half_len * 0.92 - nx * d, m[1] + tz * s * half_len * 0.92 - nz * d)
                    for s, d in ((-1, 0.5), (1, 0.5), (1, 15), (-1, 15))])
    wing = wing.intersection(G.buffer(0.5))
    for p in polys(wing):
        out.append(_rec(p, gmean + 15, gmean + 24, ARENA, (210, 192, 174), CAP_BOTTOM))
    # drum: ellipse in the arena half, away from the wing
    dcx, dcz = cx - nx * half_depth * 0.18, cz - nz * half_depth * 0.18
    ang = math.degrees(math.atan2(tz, tx))
    drum = None
    for k in (0.42, 0.38, 0.34, 0.3, 0.26):
        e = Polygon([(math.cos(t) * half_len * k * 1.05, math.sin(t) * half_depth * k * 1.6)
                     for t in (i * 2 * math.pi / 32 for i in range(32))])
        e = affinity.translate(affinity.rotate(e, ang, origin=(0, 0)), dcx, dcz)
        if G.buffer(-4).contains(e):
            drum = e
            break
    if drum is not None:
        out.append(_rec(drum, gmean + 15, gmean + 31, ARENA_DRUM, (78, 82, 88), DOME))
    return out


def soldiers_sailors(G, gmin, gmean):
    col = (216, 210, 194)
    out = [_rec(p, gmin - 1, gmean + 21, CLASSICAL, col) for p in polys(G)]
    y = gmean + 21
    for k in range(1, 6):
        g = G.minimum_rotated_rectangle.buffer(-3.2 * k, join_style=2).intersection(G)
        if g.is_empty:
            break
        for p in polys(g):
            out.append(_rec(p, y, y + 2.2, PLAIN_STONE, (150, 150, 146) if k > 1 else col))
        y += 2.2
    return out


def heinz_chapel(G, gmin, gmean, with_spires=False):
    rc = _frame(G)
    e0, e1 = math.dist(rc[0], rc[1]), math.dist(rc[1], rc[2])
    if e1 > e0:
        rc = rc[1:] + rc[:1]
        e0, e1 = e1, e0
    c = G.minimum_rotated_rectangle.centroid
    u = ((rc[1][0] - rc[0][0]) / e0, (rc[1][1] - rc[0][1]) / e0)  # along the nave
    v = (-u[1], u[0])
    P = lambda s, t: (c.x + u[0] * s + v[0] * t, c.y + u[1] * s + v[1] * t)

    def ring(hl, hw):  # long edge first
        return Polygon([P(-hl, -hw), P(hl, -hw), P(hl, hw), P(-hl, hw)])

    stone, eaves, ridge = LIMESTONE, gmean + 17, gmean + 26
    nave = ring(e0 / 2, e1 * 0.3)
    tw = e1 / 2
    tl = e0 * 0.16
    transept = Polygon([P(-tl, -tw), P(-tl, tw), P(tl, tw), P(tl, -tw)])  # long edge (across nave) first
    recs = [_rec(nave, gmin - 1, ridge, CHAPEL, stone, GABLE | STEEP),
            _rec(transept, gmin - 1, ridge - 1, CHAPEL, stone, GABLE | STEEP)]
    spires = [dict(x=c.x, z=c.y, y0=eaves, side=7.0, tower=gmean + 36, top=gmean + 70)]
    return (recs, spires) if with_spires else recs


def _fluted_tower(cx, cz, r, y0, y1, sides=20):
    """20-sided Litchfield-style tower: faceted core plus a full-height precast stripe at every corner."""
    ang0 = math.pi / sides
    core = Polygon([(cx + r * math.cos(ang0 + 2 * math.pi * i / sides), cz + r * math.sin(ang0 + 2 * math.pi * i / sides))
                    for i in range(sides)])
    out = [_rec(core, y0, y1, TOWER, (222, 220, 214))]
    for i in range(sides):
        a = ang0 + 2 * math.pi * i / sides
        ox, oz = math.cos(a), math.sin(a)  # outward
        tx, tz = -oz, ox
        w, d0, d1 = 0.45, -0.3, 0.55
        pier = Polygon([(cx + ox * (r + dd) + tx * s * w, cz + oz * (r + dd) + tz * s * w)
                        for s, dd in ((-1, d0), (1, d0), (1, d1), (-1, d1))])
        out.append(_rec(pier, y0, y1 + 0.8, PLAIN_STONE, (238, 236, 230)))
    # mechanical penthouse
    pent = Polygon([(cx + r * 0.45 * math.cos(2 * math.pi * i / 8), cz + r * 0.45 * math.sin(2 * math.pi * i / 8)) for i in range(8)])
    out.append(_rec(pent, y1, y1 + 3.2, PLAIN_STONE, (200, 198, 192)))
    return out


def litchfield(G, gmin, gmean, parts=None):
    # Deeter & Ritchey 1963: three 20-sided towers (A 19, B 22, C 16 storeys) on a low lobby podium.
    towers = [p for p in (parts or []) if (p[4] or "").startswith("Litchfield Tower ")]
    podium = G
    out = []
    for h, mh, f, g, nm in towers:
        r = math.sqrt(g.area / math.pi)
        c = g.centroid
        top = gmean + (h if h else (f or 16) * 3.0 + 2)
        out += _fluted_tower(c.x, c.y, r, gmin - 1, top)
        podium = podium.difference(c.buffer(r - 0.5, 20))
    for p in polys(podium):
        if p.area > 20:
            out.append(_rec(p, gmin - 1, gmean + 7.5, BRUTALIST, (204, 198, 186)))
    return out


def lawrence(G, gmin, gmean, parts=None):
    # David Lawrence Hall (1968, brutalist): glazed, recessed ground floor under a concrete upper storey;
    # the big lecture halls rise as a windowless board-formed block.
    col = (206, 200, 188)
    out = [_rec(p, gmin - 1, gmean + 4.4, GLASS, (86, 98, 110)) for p in polys(G.buffer(-2.6, join_style=2))]
    out += [_rec(p, gmean + 4.4, gmean + 9.4, BRUTALIST, col, CAP_BOTTOM) for p in polys(G)]
    halls = [p[3] for p in (parts or []) if (p[2] or 0) >= 3]
    for g in halls:
        for p in polys(g.intersection(G).buffer(-1.0, join_style=2)):
            out.append(_rec(p, gmean + 9.4, gmean + 14.4, BOARD, col))
    return out


def frick_fine_arts(G, gmin, gmean):
    # Renaissance villa after the Villa Giulia: white limestone, terracotta hipped roofs,
    # octagonal cupola (~45 ft) over the entrance rotunda facing Schenley Plaza (north).
    eaves = gmean + 12.0
    out = [_rec(p, gmin - 1, eaves, RENAISSANCE, (255, 255, 255), HIP) for p in polys(G)]
    c = G.centroid
    # rotunda sits on the north (plaza) side: step from the centroid toward the north face
    north = min(G.exterior.coords, key=lambda p: p[1])
    rx, rz = c.x + (north[0] - c.x) * 0.35, c.y + (north[1] - c.y) * 0.35
    r = 6.0
    oct_ = Polygon([(rx + r * math.cos(math.pi / 8 + i * math.pi / 4), rz + r * math.sin(math.pi / 8 + i * math.pi / 4))
                    for i in range(8)])
    out.append(_rec(oct_, eaves - 1, gmean + 18.5, RENAISSANCE, (255, 255, 255), HIP | PEAK))
    return out


def hamerschlag(G, gmin, gmean):
    # Hornbostel brick block at the head of the Mall; on its east front the cylindrical
    # "Temple of Venus" colonnade, pierced by the round brick smokestack.
    top = gmean + 20
    out = [_rec(p, gmin - 1, top, HORNBOSTEL, (255, 255, 255)) for p in polys(G)]
    c = G.centroid
    east = max(G.exterior.coords, key=lambda p: p[0])
    tx, tz = c.x + (east[0] - c.x) * 0.6, c.y + (east[1] - c.y) * 0.6
    ring = lambda r, n=20: Polygon([(tx + r * math.cos(2 * math.pi * i / n), tz + r * math.sin(2 * math.pi * i / n)) for i in range(n)])
    out.append(_rec(ring(8.0), top, top + 2.0, PLAIN_STONE, (232, 210, 160)))  # podium
    out.append(_rec(ring(7.0), top + 2.0, top + 10.0, CLASSICAL, (236, 220, 184), DOME))  # colonnade + dome
    out.append(_rec(ring(1.9, 12), top + 10.0, top + 26.0, HORNBOSTEL, (255, 255, 255)))  # smokestack
    return out


BUILDERS = {
    "Hillman Library": hillman,
    "Wesley W. Posvar Hall": posvar,
    "Petersen Events Center": petersen,
    "Soldiers and Sailors Memorial Hall": soldiers_sailors,
    "Heinz Memorial Chapel": heinz_chapel,
    "Litchfield Towers Complex": litchfield,
    "David Lawrence Hall": lawrence,
    "Frick Fine Arts Building": frick_fine_arts,
    "Hamerschlag Hall": hamerschlag,
}
TAKES_PARTS = {litchfield, lawrence}


def is_custom(name):
    return name in BUILDERS


def build(name, G, gmin, gmean, with_spires=False, parts=None):
    """parts: [(height, min_height, floors, local polygon, name)] from Overture building_part."""
    f = BUILDERS[name]
    if f is heinz_chapel:
        return f(G, gmin, gmean, with_spires=with_spires)
    recs = f(G, gmin, gmean, parts=parts) if f in TAKES_PARTS else f(G, gmin, gmean)
    return (recs, []) if with_spires else recs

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
BRUTALIST, GOTHIC, CHAPEL, CLASSICAL, ARENA, ARENA_DRUM, FINS, GLASS_CLEAR, PLAIN_STONE, BLACK_GLASS = range(7, 17)

# roof flags
GABLE, STEEP, CAP_BOTTOM, DOME = 1, 2, 4, 8

LIMESTONE = (214, 206, 188)

# Facade/colour corrections for buildings that keep their data massing.
STYLE = {
    "Cathedral of Learning": dict(mat=GOTHIC, color=LIMESTONE),
    "Mervis Hall": dict(mat=BLACK_GLASS, color=(255, 255, 255)),
    "Litchfield Towers Complex": dict(mat=FINS, color=(220, 216, 206)),
    "Stephen Foster Memorial": dict(mat=GOTHIC, color=LIMESTONE),
    "Wesley W. Posvar Hall": dict(mat=BRUTALIST, color=(208, 200, 184)),
    "Benedum Hall": dict(mat=BRUTALIST, color=(196, 190, 178)),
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


def hillman(G, gmin, gmean):
    # 2024-25 addition: stacked glass volumes at the corner of Forbes Ave and Schenley Drive (NE).
    c, (u, Lu), (v, Lv) = _corner_frame(G, (1, -1))
    # u, v point from the NE corner back along the north (Forbes) and east (Schenley Dr) faces
    along_forbes, along_schenley = min(42, Lu * 0.5), min(34, Lv * 0.45)
    carve = _quad(c, u, v, -1, along_forbes, -1, along_schenley)
    out = []
    core = G.difference(carve)
    for p in polys(core):
        out.append(_rec(p, gmin - 1, gmean + 19.5, FINS, (226, 222, 210)))
    for p in polys(core.buffer(-16, join_style=2)):
        out.append(_rec(p, gmean + 19.5, gmean + 24, FINS, (226, 222, 210)))
    # recessed, darker ground floor
    out.append(_rec(_quad(c, u, v, 2.5, along_forbes, 2.5, along_schenley), gmin - 1, gmean + 4.8, GLASS, (70, 84, 96)))
    # middle glass volume flush with the streets
    out.append(_rec(_quad(c, u, v, 0, along_forbes, 0, along_schenley), gmean + 4.8, gmean + 11.6, GLASS_CLEAR, (206, 224, 236), CAP_BOTTOM))
    # top volume shifted and cantilevered out toward the plaza / Schenley Drive
    out.append(_rec(_quad(c, u, v, 4, along_forbes - 2, -5, along_schenley - 8), gmean + 11.6, gmean + 18.2, GLASS_CLEAR, (214, 230, 240), CAP_BOTTOM))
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


BUILDERS = {
    "Hillman Library": hillman,
    "Wesley W. Posvar Hall": posvar,
    "Petersen Events Center": petersen,
    "Soldiers and Sailors Memorial Hall": soldiers_sailors,
    "Heinz Memorial Chapel": heinz_chapel,
}


def is_custom(name):
    return name in BUILDERS


def build(name, G, gmin, gmean, with_spires=False):
    f = BUILDERS[name]
    if f is heinz_chapel:
        return f(G, gmin, gmean, with_spires=with_spires)
    recs = f(G, gmin, gmean)
    return (recs, []) if with_spires else recs

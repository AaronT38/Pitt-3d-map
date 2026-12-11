"""Shared geometry helpers for the bake: projection, height rules, bridges."""
import math

import numpy as np

# Local frame origin: Cathedral of Learning.
LON0, LAT0 = -79.95319, 40.44431
_phi = math.radians(LAT0)
M_PER_DEG_LAT = 111132.92 - 559.82 * math.cos(2 * _phi) + 1.175 * math.cos(4 * _phi)
M_PER_DEG_LON = 111412.84 * math.cos(_phi) - 93.5 * math.cos(3 * _phi)
Y_OFFSET = 200.0  # world y = elevation ASL - Y_OFFSET


def project(lon, lat):
    """lon/lat -> local metres (x east, z south). Works on scalars or arrays."""
    x = (np.asarray(lon) - LON0) * M_PER_DEG_LON
    z = -(np.asarray(lat) - LAT0) * M_PER_DEG_LAT
    if np.ndim(x) == 0:
        return float(x), float(z)
    return x, z


def unproject(x, z):
    return LON0 + np.asarray(x) / M_PER_DEG_LON, LAT0 - np.asarray(z) / M_PER_DEG_LAT


HEIGHT_OVERRIDES = {}  # filled by landmarks.py


CLASS_DEFAULTS = {
    "house": 9, "detached": 9, "semidetached_house": 9, "terrace": 9, "residential": 10,
    "apartments": 14, "dormitory": 18, "university": 16, "school": 11, "college": 14,
    "hospital": 25, "commercial": 8, "retail": 7, "office": 15, "hotel": 20,
    "garage": 3, "garages": 3, "shed": 3, "carport": 3, "roof": 4, "shelter": 4, "toilets": 3,
    "cabin": 4, "parking": 12, "church": 15, "cathedral": 18, "chapel": 10, "synagogue": 12,
    "religious": 12, "industrial": 9, "warehouse": 9, "greenhouse": 6, "glasshouse": 8,
    "stadium": 20, "sports_centre": 12, "fire_station": 8, "civic": 12, "public": 12,
    "government": 14, "library": 14, "service": 4, "post_office": 8,
}


def resolve_height(name, height, floors, cls, area):
    """Pick a believable building height in metres.

    Order: hand-checked override > data height (if consistent with floor count)
    > floors * 3.6 + 1.5 > default by class > default by footprint area.
    """
    if name and name in HEIGHT_OVERRIDES:
        return HEIGHT_OVERRIDES[name]
    h_ok = height is not None and height >= 2.5
    if h_ok and (not floors or height >= floors * 2.4):
        return height
    if floors and floors > 0:
        return floors * 3.6 + 1.5
    if cls in CLASS_DEFAULTS:
        return CLASS_DEFAULTS[cls]
    if area < 150:
        return 6
    if area < 600:
        return 9
    return 12


def bridge_deck(dist, ground):
    """Deck heights along a bridge polyline.

    dist: cumulative distance per vertex, ground: terrain height per vertex.
    The deck runs straight between the ground heights at its two ends and is
    lifted to clear any terrain in between by at least 0.5 m.
    """
    dist = np.asarray(dist, float)
    ground = np.asarray(ground, float)
    L = dist[-1] if dist[-1] > 0 else 1.0
    t = dist / L
    y = ground[0] + (ground[-1] - ground[0]) * t
    inner = slice(1, len(y) - 1)
    y[inner] = np.maximum(y[inner], ground[inner] + 0.5)
    return y

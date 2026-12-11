import numpy as np

import geo


def test_project_roundtrip():
    for lon, lat in [(-79.95319, 40.44431), (-80.01, 40.44), (-79.93, 40.47)]:
        x, z = geo.project(lon, lat)
        lon2, lat2 = geo.unproject(x, z)
        x2, z2 = geo.project(lon2, lat2)
        assert abs(x - x2) < 0.01 and abs(z - z2) < 0.01
    x, z = geo.project(geo.LON0, geo.LAT0)
    assert abs(x) < 1e-6 and abs(z) < 1e-6
    # north is -z, east is +x, ~111 km per degree of latitude
    _, zn = geo.project(geo.LON0, geo.LAT0 + 0.01)
    assert -1115 < zn < -1105
    xe, _ = geo.project(geo.LON0 + 0.01, geo.LAT0)
    assert 845 < xe < 850


def test_height_rules():
    hr = geo.resolve_height
    # override wins
    assert hr("Cathedral of Learning", 27.0, 42, "university", 4744) == 163
    # implausible data height vs floors -> floors rule
    assert abs(hr("Some Tower", 27.0, 42, "university", 4000) - (42 * 3.6 + 1.5)) < 1e-6
    # plausible data height is used
    assert hr("X", 24.0, 6, "university", 2000) == 24.0
    # floors only
    assert abs(hr(None, None, 3, "apartments", 300) - (3 * 3.6 + 1.5)) < 1e-6
    # class defaults
    assert hr(None, None, None, "house", 120) == 9
    assert hr(None, None, None, "shed", 20) == 3
    assert hr(None, None, None, None, 100) == 6
    assert hr(None, None, None, None, 2000) == 12
    # junk tiny heights ignored
    assert hr(None, 0.4, None, "house", 120) == 9


def test_bridge_interp():
    ground = np.array([10.0, 2.0, 1.0, 9.5, 20.0])
    dist = np.array([0.0, 10.0, 20.0, 30.0, 40.0])
    y = geo.bridge_deck(dist, ground)
    assert abs(y[0] - 10.0) < 1e-6 and abs(y[-1] - 20.0) < 1e-6
    assert abs(y[2] - 15.0) < 1e-6  # linear between ends
    # never below ground + 0.5 (middle bump)
    g2 = np.array([0.0, 30.0, 0.0])
    y2 = geo.bridge_deck(np.array([0.0, 5.0, 10.0]), g2)
    assert y2[1] >= 30.5

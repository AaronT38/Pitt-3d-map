from shapely.geometry import Polygon, box

import custom_buildings as cb


def rect(x0, z0, x1, z1):
    return box(x0, z0, x1, z1)


def test_hillman_glass_addition_sits_at_ne_corner():
    G = rect(0, 0, 80, 80)  # north = small z, east = large x -> NE corner is (80, 0)
    recs = cb.build("Hillman Library", G, gmin=0, gmean=0)
    glass = [r for r in recs if r["mat"] == cb.GLASS_CLEAR]
    assert glass, "addition volumes"
    for r in glass:
        c = r["poly"].centroid
        assert c.x > 40 and c.y < 40
    assert any(r["roof"] & cb.CAP_BOTTOM for r in glass)  # cantilevered volume has a soffit
    stone = [r for r in recs if r["mat"] == cb.FINS]
    assert stone and all(not r["poly"].contains(rect(78, 1, 79, 2)) for r in stone)  # carved corner


def test_posvar_inverted_tiers():
    G = rect(0, 0, 120, 60)
    recs = sorted(cb.build("Wesley W. Posvar Hall", G, gmin=0, gmean=0), key=lambda r: r["bottom"])
    areas = [r["poly"].area for r in recs]
    assert areas == sorted(areas) and len(recs) >= 3  # each tier wider than the one below
    assert all(r["mat"] == cb.BRUTALIST for r in recs)
    assert all(r["roof"] & cb.CAP_BOTTOM for r in recs[1:])
    assert abs(recs[-1]["top"] - 24) < 1e-6


def test_petersen_drum_and_dome():
    G = rect(0, 0, 140, 110)
    recs = cb.build("Petersen Events Center", G, gmin=0, gmean=0)
    drums = [r for r in recs if r["roof"] & cb.DOME]
    assert len(drums) == 1
    assert G.contains(drums[0]["poly"]) and len(drums[0]["poly"].exterior.coords) > 20
    assert drums[0]["top"] > max(r["top"] for r in recs if r is not drums[0])


def test_soldiers_sailors_stepped_roof():
    G = rect(0, 0, 70, 50)
    recs = sorted(cb.build("Soldiers and Sailors Memorial Hall", G, gmin=0, gmean=0), key=lambda r: r["bottom"])
    assert len(recs) >= 4
    for a, b in zip(recs, recs[1:]):
        assert b["poly"].area < a["poly"].area and abs(b["bottom"] - a["top"]) < 1e-6


def test_heinz_chapel_cross_with_steep_roofs_and_spire():
    G = rect(0, 0, 25, 50)
    recs, spires = cb.build("Heinz Memorial Chapel", G, gmin=0, gmean=0, with_spires=True)
    gabled = [r for r in recs if r["roof"] & cb.GABLE]
    assert len(gabled) == 2 and all(r["roof"] & cb.STEEP for r in gabled)
    assert all(len(r["poly"].exterior.coords) == 5 for r in gabled)
    assert len(spires) == 1 and spires[0]["top"] > 60


def test_unknown_building_is_not_custom():
    assert not cb.is_custom("Some Random Hall")
    assert cb.is_custom("Mervis Hall") is False  # recolour only, handled by style table
    assert cb.STYLE["Mervis Hall"]["mat"] == cb.BLACK_GLASS

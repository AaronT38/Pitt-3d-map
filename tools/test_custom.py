from shapely.geometry import Point, Polygon, box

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


def test_hillman_books_stack_askew_with_green_roof():
    G = rect(0, 0, 80, 80)
    recs = cb.build("Hillman Library", G, gmin=0, gmean=0)
    books = sorted([r for r in recs if r["mat"] == cb.GLASS_CLEAR], key=lambda r: r["bottom"])
    assert len(books) == 3
    for a, b in zip(books, books[1:]):
        assert b["bottom"] > a["bottom"] and b["bottom"] >= a["top"]  # stacked
        assert b["poly"].symmetric_difference(a["poly"]).area > 30  # offset / askew, not flush
    covers = [r for r in recs if r["mat"] == cb.PLAIN_STONE]
    assert len(covers) == 3 and max(covers, key=lambda r: r["top"])["roof"] & cb.GREEN
    assert 14 < max(r["top"] for r in covers) < 16.5  # ~49'8" addition
    # books run back into the old block so the two are joined
    old = [r for r in recs if r["mat"] == cb.FINS]
    assert any(b["poly"].intersection(o["poly"]).area > 20 for b in books for o in old)


def _circle(cx, cz, r):
    return Point(cx, cz).buffer(r, 32)


def test_litchfield_twenty_sided_striped_towers():
    G = rect(0, 0, 120, 40)
    parts = [(60.4, None, 19, _circle(20, 20, 13.5), "Litchfield Tower A"),
             (68.4, None, 22, _circle(60, 20, 13.5), "Litchfield Tower B"),
             (52.0, None, 16, _circle(100, 20, 13.5), "Litchfield Tower C"),
             (None, None, None, rect(30, 10, 50, 30), "Litchfield Towers lobby")]
    recs = cb.build("Litchfield Towers Complex", G, gmin=0, gmean=0, parts=parts)
    cores = [r for r in recs if r["mat"] == cb.TOWER]
    assert len(cores) == 3 and all(len(r["poly"].exterior.coords) == 21 for r in cores)
    assert sorted(round(r["top"], 1) for r in cores) == [52.0, 60.4, 68.4]
    piers = [r for r in recs if r["mat"] == cb.PLAIN_STONE and r["poly"].area < 2]
    assert len(piers) == 60
    podium = [r for r in recs if r["mat"] == cb.BRUTALIST]
    assert podium and all(r["top"] < 10 for r in podium)


def test_lawrence_recessed_base_and_hall_block():
    G = rect(0, 0, 60, 40)
    recs = cb.build("David Lawrence Hall", G, gmin=0, gmean=0, parts=[(None, None, 3, rect(0, 0, 30, 40), None)])
    base = [r for r in recs if r["mat"] == cb.GLASS]
    upper = [r for r in recs if r["mat"] == cb.BRUTALIST]
    hall = [r for r in recs if r["mat"] == cb.BOARD]
    assert base and upper and hall
    assert base[0]["poly"].area < upper[0]["poly"].area and upper[0]["roof"] & cb.CAP_BOTTOM
    assert hall[0]["top"] > upper[0]["top"]


def test_frick_limestone_with_terracotta_hips_and_cupola():
    G = rect(0, 0, 60, 45)
    recs = cb.build("Frick Fine Arts Building", G, gmin=0, gmean=0)
    assert all(r["mat"] == cb.RENAISSANCE and r["roof"] & cb.HIP for r in recs)
    cup = [r for r in recs if r["roof"] & cb.PEAK]
    assert len(cup) == 1 and len(cup[0]["poly"].exterior.coords) == 9  # octagon
    assert cup[0]["poly"].centroid.y < G.centroid.y  # toward the plaza (north) side
    assert cup[0]["top"] > max(r["top"] for r in recs if r is not cup[0])


def test_hamerschlag_temple_and_smokestack_on_east_front():
    G = rect(0, 0, 60, 50)
    recs = cb.build("Hamerschlag Hall", G, gmin=0, gmean=0)
    stack = max(recs, key=lambda r: r["top"])
    temple = [r for r in recs if r["roof"] & cb.DOME]
    assert len(temple) == 1 and temple[0]["mat"] == cb.CLASSICAL
    assert stack["poly"].area < 15 and stack["bottom"] >= temple[0]["bottom"]
    assert temple[0]["poly"].centroid.x > G.centroid.x


def test_cmu_brick_style_and_gates_name_fix():
    import landmarks
    assert cb.STYLE["Baker Hall"]["mat"] == cb.HORNBOSTEL
    assert landmarks.name_fix(729, 97, 2445) == "Gates Center for Computer Science"
    assert landmarks.name_fix(729, 97, 100) is None and landmarks.name_fix(0, 0, 5000) is None


def test_cathedral_setbacks_piers_and_pinnacles():
    G = rect(-40, -40, 40, 40)
    parts = [(15.5, None, 4, rect(-40, -40, 40, 40), None),
             (90.0, None, 23, rect(-15, -15, 15, 15), None),
             (163.0, None, 42, rect(-8, -8, 8, 8), None)]
    recs, spires = cb.build("Cathedral of Learning", G, gmin=0, gmean=0, with_spires=True, parts=parts)
    mass = [r for r in recs if r["mat"] in (cb.GOTHIC, cb.GOTHIC_BASE)]
    assert sorted(r["top"] for r in mass) == [15.5, 90.0, 155.0]
    assert [r for r in mass if r["top"] == 15.5][0]["mat"] == cb.GOTHIC_BASE
    piers = [r for r in recs if r["mat"] == cb.PLAIN_STONE]
    # piers stand just outside each face and rise past the parapet
    mid = [r for r in piers if 90 < r["top"] < 95]
    assert len(mid) >= 24 and all(not rect(-14.9, -14.9, 14.9, 14.9).contains(r["poly"]) for r in mid)
    assert any(r["top"] > 155 for r in piers)
    # pinnacles on every convex corner of both setbacks, tallest on the crown
    assert len(spires) == 8
    assert abs(max(s["top"] for s in spires) - 163) < 1e-6  # real height is to the pinnacle tips
    assert all(abs(abs(s["x"]) - 15) < 1e-6 or abs(abs(s["x"]) - 8) < 1e-6 for s in spires)

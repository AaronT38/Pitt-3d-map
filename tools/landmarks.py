"""Hand-checked heights (metres) for landmarks whose data height is missing or wrong.

Values come from published building heights / storey counts; they only need to be
right to within a few metres for the low-poly model.
"""
import geo

geo.HEIGHT_OVERRIDES.update({
    "Cathedral of Learning": 163,
    "Hillman Library": 21,
    "UPMC Presbyterian Hospital": 45,
    "Biomedical Science Tower and BST South": 62,
    "Forbes Tower": 55,
    "Mellon Institute": 30,
    "Hunt Library": 18,
    "Gates Center for Computer Science": 26,
    "Carnegie Museum of Natural History": 24,
    "Carnegie Museum of Art": 22,
    "Carnegie Library of Pittsburgh - Main (Oakland)": 22,
    "Carnegie Music Hall": 24,
    "Phipps Conservatory": 10,
    "Heinz Memorial Chapel": 22,
    "Petersen Events Center": 26,
    "Litchfield Towers Complex": 8,
    "William Pitt Union": 22,
    "Saint Paul Cathedral Parish": 24,
    "Soldiers and Sailors Memorial Hall": 25,
    "Benedum Hall": 60,
    "Doherty Hall": 22,
    "Wean Hall": 30,
    "Carnegie Museum of Natural History ": 24,
    "Cohon University Center": 14,
    "Victory Heights": 15,
    "Western Pennsylvania School for Blind Children": 18,
    "Scaife Hall": 40,
    "Victoria Building": 32,
    "Salk Hall": 24,
})

# Limestone / sandstone landmarks get the stone facade.
STONE = {
    "Cathedral of Learning", "Heinz Memorial Chapel", "Stephen Foster Memorial",
    "Soldiers and Sailors Memorial Hall", "Mellon Institute", "Carnegie Museum of Natural History",
    "Carnegie Museum of Art", "Carnegie Library of Pittsburgh - Main (Oakland)", "Carnegie Music Hall",
    "Alumni Hall", "Thaw Hall", "Allen Hall", "Clapp Hall", "Frick Fine Arts Building",
    "William Pitt Union", "Hillman Library", "Saint Paul Cathedral Parish", "Rodef Shalom Congregation",
    "University Club", "Pittsburgh Athletic Association", "Twentieth Century Club Building",
    "Bellefield Presbyterian Church", "First Baptist Church", "Gardner Steel Conference Center",
    "Old Engineering Hall", "State Hall", "Music Building", "Eberly Hall", "Margaret Morrison Carnegie Hall",
}

# Spires added on top of footprints: name -> (spire top height above ground, mode)
SPIRES = {
    "Saint Paul Cathedral Parish": (75, "twin"),
}


# Footprints the map data leaves unnamed: (x, z, min area, name). The named "Gates Center" outline
# in the data is a 106 m2 fragment; the real massing is the unnamed footprint beside it.
NAME_FIXES = [(728, 96, 1500, "Gates Center for Computer Science")]


def name_fix(x, z, area):
    for fx, fz, amin, name in NAME_FIXES:
        if (x - fx) ** 2 + (z - fz) ** 2 < 15 ** 2 and area >= amin:
            return name
    return None

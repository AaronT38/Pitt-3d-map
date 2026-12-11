"""Download the raw source data into tools/cache/.

Overture Maps (OSM-derived buildings, roads, land use, water) is read straight
from its public S3 bucket, pruning parquet row groups by bbox statistics, and
AWS Terrarium elevation tiles (USGS 3DEP) are fetched for the same extent.

    python tools/extract.py            # everything
    python tools/extract.py terrain    # just elevation tiles
"""
import math
import os
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "cache")
RELEASE = "overturemaps-us-west-2/release/2026-11-18.0"
W, E, S, N = -80.03, -79.915, 40.418, 40.472

LAYERS = [
    ("buildings", "building", "buildings"),
    ("buildings", "building_part", "parts"),
    ("transportation", "segment", "roads"),
    ("base", "land_use", "land_use"),
    ("base", "water", "water"),
    ("base", "infrastructure", "infra"),
    ("base", "land_cover", "land_cover"),
]


def extract_layer(theme, typ, out):
    import pyarrow as pa
    import pyarrow.compute as pc
    import pyarrow.fs as fs
    import pyarrow.parquet as pq

    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
    sel = fs.FileSelector(f"{RELEASE}/theme={theme}/type={typ}/")
    files = [f.path for f in s3.get_file_info(sel) if f.path.endswith(".parquet")]

    def col(md, name):
        for i in range(len(md.schema)):
            if md.schema.column(i).path == name:
                return i

    def one(path):
        f = pq.ParquetFile(path, filesystem=s3)
        md = f.metadata
        ix = {k: col(md, "bbox." + k) for k in ("xmin", "xmax", "ymin", "ymax")}
        keep = []
        for r in range(md.num_row_groups):
            st = {k: md.row_group(r).column(i).statistics for k, i in ix.items()}
            if st["xmin"].min <= E and st["xmax"].max >= W and st["ymin"].min <= N and st["ymax"].max >= S:
                keep.append(r)
        if not keep:
            return None
        t = f.read_row_groups(keep)
        b = t.column("bbox")
        m = pc.and_(
            pc.and_(pc.less_equal(pc.struct_field(b, "xmin"), E), pc.greater_equal(pc.struct_field(b, "xmax"), W)),
            pc.and_(pc.less_equal(pc.struct_field(b, "ymin"), N), pc.greater_equal(pc.struct_field(b, "ymax"), S)),
        )
        t = t.filter(m)
        return t if t.num_rows else None

    t0 = time.time()
    with ThreadPoolExecutor(16) as ex:
        parts = [r for r in ex.map(one, files) if r is not None]
    tab = pa.concat_tables(parts, promote_options="permissive")
    pq.write_table(tab, os.path.join(CACHE, out + ".parquet"))
    print(f"{typ}: {tab.num_rows} rows in {time.time() - t0:.0f}s")


def tile_xy(lon, lat, z):
    n = 2 ** z
    x = (lon + 180) / 360 * n
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return int(x), int(y)


def fetch_terrain(z=15):
    d = os.path.join(CACHE, "terrain")
    os.makedirs(d, exist_ok=True)
    x0, y0 = tile_xy(W - 0.005, N + 0.004, z)
    x1, y1 = tile_xy(E + 0.005, S - 0.004, z)
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            p = os.path.join(d, f"{z}_{x}_{y}.png")
            if not os.path.exists(p):
                urllib.request.urlretrieve(
                    f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png", p)
    print("terrain tiles ok")


if __name__ == "__main__":
    os.makedirs(CACHE, exist_ok=True)
    what = sys.argv[1:] or ["overture", "terrain"]
    if "overture" in what:
        for theme, typ, out in LAYERS:
            extract_layer(theme, typ, out)
    if "terrain" in what:
        fetch_terrain()

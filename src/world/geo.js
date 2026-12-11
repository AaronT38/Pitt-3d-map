// Local frame <-> lon/lat, mirroring tools/geo.py (equirectangular about the origin).
export function makeGeo(origin) {
  const { lon, lat, mPerDegLon, mPerDegLat, yOffset } = origin
  return {
    toLonLat: (x, z) => [lon + x / mPerDegLon, lat - z / mPerDegLat],
    fromLonLat: (lo, la) => [(lo - lon) * mPerDegLon, -(la - lat) * mPerDegLat],
    elevation: (y) => y + yOffset,
  }
}

"""Exploratory survey (Phase 1 pre-audit) around Đập thủy điện Tuyên Quang (Na Hang).

Reads Copernicus GLO-30 directly from the public AWS COG and prints a coarse
ASCII elevation matrix of a ±R window so the final 1200 m map window can be
chosen deliberately (reservoir + dam + downstream river + village roads).
"""
import math
import sys

import numpy as np
import rasterio
from rasterio.windows import from_bounds

DAM_LAT, DAM_LON = 22.3601552, 105.3981508
GLO30 = "/vsicurl/https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N22_00_E105_00_DEM/Copernicus_DSM_COG_10_N22_00_E105_00_DEM.tif"

R = float(sys.argv[1]) if len(sys.argv) > 1 else 2500.0
N = int(sys.argv[2]) if len(sys.argv) > 2 else 30
m_per_deg_lat = 110_574.0
m_per_deg_lon = 111_320.0 * math.cos(math.radians(DAM_LAT))
dlat, dlon = R / m_per_deg_lat, R / m_per_deg_lon
west, east, south, north = DAM_LON - dlon, DAM_LON + dlon, DAM_LAT - dlat, DAM_LAT + dlat

with rasterio.open(GLO30) as ds:
    win = from_bounds(west, south, east, north, ds.transform)
    arr = ds.read(1, window=win, out_shape=(N, N), resampling=rasterio.enums.Resampling.average)

print(f"window ±{R:.0f} m  ({N}x{N}, {2*R/N:.0f} m/cell)  rows: north(top) -> south(bottom)")
print(f"min={arr.min():.0f} max={arr.max():.0f}")
for r in range(N):
    print(" ".join(f"{int(v):4d}" for v in arr[r]))

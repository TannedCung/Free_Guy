"""Reusable GIS-to-Unity Region Compiler (`tools/gis_to_unity`).

Compiles Copernicus DEM, Sentinel-2 L2A, ESA WorldCover 10m, and OpenStreetMap
features into deterministic Unity 6 URP region bundles (`terrain_core.raw`,
`terrain_skirt.raw`, 8-channel splatmaps, `bathymetry_flow.png`,
`scatter_density.png`, and `world_vectors.json`) shared with FastAPI v2's
`SpatialWorld3D`.
"""

from .projection import GeoProjector, WarpAxisConfig
from .region_schema import (
    BuildingFootprintManifest,
    EcologicalZoneManifest,
    GeoMetaManifest,
    HydraulicDatumsManifest,
    KineticCorridorManifest,
    LandmarkAnchorManifest,
    NavEdgeManifest,
    NavGraphManifest,
    NavNodeManifest,
    RegionSpecYaml,
    RiverSplineManifest,
    RoadDeckSpanManifest,
    RoadSplineManifest,
    SpillwayProfileManifest,
    WorldVectorsManifest,
)

__all__ = [
    "BuildingFootprintManifest",
    "EcologicalZoneManifest",
    "GeoMetaManifest",
    "GeoProjector",
    "HydraulicDatumsManifest",
    "KineticCorridorManifest",
    "LandmarkAnchorManifest",
    "NavEdgeManifest",
    "NavGraphManifest",
    "NavNodeManifest",
    "RegionSpecYaml",
    "RiverSplineManifest",
    "RoadDeckSpanManifest",
    "RoadSplineManifest",
    "SpillwayProfileManifest",
    "WarpAxisConfig",
    "WorldVectorsManifest",
]

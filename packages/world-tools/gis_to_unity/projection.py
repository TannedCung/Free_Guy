"""Invertible 4-step geospatial projection for Unity 6 (+X East, +Y Up, +Z North).

Chain:
    WGS84 (lat, lon)
      <-> Real Metric (rx_east_m, rz_north_m)
      <-> Left-Handed Unity World (x_east_m, z_north_m) [tanh diorama or 1:1 metric]
      <-> Legacy Reverie 2D Tile (tile_x in [0..139], tile_y in [0..99], row 0 = North)

Also provides exact conversion helpers from legacy Three.js right-handed coordinates
(`+X East, -Z North`, `rotation.y` where `0 = +Z South, +pi/2 = +X East`) to Unity's
left-handed system (`+X East, +Z North`, `eulerAngles.y` where `0 = +Z North, +90° = +X East`).
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Literal, Tuple

REVERIE_MAX_TILE_X = 139
REVERIE_MAX_TILE_Y = 99


@dataclass(frozen=True)
class WarpAxisConfig:
    """Smooth invertible C^infinity hyperbolic-tangent Living Diorama warp along 1 axis."""

    rc: float = 0.0
    s_inner: float = 1.0
    s_outer: float = 1.0
    knee_m: float = 350.0
    offset_m: float = 0.0

    def warp(self, r: float) -> float:
        if abs(self.s_inner - self.s_outer) < 1e-9:
            return self.offset_m + self.s_outer * (r - self.rc)
        u = r - self.rc
        return (
            self.offset_m
            + self.s_outer * u
            + (self.s_inner - self.s_outer) * self.knee_m * math.tanh(u / self.knee_m)
        )

    def warp_deriv(self, r: float) -> float:
        if abs(self.s_inner - self.s_outer) < 1e-9:
            return self.s_outer
        ch = math.cosh((r - self.rc) / self.knee_m)
        return self.s_outer + (self.s_inner - self.s_outer) / (ch * ch)

    def unwarp(self, w: float) -> float:
        if abs(self.s_inner - self.s_outer) < 1e-9:
            return self.rc + (w - self.offset_m) / max(1e-9, self.s_outer)
        r = self.rc + (w - self.offset_m) / (0.5 * (self.s_inner + self.s_outer))
        for _ in range(9):
            err = self.warp(r) - w
            if abs(err) < 1e-11:
                break
            r -= err / self.warp_deriv(r)
        return r


def wrap_pi(rad: float) -> float:
    """Wraps an angle in radians into `[-pi, +pi]`."""
    two_pi = 2.0 * math.pi
    wrapped = (rad + math.pi) % two_pi - math.pi
    return math.pi if wrapped == -math.pi and rad > 0 else wrapped


def three_rh_to_unity_lh_xz(x_three: float, z_three: float) -> Tuple[float, float]:
    """Converts Three.js `(+X East, +Z South)` to Unity `(+X East, +Z North)`."""
    return (x_three, -z_three)


def three_rh_yaw_to_unity_lh_yaw(yaw_three_rad: float) -> float:
    """Converts Three.js `rotation.y` (`0 = South, +pi/2 = East`) to Unity clockwise yaw (`0 = North, +pi/2 = East`)."""
    return wrap_pi(math.pi - yaw_three_rad)


@dataclass(frozen=True)
class GeoProjector:
    """Bidirectional coordinate projector shared identically between Python and Unity C#."""

    center_lat: float
    center_lon: float
    world_width_m: float
    world_depth_m: float
    mode: Literal["tanh_diorama", "metric_1to1"] = "tanh_diorama"
    warp_x: WarpAxisConfig = WarpAxisConfig()
    warp_z: WarpAxisConfig = WarpAxisConfig()

    @property
    def half_world_w(self) -> float:
        return self.world_width_m * 0.5

    @property
    def half_world_d(self) -> float:
        return self.world_depth_m * 0.5

    @property
    def m_per_deg_lat(self) -> float:
        return 110_574.0

    @property
    def m_per_deg_lon(self) -> float:
        return 111_320.0 * math.cos(math.radians(self.center_lat))

    def wgs84_to_real_meters(self, lat: float, lon: float) -> Tuple[float, float]:
        """WGS84 -> uncompressed local tangent meters `(rx_east, rz_north)`."""
        rx_east = (lon - self.center_lon) * self.m_per_deg_lon
        rz_north = (lat - self.center_lat) * self.m_per_deg_lat
        return (rx_east, rz_north)

    def real_meters_to_wgs84(self, rx_east: float, rz_north: float) -> Tuple[float, float]:
        """Uncompressed local tangent meters `(rx_east, rz_north)` -> `(lat, lon)`."""
        lat = self.center_lat + rz_north / self.m_per_deg_lat
        lon = self.center_lon + rx_east / self.m_per_deg_lon
        return (lat, lon)

    def real_meters_to_unity_xz(self, rx_east: float, rz_north: float) -> Tuple[float, float]:
        """Real meters `(+East, +North)` -> Left-handed Unity world meters `(x_east, z_north)`."""
        if self.mode == "metric_1to1":
            return (rx_east, rz_north)
        return (self.warp_x.warp(rx_east), self.warp_z.warp(rz_north))

    def unity_xz_to_real_meters(self, x_east: float, z_north: float) -> Tuple[float, float]:
        """Left-handed Unity world meters `(x_east, z_north)` -> real meters `(rx_east, rz_north)`."""
        if self.mode == "metric_1to1":
            return (x_east, z_north)
        return (self.warp_x.unwarp(x_east), self.warp_z.unwarp(z_north))

    def wgs84_to_unity_xz(self, lat: float, lon: float) -> Tuple[float, float]:
        rx, rz = self.wgs84_to_real_meters(lat, lon)
        return self.real_meters_to_unity_xz(rx, rz)

    def unity_xz_to_wgs84(self, x_east: float, z_north: float) -> Tuple[float, float]:
        rx, rz = self.unity_xz_to_real_meters(x_east, z_north)
        return self.real_meters_to_wgs84(rx, rz)

    def unity_xz_to_reverie_tile(self, x_east: float, z_north: float) -> Tuple[int, int]:
        """Maps Unity `(x, z)` into Reverie 2D tile `[0..139, 0..99]` (`tile_y = 0` at North `+half_d`)."""
        u01 = max(0.0, min(1.0, (x_east + self.half_world_w) / self.world_width_m))
        v_south01 = max(0.0, min(1.0, (self.half_world_d - z_north) / self.world_depth_m))
        return (
            int(round(u01 * REVERIE_MAX_TILE_X)),
            int(round(v_south01 * REVERIE_MAX_TILE_Y)),
        )

    def reverie_tile_to_unity_xz(self, tile_x: float, tile_y: float) -> Tuple[float, float]:
        """Maps Reverie 2D tile `[0..139, 0..99]` into Unity `(x_east, z_north)`."""
        u01 = max(0.0, min(1.0, tile_x / REVERIE_MAX_TILE_X))
        v_south01 = max(0.0, min(1.0, tile_y / REVERIE_MAX_TILE_Y))
        x_east = u01 * self.world_width_m - self.half_world_w
        z_north = self.half_world_d - v_south01 * self.world_depth_m
        return (x_east, z_north)

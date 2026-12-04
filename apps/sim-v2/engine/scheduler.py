"""
Adaptive Persona-Based Retrieval & Diurnal/Weather Scheduler (`scheduler.py`) for Free Guy 2.

Synchronizes three coupled systems:
1. **Whole-Map Refresh Clock (`map_refresh_interval_s`, default `300.0s` / 5 minutes)**:
   Every 5 minutes of simulation time, the entire Na Hang 3D world triggers a synchronized
   global refresh pulse where all non-sleeping personas align their spatial perception,
   memory retrieval, and 3D waypoint trajectories.
2. **Per-Persona Adaptive Retrieval Clock (`retrieval_cadence_s`)**:
   Between 5-minute global map refreshes, each persona retrieves from `AssociativeMemory`
   at a dynamic frequency governed by their `ActivityState` and perceived event salience:
   - `SLEEPING`: `900s` (0.33x map refresh)
   - `ROUTINE`: `300s` (1.0x map refresh — synced 1:1 with the 5-minute map cycle)
   - `COMMUTING`: `150s` (2.0x per 5-minute map cycle while walking QL279 / driveways)
   - `EXPLORING`: `120s` (2.5x per 5-minute map cycle around Hồ thủy điện Na Hang)
   - `SOCIALIZING`: `60s` (5.0x per 5-minute map cycle during conversations)
   - `REACTING`: `30s` (10.0x per 5-minute map cycle on high-salience interrupts)
3. **Phase 2.8 Diurnal 24h Clock & 12-State Atmospheric Weather Controller**:
   Tracks `time_of_day_hours` (`0..24`), `DiurnalPhase` (`dawn`, `day`, `sunset`, `night`),
   and all 12 `WeatherCondition` states (`clear`, `shiny`, `cloudy`, `misty`, `windy`,
   `drizzling`, `rain`, `showering`, `thundery`, `thunderstorm`, `snowy`, `blizzard`)
   with smooth transitions (`transition_progress` `0..1`).
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Dict, Tuple

from pydantic import BaseModel

from ..persona.models import (
    ActivityState,
    DiurnalPhase,
    EnvironmentState3D,
    RetrievalCadenceConfig,
    WeatherCondition,
    utc_now,
)

DIURNAL_PRESET_HOURS: Dict[DiurnalPhase, float] = {
    DiurnalPhase.DAWN: 6.0,
    DiurnalPhase.DAY: 10.5,
    DiurnalPhase.SUNSET: 17.75,
    DiurnalPhase.NIGHT: 21.5,
}

WEATHER_TELEMETRY: Dict[WeatherCondition, Tuple[float, float, float]] = {
    # (temp_offset_c, wind_speed_mps, visibility_m)
    WeatherCondition.CLEAR: (0.0, 2.5, 1000.0),
    WeatherCondition.SHINY: (2.2, 2.2, 1200.0),
    WeatherCondition.CLOUDY: (-1.2, 3.8, 780.0),
    WeatherCondition.MISTY: (-2.0, 1.8, 340.0),
    WeatherCondition.WINDY: (-1.5, 11.5, 860.0),
    WeatherCondition.DRIZZLING: (-2.5, 4.2, 540.0),
    WeatherCondition.RAIN: (-3.5, 6.8, 420.0),
    WeatherCondition.SHOWERING: (-2.8, 6.2, 480.0),
    WeatherCondition.THUNDERY: (-3.8, 9.4, 390.0),
    WeatherCondition.THUNDERSTORM: (-4.8, 15.6, 260.0),
    WeatherCondition.SNOWY: (-18.0, 5.2, 380.0),
    WeatherCondition.BLIZZARD: (-23.0, 18.4, 180.0),
}


def infer_diurnal_phase(hours: float) -> DiurnalPhase:
    h = hours % 24.0
    if 5.0 <= h < 7.5:
        return DiurnalPhase.DAWN
    if 7.5 <= h < 16.75:
        return DiurnalPhase.DAY
    if 16.75 <= h < 19.25:
        return DiurnalPhase.SUNSET
    return DiurnalPhase.NIGHT


class PersonaScheduleTelemetry(BaseModel):
    persona_id: str
    persona_name: str
    activity_state: ActivityState
    retrieval_cadence_s: float
    retrievals_per_map_refresh: float
    seconds_until_next_retrieval: float
    retrieval_count: int


class AdaptiveRetrievalScheduler:
    """
    Manages the 5-minute (`300s`) whole-map refresh cycle, tracks per-persona
    adaptive retrieval frequencies, and advances the Phase 2.8 diurnal & weather clock.
    """

    def __init__(
        self,
        map_refresh_interval_s: float = 300.0,
        time_scale: float = 1.0,
        start_time: datetime | None = None,
        initial_weather: WeatherCondition = WeatherCondition.SHINY,
        initial_time_of_day_hours: float = 9.5,
    ) -> None:
        self.cadence_config = RetrievalCadenceConfig(
            map_refresh_interval_s=max(5.0, map_refresh_interval_s)
        )
        self.time_scale: float = max(0.1, min(300.0, time_scale))
        now = start_time or utc_now()
        self.sim_time: datetime = now
        self.last_map_refresh_at: datetime = now
        self.next_map_refresh_at: datetime = now + timedelta(
            seconds=self.cadence_config.map_refresh_interval_s
        )
        self.global_sync_count: int = 0

        self.time_of_day_hours: float = initial_time_of_day_hours % 24.0
        self.weather: WeatherCondition = initial_weather
        self.previous_weather: WeatherCondition = initial_weather
        self.transition_progress: float = 1.0
        self.transition_duration_s: float = 3.8

    @property
    def map_refresh_interval_s(self) -> float:
        return self.cadence_config.map_refresh_interval_s

    @property
    def environment_state(self) -> EnvironmentState3D:
        phase = infer_diurnal_phase(self.time_of_day_hours)
        base_temp = {
            DiurnalPhase.DAWN: 20.5,
            DiurnalPhase.DAY: 25.0,
            DiurnalPhase.SUNSET: 22.5,
            DiurnalPhase.NIGHT: 18.5,
        }[phase]
        temp_offset, wind_mps, vis_m = WEATHER_TELEMETRY.get(
            self.weather, (0.0, 2.5, 1000.0)
        )
        return EnvironmentState3D(
            time_of_day_hours=round(self.time_of_day_hours, 2),
            diurnal_phase=phase,
            weather=self.weather,
            previous_weather=self.previous_weather,
            transition_progress=round(self.transition_progress, 3),
            temperature_c=round(base_temp + temp_offset, 1),
            wind_speed_mps=round(wind_mps, 1),
            visibility_m=round(vis_m, 1),
        )

    def set_config(
        self,
        map_refresh_interval_s: float | None = None,
        time_scale: float | None = None,
    ) -> None:
        if map_refresh_interval_s is not None:
            self.cadence_config.map_refresh_interval_s = max(
                5.0, float(map_refresh_interval_s)
            )
            self.next_map_refresh_at = self.last_map_refresh_at + timedelta(
                seconds=self.cadence_config.map_refresh_interval_s
            )
        if time_scale is not None:
            self.time_scale = max(0.1, min(300.0, float(time_scale)))

    def set_weather(
        self,
        weather: WeatherCondition,
        transition_duration_s: float = 3.8,
    ) -> EnvironmentState3D:
        if weather != self.weather:
            self.previous_weather = self.weather
            self.weather = weather
            self.transition_duration_s = max(0.2, float(transition_duration_s))
            self.transition_progress = 0.0
        else:
            self.transition_progress = 1.0
        return self.environment_state

    def set_time_of_day(
        self,
        time_of_day_hours: float | None = None,
        diurnal_phase: DiurnalPhase | None = None,
    ) -> EnvironmentState3D:
        if time_of_day_hours is not None:
            self.time_of_day_hours = float(time_of_day_hours) % 24.0
        elif diurnal_phase is not None:
            self.time_of_day_hours = DIURNAL_PRESET_HOURS[diurnal_phase]
        return self.environment_state

    def advance_clock(self, real_dt_seconds: float) -> Tuple[datetime, float, bool]:
        """
        Advances `self.sim_time` by `real_dt_seconds * self.time_scale`, updates the
        diurnal 24h clock and smooth weather transition progress, and checks if the
        5-minute (`300s`) global map refresh is due.
        Returns `(new_sim_time, sim_dt_seconds, is_global_map_refresh_due)`.
        """
        clamped_real_dt = max(0.0, real_dt_seconds)
        sim_dt = clamped_real_dt * self.time_scale
        self.sim_time = self.sim_time + timedelta(seconds=sim_dt)

        # Advance 24h diurnal clock (1 hour = 3600 sim seconds)
        self.time_of_day_hours = (self.time_of_day_hours + sim_dt / 3600.0) % 24.0

        # Advance smooth weather transition in real-time seconds
        if self.transition_progress < 1.0:
            self.transition_progress = min(
                1.0,
                self.transition_progress
                + clamped_real_dt / max(0.2, self.transition_duration_s),
            )

        if self.sim_time >= self.next_map_refresh_at:
            self.mark_global_refresh(self.sim_time)
            return self.sim_time, sim_dt, True
        return self.sim_time, sim_dt, False

    def mark_global_refresh(self, now: datetime | None = None) -> None:
        ref = now or self.sim_time
        self.last_map_refresh_at = ref
        self.next_map_refresh_at = ref + timedelta(
            seconds=self.cadence_config.map_refresh_interval_s
        )
        self.global_sync_count += 1

    def seconds_until_map_refresh(self, now: datetime | None = None) -> float:
        ref = now or self.sim_time
        rem = (self.next_map_refresh_at - ref).total_seconds()
        return round(max(0.0, rem), 1)

    def summarize_persona_schedule(
        self,
        persona_id: str,
        persona_name: str,
        activity_state: ActivityState,
        retrieval_cadence_s: float,
        next_retrieval_at: datetime,
        retrieval_count: int,
    ) -> PersonaScheduleTelemetry:
        rem = max(0.0, (next_retrieval_at - self.sim_time).total_seconds())
        ratio = round(self.map_refresh_interval_s / max(1.0, retrieval_cadence_s), 2)
        return PersonaScheduleTelemetry(
            persona_id=persona_id,
            persona_name=persona_name,
            activity_state=activity_state,
            retrieval_cadence_s=retrieval_cadence_s,
            retrievals_per_map_refresh=ratio,
            seconds_until_next_retrieval=round(rem, 1),
            retrieval_count=retrieval_count,
        )

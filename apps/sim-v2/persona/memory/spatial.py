"""
3D Spatial Memory Tree for Free Guy 2 personas.
Tracks which landmarks, zones, affordances, and ecological wildlife habitats in
Hồ thủy điện Na Hang (996X+4RX) the persona has discovered and visited.
"""

from __future__ import annotations

from typing import Dict, List, Set

from ..spatial_world import LandmarkNode3D, SpatialWorld3D


class SpatialMemoryTree:
    """Hierarchical spatial knowledge of Na Hang regions -> landmarks -> affordances & wildlife."""

    def __init__(self, world: SpatialWorld3D) -> None:
        self.world = world
        self.known_landmarks: Dict[str, LandmarkNode3D] = {}
        self.visited_landmarks: Dict[str, int] = {}
        self.discovered_affordances: Dict[str, Set[str]] = {}
        self.observed_fauna_zones: Dict[str, int] = {}

        # Seed with all public landmarks on the Na Hang map
        for lm_id, lm in world.landmarks.items():
            self.known_landmarks[lm_id] = lm
            self.discovered_affordances[lm_id] = set(lm.affordances)
            self.visited_landmarks[lm_id] = 0

    @property
    def visited_counts(self) -> Dict[str, int]:
        return self.visited_landmarks

    def record_visit(self, landmark_id: str) -> None:
        if landmark_id in self.world.landmarks:
            lm = self.world.landmarks[landmark_id]
            self.known_landmarks[landmark_id] = lm
            self.visited_landmarks[landmark_id] = (
                self.visited_landmarks.get(landmark_id, 0) + 1
            )
            self.discovered_affordances.setdefault(landmark_id, set()).update(
                lm.affordances
            )

    def record_fauna_sighting(self, zone_id: str) -> None:
        self.observed_fauna_zones[zone_id] = (
            self.observed_fauna_zones.get(zone_id, 0) + 1
        )

    def get_candidate_landmarks_for_role(self, role: str) -> List[LandmarkNode3D]:
        return [lm for lm in self.known_landmarks.values() if lm.role == role]

    def describe_known_places(self) -> str:
        lines = []
        for lm in self.known_landmarks.values():
            aff = ", ".join(list(self.discovered_affordances.get(lm.id, []))[:2])
            lines.append(f"- {lm.name} ({lm.id} at x={lm.x:.0f}, z={lm.z:.0f}): {aff}")
        return "\n".join(lines)

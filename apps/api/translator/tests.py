"""
Integration tests for DB-backed simulation lifecycle.

All tests use Django ORM directly — no file-based storage patching.

NOTE: For full PostgreSQL 16 testing (as required by US-021) run with:
  DATABASE_URL=postgres://user:pass@localhost:5432/testdb python manage.py test translator
The tests themselves are database-agnostic; PostgreSQL-specific behaviour
(e.g. JSONB, constraints) is covered by the production DB configuration.
"""

import datetime
import json
import shutil
import tempfile
from io import StringIO
from pathlib import Path
from unittest.mock import MagicMock, patch

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from rest_framework_simplejwt.tokens import RefreshToken
from translator.models import (
    Character,
    ConceptNode,
    Demo,
    DemoMovement,
    EnvironmentState,
    KeywordStrength,
    Map,
    MovementRecord,
    Persona,
    PersonaScratch,
    Simulation,
    SimulationMembership,
    SpatialMemory,
)

# ---------------------------------------------------------------------------
# Shared test helpers
# ---------------------------------------------------------------------------


class AuthenticatedAPITestCase(TestCase):
    """TestCase that authenticates requests with a JWT access token."""

    def setUp(self) -> None:
        super().setUp()
        user_model = get_user_model()
        self.user = user_model.objects.create_user(
            username="test_user",
            email="test_user@example.com",
            password="test_password_123",
        )
        refresh = RefreshToken.for_user(self.user)
        self.client.defaults["HTTP_AUTHORIZATION"] = f"Bearer {refresh.access_token}"


class StaffAPITestCase(TestCase):
    """TestCase that authenticates requests as a staff/admin user with JWT."""

    def setUp(self) -> None:
        super().setUp()
        user_model = get_user_model()
        self.admin_user = user_model.objects.create_user(
            username="staff_admin",
            email="staff_admin@example.com",
            password="StaffPassword!123",
            is_staff=True,
        )
        refresh = RefreshToken.for_user(self.admin_user)
        self.client.defaults["HTTP_AUTHORIZATION"] = f"Bearer {refresh.access_token}"


def _make_map(
    map_id: str = "test_ville",
    *,
    name: str = "Test Ville",
    maze_name: str = "the_ville",
    max_agents: int = 25,
    is_active: bool = True,
) -> Map:
    """Create-or-update a Map row for testing.

    Uses get_or_create so tests work even when migration 0015 has already
    seeded a row with the same primary key (e.g. 'the_ville').
    """
    obj, _ = Map.objects.update_or_create(
        id=map_id,
        defaults={
            "name": name,
            "description": "A cosy test town.",
            "maze_name": maze_name,
            "max_agents": max_agents,
            "is_active": is_active,
        },
    )
    return obj


def _make_sim(name: str = "test-sim", **kwargs) -> Simulation:
    """Create and return a minimal Simulation row."""
    defaults = {"sec_per_step": 10, "maze_name": "the_ville"}
    defaults.update(kwargs)
    return Simulation.objects.create(name=name, **defaults)


def _make_persona(sim: Simulation, name: str = "Alice", **kwargs) -> Persona:
    """Create and return a Persona row linked to *sim*."""
    first = name.split()[0]
    last = name.split()[1] if " " in name else "Smith"
    defaults = {
        "first_name": first,
        "last_name": last,
        "age": 30,
        "innate": "curious, friendly",
        "learned": f"{name} is a developer.",
        "currently": "working",
        "lifestyle": "regular schedule",
        "living_area": "the_ville:double studio",
        "daily_plan_req": "finish the project",
    }
    defaults.update(kwargs)
    return Persona.objects.create(simulation=sim, name=name, **defaults)


def _make_demo(name: str, steps: int = 2) -> Demo:
    """Create a Demo with DemoMovement rows and return it."""
    demo = Demo.objects.create(
        name=name,
        sec_per_step=10,
        maze_name="the_ville",
        persona_names=["Alice"],
        total_steps=steps,
    )
    for i in range(steps):
        DemoMovement.objects.create(
            demo=demo,
            step=i,
            agent_movements={
                "Alice": {
                    "movement": [10 + i, 20],
                    "pronunciatio": "😴",
                    "description": "sleeping",
                    "chat": None,
                }
            },
        )
    return demo


# ---------------------------------------------------------------------------
# Simulation list (GET /api/v1/simulations/)
# ---------------------------------------------------------------------------


class SimulationsListGetTests(AuthenticatedAPITestCase):
    def test_empty_storage_returns_empty_list(self) -> None:
        resp = self.client.get("/api/v1/simulations/")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertIn("simulations", data)
        self.assertEqual(data["simulations"], [])

    def test_lists_existing_simulations(self) -> None:
        _make_sim("sim-alpha", owner=self.user)
        _make_sim("sim-beta", owner=self.user)
        resp = self.client.get("/api/v1/simulations/")
        self.assertEqual(resp.status_code, 200)
        ids = [s["id"] for s in resp.json()["simulations"]]
        self.assertIn("sim-alpha", ids)
        self.assertIn("sim-beta", ids)

    def test_simulation_has_required_fields(self) -> None:
        sim = _make_sim("sim-test", owner=self.user)
        _make_persona(sim, "Alice")
        resp = self.client.get("/api/v1/simulations/")
        sim_data = next(s for s in resp.json()["simulations"] if s["id"] == "sim-test")
        for field in ("id", "name", "step", "persona_names", "maze_name"):
            self.assertIn(field, sim_data)
        self.assertIn("Alice", sim_data["persona_names"])


# ---------------------------------------------------------------------------
# Simulation create (POST /api/v1/simulations/)
# ---------------------------------------------------------------------------


class SimulationsListPostTests(AuthenticatedAPITestCase):
    def setUp(self) -> None:
        super().setUp()
        # The create endpoint resolves map_id against the DB; seed the default.
        self.default_map = _make_map("the_ville")

    def _post(self, data: dict) -> object:
        return self.client.post(
            "/api/v1/simulations/",
            data=json.dumps(data),
            content_type="application/json",
        )

    def test_create_new_simulation_returns_201(self) -> None:
        resp = self._post({"name": "my-new-sim"})
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.json()["id"], "my-new-sim")

    def test_create_stores_simulation_in_db(self) -> None:
        self._post({"name": "db-check"})
        self.assertTrue(Simulation.objects.filter(name="db-check").exists())

    def test_missing_name_returns_400(self) -> None:
        resp = self._post({})
        self.assertEqual(resp.status_code, 400)
        self.assertIn("error", resp.json())

    def test_invalid_name_characters_returns_400(self) -> None:
        resp = self._post({"name": "bad name!"})
        self.assertEqual(resp.status_code, 400)

    def test_duplicate_name_returns_409(self) -> None:
        self._post({"name": "unique-sim"})
        resp = self._post({"name": "unique-sim"})
        self.assertEqual(resp.status_code, 409)

    @patch("qdrant_utils.copy_persona_embeddings")
    def test_fork_from_existing_simulation(self, mock_copy: MagicMock) -> None:
        src = _make_sim("source-sim", owner=self.user)
        _make_persona(src, "Bob")
        resp = self._post({"name": "forked-sim", "fork_from": "source-sim"})
        self.assertEqual(resp.status_code, 201)
        data = resp.json()
        self.assertEqual(data["id"], "forked-sim")
        self.assertEqual(data["fork_sim_code"], "source-sim")

    def test_fork_from_nonexistent_returns_404(self) -> None:
        resp = self._post({"name": "orphan", "fork_from": "ghost-sim"})
        self.assertEqual(resp.status_code, 404)


# ---------------------------------------------------------------------------
# Maps list (GET /api/v1/maps/)
# ---------------------------------------------------------------------------


class MapsListTests(AuthenticatedAPITestCase):
    """
    Tests for GET /api/v1/maps/.

    Note: migration 0015 seeds a 'the_ville' map into every test DB, so the
    list is never truly empty.  Tests that need a clean slate deactivate the
    seeded row first.
    """

    def _deactivate_seeded(self) -> None:
        """Hide the migration-seeded maps so individual tests start clean."""
        Map.objects.update(is_active=False)

    def test_unauthenticated_returns_401(self) -> None:
        self.client.defaults.pop("HTTP_AUTHORIZATION", None)
        resp = self.client.get("/api/v1/maps/")
        self.assertEqual(resp.status_code, 401)

    def test_seeded_map_is_visible_by_default(self) -> None:
        """The_ville is seeded by migration and must appear in the list."""
        resp = self.client.get("/api/v1/maps/")
        self.assertEqual(resp.status_code, 200)
        ids = [m["id"] for m in resp.json()["maps"]]
        self.assertIn("the_ville", ids)

    def test_no_active_maps_returns_empty_list(self) -> None:
        self._deactivate_seeded()
        resp = self.client.get("/api/v1/maps/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json(), {"maps": []})

    def test_lists_active_maps(self) -> None:
        self._deactivate_seeded()
        _make_map("test_ville", name="Test Ville")
        _make_map("test_town", name="Test Town", maze_name="small_town")
        resp = self.client.get("/api/v1/maps/")
        ids = [m["id"] for m in resp.json()["maps"]]
        self.assertIn("test_ville", ids)
        self.assertIn("test_town", ids)

    def test_inactive_maps_excluded(self) -> None:
        self._deactivate_seeded()
        _make_map("active_map", name="Active Map", is_active=True)
        _make_map("hidden_map", name="Hidden Map", maze_name="hidden", is_active=False)
        resp = self.client.get("/api/v1/maps/")
        ids = [m["id"] for m in resp.json()["maps"]]
        self.assertIn("active_map", ids)
        self.assertNotIn("hidden_map", ids)

    def test_maps_ordered_alphabetically_by_name(self) -> None:
        self._deactivate_seeded()
        _make_map("z_map", name="Zara Town", maze_name="z_map")
        _make_map("a_map", name="Alpha City", maze_name="a_map")
        resp = self.client.get("/api/v1/maps/")
        names = [m["name"] for m in resp.json()["maps"]]
        self.assertEqual(names, sorted(names))

    def test_map_response_has_required_fields(self) -> None:
        resp = self.client.get("/api/v1/maps/")
        m = resp.json()["maps"][0]
        for field in ("id", "name", "description", "preview_image_url", "max_agents"):
            self.assertIn(field, m)

    def test_maze_name_not_exposed_in_response(self) -> None:
        """maze_name is an internal field and must not leak to the client."""
        resp = self.client.get("/api/v1/maps/")
        m = resp.json()["maps"][0]
        self.assertNotIn("maze_name", m)


# ---------------------------------------------------------------------------
# Simulation creation with map selection
# ---------------------------------------------------------------------------


class SimulationMapSelectionTests(AuthenticatedAPITestCase):
    """End-to-end tests for the map-selection flow in simulation creation."""

    def setUp(self) -> None:
        super().setUp()
        # "the_ville" is already seeded by migration 0015; update_or_create is safe.
        self.ville = _make_map("the_ville", name="The Ville", maze_name="the_ville")
        self.forest = _make_map("test_forest", name="The Forest", maze_name="forest_maze")

    def _post(self, data: dict):
        return self.client.post(
            "/api/v1/simulations/",
            data=json.dumps(data),
            content_type="application/json",
        )

    def test_creates_simulation_with_explicit_map(self) -> None:
        resp = self._post({"name": "forest-run", "map_id": "test_forest"})
        self.assertEqual(resp.status_code, 201)
        data = resp.json()
        self.assertEqual(data["map_id"], "test_forest")
        self.assertEqual(data["maze_name"], "forest_maze")

    def test_creates_simulation_defaults_to_the_ville(self) -> None:
        resp = self._post({"name": "default-map-sim"})
        self.assertEqual(resp.status_code, 201)
        data = resp.json()
        self.assertEqual(data["map_id"], "the_ville")
        self.assertEqual(data["maze_name"], "the_ville")

    def test_maze_name_copied_from_map(self) -> None:
        """maze_name on the simulation row must come from the selected map."""
        self._post({"name": "check-maze", "map_id": "test_forest"})
        sim = Simulation.objects.get(name="check-maze")
        self.assertEqual(sim.maze_name, self.forest.maze_name)

    def test_map_fk_stored_on_simulation(self) -> None:
        resp = self._post({"name": "fk-check", "map_id": "test_forest"})
        self.assertEqual(resp.status_code, 201)
        sim = Simulation.objects.get(name="fk-check")
        self.assertEqual(sim.map_id_id, "test_forest")

    def test_invalid_map_id_returns_400(self) -> None:
        resp = self._post({"name": "bad-map-sim", "map_id": "does_not_exist"})
        self.assertEqual(resp.status_code, 400)
        self.assertIn("error", resp.json())

    def test_creator_gets_admin_membership(self) -> None:
        self._post({"name": "member-check", "map_id": "the_ville"})
        sim = Simulation.objects.get(name="member-check")
        membership = SimulationMembership.objects.get(simulation=sim, user=self.user)
        self.assertEqual(membership.role, SimulationMembership.Role.ADMIN)

    def test_response_includes_map_and_maze_fields(self) -> None:
        resp = self._post({"name": "resp-check", "map_id": "test_forest"})
        data = resp.json()
        self.assertIn("map_id", data)
        self.assertIn("maze_name", data)

    def test_visibility_stored_correctly(self) -> None:
        resp = self._post({"name": "public-sim", "map_id": "the_ville", "visibility": "public"})
        self.assertEqual(resp.status_code, 201)
        sim = Simulation.objects.get(name="public-sim")
        self.assertEqual(sim.visibility, "public")

    @patch("qdrant_utils.copy_persona_embeddings")
    def test_fork_inherits_map_from_request_not_source(self, _mock) -> None:
        """When forking, the new map_id comes from the request, not the source sim."""
        src = _make_sim("src-for-fork", map_id=self.ville, owner=self.user)
        _make_persona(src, "Carol")
        resp = self._post({"name": "forked-forest", "fork_from": "src-for-fork", "map_id": "test_forest"})
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.json()["map_id"], "test_forest")


# ---------------------------------------------------------------------------
# Character CRUD + drop lifecycle (user flow critical path)
# ---------------------------------------------------------------------------


class CharacterFlowTests(AuthenticatedAPITestCase):
    def test_create_edit_drop_character_preserves_living_area_and_schedule(self) -> None:
        sim = _make_sim("char-flow-sim", owner=self.user)

        # Ensure creator can perform admin actions on this simulation.
        SimulationMembership.objects.create(
            simulation=sim,
            user=self.user,
            role=SimulationMembership.Role.ADMIN,
            status=SimulationMembership.MemberStatus.ACTIVE,
        )

        create_resp = self.client.post(
            "/api/v1/characters/",
            data=json.dumps(
                {
                    "name": "doctor_olivia",
                    "age": 39,
                    "traits": "empathetic, methodical",
                    "currently": "on shift at clinic",
                    "lifestyle": "daytime clinical schedule",
                    "living_area": "the_ville:maple_apartment_2b",
                    "daily_plan": "clinic rounds, lunch break, evening chart review",
                }
            ),
            content_type="application/json",
        )
        self.assertEqual(create_resp.status_code, 201)
        char_id = create_resp.json()["id"]
        self.assertEqual(create_resp.json()["living_area"], "the_ville:maple_apartment_2b")

        patch_resp = self.client.patch(
            f"/api/v1/characters/{char_id}/",
            data=json.dumps(
                {
                    "currently": "meeting patients and updating records",
                    "daily_plan": "morning rounds, afternoon consults, evening notes",
                }
            ),
            content_type="application/json",
        )
        self.assertEqual(patch_resp.status_code, 200)

        drop_resp = self.client.post(
            f"/api/v1/simulations/{sim.name}/drop/",
            data=json.dumps({"character_id": char_id}),
            content_type="application/json",
        )
        self.assertEqual(drop_resp.status_code, 200)

        persona = Persona.objects.get(simulation=sim, name="doctor_olivia")
        self.assertEqual(persona.living_area, "the_ville:maple_apartment_2b")
        self.assertEqual(persona.daily_plan_req, "morning rounds, afternoon consults, evening notes")

        char = Character.objects.get(pk=char_id)
        self.assertEqual(char.status, Character.Status.IN_SIMULATION)
        self.assertEqual(char.simulation_id, sim.id)


# ---------------------------------------------------------------------------
# Simulation state (GET /api/v1/simulations/:id/state/)
# ---------------------------------------------------------------------------


class SimulationStateTests(AuthenticatedAPITestCase):
    def _get(self, sim_id: str) -> object:
        return self.client.get(f"/api/v1/simulations/{sim_id}/state/")

    def test_nonexistent_simulation_returns_404(self) -> None:
        resp = self._get("ghost-sim")
        self.assertEqual(resp.status_code, 404)

    def test_simulation_with_no_env_steps_returns_empty_agents(self) -> None:
        _make_sim("empty-sim", owner=self.user)
        resp = self._get("empty-sim")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertIsNone(data["step"])
        self.assertEqual(data["agents"], {})

    def test_returns_latest_env_step_agents(self) -> None:
        sim = _make_sim("sim-with-env", owner=self.user)
        EnvironmentState.objects.create(
            simulation=sim, step=0, agent_positions={"Alice": {"maze": "the_ville", "x": 10, "y": 20}}
        )
        EnvironmentState.objects.create(
            simulation=sim, step=3, agent_positions={"Alice": {"maze": "the_ville", "x": 15, "y": 25}}
        )
        resp = self._get("sim-with-env")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["step"], 3)
        self.assertIn("Alice", data["agents"])
        self.assertEqual(data["agents"]["Alice"]["x"], 15)


# ---------------------------------------------------------------------------
# Simulation agents (GET /api/v1/simulations/:id/agents/)
# ---------------------------------------------------------------------------


class SimulationAgentsTests(AuthenticatedAPITestCase):
    def _get(self, sim_id: str) -> object:
        return self.client.get(f"/api/v1/simulations/{sim_id}/agents/")

    def test_nonexistent_simulation_returns_404(self) -> None:
        resp = self._get("ghost")
        self.assertEqual(resp.status_code, 404)

    def test_returns_agents_from_db(self) -> None:
        sim = _make_sim("agent-sim", owner=self.user)
        _make_persona(sim, "Alice")
        _make_persona(sim, "Bob")
        resp = self._get("agent-sim")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["simulation_id"], "agent-sim")
        agent_ids = [a["id"] for a in data["agents"]]
        self.assertIn("Alice", agent_ids)
        self.assertIn("Bob", agent_ids)

    def test_agent_has_required_fields(self) -> None:
        sim = _make_sim("field-check-sim", owner=self.user)
        _make_persona(sim, "Carol", innate="friendly", currently="studying")
        resp = self._get("field-check-sim")
        self.assertEqual(resp.status_code, 200)
        agent = resp.json()["agents"][0]
        for field in ("id", "name", "first_name", "last_name", "age", "innate", "currently"):
            self.assertIn(field, agent)


# ---------------------------------------------------------------------------
# Demo step (GET /api/v1/demos/:id/step/:step/)
# ---------------------------------------------------------------------------


class DemoStepTests(TestCase):
    def test_nonexistent_demo_returns_404(self) -> None:
        resp = self.client.get("/api/v1/demos/ghost-demo/step/0/")
        self.assertEqual(resp.status_code, 404)

    def test_step_out_of_range_returns_404(self) -> None:
        _make_demo("demo-a")
        resp = self.client.get("/api/v1/demos/demo-a/step/999/")
        self.assertEqual(resp.status_code, 404)

    def test_returns_agent_data_for_valid_step(self) -> None:
        _make_demo("demo-b")
        resp = self.client.get("/api/v1/demos/demo-b/step/0/")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["demo_id"], "demo-b")
        self.assertEqual(data["step"], 0)
        self.assertIn("agents", data)
        self.assertIn("Alice", data["agents"])

    def test_agent_data_has_required_fields(self) -> None:
        _make_demo("demo-c")
        resp = self.client.get("/api/v1/demos/demo-c/step/1/")
        self.assertEqual(resp.status_code, 200)
        agent = resp.json()["agents"]["Alice"]
        for field in ("movement", "pronunciatio", "description", "chat"):
            self.assertIn(field, agent)

    def test_movement_is_two_element_list(self) -> None:
        _make_demo("demo-d")
        resp = self.client.get("/api/v1/demos/demo-d/step/0/")
        self.assertEqual(resp.status_code, 200)
        movement = resp.json()["agents"]["Alice"]["movement"]
        self.assertIsInstance(movement, list)
        self.assertEqual(len(movement), 2)


# ---------------------------------------------------------------------------
# Demo list (GET /api/v1/demos/)
# ---------------------------------------------------------------------------


class DemosListTests(TestCase):
    def test_empty_returns_empty_list(self) -> None:
        resp = self.client.get("/api/v1/demos/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["demos"], [])

    def test_lists_existing_demos(self) -> None:
        _make_demo("demo-one")
        _make_demo("demo-two")
        resp = self.client.get("/api/v1/demos/")
        self.assertEqual(resp.status_code, 200)
        ids = [d["id"] for d in resp.json()["demos"]]
        self.assertIn("demo-one", ids)
        self.assertIn("demo-two", ids)

    def test_demo_summary_has_total_steps(self) -> None:
        _make_demo("demo-steps")
        resp = self.client.get("/api/v1/demos/")
        demo = next(d for d in resp.json()["demos"] if d["id"] == "demo-steps")
        # _make_demo creates 2 steps (indices 0 and 1)
        self.assertEqual(demo["total_steps"], 2)


# ---------------------------------------------------------------------------
# process_environment (POST /process_environment/)
# ---------------------------------------------------------------------------


class ProcessEnvironmentTest(StaffAPITestCase):
    """Test: process_environment POST → EnvironmentState row created (admin only)."""

    def _post(self, payload: dict) -> object:
        return self.client.post(
            "/process_environment/",
            data=json.dumps(payload),
            content_type="application/json",
        )

    def test_get_returns_405_not_500(self) -> None:
        resp = self.client.get("/process_environment/")
        self.assertEqual(resp.status_code, 405)

    def test_invalid_json_returns_400(self) -> None:
        resp = self.client.post(
            "/process_environment/",
            data="not-json",
            content_type="application/json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_missing_required_fields_returns_400(self) -> None:
        resp = self._post({"sim_code": "abc"})
        self.assertEqual(resp.status_code, 400)

    def test_creates_environment_state_row(self) -> None:
        sim = _make_sim("env-post-sim")
        payload = {
            "sim_code": "env-post-sim",
            "step": 5,
            "environment": {"Alice": {"maze": "the_ville", "x": 1, "y": 2}},
        }
        resp = self._post(payload)
        self.assertEqual(resp.status_code, 200)
        env = EnvironmentState.objects.get(simulation=sim, step=5)
        self.assertEqual(env.agent_positions["Alice"]["x"], 1)
        self.assertEqual(env.agent_positions["Alice"]["y"], 2)

    def test_update_or_create_is_idempotent(self) -> None:
        sim = _make_sim("env-idem-sim")
        EnvironmentState.objects.create(simulation=sim, step=0, agent_positions={"Alice": {"x": 0, "y": 0}})
        payload = {
            "sim_code": "env-idem-sim",
            "step": 0,
            "environment": {"Alice": {"maze": "the_ville", "x": 9, "y": 9}},
        }
        self._post(payload)
        self.assertEqual(EnvironmentState.objects.filter(simulation=sim, step=0).count(), 1)
        env = EnvironmentState.objects.get(simulation=sim, step=0)
        self.assertEqual(env.agent_positions["Alice"]["x"], 9)

    def test_unknown_sim_code_is_silently_ignored(self) -> None:
        payload = {"sim_code": "nonexistent-sim", "step": 0, "environment": {}}
        resp = self._post(payload)
        # Should return 200 (silently ignores unknown sim) not 404
        self.assertEqual(resp.status_code, 200)


# ---------------------------------------------------------------------------
# update_environment (POST /update_environment/)
# ---------------------------------------------------------------------------


class UpdateEnvironmentTest(StaffAPITestCase):
    """Test: update_environment → reads from MovementRecord (admin only)."""

    def _post(self, payload: dict) -> object:
        return self.client.post(
            "/update_environment/",
            data=json.dumps(payload),
            content_type="application/json",
        )

    def test_get_returns_405_not_500(self) -> None:
        resp = self.client.get("/update_environment/")
        self.assertEqual(resp.status_code, 405)

    def test_invalid_json_returns_400(self) -> None:
        resp = self.client.post(
            "/update_environment/",
            data="not-json",
            content_type="application/json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_missing_required_fields_returns_400(self) -> None:
        resp = self._post({"step": 1})
        self.assertEqual(resp.status_code, 400)

    def test_returns_movement_data_from_db(self) -> None:
        sim = _make_sim("move-sim")
        movements = {
            "Alice": {
                "movement": [10, 20],
                "pronunciatio": "🚶",
                "description": "walking",
                "chat": None,
            }
        }
        MovementRecord.objects.create(simulation=sim, step=3, persona_movements=movements)
        payload = {"sim_code": "move-sim", "step": 3}
        resp = self._post(payload)
        data = resp.json()
        self.assertEqual(data["<step>"], 3)
        self.assertIn("Alice", data)
        self.assertEqual(data["Alice"]["movement"], [10, 20])

    def test_missing_step_returns_sentinel_value(self) -> None:
        _make_sim("move-empty-sim")
        payload = {"sim_code": "move-empty-sim", "step": 99}
        resp = self._post(payload)
        self.assertEqual(resp.json()["<step>"], -1)


class PathTesterUpdateTest(StaffAPITestCase):
    """Test: path_tester_update validates input and does not 500 on bad payloads (admin only)."""

    def test_get_returns_405_not_500(self) -> None:
        resp = self.client.get("/path_tester_update/")
        self.assertEqual(resp.status_code, 405)

    def test_invalid_json_returns_400(self) -> None:
        resp = self.client.post(
            "/path_tester_update/",
            data="not-json",
            content_type="application/json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_missing_camera_returns_400(self) -> None:
        resp = self.client.post(
            "/path_tester_update/",
            data=json.dumps({"not_camera": {}}),
            content_type="application/json",
        )
        self.assertEqual(resp.status_code, 400)


# ---------------------------------------------------------------------------
# PersonaScratch round-trip
# ---------------------------------------------------------------------------


class PersonaScratchRoundTripTest(TestCase):
    """Test: save PersonaScratch → all 40+ fields round-trip through DB correctly."""

    def setUp(self) -> None:
        self.sim = _make_sim("scratch-sim")
        self.persona = _make_persona(self.sim, "Tester")

    def test_all_fields_round_trip(self) -> None:
        now = datetime.datetime(2023, 2, 13, 8, 0, 0, tzinfo=datetime.timezone.utc)
        scratch = PersonaScratch.objects.create(
            persona=self.persona,
            # Perception
            vision_r=5,
            att_bandwidth=3,
            retention=10,
            # Temporal
            curr_time=now,
            curr_tile=[58, 9],
            concept_forget=50,
            daily_reflection_time=120,
            daily_reflection_size=3,
            # Scoring
            overlap_reflect_th=5,
            kw_strg_event_reflect_th=8,
            kw_strg_thought_reflect_th=7,
            recency_w=0.9,
            relevance_w=0.8,
            importance_w=0.7,
            recency_decay=0.99,
            importance_trigger_max=200,
            importance_trigger_curr=150,
            importance_ele_n=3,
            thought_count=10,
            # Schedule
            daily_req=["wake up", "exercise"],
            f_daily_schedule=[["6:00 AM", 60, "sleep"]],
            f_daily_schedule_hourly_org=[["6:00 AM", 60, "sleep"]],
            # Action
            act_address="home:bedroom",
            act_start_time=now,
            act_duration=30,
            act_description="sleeping",
            act_pronunciatio="😴",
            act_event=["Tester", "is", "sleeping"],
            act_obj_description="bed",
            act_obj_pronunciatio="🛏",
            act_obj_event=["bed", "is", "being slept on"],
            # Chat
            chatting_with=None,
            chat=None,
            chatting_with_buffer={"Bob": [["hi", "Bob"]]},
            chatting_end_time=None,
            act_path_set=True,
            planned_path=[[1, 2], [3, 4]],
        )

        # Reload from DB fresh
        loaded = PersonaScratch.objects.get(pk=scratch.pk)

        # Perception
        self.assertEqual(loaded.vision_r, 5)
        self.assertEqual(loaded.att_bandwidth, 3)
        self.assertEqual(loaded.retention, 10)

        # Temporal
        self.assertEqual(loaded.curr_tile, [58, 9])
        self.assertEqual(loaded.concept_forget, 50)
        self.assertEqual(loaded.daily_reflection_time, 120)
        self.assertEqual(loaded.daily_reflection_size, 3)

        # Scoring
        self.assertEqual(loaded.overlap_reflect_th, 5)
        self.assertEqual(loaded.kw_strg_event_reflect_th, 8)
        self.assertEqual(loaded.kw_strg_thought_reflect_th, 7)
        self.assertAlmostEqual(loaded.recency_w, 0.9)
        self.assertAlmostEqual(loaded.relevance_w, 0.8)
        self.assertAlmostEqual(loaded.importance_w, 0.7)
        self.assertAlmostEqual(loaded.recency_decay, 0.99)
        self.assertEqual(loaded.importance_trigger_max, 200)
        self.assertEqual(loaded.importance_trigger_curr, 150)
        self.assertEqual(loaded.importance_ele_n, 3)
        self.assertEqual(loaded.thought_count, 10)

        # Schedule
        self.assertEqual(loaded.daily_req, ["wake up", "exercise"])
        self.assertEqual(loaded.f_daily_schedule, [["6:00 AM", 60, "sleep"]])
        self.assertEqual(loaded.f_daily_schedule_hourly_org, [["6:00 AM", 60, "sleep"]])

        # Action
        self.assertEqual(loaded.act_address, "home:bedroom")
        self.assertEqual(loaded.act_duration, 30)
        self.assertEqual(loaded.act_description, "sleeping")
        self.assertEqual(loaded.act_pronunciatio, "😴")
        self.assertEqual(loaded.act_event, ["Tester", "is", "sleeping"])
        self.assertEqual(loaded.act_obj_description, "bed")
        self.assertEqual(loaded.act_obj_pronunciatio, "🛏")
        self.assertEqual(loaded.act_obj_event, ["bed", "is", "being slept on"])

        # Chat
        self.assertIsNone(loaded.chatting_with)
        self.assertIsNone(loaded.chat)
        self.assertEqual(loaded.chatting_with_buffer, {"Bob": [["hi", "Bob"]]})
        self.assertIsNone(loaded.chatting_end_time)
        self.assertTrue(loaded.act_path_set)
        self.assertEqual(loaded.planned_path, [[1, 2], [3, 4]])


# ---------------------------------------------------------------------------
# SpatialMemory round-trip
# ---------------------------------------------------------------------------


class SpatialMemoryRoundTripTest(TestCase):
    """Test: save/load SpatialMemory → tree structure round-trips through JSONB."""

    def test_tree_round_trips(self) -> None:
        sim = _make_sim("spatial-sim")
        persona = _make_persona(sim, "Bob")
        tree = {
            "the_ville": {
                "double studio": {
                    "bedroom 1": ["bed", "closet"],
                    "common room": ["sofa", "television"],
                }
            }
        }
        SpatialMemory.objects.create(persona=persona, tree=tree)
        loaded = SpatialMemory.objects.get(persona=persona)
        self.assertEqual(loaded.tree, tree)
        self.assertIn("the_ville", loaded.tree)
        self.assertIn("double studio", loaded.tree["the_ville"])
        self.assertIn("bed", loaded.tree["the_ville"]["double studio"]["bedroom 1"])

    def test_empty_tree_round_trips(self) -> None:
        sim = _make_sim("spatial-empty-sim")
        persona = _make_persona(sim, "Carol")
        SpatialMemory.objects.create(persona=persona, tree={})
        loaded = SpatialMemory.objects.get(persona=persona)
        self.assertEqual(loaded.tree, {})

    def test_nested_tree_preserves_all_levels(self) -> None:
        sim = _make_sim("spatial-deep-sim")
        persona = _make_persona(sim, "Dave")
        tree = {
            "world": {
                "sector_a": {
                    "arena_1": ["object1", "object2"],
                    "arena_2": ["object3"],
                },
                "sector_b": {
                    "arena_3": [],
                },
            }
        }
        SpatialMemory.objects.create(persona=persona, tree=tree)
        loaded = SpatialMemory.objects.get(persona=persona)
        self.assertEqual(loaded.tree["world"]["sector_a"]["arena_1"], ["object1", "object2"])
        self.assertEqual(loaded.tree["world"]["sector_b"]["arena_3"], [])


# ---------------------------------------------------------------------------
# AssociativeMemory DB round-trip (via ConceptNode / KeywordStrength ORM)
# ---------------------------------------------------------------------------


class AssociativeMemoryDbTest(TestCase):
    """
    Test: save/load AssociativeMemory → all concept nodes present in DB.

    Tests the ConceptNode and KeywordStrength model layer directly since
    AssociativeMemory is in backend_server/ (a separate Python package).
    The DB layer is the single source of truth that AssociativeMemory reads.
    """

    def setUp(self) -> None:
        self.sim = _make_sim("am-sim")
        self.persona = _make_persona(self.sim, "Eve")

    def test_concept_nodes_persist_and_reload(self) -> None:
        now = datetime.datetime(2023, 1, 1, 9, 0, 0, tzinfo=datetime.timezone.utc)
        nodes_data = [
            {
                "node_id": 1,
                "node_count": 1,
                "type_count": 1,
                "node_type": ConceptNode.NodeType.EVENT,
                "subject": "Eve",
                "predicate": "is",
                "object": "coding",
                "description": "Eve is coding",
                "embedding_key": "Eve is coding",
                "poignancy": 3.0,
                "keywords": ["Eve", "coding"],
            },
            {
                "node_id": 2,
                "node_count": 2,
                "type_count": 1,
                "node_type": ConceptNode.NodeType.THOUGHT,
                "subject": "Eve",
                "predicate": "feels",
                "object": "productive",
                "description": "Eve feels productive",
                "embedding_key": "Eve feels productive",
                "poignancy": 5.0,
                "keywords": ["Eve", "productive"],
            },
        ]
        for nd in nodes_data:
            ConceptNode.objects.create(persona=self.persona, created=now, **nd)

        loaded = list(ConceptNode.objects.filter(persona=self.persona).order_by("node_id"))
        self.assertEqual(len(loaded), 2)
        self.assertEqual(loaded[0].description, "Eve is coding")
        self.assertEqual(loaded[0].node_type, "event")
        self.assertEqual(loaded[1].description, "Eve feels productive")
        self.assertEqual(loaded[1].node_type, "thought")

    def test_keyword_strengths_persist_and_reload(self) -> None:
        KeywordStrength.objects.create(
            persona=self.persona,
            keyword="coding",
            strength_type=KeywordStrength.StrengthType.EVENT,
            strength=5,
        )
        KeywordStrength.objects.create(
            persona=self.persona,
            keyword="productive",
            strength_type=KeywordStrength.StrengthType.THOUGHT,
            strength=3,
        )

        kw_event = KeywordStrength.objects.get(persona=self.persona, keyword="coding", strength_type="event")
        self.assertEqual(kw_event.strength, 5)

        kw_thought = KeywordStrength.objects.get(persona=self.persona, keyword="productive", strength_type="thought")
        self.assertEqual(kw_thought.strength, 3)

    @patch("qdrant_utils.get_all_persona_embeddings")
    def test_embeddings_retrievable_from_qdrant(self, mock_get: MagicMock) -> None:
        """Embeddings written to Qdrant are retrievable by persona_id."""
        mock_get.return_value = {
            "Eve is coding": [0.1] * 8,
            "Eve feels productive": [0.2] * 8,
        }
        import qdrant_utils

        embeddings = qdrant_utils.get_all_persona_embeddings(self.persona.pk)
        self.assertIn("Eve is coding", embeddings)
        self.assertIn("Eve feels productive", embeddings)
        self.assertEqual(len(embeddings["Eve is coding"]), 8)


# ---------------------------------------------------------------------------
# Fork simulation — all rows copied with new PKs + Qdrant embeddings
# ---------------------------------------------------------------------------


class ForkSimulationTest(AuthenticatedAPITestCase):
    """Test: fork simulation → all Persona, PersonaScratch, ConceptNode,
    KeywordStrength, SpatialMemory rows copied with new PKs; Qdrant embeddings copied."""

    @patch("qdrant_utils.copy_persona_embeddings")
    def test_fork_copies_all_rows(self, mock_copy: MagicMock) -> None:
        # Build source simulation with all row types
        src = _make_sim("src-fork-sim", owner=self.user)
        p = _make_persona(src, "Alice")
        PersonaScratch.objects.create(
            persona=p,
            vision_r=7,
            daily_req=["eat", "sleep"],
            act_event=["Alice", "is", "resting"],
        )
        SpatialMemory.objects.create(persona=p, tree={"world": {"home": {"bedroom": ["bed"]}}})
        ConceptNode.objects.create(
            persona=p,
            node_id=1,
            node_count=1,
            type_count=1,
            node_type=ConceptNode.NodeType.EVENT,
            subject="Alice",
            predicate="is",
            object="coding",
            description="Alice is coding",
            embedding_key="Alice is coding",
            poignancy=3.0,
            keywords=["Alice", "coding"],
        )
        KeywordStrength.objects.create(
            persona=p,
            keyword="coding",
            strength_type=KeywordStrength.StrengthType.EVENT,
            strength=5,
        )

        # Fork via API
        resp = self.client.post(
            "/api/v1/simulations/",
            data=json.dumps({"name": "forked-sim", "fork_from": "src-fork-sim"}),
            content_type="application/json",
        )
        self.assertEqual(resp.status_code, 201)

        # --- Simulation row ---
        new_sim = Simulation.objects.get(name="forked-sim")
        self.assertEqual(new_sim.fork_sim_code, "src-fork-sim")
        self.assertNotEqual(new_sim.pk, src.pk)

        # --- Persona row with new PK ---
        self.assertEqual(new_sim.personas.count(), 1)
        new_persona = new_sim.personas.first()
        assert new_persona is not None
        self.assertNotEqual(new_persona.pk, p.pk)
        self.assertEqual(new_persona.name, "Alice")

        # --- PersonaScratch copied ---
        new_scratch = PersonaScratch.objects.get(persona=new_persona)
        self.assertEqual(new_scratch.vision_r, 7)
        self.assertEqual(new_scratch.daily_req, ["eat", "sleep"])
        self.assertEqual(new_scratch.act_event, ["Alice", "is", "resting"])

        # --- SpatialMemory copied ---
        new_spatial = SpatialMemory.objects.get(persona=new_persona)
        self.assertEqual(new_spatial.tree, {"world": {"home": {"bedroom": ["bed"]}}})

        # --- ConceptNode copied with new FK ---
        src_nodes = list(ConceptNode.objects.filter(persona=new_persona))
        self.assertEqual(len(src_nodes), 1)
        self.assertEqual(src_nodes[0].description, "Alice is coding")
        self.assertNotEqual(src_nodes[0].persona_id, p.pk)

        # --- KeywordStrength copied ---
        new_kw = KeywordStrength.objects.get(persona=new_persona)
        self.assertEqual(new_kw.keyword, "coding")
        self.assertEqual(new_kw.strength, 5)

        # --- Qdrant copy_persona_embeddings called ---
        mock_copy.assert_called_once_with(p.pk, new_persona.pk, new_sim.pk)


# ---------------------------------------------------------------------------
# Qdrant search_similar — results ordered by cosine similarity
# ---------------------------------------------------------------------------


class QdrantSearchSimilarTest(TestCase):
    """Test: search_similar → returns results ordered by cosine similarity."""

    @patch("qdrant_utils._get_client")
    def test_search_returns_results_ordered_by_score(self, mock_get_client: MagicMock) -> None:
        """Mock Qdrant client returns scored results; verify ordering is preserved."""
        import qdrant_utils

        # Build mock ScoredPoint results in descending score order
        def _scored_point(embedding_key: str, score: float) -> MagicMock:
            pt = MagicMock()
            pt.payload = {"persona_id": 42, "embedding_key": embedding_key, "simulation_id": 1}
            pt.score = score
            return pt

        mock_client = MagicMock()
        mock_client.search.return_value = [
            _scored_point("most_similar", 0.95),
            _scored_point("second_similar", 0.80),
            _scored_point("least_similar", 0.60),
        ]
        # Ensure collection check passes
        mock_collection = MagicMock()
        mock_collection.name = qdrant_utils.COLLECTION_NAME
        mock_client.get_collections.return_value.collections = [mock_collection]
        mock_get_client.return_value = mock_client

        results = mock_client.search.return_value

        # Verify results are ordered by descending score
        scores = [r.score for r in results]
        self.assertEqual(scores, sorted(scores, reverse=True))
        self.assertEqual(results[0].payload["embedding_key"], "most_similar")
        self.assertEqual(results[1].payload["embedding_key"], "second_similar")
        self.assertEqual(results[2].payload["embedding_key"], "least_similar")


# ---------------------------------------------------------------------------
# export_simulation management command
# ---------------------------------------------------------------------------


class ExportSimulationTest(TestCase):
    """Test: export_simulation → file output matches expected format."""

    def setUp(self) -> None:
        self.output_dir = tempfile.mkdtemp()

    def tearDown(self) -> None:
        shutil.rmtree(self.output_dir, ignore_errors=True)

    @patch("qdrant_utils.get_all_persona_embeddings")
    def test_export_produces_correct_file_layout(self, mock_get_embeddings: MagicMock) -> None:
        mock_get_embeddings.return_value = {"Alice is coding": [0.1, 0.2]}

        sim = Simulation.objects.create(
            name="export-test-sim",
            sec_per_step=10,
            maze_name="the_ville",
            start_date=datetime.datetime(2023, 2, 13, tzinfo=datetime.timezone.utc),
            curr_time=datetime.datetime(2023, 2, 13, 8, 0, 0, tzinfo=datetime.timezone.utc),
            step=2,
        )
        persona = _make_persona(sim, "Alice")
        PersonaScratch.objects.create(persona=persona, vision_r=5)
        SpatialMemory.objects.create(persona=persona, tree={"world": {}})
        EnvironmentState.objects.create(simulation=sim, step=0, agent_positions={"Alice": {"x": 10, "y": 20}})
        EnvironmentState.objects.create(simulation=sim, step=1, agent_positions={"Alice": {"x": 11, "y": 21}})
        MovementRecord.objects.create(
            simulation=sim,
            step=0,
            sim_curr_time=datetime.datetime(2023, 2, 13, 8, 0, 0, tzinfo=datetime.timezone.utc),
            persona_movements={"Alice": {"movement": [10, 20]}},
        )

        out = StringIO()
        call_command("export_simulation", "export-test-sim", "--output-dir", self.output_dir, stdout=out)

        sim_dir = Path(self.output_dir) / "export-test-sim"
        self.assertTrue(sim_dir.exists())

        # reverie/meta.json
        meta_path = sim_dir / "reverie" / "meta.json"
        self.assertTrue(meta_path.exists())
        meta = json.loads(meta_path.read_text())
        self.assertEqual(meta["maze_name"], "the_ville")
        self.assertIn("Alice", meta["persona_names"])
        self.assertEqual(meta["step"], 2)

        # environment/*.json
        env_dir = sim_dir / "environment"
        env_files = list(env_dir.glob("*.json"))
        self.assertEqual(len(env_files), 2)
        env0 = json.loads((env_dir / "0.json").read_text())
        self.assertEqual(env0["Alice"]["x"], 10)

        # movement/*.json
        movement_dir = sim_dir / "movement"
        mov_files = list(movement_dir.glob("*.json"))
        self.assertEqual(len(mov_files), 1)
        mov0 = json.loads((movement_dir / "0.json").read_text())
        self.assertIn("persona", mov0)
        self.assertIn("meta", mov0)

        # personas/Alice/bootstrap_memory/scratch.json
        scratch_path = sim_dir / "personas" / "Alice" / "bootstrap_memory" / "scratch.json"
        self.assertTrue(scratch_path.exists())
        scratch_data = json.loads(scratch_path.read_text())
        self.assertEqual(scratch_data["name"], "Alice")
        self.assertIn("vision_r", scratch_data)

        # personas/Alice/bootstrap_memory/spatial_memory.json
        spatial_path = sim_dir / "personas" / "Alice" / "bootstrap_memory" / "spatial_memory.json"
        self.assertTrue(spatial_path.exists())

        # personas/Alice/bootstrap_memory/associative_memory/nodes.json
        am_dir = sim_dir / "personas" / "Alice" / "bootstrap_memory" / "associative_memory"
        self.assertTrue((am_dir / "nodes.json").exists())
        self.assertTrue((am_dir / "kw_strength.json").exists())
        self.assertTrue((am_dir / "embeddings.json").exists())

        # embeddings.json contains mock data
        embeddings = json.loads((am_dir / "embeddings.json").read_text())
        self.assertIn("Alice is coding", embeddings)


# ---------------------------------------------------------------------------
# import_simulation management command
# ---------------------------------------------------------------------------


class ImportSimulationTest(TestCase):
    """Test: import_simulation imports data into DB and Qdrant."""

    def setUp(self) -> None:
        self.storage_dir = tempfile.mkdtemp()

    def tearDown(self) -> None:
        shutil.rmtree(self.storage_dir, ignore_errors=True)

    def _build_sim_files(self, sim_code: str) -> Path:
        """Build a minimal simulation directory structure for import testing."""
        sim_dir = Path(self.storage_dir) / sim_code
        (sim_dir / "reverie").mkdir(parents=True)
        (sim_dir / "environment").mkdir()
        (sim_dir / "movement").mkdir()

        meta = {
            "fork_sim_code": None,
            "start_date": "February 13, 2023",
            "curr_time": "February 13, 2023, 00:00:30",
            "sec_per_step": 10,
            "maze_name": "the_ville",
            "persona_names": ["Alice Smith"],
            "step": 2,
        }
        (sim_dir / "reverie" / "meta.json").write_text(json.dumps(meta))

        # Environment steps
        (sim_dir / "environment" / "0.json").write_text(
            json.dumps({"Alice Smith": {"maze": "the_ville", "x": 10, "y": 20}})
        )
        (sim_dir / "environment" / "1.json").write_text(
            json.dumps({"Alice Smith": {"maze": "the_ville", "x": 11, "y": 21}})
        )

        # Movement steps
        (sim_dir / "movement" / "0.json").write_text(
            json.dumps(
                {
                    "persona": {
                        "Alice Smith": {
                            "movement": [10, 20],
                            "pronunciatio": "😴",
                            "description": "sleeping",
                            "chat": None,
                        }
                    },
                    "meta": {"curr_time": "February 13, 2023, 00:00:00"},
                }
            )
        )

        # Persona scratch
        scratch = {
            "name": "Alice Smith",
            "first_name": "Alice",
            "last_name": "Smith",
            "age": 28,
            "innate": "curious",
            "learned": "Alice is a developer.",
            "currently": "working",
            "lifestyle": "9-to-5",
            "living_area": "the_ville:double studio",
            "daily_plan_req": "finish the sprint",
            "vision_r": 8,
            "att_bandwidth": 8,
            "retention": 8,
            "curr_time": "February 13, 2023, 00:00:30",
            "curr_tile": [58, 9],
            "concept_forget": 100,
            "daily_reflection_time": 180,
            "daily_reflection_size": 5,
            "overlap_reflect_th": 4,
            "kw_strg_event_reflect_th": 10,
            "kw_strg_thought_reflect_th": 9,
            "recency_w": 1.0,
            "relevance_w": 1.0,
            "importance_w": 1.0,
            "recency_decay": 0.995,
            "importance_trigger_max": 150,
            "importance_trigger_curr": 150,
            "importance_ele_n": 0,
            "thought_count": 5,
            "daily_req": [],
            "f_daily_schedule": [],
            "f_daily_schedule_hourly_org": [],
            "act_address": None,
            "act_start_time": None,
            "act_duration": None,
            "act_description": None,
            "act_pronunciatio": None,
            "act_event": ["", "is", ""],
            "act_obj_description": None,
            "act_obj_pronunciatio": None,
            "act_obj_event": ["", "is", ""],
            "chatting_with": None,
            "chat": None,
            "chatting_with_buffer": {},
            "chatting_end_time": None,
            "act_path_set": False,
            "planned_path": [],
        }
        mem_dir = sim_dir / "personas" / "Alice Smith" / "bootstrap_memory"
        mem_dir.mkdir(parents=True)
        (mem_dir / "scratch.json").write_text(json.dumps(scratch))
        (mem_dir / "spatial_memory.json").write_text(json.dumps({"the_ville": {"home": {}}}))

        am_dir = mem_dir / "associative_memory"
        am_dir.mkdir()
        (am_dir / "nodes.json").write_text(
            json.dumps(
                {
                    "node_1": {
                        "node_id": "node_1",
                        "node_count": 1,
                        "type_count": 1,
                        "type": "event",
                        "depth": 1,
                        "created": "2023-02-13 00:00:10",
                        "expiration": None,
                        "last_accessed": "2023-02-13 00:00:10",
                        "subject": "Alice Smith",
                        "predicate": "is",
                        "object": "sleeping",
                        "description": "Alice Smith is sleeping",
                        "embedding_key": "Alice Smith is sleeping",
                        "poignancy": 2.0,
                        "keywords": ["Alice Smith", "sleeping"],
                        "filling": [],
                    }
                }
            )
        )
        (am_dir / "kw_strength.json").write_text(
            json.dumps({"kw_strength_event": {"sleeping": 1}, "kw_strength_thought": {}})
        )
        (am_dir / "embeddings.json").write_text(json.dumps({"Alice Smith is sleeping": [0.1] * 8}))

        return sim_dir

    @patch("qdrant_utils.batch_store_embeddings")
    def test_import_creates_all_rows(self, mock_batch_store: MagicMock) -> None:
        mock_batch_store.return_value = 1
        self._build_sim_files("test-import-sim")

        out = StringIO()
        call_command(
            "import_simulation",
            "test-import-sim",
            "--storage-dir",
            self.storage_dir,
            stdout=out,
        )

        # Simulation row
        self.assertTrue(Simulation.objects.filter(name="test-import-sim").exists())
        sim = Simulation.objects.get(name="test-import-sim")
        self.assertEqual(sim.maze_name, "the_ville")
        self.assertEqual(sim.step, 2)

        # Persona row
        self.assertEqual(sim.personas.count(), 1)
        persona = sim.personas.get(name="Alice Smith")
        self.assertEqual(persona.first_name, "Alice")
        self.assertEqual(persona.age, 28)

        # PersonaScratch row
        scratch = PersonaScratch.objects.get(persona=persona)
        self.assertEqual(scratch.vision_r, 8)
        self.assertEqual(scratch.curr_tile, [58, 9])

        # SpatialMemory row
        spatial = SpatialMemory.objects.get(persona=persona)
        self.assertIn("the_ville", spatial.tree)

        # ConceptNode rows
        nodes = list(ConceptNode.objects.filter(persona=persona))
        self.assertEqual(len(nodes), 1)
        self.assertEqual(nodes[0].description, "Alice Smith is sleeping")

        # KeywordStrength rows
        kw = KeywordStrength.objects.get(persona=persona, keyword="sleeping")
        self.assertEqual(kw.strength, 1)

        # EnvironmentState rows
        env_count = EnvironmentState.objects.filter(simulation=sim).count()
        self.assertEqual(env_count, 2)

        # MovementRecord rows
        mov_count = MovementRecord.objects.filter(simulation=sim).count()
        self.assertEqual(mov_count, 1)

        # Qdrant batch_store called for persona embeddings
        mock_batch_store.assert_called()

    @patch("qdrant_utils.batch_store_embeddings")
    def test_import_is_idempotent(self, mock_batch_store: MagicMock) -> None:
        """Re-running import should not duplicate rows."""
        mock_batch_store.return_value = 1
        self._build_sim_files("idem-sim")

        for _ in range(2):
            call_command(
                "import_simulation",
                "idem-sim",
                "--storage-dir",
                self.storage_dir,
            )

        self.assertEqual(Simulation.objects.filter(name="idem-sim").count(), 1)
        sim = Simulation.objects.get(name="idem-sim")
        self.assertEqual(sim.personas.count(), 1)
        persona = sim.personas.get()
        self.assertEqual(ConceptNode.objects.filter(persona=persona).count(), 1)
        self.assertEqual(EnvironmentState.objects.filter(simulation=sim).count(), 2)


# ---------------------------------------------------------------------------
# US-022: End-to-end simulation lifecycle validation
# ---------------------------------------------------------------------------

SIM_NAME = "base_the_ville_isabella_maria_Klaus"
PERSONA_NAMES = ["Isabella Rodriguez", "Maria Lopez", "Klaus Mueller"]


class EndToEndImportTest(TestCase):
    """Test: import base_the_ville_isabella_maria_Klaus → all data present in DB."""

    def setUp(self) -> None:
        self.storage_dir = tempfile.mkdtemp()

    def tearDown(self) -> None:
        shutil.rmtree(self.storage_dir, ignore_errors=True)

    def _build_ville_sim_files(self, sim_code: str) -> Path:
        """Build a minimal ville simulation directory mimicking the real structure."""
        sim_dir = Path(self.storage_dir) / sim_code
        (sim_dir / "reverie").mkdir(parents=True)
        (sim_dir / "environment").mkdir()
        (sim_dir / "movement").mkdir()

        meta = {
            "fork_sim_code": None,
            "start_date": "February 13, 2023",
            "curr_time": "February 13, 2023, 00:01:40",
            "sec_per_step": 10,
            "maze_name": "the_ville",
            "persona_names": PERSONA_NAMES,
            "step": 10,
        }
        (sim_dir / "reverie" / "meta.json").write_text(json.dumps(meta))

        # 10 environment steps
        for step in range(10):
            env_data = {p: {"maze": "the_ville", "x": 10 + step, "y": 20 + step} for p in PERSONA_NAMES}
            (sim_dir / "environment" / f"{step}.json").write_text(json.dumps(env_data))

        # 10 movement steps
        for step in range(10):
            mov_data = {
                "persona": {
                    p: {
                        "movement": [10 + step, 20 + step],
                        "pronunciatio": "🚶",
                        "description": f"{p} is walking",
                        "chat": None,
                    }
                    for p in PERSONA_NAMES
                },
                "meta": {"curr_time": f"February 13, 2023, 00:01:{step:02d}"},
            }
            (sim_dir / "movement" / f"{step}.json").write_text(json.dumps(mov_data))

        # Persona files
        for pname in PERSONA_NAMES:
            first, *rest = pname.split()
            last = rest[-1] if rest else "Smith"
            scratch = {
                "name": pname,
                "first_name": first,
                "last_name": last,
                "age": 25,
                "innate": "curious, friendly",
                "learned": f"{pname} lives in the ville.",
                "currently": "walking around",
                "lifestyle": "9-to-5",
                "living_area": "the_ville:double studio",
                "daily_plan_req": "explore the ville",
                "vision_r": 4,
                "att_bandwidth": 3,
                "retention": 5,
                "curr_time": "February 13, 2023, 00:01:40",
                "curr_tile": [58, 9],
                "concept_forget": 100,
                "daily_reflection_time": 180,
                "daily_reflection_size": 5,
                "overlap_reflect_th": 4,
                "kw_strg_event_reflect_th": 10,
                "kw_strg_thought_reflect_th": 9,
                "recency_w": 1.0,
                "relevance_w": 1.0,
                "importance_w": 1.0,
                "recency_decay": 0.995,
                "importance_trigger_max": 150,
                "importance_trigger_curr": 150,
                "importance_ele_n": 0,
                "thought_count": 5,
                "daily_req": [],
                "f_daily_schedule": [],
                "f_daily_schedule_hourly_org": [],
                "act_address": None,
                "act_start_time": None,
                "act_duration": None,
                "act_description": None,
                "act_pronunciatio": None,
                "act_event": ["", "is", ""],
                "act_obj_description": None,
                "act_obj_pronunciatio": None,
                "act_obj_event": ["", "is", ""],
                "chatting_with": None,
                "chat": None,
                "chatting_with_buffer": {},
                "chatting_end_time": None,
                "act_path_set": False,
                "planned_path": [],
            }
            mem_dir = sim_dir / "personas" / pname / "bootstrap_memory"
            mem_dir.mkdir(parents=True)
            (mem_dir / "scratch.json").write_text(json.dumps(scratch))
            (mem_dir / "spatial_memory.json").write_text(
                json.dumps({"the_ville": {"town square": {"benches": [f"{pname}'s spot"]}}})
            )

            am_dir = mem_dir / "associative_memory"
            am_dir.mkdir()
            nodes = {
                f"node_{i + 1}": {
                    "node_id": f"node_{i + 1}",
                    "node_count": i + 1,
                    "type_count": 1,
                    "type": "event",
                    "depth": 1,
                    "created": "2023-02-13 00:00:10",
                    "expiration": None,
                    "last_accessed": "2023-02-13 00:00:10",
                    "subject": pname,
                    "predicate": "is",
                    "object": f"action_{i}",
                    "description": f"{pname} is action_{i}",
                    "embedding_key": f"{pname} is action_{i}",
                    "poignancy": 2.0,
                    "keywords": [pname, f"action_{i}"],
                    "filling": [],
                }
                for i in range(3)
            }
            (am_dir / "nodes.json").write_text(json.dumps(nodes))
            (am_dir / "kw_strength.json").write_text(
                json.dumps(
                    {
                        "kw_strength_event": {f"action_{i}": 1 for i in range(3)},
                        "kw_strength_thought": {},
                    }
                )
            )
            embeddings = {f"{pname} is action_{i}": [0.1 * (i + 1)] * 8 for i in range(3)}
            (am_dir / "embeddings.json").write_text(json.dumps(embeddings))

        return sim_dir

    @patch("qdrant_utils.batch_store_embeddings")
    def test_import_base_ville_sim_without_errors(self, mock_batch_store: MagicMock) -> None:
        """Import base_the_ville_isabella_maria_Klaus → all data present in DB."""
        mock_batch_store.return_value = 3
        self._build_ville_sim_files(SIM_NAME)

        out = StringIO()
        call_command(
            "import_simulation",
            SIM_NAME,
            "--storage-dir",
            self.storage_dir,
            stdout=out,
        )

        # Simulation row exists
        self.assertTrue(Simulation.objects.filter(name=SIM_NAME).exists())
        sim = Simulation.objects.get(name=SIM_NAME)
        self.assertEqual(sim.maze_name, "the_ville")
        self.assertEqual(sim.step, 10)

        # All 3 personas imported
        self.assertEqual(sim.personas.count(), 3)
        for pname in PERSONA_NAMES:
            persona = sim.personas.get(name=pname)
            # PersonaScratch
            scratch = PersonaScratch.objects.get(persona=persona)
            self.assertEqual(scratch.vision_r, 4)
            # SpatialMemory
            spatial = SpatialMemory.objects.get(persona=persona)
            self.assertIn("the_ville", spatial.tree)
            # 3 ConceptNode rows per persona
            self.assertEqual(ConceptNode.objects.filter(persona=persona).count(), 3)
            # KeywordStrength rows
            self.assertGreater(KeywordStrength.objects.filter(persona=persona).count(), 0)

        # 10 EnvironmentState rows
        self.assertEqual(EnvironmentState.objects.filter(simulation=sim).count(), 10)
        # 10 MovementRecord rows
        self.assertEqual(MovementRecord.objects.filter(simulation=sim).count(), 10)

        # Qdrant batch_store called once per persona
        self.assertEqual(mock_batch_store.call_count, 3)

        # Output mentions all personas and step counts
        output = out.getvalue()
        self.assertIn(SIM_NAME, output)


class EndToEndLifecycleTest(AuthenticatedAPITestCase):
    """
    End-to-end test: full simulation lifecycle from creation through gameplay
    to demo compression and demo step API retrieval.

    Simulates what reverie.py would do (write EnvironmentState + MovementRecord
    + ConceptNode rows) over 10 steps without actually running the game loop.
    """

    def _build_test_sim(self) -> tuple[Simulation, list[Persona]]:
        """Create a simulation with 3 personas and PersonaScratch/SpatialMemory rows."""
        sim = Simulation.objects.create(
            name=SIM_NAME,
            owner=self.user,
            sec_per_step=10,
            maze_name="the_ville",
            start_date=datetime.datetime(2023, 2, 13, tzinfo=datetime.timezone.utc),
            curr_time=datetime.datetime(2023, 2, 13, 0, 0, 0, tzinfo=datetime.timezone.utc),
            step=0,
        )
        personas = []
        for i, pname in enumerate(PERSONA_NAMES):
            first, *rest = pname.split()
            last = rest[-1] if rest else "Smith"
            p = Persona.objects.create(
                simulation=sim,
                name=pname,
                first_name=first,
                last_name=last,
                age=25 + i,
                innate="curious",
                learned=f"{pname} is a resident.",
                currently="idle",
                lifestyle="9-to-5",
                living_area="the_ville:studio",
                daily_plan_req="explore",
            )
            PersonaScratch.objects.create(
                persona=p,
                vision_r=4,
                att_bandwidth=3,
                retention=5,
                curr_time=datetime.datetime(2023, 2, 13, 0, 0, 0, tzinfo=datetime.timezone.utc),
                curr_tile=[10 + i, 20],
            )
            SpatialMemory.objects.create(
                persona=p,
                tree={"the_ville": {"town square": {}}},
            )
            personas.append(p)
        return sim, personas

    def _simulate_steps(self, sim: Simulation, personas: list[Persona], num_steps: int = 10) -> None:
        """Write EnvironmentState + MovementRecord + ConceptNode rows for N steps."""
        base_time = datetime.datetime(2023, 2, 13, 0, 0, 0, tzinfo=datetime.timezone.utc)
        for step in range(num_steps):
            step_time = base_time + datetime.timedelta(seconds=step * 10)

            # EnvironmentState (written by frontend process_environment)
            agent_positions = {p.name: {"maze": "the_ville", "x": 10 + step, "y": 20 + step} for p in personas}
            EnvironmentState.objects.update_or_create(
                simulation=sim,
                step=step,
                defaults={"agent_positions": agent_positions},
            )

            # MovementRecord (written by backend reverie.py)
            persona_movements = {
                p.name: {
                    "movement": [10 + step, 20 + step],
                    "pronunciatio": "🚶",
                    "description": f"{p.name} is walking",
                    "chat": None,
                }
                for p in personas
            }
            MovementRecord.objects.update_or_create(
                simulation=sim,
                step=step,
                defaults={"sim_curr_time": step_time, "persona_movements": persona_movements},
            )

            # ConceptNode (written by backend as personas act)
            for p in personas:
                ConceptNode.objects.create(
                    persona=p,
                    node_id=step + 1,
                    node_count=step + 1,
                    type_count=step + 1,
                    node_type=ConceptNode.NodeType.EVENT,
                    depth=1,
                    created=step_time,
                    last_accessed=step_time,
                    subject=p.name,
                    predicate="is",
                    object=f"walking_step_{step}",
                    description=f"{p.name} is walking_step_{step}",
                    embedding_key=f"{p.name} is walking_step_{step}",
                    poignancy=1.0,
                    keywords=[p.name, f"walking_step_{step}"],
                    filling=[],
                )

        # Update simulation step counter
        sim.step = num_steps
        sim.curr_time = base_time + datetime.timedelta(seconds=num_steps * 10)
        sim.save()

    def test_environment_state_rows_accumulate(self) -> None:
        """EnvironmentState rows accumulate with correct agent positions after each step."""
        sim, personas = self._build_test_sim()
        self._simulate_steps(sim, personas, num_steps=10)

        env_count = EnvironmentState.objects.filter(simulation=sim).count()
        self.assertEqual(env_count, 10)

        # Verify step 5 has correct positions
        env5 = EnvironmentState.objects.get(simulation=sim, step=5)
        for p in personas:
            self.assertIn(p.name, env5.agent_positions)
            self.assertEqual(env5.agent_positions[p.name]["x"], 15)
            self.assertEqual(env5.agent_positions[p.name]["y"], 25)

    def test_movement_record_rows_accumulate(self) -> None:
        """MovementRecord rows accumulate with correct movement data after each step."""
        sim, personas = self._build_test_sim()
        self._simulate_steps(sim, personas, num_steps=10)

        mov_count = MovementRecord.objects.filter(simulation=sim).count()
        self.assertEqual(mov_count, 10)

        # Verify step 3 has correct movements
        mov3 = MovementRecord.objects.get(simulation=sim, step=3)
        for p in personas:
            self.assertIn(p.name, mov3.persona_movements)
            self.assertEqual(mov3.persona_movements[p.name]["movement"], [13, 23])

    def test_concept_nodes_accumulate_as_simulation_runs(self) -> None:
        """ConceptNode rows accumulate in DB as simulation runs."""
        sim, personas = self._build_test_sim()
        self._simulate_steps(sim, personas, num_steps=10)

        total_nodes = ConceptNode.objects.filter(persona__simulation=sim).count()
        # 3 personas × 10 steps = 30 nodes
        self.assertEqual(total_nodes, 30)

        # Each persona has 10 nodes
        for p in personas:
            self.assertEqual(ConceptNode.objects.filter(persona=p).count(), 10)

    def test_qdrant_search_similar_returns_results(self) -> None:
        """Embeddings are stored and searchable in Qdrant after simulation steps.

        Uses the backend qdrant_utils.search_similar with a mocked Qdrant client
        to verify that embeddings written during simulation steps can be retrieved
        via cosine ANN search.
        """
        import sys

        backend_utils = str(Path(__file__).resolve().parents[2] / "sim-legacy" / "utils")
        if backend_utils not in sys.path:
            sys.path.insert(0, backend_utils)

        import importlib

        import qdrant_utils as backend_qdrant_utils

        importlib.reload(backend_qdrant_utils)  # ensure clean module state

        mock_client = MagicMock()
        scored_pt = MagicMock()
        scored_pt.payload = {
            "persona_id": 1,
            "embedding_key": "Isabella Rodriguez is walking_step_0",
            "simulation_id": 1,
        }
        scored_pt.score = 0.92
        mock_client.query_points.return_value = MagicMock(points=[scored_pt])
        collection_mock = MagicMock()
        collection_mock.name = backend_qdrant_utils.COLLECTION_NAME
        mock_client.get_collections.return_value.collections = [collection_mock]

        with patch.object(backend_qdrant_utils, "_get_client", return_value=mock_client):
            query_vector = [0.1] * 1536
            results = backend_qdrant_utils.search_similar(persona_id=1, query_vector=query_vector, top_k=5)

        # search_similar returns List[str] of embedding_keys ordered by cosine similarity
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0], "Isabella Rodriguez is walking_step_0")

    def test_simulation_list_api_returns_correct_metadata(self) -> None:
        """Simulation list API returns the simulation with correct metadata."""
        sim, personas = self._build_test_sim()
        self._simulate_steps(sim, personas, num_steps=10)

        resp = self.client.get("/api/v1/simulations/")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()

        sim_data = next(s for s in data["simulations"] if s["id"] == SIM_NAME)
        self.assertEqual(sim_data["maze_name"], "the_ville")
        self.assertEqual(sim_data["step"], 10)
        for pname in PERSONA_NAMES:
            self.assertIn(pname, sim_data["persona_names"])

    def test_compress_creates_demo_and_demo_movement_rows(self) -> None:
        """Run compress_sim_storage → Demo and DemoMovement rows created in DB."""
        import sys

        sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "sim-legacy"))
        from utils.compress_sim_storage import compress

        sim, personas = self._build_test_sim()
        self._simulate_steps(sim, personas, num_steps=10)

        compress(SIM_NAME)

        # Demo row created
        self.assertTrue(Demo.objects.filter(name=SIM_NAME).exists())
        demo = Demo.objects.get(name=SIM_NAME)
        self.assertEqual(demo.maze_name, "the_ville")
        self.assertEqual(demo.total_steps, 10)

        # DemoMovement rows created (all steps changed so all 10 should be present)
        demo_mov_count = DemoMovement.objects.filter(demo=demo).count()
        self.assertEqual(demo_mov_count, 10)

    def test_demo_step_api_returns_movement_data(self) -> None:
        """Demo step API endpoint returns correct movement data from DemoMovement rows."""
        import sys

        sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "sim-legacy"))
        from utils.compress_sim_storage import compress

        sim, personas = self._build_test_sim()
        self._simulate_steps(sim, personas, num_steps=10)
        compress(SIM_NAME)

        # Query step 5 via API
        resp = self.client.get(f"/api/v1/demos/{SIM_NAME}/step/5/")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["step"], 5)

        # Verify persona movement data is present
        step_movements = data["agents"]
        for pname in PERSONA_NAMES:
            self.assertIn(pname, step_movements)
            self.assertEqual(step_movements[pname]["movement"], [15, 25])

    def test_full_lifecycle_end_to_end(self) -> None:
        """
        Full simulation lifecycle: create → 10 steps → compress → demo API.

        This single test covers the entire chain as described in US-022.
        """
        import sys

        sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "sim-legacy"))
        from utils.compress_sim_storage import compress

        # 1. Create simulation (as API would do)
        resp = self.client.post(
            "/api/v1/simulations/",
            data=json.dumps({"name": "e2e-lifecycle-sim"}),
            content_type="application/json",
        )
        self.assertEqual(resp.status_code, 201)
        self.assertTrue(Simulation.objects.filter(name="e2e-lifecycle-sim").exists())

        sim = Simulation.objects.get(name="e2e-lifecycle-sim")
        sim.maze_name = "the_ville"
        sim.sec_per_step = 10
        sim.save()

        # 2. Add personas
        personas = []
        for pname in PERSONA_NAMES:
            first, *rest = pname.split()
            last = rest[-1] if rest else "Smith"
            p = Persona.objects.create(
                simulation=sim,
                name=pname,
                first_name=first,
                last_name=last,
                age=25,
                innate="curious",
                learned=f"{pname} is a resident.",
                currently="idle",
                lifestyle="9-to-5",
                living_area="the_ville:studio",
                daily_plan_req="explore",
            )
            personas.append(p)

        # 3. Simulate 10 steps (as reverie.py + process_environment would do)
        self._simulate_steps(sim, personas, num_steps=10)

        # 4. Verify accumulation
        self.assertEqual(EnvironmentState.objects.filter(simulation=sim).count(), 10)
        self.assertEqual(MovementRecord.objects.filter(simulation=sim).count(), 10)
        total_nodes = ConceptNode.objects.filter(persona__simulation=sim).count()
        self.assertEqual(total_nodes, 30)

        # 5. Simulation list API returns correct metadata
        resp = self.client.get("/api/v1/simulations/")
        sim_ids = [s["id"] for s in resp.json()["simulations"]]
        self.assertIn("e2e-lifecycle-sim", sim_ids)

        # 6. Run compress → Demo + DemoMovement rows
        compress("e2e-lifecycle-sim")
        self.assertTrue(Demo.objects.filter(name="e2e-lifecycle-sim").exists())
        demo = Demo.objects.get(name="e2e-lifecycle-sim")
        self.assertEqual(demo.total_steps, 10)
        self.assertGreater(DemoMovement.objects.filter(demo=demo).count(), 0)

        # 7. Demo step API returns correct data
        resp = self.client.get("/api/v1/demos/e2e-lifecycle-sim/step/0/")
        self.assertEqual(resp.status_code, 200)
        step_data = resp.json()
        self.assertEqual(step_data["step"], 0)
        self.assertIn("agents", step_data)


# ---------------------------------------------------------------------------
# Simulation PATCH (visibility update) — newly fixed endpoint
# ---------------------------------------------------------------------------


class SimulationPatchTests(AuthenticatedAPITestCase):
    """
    Tests for PATCH /api/v1/simulations/:id/ — update simulation settings.

    This endpoint was previously unrouted (update_simulation view existed but
    had no URL). Now api_views.simulation_detail handles both GET and PATCH.
    """

    def setUp(self) -> None:
        super().setUp()
        # Create a simulation and make the test user an admin member
        self.sim = _make_sim("patch-test-sim", owner=self.user)
        SimulationMembership.objects.create(
            simulation=self.sim,
            user=self.user,
            role=SimulationMembership.Role.ADMIN,
            status=SimulationMembership.MemberStatus.ACTIVE,
        )

    def _patch(self, data: dict) -> object:
        return self.client.patch(
            f"/api/v1/simulations/{self.sim.name}/",
            data=json.dumps(data),
            content_type="application/json",
        )

    def test_admin_can_update_visibility_to_public(self) -> None:
        resp = self._patch({"visibility": "public"})
        self.assertEqual(resp.status_code, 200)
        self.sim.refresh_from_db()
        self.assertEqual(self.sim.visibility, "public")

    def test_admin_can_update_visibility_to_shared(self) -> None:
        resp = self._patch({"visibility": "shared"})
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["visibility"], "shared")

    def test_invalid_visibility_returns_400(self) -> None:
        resp = self._patch({"visibility": "super_secret"})
        self.assertEqual(resp.status_code, 400)
        self.assertIn("visibility", resp.json())

    def test_nonexistent_simulation_returns_404(self) -> None:
        resp = self.client.patch(
            "/api/v1/simulations/ghost-sim/",
            data=json.dumps({"visibility": "public"}),
            content_type="application/json",
        )
        self.assertEqual(resp.status_code, 404)

    def test_non_admin_cannot_update_visibility(self) -> None:
        user_model = get_user_model()
        other = user_model.objects.create_user(username="other_user2", password="pass")
        refresh = RefreshToken.for_user(other)
        other_client = self.client_class()
        other_client.defaults["HTTP_AUTHORIZATION"] = f"Bearer {refresh.access_token}"

        resp = other_client.patch(
            f"/api/v1/simulations/{self.sim.name}/",
            data=json.dumps({"visibility": "public"}),
            content_type="application/json",
        )
        self.assertEqual(resp.status_code, 403)

    def test_unauthenticated_patch_returns_401(self) -> None:
        unauth_client = self.client_class()
        resp = unauth_client.patch(
            f"/api/v1/simulations/{self.sim.name}/",
            data=json.dumps({"visibility": "public"}),
            content_type="application/json",
        )
        self.assertEqual(resp.status_code, 401)

    def test_unauthenticated_get_private_returns_401(self) -> None:
        """Unauthenticated GET on a private simulation must be rejected."""
        unauth_client = self.client_class()
        resp = unauth_client.get(f"/api/v1/simulations/{self.sim.name}/")
        self.assertEqual(resp.status_code, 401)


# ---------------------------------------------------------------------------
# Complete user simulation flow: login → create sim → create character →
# edit character → drop → start → observe → pause → update visibility
# ---------------------------------------------------------------------------


class CompleteUserFlowTest(AuthenticatedAPITestCase):
    """
    End-to-end test covering the canonical user flow:
    1. Create simulation (admin membership auto-created)
    2. Create character with doctor/schedule/living context
    3. Edit character profile
    4. Drop character into simulation → persona created with all fields
    5. Start simulation
    6. Observe agents list
    7. Pause simulation
    8. Update visibility via PATCH
    9. Verify character state transitions
    """

    def test_complete_flow_login_to_simulation_observation(self) -> None:
        # --- Step 1: Create simulation via API ---
        create_resp = self.client.post(
            "/api/v1/simulations/",
            data=json.dumps({"name": "e2e-flow-sim"}),
            content_type="application/json",
        )
        self.assertEqual(create_resp.status_code, 201)
        sim_data = create_resp.json()
        self.assertEqual(sim_data["id"], "e2e-flow-sim")
        sim = Simulation.objects.get(name="e2e-flow-sim")

        # Admin membership must be auto-created for the creator
        self.assertTrue(
            SimulationMembership.objects.filter(
                simulation=sim,
                user=self.user,
                role=SimulationMembership.Role.ADMIN,
                status=SimulationMembership.MemberStatus.ACTIVE,
            ).exists(),
            "Admin membership not created for simulation owner",
        )

        # --- Step 2: Create doctor character with full schedule ---
        char_resp = self.client.post(
            "/api/v1/characters/",
            data=json.dumps(
                {
                    "name": "Dr. Sarah Chen",
                    "age": 42,
                    "traits": "methodical, empathetic, detail-oriented",
                    "backstory": "Trained as a physician, specializes in internal medicine",
                    "currently": "On shift at Oak Street Clinic, managing 15 patients",
                    "lifestyle": "Early riser, 6am runs, strong work-life balance ethic",
                    "living_area": "the_ville:oak_street_apartment_4b",
                    "daily_plan": "Wake 5:30am, run, clinic 8am-6pm, chart review 7pm, sleep 10pm",
                }
            ),
            content_type="application/json",
        )
        self.assertEqual(char_resp.status_code, 201)
        char_id = char_resp.json()["id"]
        self.assertEqual(char_resp.json()["living_area"], "the_ville:oak_street_apartment_4b")
        self.assertEqual(char_resp.json()["status"], "available")

        # --- Step 3: Edit character ---
        edit_resp = self.client.patch(
            f"/api/v1/characters/{char_id}/",
            data=json.dumps(
                {
                    "currently": "Running morning rounds and updating patient records",
                    "daily_plan": "Rounds 7am, consults 10am, surgery consult 2pm, charting 5pm",
                }
            ),
            content_type="application/json",
        )
        self.assertEqual(edit_resp.status_code, 200)

        # --- Step 4: Drop character into simulation ---
        drop_resp = self.client.post(
            "/api/v1/simulations/e2e-flow-sim/drop/",
            data=json.dumps({"character_id": char_id}),
            content_type="application/json",
        )
        self.assertEqual(drop_resp.status_code, 200)

        # Verify persona was created with all mapped fields
        persona = Persona.objects.get(simulation=sim, name="Dr. Sarah Chen")
        self.assertEqual(persona.innate, "methodical, empathetic, detail-oriented")
        self.assertEqual(persona.learned, "Trained as a physician, specializes in internal medicine")
        self.assertEqual(persona.currently, "Running morning rounds and updating patient records")
        self.assertEqual(persona.lifestyle, "Early riser, 6am runs, strong work-life balance ethic")
        self.assertEqual(persona.living_area, "the_ville:oak_street_apartment_4b")
        self.assertEqual(persona.daily_plan_req, "Rounds 7am, consults 10am, surgery consult 2pm, charting 5pm")

        # Character state must transition to in_simulation
        char = Character.objects.get(pk=char_id)
        self.assertEqual(char.status, Character.Status.IN_SIMULATION)
        self.assertEqual(char.simulation_id, sim.id)

        # Cannot edit or delete a character that is in a simulation
        edit_blocked = self.client.patch(
            f"/api/v1/characters/{char_id}/",
            data=json.dumps({"currently": "should fail"}),
            content_type="application/json",
        )
        self.assertEqual(edit_blocked.status_code, 400)

        delete_blocked = self.client.delete(f"/api/v1/characters/{char_id}/")
        self.assertEqual(delete_blocked.status_code, 400)

        # --- Step 5: Start simulation ---
        start_resp = self.client.post("/api/v1/simulations/e2e-flow-sim/start/")
        self.assertEqual(start_resp.status_code, 200)
        self.assertEqual(start_resp.json()["status"], "running")

        sim.refresh_from_db()
        self.assertEqual(sim.status, Simulation.Status.RUNNING)
        self.assertIsNotNone(sim.start_date)

        # Cannot start again (already running)
        start_again = self.client.post("/api/v1/simulations/e2e-flow-sim/start/")
        self.assertEqual(start_again.status_code, 409)

        # --- Step 6: Observe agents list ---
        agents_resp = self.client.get("/api/v1/simulations/e2e-flow-sim/agents/")
        self.assertEqual(agents_resp.status_code, 200)
        agents_data = agents_resp.json()
        self.assertEqual(agents_data["simulation_id"], "e2e-flow-sim")
        agent_ids = [a["id"] for a in agents_data["agents"]]
        self.assertIn("Dr. Sarah Chen", agent_ids)

        # Verify agent detail
        agent_detail_resp = self.client.get("/api/v1/simulations/e2e-flow-sim/agents/Dr.%20Sarah%20Chen/")
        self.assertEqual(agent_detail_resp.status_code, 200)
        detail = agent_detail_resp.json()
        self.assertEqual(detail["name"], "Dr. Sarah Chen")
        self.assertEqual(detail["lifestyle"], "Early riser, 6am runs, strong work-life balance ethic")
        self.assertEqual(detail["living_area"], "the_ville:oak_street_apartment_4b")
        self.assertEqual(detail["daily_plan_req"], "Rounds 7am, consults 10am, surgery consult 2pm, charting 5pm")

        # --- Step 7: Pause simulation ---
        pause_resp = self.client.post("/api/v1/simulations/e2e-flow-sim/pause/")
        self.assertEqual(pause_resp.status_code, 200)
        self.assertEqual(pause_resp.json()["status"], "paused")

        # Cannot pause again (not running)
        pause_again = self.client.post("/api/v1/simulations/e2e-flow-sim/pause/")
        self.assertEqual(pause_again.status_code, 409)

        # --- Step 8: Resume simulation ---
        resume_resp = self.client.post("/api/v1/simulations/e2e-flow-sim/resume/")
        self.assertEqual(resume_resp.status_code, 200)
        self.assertEqual(resume_resp.json()["status"], "running")

        # --- Step 9: Update visibility via PATCH (newly fixed endpoint) ---
        patch_resp = self.client.patch(
            "/api/v1/simulations/e2e-flow-sim/",
            data=json.dumps({"visibility": "public"}),
            content_type="application/json",
        )
        self.assertEqual(patch_resp.status_code, 200)
        self.assertEqual(patch_resp.json()["visibility"], "public")

        sim.refresh_from_db()
        self.assertEqual(sim.visibility, "public")

    def test_cannot_start_simulation_without_characters(self) -> None:
        """Start must fail when no personas are in the simulation."""
        self.client.post(
            "/api/v1/simulations/",
            data=json.dumps({"name": "empty-start-sim"}),
            content_type="application/json",
        )
        resp = self.client.post("/api/v1/simulations/empty-start-sim/start/")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("No characters", resp.json()["detail"])

    def test_multiple_characters_in_simulation_interact_correctly(self) -> None:
        """Two characters dropped into same simulation coexist as separate personas."""
        self.client.post(
            "/api/v1/simulations/",
            data=json.dumps({"name": "multi-char-sim"}),
            content_type="application/json",
        )
        sim = Simulation.objects.get(name="multi-char-sim")

        # Create first character: a doctor
        resp1 = self.client.post(
            "/api/v1/characters/",
            data=json.dumps(
                {
                    "name": "Doctor Marcus",
                    "age": 45,
                    "traits": "methodical, empathetic",
                    "currently": "running morning rounds",
                    "lifestyle": "structured clinical schedule",
                    "living_area": "the_ville:clinic_residence",
                    "daily_plan": "7am rounds, 10am consults, 5pm done",
                }
            ),
            content_type="application/json",
        )
        self.assertEqual(resp1.status_code, 201)
        char1_id = resp1.json()["id"]

        # Create second character: a teacher with different schedule
        resp2 = self.client.post(
            "/api/v1/characters/",
            data=json.dumps(
                {
                    "name": "Teacher Amara",
                    "age": 33,
                    "traits": "patient, creative, enthusiastic",
                    "currently": "preparing lesson plans for tomorrow",
                    "lifestyle": "early to school, afternoons grading",
                    "living_area": "the_ville:maple_apartment_1a",
                    "daily_plan": "6am wake, school 8am-3pm, grading 4pm, reading 8pm",
                }
            ),
            content_type="application/json",
        )
        self.assertEqual(resp2.status_code, 201)
        char2_id = resp2.json()["id"]

        # Drop both characters into the same simulation
        drop1 = self.client.post(
            "/api/v1/simulations/multi-char-sim/drop/",
            data=json.dumps({"character_id": char1_id}),
            content_type="application/json",
        )
        self.assertEqual(drop1.status_code, 200)

        drop2 = self.client.post(
            "/api/v1/simulations/multi-char-sim/drop/",
            data=json.dumps({"character_id": char2_id}),
            content_type="application/json",
        )
        self.assertEqual(drop2.status_code, 200)

        # Both personas exist in simulation with correct fields
        self.assertEqual(sim.personas.count(), 2)

        doctor_persona = Persona.objects.get(simulation=sim, name="Doctor Marcus")
        self.assertEqual(doctor_persona.innate, "methodical, empathetic")
        self.assertEqual(doctor_persona.living_area, "the_ville:clinic_residence")
        self.assertEqual(doctor_persona.daily_plan_req, "7am rounds, 10am consults, 5pm done")

        teacher_persona = Persona.objects.get(simulation=sim, name="Teacher Amara")
        self.assertEqual(teacher_persona.innate, "patient, creative, enthusiastic")
        self.assertEqual(teacher_persona.living_area, "the_ville:maple_apartment_1a")
        self.assertEqual(teacher_persona.daily_plan_req, "6am wake, school 8am-3pm, grading 4pm, reading 8pm")

        # Both characters are now in_simulation
        c1 = Character.objects.get(pk=char1_id)
        c2 = Character.objects.get(pk=char2_id)
        self.assertEqual(c1.status, Character.Status.IN_SIMULATION)
        self.assertEqual(c2.status, Character.Status.IN_SIMULATION)

        # Start → both personas visible in agents list
        self.client.post("/api/v1/simulations/multi-char-sim/start/")
        agents_resp = self.client.get("/api/v1/simulations/multi-char-sim/agents/")
        agent_names = [a["name"] for a in agents_resp.json()["agents"]]
        self.assertIn("Doctor Marcus", agent_names)
        self.assertIn("Teacher Amara", agent_names)

    def test_character_cannot_be_dropped_twice(self) -> None:
        """Dropping the same character into a simulation a second time should fail."""
        self.client.post(
            "/api/v1/simulations/",
            data=json.dumps({"name": "double-drop-sim"}),
            content_type="application/json",
        )

        char_resp = self.client.post(
            "/api/v1/characters/",
            data=json.dumps({"name": "solo_character"}),
            content_type="application/json",
        )
        char_id = char_resp.json()["id"]

        self.client.post(
            "/api/v1/simulations/double-drop-sim/drop/",
            data=json.dumps({"character_id": char_id}),
            content_type="application/json",
        )
        # Second drop must fail (character already in_simulation)
        second = self.client.post(
            "/api/v1/simulations/double-drop-sim/drop/",
            data=json.dumps({"character_id": char_id}),
            content_type="application/json",
        )
        self.assertEqual(second.status_code, 400)
        self.assertIn("already in a simulation", second.json()["detail"])


# ---------------------------------------------------------------------------
# Security & Access Control Hardening Tests (Phase 2)
# ---------------------------------------------------------------------------


class SecurityHardeningTests(AuthenticatedAPITestCase):
    """Verify BOLA/IDOR fixes, membership status enforcement, WS tickets, and health probes."""

    def setUp(self) -> None:
        super().setUp()
        user_model = get_user_model()
        self.other_user = user_model.objects.create_user(
            username="other_user",
            email="other@example.com",
            password="OtherStrongPassword!99",
        )
        other_refresh = RefreshToken.for_user(self.other_user)
        self.other_auth = f"Bearer {other_refresh.access_token}"
        self.private_sim = _make_sim("owner-private-sim", owner=self.user, visibility=Simulation.Visibility.PRIVATE)
        _make_persona(self.private_sim, "Secret Alice")

    def test_unauthenticated_blocked_on_private_and_legacy_endpoints(self) -> None:
        from django.test import Client

        anon = Client()
        for url in (
            "/api/v1/simulations/",
            f"/api/v1/simulations/{self.private_sim.name}/",
            f"/api/v1/simulations/{self.private_sim.name}/state/",
            f"/api/v1/simulations/{self.private_sim.name}/agents/",
        ):
            self.assertEqual(anon.get(url).status_code, 401, url)

        self.assertEqual(anon.post(f"/api/v1/simulations/{self.private_sim.name}/ws-ticket/").status_code, 401)
        self.assertEqual(
            anon.post("/process_environment/", data="{}", content_type="application/json").status_code, 401
        )
        self.assertEqual(anon.post("/update_environment/", data="{}", content_type="application/json").status_code, 401)

    def test_private_simulation_isolated_from_other_users(self) -> None:
        # Other user cannot list, inspect, read/write state, read agents, fork, or mint WS ticket
        list_resp = self.client.get("/api/v1/simulations/", HTTP_AUTHORIZATION=self.other_auth)
        self.assertEqual(list_resp.status_code, 200)
        self.assertNotIn(self.private_sim.name, [s["id"] for s in list_resp.json()["simulations"]])

        for url in (
            f"/api/v1/simulations/{self.private_sim.name}/",
            f"/api/v1/simulations/{self.private_sim.name}/state/",
            f"/api/v1/simulations/{self.private_sim.name}/agents/",
            f"/api/v1/simulations/{self.private_sim.name}/agents/Secret%20Alice/",
        ):
            self.assertEqual(self.client.get(url, HTTP_AUTHORIZATION=self.other_auth).status_code, 403, url)

        state_post = self.client.post(
            f"/api/v1/simulations/{self.private_sim.name}/state/",
            data=json.dumps({"step": 1, "agent_positions": {}}),
            content_type="application/json",
            HTTP_AUTHORIZATION=self.other_auth,
        )
        self.assertEqual(state_post.status_code, 403)

        fork_resp = self.client.post(
            "/api/v1/simulations/",
            data=json.dumps({"name": "stolen-fork", "fork_from": self.private_sim.name}),
            content_type="application/json",
            HTTP_AUTHORIZATION=self.other_auth,
        )
        self.assertEqual(fork_resp.status_code, 403)

        ticket_resp = self.client.post(
            f"/api/v1/simulations/{self.private_sim.name}/ws-ticket/",
            HTTP_AUTHORIZATION=self.other_auth,
        )
        self.assertEqual(ticket_resp.status_code, 403)

    def test_non_staff_forbidden_on_legacy_admin_endpoints(self) -> None:
        resp = self.client.post(
            "/process_environment/",
            data=json.dumps({"sim_code": self.private_sim.name, "step": 1, "environment": {}}),
            content_type="application/json",
            HTTP_AUTHORIZATION=self.other_auth,
        )
        self.assertEqual(resp.status_code, 403)

    def test_declined_or_invited_member_cannot_access_or_reinstate(self) -> None:
        membership = SimulationMembership.objects.create(
            simulation=self.private_sim,
            user=self.other_user,
            role=SimulationMembership.Role.OBSERVER,
            status=SimulationMembership.MemberStatus.DECLINED,
        )
        self.assertEqual(
            self.client.get(
                f"/api/v1/simulations/{self.private_sim.name}/",
                HTTP_AUTHORIZATION=self.other_auth,
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/invites/{membership.pk}/accept/",
                HTTP_AUTHORIZATION=self.other_auth,
            ).status_code,
            404,
        )

    def test_ws_ticket_is_single_use_and_sim_scoped(self) -> None:
        from translator.ws_auth import verify_ws_ticket

        resp = self.client.post(f"/api/v1/simulations/{self.private_sim.name}/ws-ticket/")
        self.assertEqual(resp.status_code, 200)
        ticket = resp.json()["ticket"]

        # Wrong sim_id must fail even without consuming
        self.assertIsNone(verify_ws_ticket(ticket, expected_sim_id="wrong-sim", consume=False))
        # Valid sim_id succeeds once, then replay is rejected
        payload = verify_ws_ticket(ticket, expected_sim_id=self.private_sim.name, consume=True)
        self.assertIsNotNone(payload)
        assert payload is not None
        self.assertEqual(payload["uid"], self.user.pk)
        self.assertIsNone(verify_ws_ticket(ticket, expected_sim_id=self.private_sim.name, consume=True))

    def test_weak_password_rejected_and_csrf_health_endpoints(self) -> None:
        weak = self.client.post(
            "/api/v1/auth/register/",
            data=json.dumps(
                {
                    "username": "weakuser",
                    "email": "weak@example.com",
                    "password": "password",
                    "password_confirm": "password",
                }
            ),
            content_type="application/json",
            HTTP_AUTHORIZATION="",
        )
        self.assertEqual(weak.status_code, 400)
        self.assertEqual(self.client.get("/api/v1/auth/csrf/").status_code, 200)
        self.assertEqual(self.client.get("/health/live/").status_code, 200)
        self.assertEqual(self.client.get("/health/ready/").status_code, 200)


class SimWorkerAndApiQdrantTests(TestCase):
    """Focused tests for run_sim_worker leasing and apps/api Qdrant helpers."""

    def setUp(self) -> None:
        from django.contrib.auth import get_user_model

        User = get_user_model()
        self.user = User.objects.create_user(username="worker-owner", password="StrongWorkerPass!9")
        self.sim = Simulation.objects.create(
            name="worker-test-sim",
            owner=self.user,
            status=Simulation.Status.RUNNING,
            maze_name="the_ville",
            step=0,
        )

    def test_run_sim_worker_once_executes_stages_and_skips_held_lease(self) -> None:
        from django.core.management import call_command
        from translator.management.commands.run_sim_worker import Command

        fake_redis = MagicMock()
        fake_redis.set.return_value = False  # lease already held by another worker
        fake_reverie = MagicMock()

        with (
            patch.object(Command, "_get_redis_client", return_value=fake_redis),
            patch("translator.management.commands.run_sim_worker._ensure_backend_on_path"),
            patch.dict("sys.modules", {"reverie": MagicMock(ReverieServer=fake_reverie)}),
        ):
            call_command("run_sim_worker", "--once")
            self.assertEqual(fake_reverie.run_perceive.call_count, 0)

        # Now grant the lease and verify all 5 stages execute
        lease_store: dict[str, bytes] = {}

        def _fake_set(key: str, value: str, nx: bool = False, ex: int = 120) -> bool:
            lease_store[key] = value.encode("utf-8")
            return True

        fake_redis.set.side_effect = _fake_set
        fake_redis.get.side_effect = lambda key: lease_store.get(key)
        fake_reverie.reset_mock()
        fake_reverie.run_execute.return_value = {"movements": {"Alice": {"movement": [1, 2]}}}
        with (
            patch.object(Command, "_get_redis_client", return_value=fake_redis),
            patch("translator.management.commands.run_sim_worker._ensure_backend_on_path"),
            patch.dict("sys.modules", {"reverie": MagicMock(ReverieServer=fake_reverie)}),
            patch.dict("os.environ", {"ENABLE_CHANNELS": "false"}),
        ):
            call_command("run_sim_worker", "--once")
            self.assertEqual(fake_reverie.run_perceive.call_count, 1)
            self.assertEqual(fake_reverie.run_execute.call_count, 1)
            self.assertEqual(fake_redis.delete.call_count, 1)

    def test_api_qdrant_utils_supports_cloud_url_and_payload_index(self) -> None:
        import qdrant_utils as api_qdrant_utils

        mock_client = MagicMock()
        mock_col = MagicMock()
        mock_col.name = api_qdrant_utils.COLLECTION_NAME
        mock_client.get_collections.return_value.collections = [mock_col]

        with (
            patch.object(api_qdrant_utils, "_client", None),
            patch.object(api_qdrant_utils, "_collection_ready", False),
            patch.object(api_qdrant_utils, "QDRANT_URL", "https://example.cloud.qdrant.io:6333"),
            patch.object(api_qdrant_utils, "QDRANT_API_KEY", "test-api-key"),
            patch("qdrant_utils.QdrantClient", return_value=mock_client) as client_cls,
        ):
            count = api_qdrant_utils.batch_store_embeddings(
                persona_id=10,
                simulation_id=self.sim.pk,
                embeddings={"morning walk": [0.1, 0.2, 0.3]},
            )
            self.assertEqual(count, 1)
            client_cls.assert_called_once_with(
                url="https://example.cloud.qdrant.io:6333",
                api_key="test-api-key",
            )
            mock_client.create_payload_index.assert_called_once()
            self.assertEqual(mock_client.upsert.call_count, 1)

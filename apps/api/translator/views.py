"""
Legacy & SPA fallback views for frontend_server.

Legacy internal XHR endpoints (process_environment, update_environment,
path_tester_update) are locked behind DRF IsAdminUser authentication
with CSRF protection (no @csrf_exempt).
"""

import json
import os

from django.conf import settings
from django.http import HttpResponse, JsonResponse
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAdminUser


def _parse_json_post(request):
    """Validate JSON body and return (data, error_response)."""
    if not request.body:
        return None, JsonResponse({"detail": "Request body must be valid JSON."}, status=400)

    try:
        data = json.loads(request.body)
    except json.JSONDecodeError:
        return None, JsonResponse({"detail": "Request body must be valid JSON."}, status=400)

    if not isinstance(data, dict):
        return None, JsonResponse({"detail": "JSON body must be an object."}, status=400)

    return data, None


def spa_index(request):
    """Serve the React SPA index.html for all non-API, non-admin routes."""
    if request.path.startswith("/api/"):
        return JsonResponse({"detail": "Not found."}, status=404)

    index_path = os.path.join(settings.REACT_DIST_DIR, "index.html")
    try:
        with open(index_path, "rb") as f:
            return HttpResponse(f.read(), content_type="text/html")
    except FileNotFoundError:
        return JsonResponse(
            {"detail": "SPA not built. In production, access the app via the Vercel frontend."},
            status=404,
        )


@api_view(["POST"])
@permission_classes([IsAdminUser])
def process_environment(request):
    """Admin-only legacy endpoint to upsert EnvironmentState."""
    data, error_response = _parse_json_post(request)
    if error_response is not None:
        return error_response
    assert data is not None

    step = data.get("step")
    sim_code = data.get("sim_code")
    environment = data.get("environment")

    if step is None or sim_code is None or environment is None:
        return JsonResponse(
            {"detail": "step, sim_code, and environment are required."},
            status=400,
        )
    if not isinstance(step, int) or isinstance(step, bool):
        return JsonResponse({"detail": "step must be an integer."}, status=400)
    if not isinstance(sim_code, str) or not sim_code.strip():
        return JsonResponse({"detail": "sim_code must be a non-empty string."}, status=400)
    if not isinstance(environment, dict):
        return JsonResponse({"detail": "environment must be an object."}, status=400)

    from translator.models import EnvironmentState, Simulation

    try:
        sim = Simulation.objects.get(name=sim_code.strip())
        EnvironmentState.objects.update_or_create(
            simulation=sim,
            step=step,
            defaults={"agent_positions": environment},
        )
    except Simulation.DoesNotExist:
        pass

    return HttpResponse("received")


@api_view(["POST"])
@permission_classes([IsAdminUser])
def update_environment(request):
    """Admin-only legacy endpoint to read MovementRecord."""
    data, error_response = _parse_json_post(request)
    if error_response is not None:
        return error_response
    assert data is not None

    step = data.get("step")
    sim_code = data.get("sim_code")

    if step is None or sim_code is None:
        return JsonResponse({"detail": "step and sim_code are required."}, status=400)
    if not isinstance(step, int) or isinstance(step, bool):
        return JsonResponse({"detail": "step must be an integer."}, status=400)
    if not isinstance(sim_code, str) or not sim_code.strip():
        return JsonResponse({"detail": "sim_code must be a non-empty string."}, status=400)

    response_data: dict = {"<step>": -1}

    from translator.models import MovementRecord, Simulation

    try:
        sim = Simulation.objects.get(name=sim_code.strip())
        record = MovementRecord.objects.filter(simulation=sim, step=step).first()
        if record is not None:
            response_data = dict(record.persona_movements)
            response_data["<step>"] = step
    except Simulation.DoesNotExist:
        pass

    return JsonResponse(response_data)


@api_view(["POST"])
@permission_classes([IsAdminUser])
def path_tester_update(request):
    """Admin-only legacy endpoint to store path_tester_env."""
    data, error_response = _parse_json_post(request)
    if error_response is not None:
        return error_response
    assert data is not None

    if "camera" not in data:
        return JsonResponse({"detail": "camera is required."}, status=400)

    camera = data["camera"]

    from translator.models import RuntimeState

    RuntimeState.objects.update_or_create(
        key="path_tester_env",
        defaults={"value": camera},
    )

    return HttpResponse("received")

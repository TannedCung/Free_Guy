"""
WebSocket consumers for real-time simulation observation.
"""

import logging
import re
from urllib.parse import parse_qs

from asgiref.sync import sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer

logger = logging.getLogger(__name__)

_VALID_SIM_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,128}$")


class SimulationConsumer(AsyncJsonWebsocketConsumer):
    """
    Authenticated WebSocket consumer for live simulation observation.

    Connect: ws/simulations/{sim_id}/?ticket=<short-lived-hmac-ticket>
    (also accepts valid httpOnly 'access_token' cookie when same-site).
    """

    async def connect(self) -> None:
        self.sim_id: str = self.scope["url_route"]["kwargs"]["sim_id"]
        if not _VALID_SIM_ID_RE.match(self.sim_id):
            await self.close(code=4400)
            return

        self.group_name: str = f"simulation_{self.sim_id}"

        authorized = await self._authorize_connection()
        if not authorized:
            await self.close(code=4403)
            return

        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()

    async def _authorize_connection(self) -> bool:
        from django.contrib.auth import get_user_model
        from rest_framework_simplejwt.exceptions import TokenError
        from rest_framework_simplejwt.tokens import AccessToken
        from translator.authentication import AUTH_COOKIE_ACCESS
        from translator.models import Simulation, SimulationMembership
        from translator.ws_auth import verify_ws_ticket

        User = get_user_model()
        user_id: int | None = None

        query_string = self.scope.get("query_string", b"").decode("utf-8", errors="ignore")
        params = parse_qs(query_string)
        tickets = params.get("ticket", [])
        if tickets:
            payload = verify_ws_ticket(tickets[0], expected_sim_id=self.sim_id, consume=True)
            if payload is not None:
                user_id = int(payload["uid"])

        if user_id is None:
            cookies = self.scope.get("cookies") or {}
            raw_token = cookies.get(AUTH_COOKIE_ACCESS)
            if raw_token:
                try:
                    token = AccessToken(raw_token)
                    user_id = int(token["user_id"])
                except (TokenError, KeyError, ValueError, TypeError):
                    user_id = None

        if user_id is None:
            return False

        @sync_to_async
        def _check_access() -> bool:
            try:
                user = User.objects.get(pk=user_id, is_active=True)
                sim = Simulation.objects.get(name=self.sim_id)
            except (User.DoesNotExist, Simulation.DoesNotExist):
                return False

            if sim.visibility == Simulation.Visibility.PUBLIC:
                return True
            if sim.owner_id == user.pk:
                return True
            return SimulationMembership.objects.filter(
                simulation=sim,
                user=user,
                status=SimulationMembership.MemberStatus.ACTIVE,
            ).exists()

        return await _check_access()

    async def disconnect(self, close_code: int) -> None:
        if hasattr(self, "group_name") and self.channel_layer is not None:
            await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def receive_json(self, content: dict, **kwargs: object) -> None:
        pass

    async def step_update(self, event: dict) -> None:
        await self.send_json(event)

    @classmethod
    async def broadcast_step(cls, sim_id: str, payload: dict) -> None:
        from channels.layers import get_channel_layer

        channel_layer = get_channel_layer()
        if channel_layer is None:
            return
        group_name = f"simulation_{sim_id}"
        await channel_layer.group_send(group_name, {"type": "step_update", **payload})

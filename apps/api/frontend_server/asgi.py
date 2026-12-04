"""
ASGI config for frontend_server project.

Exposes the ASGI callable as module-level variable named ``application``.
Routes HTTP to Django and (when ENABLE_CHANNELS != 'false') WebSocket to
SimulationConsumer wrapped with AllowedHostsOriginValidator + CookieMiddleware.
"""

import os

from django.core.asgi import get_asgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "frontend_server.settings")

_enable_channels = os.environ.get("ENABLE_CHANNELS", "true").lower() != "false"

if _enable_channels:
    from channels.routing import ProtocolTypeRouter, URLRouter
    from channels.security.websocket import AllowedHostsOriginValidator
    from channels.sessions import CookieMiddleware
    from django.urls import path
    from translator.consumers import SimulationConsumer  # noqa: E402

    websocket_urlpatterns = [
        path("ws/simulations/<str:sim_id>/", SimulationConsumer.as_asgi()),
    ]

    application = ProtocolTypeRouter(
        {
            "http": get_asgi_application(),
            "websocket": AllowedHostsOriginValidator(CookieMiddleware(URLRouter(websocket_urlpatterns))),
        }
    )
else:
    application = get_asgi_application()

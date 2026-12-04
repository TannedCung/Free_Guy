"""
Settings selector for frontend_server.

Selects the active settings module based on the DJANGO_ENV environment variable:
  - DJANGO_ENV=development  →  settings.development  (default locally)
  - DJANGO_ENV=production   →  settings.production

Fail-closed guard: when running on Fly.io (FLY_APP_NAME is set), DJANGO_ENV
must be explicitly set to 'production'.
"""

import os

_env = os.environ.get("DJANGO_ENV", "")
if not _env:
    if os.environ.get("FLY_APP_NAME"):
        raise RuntimeError("DJANGO_ENV=production must be set in Fly.io runtime environments.")
    _env = "development"

if _env == "production":
    from .production import *  # noqa: F401, F403
else:
    from .development import *  # noqa: F401, F403

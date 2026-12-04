"""
Django production settings for frontend_server project (Fly.io + Managed Postgres/Redis).

Usage: DJANGO_ENV=production
"""

import os

import dj_database_url

from .base import *  # noqa: F401, F403

DEBUG = False

_allowed_hosts_env = os.environ.get("DJANGO_ALLOWED_HOSTS", "")
ALLOWED_HOSTS = [h.strip() for h in _allowed_hosts_env.split(",") if h.strip()]
if not ALLOWED_HOSTS:
    raise ValueError(
        "DJANGO_ALLOWED_HOSTS environment variable is required in production. "
        "Set it to a comma-separated list of allowed hostnames."
    )

_database_url = os.environ.get("DATABASE_URL")
if not _database_url:
    raise ValueError(
        "DATABASE_URL environment variable is required in production. "
        "Example: postgres://user:password@localhost:5432/free_guy_db"
    )
DATABASES = {"default": dj_database_url.parse(_database_url)}
DATABASES["default"]["CONN_MAX_AGE"] = int(os.environ.get("DB_CONN_MAX_AGE", "60"))
DATABASES["default"]["CONN_HEALTH_CHECKS"] = True

# Explicit CORS & CSRF allowlists for Vercel SPA -> Fly.io API
_cors_origins_env = os.environ.get("CORS_ALLOWED_ORIGINS", "")
CORS_ALLOWED_ORIGINS = [o.strip() for o in _cors_origins_env.split(",") if o.strip()]
CORS_ALLOW_CREDENTIALS = True

_csrf_env = os.environ.get("CSRF_TRUSTED_ORIGINS", "")
CSRF_TRUSTED_ORIGINS = list(
    dict.fromkeys(
        [o.strip() for o in _csrf_env.split(",") if o.strip()] + CSRF_TRUSTED_ORIGINS  # noqa: F405
    )
)

# Trust TLS termination at Fly Proxy and enforce HTTPS + HSTS
USE_X_FORWARDED_HOST = True
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_SSL_REDIRECT = os.environ.get("SECURE_SSL_REDIRECT", "true").lower() != "false"
SECURE_HSTS_SECONDS = 31536000
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True

SESSION_COOKIE_SECURE = True
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = COOKIE_SAMESITE  # noqa: F405
CSRF_COOKIE_SECURE = True
CSRF_COOKIE_SAMESITE = COOKIE_SAMESITE  # noqa: F405
if COOKIE_DOMAIN:  # noqa: F405
    SESSION_COOKIE_DOMAIN = COOKIE_DOMAIN  # noqa: F405
    CSRF_COOKIE_DOMAIN = COOKIE_DOMAIN  # noqa: F405

# WhiteNoise for Django Admin static assets only (game media served via R2 CDN)
INSTALLED_APPS = ["whitenoise.runserver_nostatic"] + INSTALLED_APPS  # noqa: F405
MIDDLEWARE = [  # noqa: F405
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
] + [m for m in MIDDLEWARE if m != "django.middleware.security.SecurityMiddleware"]  # noqa: F405

STORAGES = {
    "default": {
        "BACKEND": "django.core.files.storage.FileSystemStorage",
    },
    "staticfiles": {
        "BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage",
    },
}

# Email (SMTP in production if configured; otherwise safe console fallback)
if os.environ.get("EMAIL_HOST"):
    EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
    EMAIL_HOST = os.environ["EMAIL_HOST"]
    EMAIL_PORT = int(os.environ.get("EMAIL_PORT", "587"))
    EMAIL_HOST_USER = os.environ.get("EMAIL_HOST_USER", "")
    EMAIL_HOST_PASSWORD = os.environ.get("EMAIL_HOST_PASSWORD", "")
    EMAIL_USE_TLS = os.environ.get("EMAIL_USE_TLS", "true").lower() != "false"
    DEFAULT_FROM_EMAIL = os.environ.get("DEFAULT_FROM_EMAIL", "noreply@freeguy.app")

# Structured JSON logging to stdout at INFO level for Fly.io log aggregation
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "json": {
            "()": "pythonjsonlogger.json.JsonFormatter",
            "format": "%(asctime)s %(levelname)s %(name)s %(module)s %(lineno)d %(message)s",
        },
    },
    "handlers": {
        "console": {"level": "INFO", "class": "logging.StreamHandler", "formatter": "json"},
    },
    "loggers": {
        "django": {"handlers": ["console"], "level": "INFO", "propagate": True},
        "django.request": {"handlers": ["console"], "level": "WARNING", "propagate": True},
        "translator": {"handlers": ["console"], "level": "INFO", "propagate": True},
        "": {"handlers": ["console"], "level": "INFO", "propagate": True},
    },
}

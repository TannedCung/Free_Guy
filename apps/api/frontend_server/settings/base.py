"""
Django base settings for frontend_server project.

Shared settings for all environments. Environment-specific overrides live in:
  - development.py  (DJANGO_ENV=development, the default)
  - production.py   (DJANGO_ENV=production)

Selected by __init__.py based on DJANGO_ENV environment variable.

For more information on this file, see
https://docs.djangoproject.com/en/4.2/topics/settings/

For the full list of settings and their values, see
https://docs.djangoproject.com/en/4.2/ref/settings/
"""

import os

from dotenv import load_dotenv

load_dotenv()

# Build paths inside the project like this: os.path.join(BASE_DIR, ...)
BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


# SECURITY WARNING: keep the secret key used in production secret!
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY")
if not SECRET_KEY:
    raise ValueError("DJANGO_SECRET_KEY environment variable is required. Copy .env.example to .env and set a value.")


# Application definition

_enable_channels = os.environ.get("ENABLE_CHANNELS", "true").lower() != "false"

INSTALLED_APPS = [
    *(["daphne"] if _enable_channels else []),
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.sites",
    "rest_framework",
    "rest_framework_simplejwt",
    "rest_framework_simplejwt.token_blacklist",
    *(["channels"] if _enable_channels else []),
    "corsheaders",
    "storages",
    "allauth",
    "allauth.account",
    "allauth.socialaccount",
    "allauth.socialaccount.providers.google",
    "allauth.socialaccount.providers.github",
    "translator",
]

SITE_ID = 1

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",  # must be before CommonMiddleware
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "allauth.account.middleware.AccountMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "frontend_server.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [os.path.join(BASE_DIR, "templates")],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "frontend_server.wsgi.application"
ASGI_APPLICATION = "frontend_server.asgi.application"

# Django Channels — Redis channel layer
# Set ENABLE_CHANNELS=false to disable (e.g. on Vercel where Channels is not used).
# REDIS_URL supports standard redis:// and TLS rediss:// URLs (Upstash format).
if os.environ.get("ENABLE_CHANNELS", "true").lower() != "false":
    _redis_url = os.environ.get("REDIS_URL", "redis://redis:6379")
    CHANNEL_LAYERS = {
        "default": {
            "BACKEND": "channels_redis.core.RedisChannelLayer",
            "CONFIG": {
                "hosts": [_redis_url],
            },
        },
    }


# Password validation
# https://docs.djangoproject.com/en/4.2/ref/settings/#auth-password-validators

AUTH_PASSWORD_VALIDATORS = [
    {
        "NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.CommonPasswordValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.NumericPasswordValidator",
    },
]


# Internationalization
# https://docs.djangoproject.com/en/4.2/topics/i18n/

LANGUAGE_CODE = "en-us"

TIME_ZONE = "UTC"

USE_I18N = True

# USE_L10N removed: defaults to True since Django 4.0 and the explicit setting
# was deprecated in 4.0 (removed in Django 5.0).

USE_TZ = True

# Default primary key field type
# https://docs.djangoproject.com/en/4.2/ref/settings/#default-auto-field
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"


# Static files (CSS, JavaScript, Images)
# https://docs.djangoproject.com/en/4.2/howto/static-files/

STATIC_URL = "/static/"
STATIC_ROOT = os.path.join(os.path.dirname(BASE_DIR), "static_root")
STATICFILES_DIRS = (os.path.join(BASE_DIR, "static_dirs"),)

MEDIA_URL = "/media/"
MEDIA_ROOT = os.path.join(os.path.dirname(BASE_DIR), "media_root")

# React SPA — path to the built frontend (apps/web/dist/)
REACT_DIST_DIR = os.path.join(os.path.dirname(os.path.dirname(BASE_DIR)), "apps", "web", "dist")

# Frontend SPA URL (used for OAuth post-login redirects and password reset emails)
FRONTEND_URL = os.environ.get("FRONTEND_URL", "http://localhost:3000").rstrip("/")

# Cookie policy (override in production via env)
COOKIE_SAMESITE = os.environ.get("COOKIE_SAMESITE", "Lax")
COOKIE_DOMAIN = os.environ.get("COOKIE_DOMAIN", "") or None


# CORS_ALLOWED_ORIGINS = [
#     'http://127.0.0.1:8080'
# ]
# CORS_ALLOW_ALL_ORIGINS = True
# CORS_ALLOW_CREDENTIALS = False


# Security headers (applied in all environments)
SECURE_BROWSER_XSS_FILTER = True
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"


# Django REST Framework — fail-closed IsAuthenticated default + throttling
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        # Reads JWT from httpOnly 'access_token' cookie; falls back to
        # the Authorization: Bearer header for non-browser clients.
        "translator.authentication.JWTCookieAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
        "rest_framework.throttling.ScopedRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": "60/min",
        "user": "300/min",
        "auth": "10/min",
        "sim_step": "30/min",
    },
}

# Where allauth redirects after a successful OAuth login.
# Our callback view exchanges the allauth session for httpOnly JWT cookies
# and then redirects to the React SPA.
LOGIN_REDIRECT_URL = "/api/v1/auth/social/callback/"


# SimpleJWT configuration
from datetime import timedelta  # noqa: E402

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=15),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=30),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
}


# django-allauth configuration
AUTHENTICATION_BACKENDS = [
    "django.contrib.auth.backends.ModelBackend",
    "allauth.account.auth_backends.AuthenticationBackend",
]

ACCOUNT_LOGIN_METHODS = {"username", "email"}
ACCOUNT_SIGNUP_FIELDS = ["username*", "password1*", "password2*"]
SOCIALACCOUNT_QUERY_EMAIL = True

# Use https:// when building OAuth redirect_uris so allauth generates the
# correct callback URL when the app is served through ngrok or any TLS proxy.
_site_domain = os.environ.get("DJANGO_SITE_DOMAIN", "")
ACCOUNT_DEFAULT_HTTP_PROTOCOL = "https" if _site_domain else "http"

# Trust the configured site domain for CSRF (dev localhost origins live in development.py).
_csrf_trusted = []
if _site_domain:
    _csrf_trusted.append(f"https://{_site_domain}")
CSRF_TRUSTED_ORIGINS = _csrf_trusted

# Social OAuth providers are configured in the database via SocialApp model
# Run `python manage.py setup_social_auth` to configure from environment variables
# Note: SOCIALACCOUNT_PROVIDERS can be used here for provider-specific settings
SOCIALACCOUNT_PROVIDERS = {
    "google": {
        "SCOPE": ["profile", "email"],
        "AUTH_PARAMS": {"access_type": "online"},
    },
    "github": {
        "SCOPE": ["user:email"],
    },
}

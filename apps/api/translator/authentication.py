"""
Custom DRF authentication: reads JWT from httpOnly cookie 'access_token'.
Falls back to the Authorization header so non-browser clients (curl, scripts)
still work unchanged.

Enforces Django CSRF protection on unsafe HTTP methods whenever authentication
comes from the httpOnly cookie (just like SessionAuthentication).
"""

from rest_framework import exceptions
from rest_framework.authentication import CSRFCheck
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import TokenError

AUTH_COOKIE_ACCESS = "access_token"


def _enforce_csrf(request) -> None:
    """Enforce CSRF validation for cookie-authenticated unsafe requests."""

    def dummy_get_response(req):  # pragma: no cover
        return None

    check = CSRFCheck(dummy_get_response)
    check.process_request(request)
    reason = check.process_view(request, None, (), {})
    if reason:
        raise exceptions.PermissionDenied(f"CSRF Failed: {reason}")


class JWTCookieAuthentication(JWTAuthentication):
    """Authenticate via httpOnly 'access_token' cookie or Authorization header."""

    def authenticate(self, request):
        raw_token = request.COOKIES.get(AUTH_COOKIE_ACCESS)
        if raw_token is None:
            # No cookie — fall back to "Authorization: Bearer …" header (CSRF-exempt)
            return super().authenticate(request)
        try:
            validated_token = self.get_validated_token(raw_token)
        except TokenError:
            return None
        user = self.get_user(validated_token)
        _enforce_csrf(request)
        return user, validated_token

"""
Authentication API views.

Tokens are stored exclusively in httpOnly cookies so that JavaScript never has
direct access to them (XSS-safe).
"""

import logging

from django.conf import settings as django_settings
from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.tokens import RefreshToken

User = get_user_model()
logger = logging.getLogger(__name__)

AUTH_COOKIE_ACCESS = "access_token"
AUTH_COOKIE_REFRESH = "refresh_token"


class AuthScopedThrottle(ScopedRateThrottle):
    scope = "auth"


def _cookie_kwargs(max_age: int) -> dict:
    kwargs: dict = {
        "max_age": max_age,
        "httponly": True,
        "samesite": getattr(django_settings, "COOKIE_SAMESITE", "Lax"),
        "secure": not django_settings.DEBUG,
        "path": "/",
    }
    domain = getattr(django_settings, "COOKIE_DOMAIN", None)
    if domain:
        kwargs["domain"] = domain
    return kwargs


def _set_auth_cookies(response, *, access_token: str, refresh_token: str | None = None) -> None:
    jwt_settings = django_settings.SIMPLE_JWT
    access_lifetime = jwt_settings.get("ACCESS_TOKEN_LIFETIME")
    response.set_cookie(
        AUTH_COOKIE_ACCESS,
        access_token,
        **_cookie_kwargs(int(access_lifetime.total_seconds())),
    )
    if refresh_token is not None:
        refresh_lifetime = jwt_settings.get("REFRESH_TOKEN_LIFETIME")
        response.set_cookie(
            AUTH_COOKIE_REFRESH,
            refresh_token,
            **_cookie_kwargs(int(refresh_lifetime.total_seconds())),
        )


def _clear_auth_cookies(response) -> None:
    domain = getattr(django_settings, "COOKIE_DOMAIN", None)
    response.delete_cookie(AUTH_COOKIE_ACCESS, path="/", domain=domain)
    response.delete_cookie(AUTH_COOKIE_REFRESH, path="/", domain=domain)


def _user_data(user: object) -> dict:
    return {
        "id": user.pk,  # type: ignore[attr-defined]
        "username": user.username,  # type: ignore[attr-defined]
        "email": user.email,  # type: ignore[attr-defined]
    }


def _tokens_for_user(user: object) -> tuple[str, str]:
    """Return (access_token_str, refresh_token_str)."""
    refresh = RefreshToken.for_user(user)  # type: ignore[arg-type]
    return str(refresh.access_token), str(refresh)


@api_view(["GET"])
@permission_classes([AllowAny])
@ensure_csrf_cookie
def csrf_cookie(request: Request) -> Response:
    """Issue a CSRF cookie for SPA clients using cookie-based JWT auth."""
    return Response({"detail": "CSRF cookie set."})


@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([AuthScopedThrottle])
def register(request: Request) -> Response:
    username = str(request.data.get("username", "")).strip()
    email = str(request.data.get("email", "")).strip()
    password = str(request.data.get("password", ""))
    password_confirm = str(request.data.get("password_confirm", ""))

    errors: dict = {}

    if not username:
        errors["username"] = ["This field is required."]
    elif User.objects.filter(username=username).exists():
        errors["username"] = ["A user with that username already exists."]

    if not email:
        errors["email"] = ["This field is required."]
    elif User.objects.filter(email=email).exists():
        errors["email"] = ["A user with that email already exists."]

    if not password:
        errors["password"] = ["This field is required."]
    elif password != password_confirm:
        errors["password_confirm"] = ["Passwords do not match."]
    else:
        try:
            validate_password(password, user=User(username=username, email=email))
        except DjangoValidationError as exc:
            errors["password"] = list(exc.messages)

    if errors:
        return Response(errors, status=status.HTTP_400_BAD_REQUEST)

    user = User.objects.create_user(username=username, email=email, password=password)
    access, refresh = _tokens_for_user(user)
    response = Response({"user": _user_data(user)}, status=status.HTTP_201_CREATED)
    _set_auth_cookies(response, access_token=access, refresh_token=refresh)
    return response


@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([AuthScopedThrottle])
def login_view(request: Request) -> Response:
    username = str(request.data.get("username", ""))
    password = str(request.data.get("password", ""))
    user = authenticate(request=request, username=username, password=password)
    if user is None:
        return Response({"detail": "Invalid credentials."}, status=status.HTTP_401_UNAUTHORIZED)
    access, refresh = _tokens_for_user(user)
    response = Response({"user": _user_data(user)})
    _set_auth_cookies(response, access_token=access, refresh_token=refresh)
    return response


@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([AuthScopedThrottle])
def token_refresh(request: Request) -> Response:
    """Rotate tokens using the refresh cookie. No request body needed."""
    refresh_token = request.COOKIES.get(AUTH_COOKIE_REFRESH, "")
    if not refresh_token:
        response = Response({"detail": "No refresh token."}, status=status.HTTP_401_UNAUTHORIZED)
        _clear_auth_cookies(response)
        return response

    serializer = TokenRefreshSerializer(data={"refresh": refresh_token})
    if not serializer.is_valid():
        response = Response({"detail": "Invalid or expired refresh token."}, status=status.HTTP_401_UNAUTHORIZED)
        _clear_auth_cookies(response)
        return response

    response = Response({"detail": "Token refreshed."})
    _set_auth_cookies(
        response,
        access_token=serializer.validated_data["access"],
        refresh_token=serializer.validated_data.get("refresh", refresh_token),
    )
    return response


@api_view(["POST"])
@permission_classes([AllowAny])
def logout_view(request: Request) -> Response:
    """Blacklist the refresh token and clear auth cookies."""
    refresh_token = request.COOKIES.get(AUTH_COOKIE_REFRESH, "")
    if refresh_token:
        try:
            RefreshToken(refresh_token).blacklist()
        except TokenError:
            pass
    response = Response(status=status.HTTP_200_OK)
    _clear_auth_cookies(response)
    return response


@api_view(["GET", "PATCH"])
@permission_classes([IsAuthenticated])
def me(request: Request) -> Response:
    user = request.user
    if request.method == "GET":
        return Response(
            {
                "id": user.pk,
                "username": user.username,
                "email": user.email,
                "date_joined": user.date_joined.isoformat(),
            }
        )
    errors: dict = {}
    new_username = request.data.get("username", None)
    new_email = request.data.get("email", None)

    if new_username is not None:
        new_username = str(new_username).strip()
        if not new_username:
            errors["username"] = ["Username cannot be blank."]
        elif User.objects.filter(username=new_username).exclude(pk=user.pk).exists():
            errors["username"] = ["A user with that username already exists."]
        else:
            user.username = new_username  # type: ignore[attr-defined]

    if new_email is not None:
        new_email = str(new_email).strip()
        if not new_email:
            errors["email"] = ["Email cannot be blank."]
        elif User.objects.filter(email=new_email).exclude(pk=user.pk).exists():
            errors["email"] = ["A user with that email already exists."]
        else:
            user.email = new_email  # type: ignore[attr-defined]

    if errors:
        return Response(errors, status=status.HTTP_400_BAD_REQUEST)

    user.save()  # type: ignore[union-attr]
    return Response(
        {
            "id": user.pk,
            "username": user.username,
            "email": user.email,
            "date_joined": user.date_joined.isoformat(),
        }
    )


@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([AuthScopedThrottle])
def password_reset(request: Request) -> Response:
    email = str(request.data.get("email", "")).strip()
    if email:
        user = User.objects.filter(email=email).first()
        if user is not None:
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            token = default_token_generator.make_token(user)
            frontend_url = getattr(django_settings, "FRONTEND_URL", "http://localhost:3000").rstrip("/")
            reset_url = f"{frontend_url}/reset-password?uid={uid}&token={token}"
            try:
                send_mail(
                    subject="Free Guy Password Reset",
                    message=f"Reset your Free Guy password here: {reset_url}",
                    from_email=getattr(django_settings, "DEFAULT_FROM_EMAIL", "noreply@freeguy.app"),
                    recipient_list=[user.email],
                    fail_silently=True,
                )
            except Exception:
                logger.warning("Failed to dispatch password reset email for user_id=%s", user.pk)
    return Response({"detail": "If that email is registered, a reset link has been sent."})


@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([AuthScopedThrottle])
def password_reset_confirm(request: Request) -> Response:
    token = str(request.data.get("token", ""))
    uid = str(request.data.get("uid", ""))
    password = str(request.data.get("password", ""))
    password_confirm = str(request.data.get("password_confirm", ""))

    errors: dict = {}
    if password != password_confirm:
        errors["password_confirm"] = ["Passwords do not match."]

    try:
        user_id = force_str(urlsafe_base64_decode(uid))
        user = User.objects.get(pk=user_id)
    except (User.DoesNotExist, ValueError, TypeError):
        return Response({"detail": "Invalid token."}, status=status.HTTP_400_BAD_REQUEST)

    if not default_token_generator.check_token(user, token):
        return Response({"detail": "Token is invalid or expired."}, status=status.HTTP_400_BAD_REQUEST)

    if not errors:
        try:
            validate_password(password, user=user)
        except DjangoValidationError as exc:
            errors["password"] = list(exc.messages)

    if errors:
        return Response(errors, status=status.HTTP_400_BAD_REQUEST)

    user.set_password(password)
    user.save()
    return Response({"detail": "Password has been reset successfully."})

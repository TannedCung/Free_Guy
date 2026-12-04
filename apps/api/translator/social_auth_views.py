"""
Social authentication views.

Provides OAuth initiation endpoints for Google and GitHub, plus the
post-OAuth callback that converts the allauth session into httpOnly JWT cookies.
"""

from django.conf import settings as django_settings
from django.contrib.auth import logout as auth_logout
from django.shortcuts import redirect
from django.urls import reverse
from rest_framework_simplejwt.tokens import RefreshToken

from .auth_views import _set_auth_cookies


def social_login_google(request):
    """Redirect to django-allauth Google login URL."""
    return redirect(reverse("google_login"))


def social_login_github(request):
    """Redirect to django-allauth GitHub login URL."""
    return redirect(reverse("github_login"))


def oauth_complete(request):
    """Exchange allauth session for httpOnly JWT cookies and redirect to SPA."""
    frontend_url = getattr(django_settings, "FRONTEND_URL", "http://localhost:3000").rstrip("/")
    if not request.user.is_authenticated:
        return redirect(f"{frontend_url}/login?error=oauth_failed")

    user = request.user
    refresh = RefreshToken.for_user(user)
    access_token = str(refresh.access_token)
    refresh_token = str(refresh)

    auth_logout(request)

    response = redirect(f"{frontend_url}/dashboard")
    _set_auth_cookies(response, access_token=access_token, refresh_token=refresh_token)
    return response

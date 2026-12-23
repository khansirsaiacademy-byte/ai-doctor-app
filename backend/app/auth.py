"""Simple admin auth: HMAC-signed token, stdlib only (no extra JWT dependency)."""
import base64
import hashlib
import hmac
import json
import os
import secrets
import time

from fastapi import Depends, Header, HTTPException

# If SECRET_KEY/JWT_SECRET is not set, an ephemeral per-process secret is used.
# Tokens then stop working after a restart — set SECRET_KEY in Coolify for stable logins.
_SECRET = (
    os.getenv("SECRET_KEY") or os.getenv("JWT_SECRET") or secrets.token_hex(32)
).encode()


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64(data: str) -> bytes:
    return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))


def create_token(email: str, ttl_seconds: int = 12 * 3600) -> str:
    payload = {"sub": email, "role": "admin", "exp": int(time.time()) + ttl_seconds}
    body = _b64(json.dumps(payload).encode())
    sig = _b64(hmac.new(_SECRET, body.encode(), hashlib.sha256).digest())
    return f"{body}.{sig}"


def verify_token(token: str) -> dict:
    try:
        body, sig = token.split(".", 1)
    except ValueError:
        raise HTTPException(status_code=401, detail="Invalid token")
    expected = _b64(hmac.new(_SECRET, body.encode(), hashlib.sha256).digest())
    if not hmac.compare_digest(sig, expected):
        raise HTTPException(status_code=401, detail="Invalid token")
    try:
        payload = json.loads(_unb64(body))
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid token")
    if payload.get("exp", 0) < time.time():
        raise HTTPException(status_code=401, detail="Token expired, please login again")
    return payload


def check_admin_credentials(email: str, password: str) -> bool:
    admin_email = os.getenv("ADMIN_EMAIL", "")
    admin_password = os.getenv("ADMIN_PASSWORD", "")
    if not admin_email or not admin_password:
        raise HTTPException(
            status_code=503,
            detail="Admin login is not configured. Set ADMIN_EMAIL and ADMIN_PASSWORD environment variables.",
        )
    return hmac.compare_digest(email.strip().lower(), admin_email.strip().lower()) and hmac.compare_digest(
        password, admin_password
    )


def require_admin(authorization: str = Header(default="")) -> dict:
    if not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Login required")
    return verify_token(authorization[7:].strip())

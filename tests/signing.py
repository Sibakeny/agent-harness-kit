"""Sign a request the way the Kiro Crew gateway does, for tests."""
import base64
import hashlib
import hmac
import json
import secrets
import time

SECRET = "test-secret-not-a-real-one"


def gateway_headers(method, target, body=b"", *, kind="owner-session", secret=SECRET, now=None, nonce=None, request_id=None, owner_id="owner-1", claim_changes=None):
    """The headers the gateway adds when it forwards this request for that kind of caller. `claim_changes` are put into
    the claim before it is signed: a claim the gateway never makes, with a good signature."""
    now = int(time.time() if now is None else now)
    nonce = nonce or secrets.token_hex(16)
    digest = hashlib.sha256(body).hexdigest()
    headers = {
        "X-KiroCrew-Proxy-Nonce": nonce,
        "X-KiroCrew-Proxy-V2": f"{now}:{_mac(secret, f'v2:{now}:{nonce}:{method}:{target}:{digest}')}",
    }
    if kind is not None:
        claim = {
            "issuedAt": now,
            "kind": kind,
            "ownerId": owner_id if kind == "owner-session" else "",
            "requestId": request_id or secrets.token_hex(16),
            "version": 1,
            **(claim_changes or {}),
        }
        encoded = encode_claim(claim)
        lines = ["kirocrew-proxy-principal-v1", str(now), method, target, digest, encoded]
        headers["X-KiroCrew-Principal"] = f"{encoded}.{_mac(secret, chr(10).join(lines))}"
    return headers


def encode_claim(claim):
    text = json.dumps(claim, sort_keys=True, separators=(",", ":"))
    return base64.urlsafe_b64encode(text.encode()).decode().rstrip("=")


def _mac(secret, message):
    return hmac.new(secret.encode(), message.encode(), hashlib.sha256).hexdigest()

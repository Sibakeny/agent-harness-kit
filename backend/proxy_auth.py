"""Tell a request the Kiro Crew gateway forwarded from any other request.

The gateway signs what it forwards to this backend with a secret only the two
share (`KIROCREW_PROXY_SECRET`). Two headers carry that:

    X-KiroCrew-Proxy-Nonce: <32 lowercase hex characters, new for each request>
    X-KiroCrew-Proxy-V2:    <timestamp>:<HMAC-SHA256, hex>

signed over `v2:<timestamp>:<nonce>:<method>:<target>:<sha256(body), hex>`.

With `backend.signedPrincipal` on in the manifest, a third header says who the
gateway let in:

    X-KiroCrew-Principal: <claim, base64url JSON>.<HMAC-SHA256, hex>

signed over six lines: `kirocrew-proxy-principal-v1`, the claim's `issuedAt`,
the method, the target, the body hash and the encoded claim.

A signature is good for 60 seconds and for one use.
"""
from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import json
import re
import threading
import time
from collections.abc import Callable, Mapping
from typing import NamedTuple

NONCE_HEADER = "X-KiroCrew-Proxy-Nonce"
SIGNATURE_HEADER = "X-KiroCrew-Proxy-V2"
PRINCIPAL_HEADER = "X-KiroCrew-Principal"

OWNER_SESSION = "owner-session"
APP_TOKEN = "app-token"
AGENT_TOOL = "agent-tool"
NOBODY = "none"

WINDOW_SECONDS = 60
MAX_HEADER_LENGTH = 4096

_KINDS = (OWNER_SESSION, APP_TOKEN, AGENT_TOOL, NOBODY)
_CLAIM_KEYS = {"issuedAt", "kind", "ownerId", "requestId", "version"}
_HEX_ID = re.compile(r"[0-9a-f]{32}\Z")
_TIMESTAMP = re.compile(r"[0-9]{1,12}\Z")
_HEX_MAC = re.compile(r"[0-9a-f]{64}\Z")
_PRINCIPAL_DOMAIN = "kirocrew-proxy-principal-v1"


class Principal(NamedTuple):
    """Who the gateway let in: the kind of caller, and the signed-in person's id. Only an owner's session has an id."""

    kind: str
    owner_id: str


class Gateway:
    """Checks requests against one app secret. Keep one for the whole process."""

    def __init__(self, secret: str, clock: Callable[[], float] = time.time, max_ids: int = 4096):
        self._key = secret.encode("utf-8")
        self._clock = clock
        self._max_ids = max_ids
        # Two records of used ids, each of `max_ids`: the person's own requests, and everyone else's.
        # A caller that is not the person fills only the second, so it cannot shut the person out.
        self._used: dict[bool, dict[str, float]] = {True: {}, False: {}}
        self._lock = threading.Lock()

    def forwarded(self, method: str, target: str, body: bytes, headers: Mapping[str, str]) -> bool:
        """True when the gateway forwarded exactly this request, and only once."""
        nonce = headers.get(NONCE_HEADER) or ""
        timestamp, _, mac = (headers.get(SIGNATURE_HEADER) or "").partition(":")
        if not self._key or not _HEX_ID.match(nonce) or not _TIMESTAMP.match(timestamp):
            return False
        message = f"v2:{timestamp}:{nonce}:{method}:{target}:{_digest(body)}"
        if not self._signed(message, mac) or not self._fresh(int(timestamp)):
            return False
        claim = self._claim_of(method, target, body, headers)
        return self._use_once("proxy:" + nonce, bool(claim) and claim["kind"] == OWNER_SESSION)

    def caller(self, method: str, target: str, body: bytes, headers: Mapping[str, str]) -> str | None:
        """What kind of caller the gateway let in for this request, or None without a valid claim."""
        found = self.principal(method, target, body, headers)
        return found.kind if found else None

    def principal(self, method: str, target: str, body: bytes, headers: Mapping[str, str]) -> Principal | None:
        """The kind of caller and the person's id from the one signed claim, or None without a valid claim.

        Asking uses the claim up, here and in `caller`: a request is asked about once, with one of the two.
        """
        claim = self._claim_of(method, target, body, headers)
        if claim is None or not self._use_once("principal:" + claim["requestId"], claim["kind"] == OWNER_SESSION):
            return None
        return Principal(claim["kind"], claim["ownerId"])

    def _claim_of(self, method: str, target: str, body: bytes, headers: Mapping[str, str]) -> dict | None:
        """The claim the gateway signed for exactly this request, still fresh, or None. Uses up no id."""
        value = headers.get(PRINCIPAL_HEADER) or ""
        encoded, _, mac = value.rpartition(".")
        if not self._key or not encoded or len(value) > MAX_HEADER_LENGTH:
            return None
        claim = _claim(encoded)
        if claim is None:
            return None
        message = "\n".join(
            [_PRINCIPAL_DOMAIN, str(claim["issuedAt"]), method, target, _digest(body), encoded]
        )
        if not self._signed(message, mac) or not self._fresh(claim["issuedAt"]):
            return None
        return claim

    def _signed(self, message: str, mac: str) -> bool:
        if not _HEX_MAC.match(mac):
            return False
        expected = hmac.new(self._key, message.encode("utf-8"), hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected, mac)

    def _fresh(self, timestamp: int) -> bool:
        return abs(self._clock() - timestamp) <= WINDOW_SECONDS

    def _use_once(self, key: str, person: bool) -> bool:
        """Record a one-use id, in the person's record or the others'.

        An id seen in either record is used up. Only room is counted apart: a full record refuses
        new ids instead of forgetting live ones, and the others' record being full leaves the person's free.
        """
        now = self._clock()
        with self._lock:
            for record in self._used.values():
                for old in [k for k, until in record.items() if until < now]:
                    del record[old]
            used = self._used[person]
            if any(key in record for record in self._used.values()) or len(used) >= self._max_ids:
                return False
            used[key] = now + 2 * WINDOW_SECONDS
            return True


def _digest(body: bytes) -> str:
    return hashlib.sha256(body).hexdigest()


def _claim(encoded: str) -> dict | None:
    """The claim with exactly its five fields in their one valid shape, or None."""
    try:
        raw = base64.urlsafe_b64decode(encoded + "=" * (-len(encoded) % 4))
        claim = json.loads(raw.decode("utf-8"))
    except (ValueError, binascii.Error, RecursionError):  # nested deeper than this Python follows: no claim either
        return None
    if not isinstance(claim, dict) or set(claim) != _CLAIM_KEYS:
        return None
    issued, kind, owner, request = (claim[k] for k in ("issuedAt", "kind", "ownerId", "requestId"))
    if claim["version"] != 1 or isinstance(claim["version"], bool):
        return None
    if isinstance(issued, bool) or not isinstance(issued, int) or issued < 0:
        return None
    if kind not in _KINDS or not isinstance(owner, str):
        return None
    if not isinstance(request, str) or not _HEX_ID.match(request):
        return None
    if (kind == OWNER_SESSION) != bool(owner):
        return None
    return claim

"""Take secrets out of a line before the factory writes it down.

What goes into the state file, a run's `note`, an attention's `detail`, the log
and every text the factory posts passes through a `Redactor`: the known shapes
of tokens, and the values of the environment variables of this process whose
names say they are secret. Text written by an issue's author or by a role is
never a reason to skip it.
"""
from __future__ import annotations

import re
from collections.abc import Mapping

MASK = "[redacted]"

_SHAPES = re.compile(
    r"-----BEGIN [A-Z ]*PRIVATE KEY-----.*?(?:-----END [A-Z ]*PRIVATE KEY-----|\Z)"
    r"|github_pat_[A-Za-z0-9_]{20,}"
    r"|gh[pousr]_[A-Za-z0-9]{20,}"
    r"|\bsk-[A-Za-z0-9_-]{16,}"
    r"|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b"
    r"|\bxox[abeoprs]-[A-Za-z0-9-]{10,}"
    r"|\bAIza[A-Za-z0-9_-]{30,}"
    r"|\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}",
    re.DOTALL,
)
_AFTER_A_NAME = re.compile(r"(?i)\b((?:bearer|basic)\s+|(?:token|password|passwd|secret|api[_-]?key)\s*[=:]\s*)[^\s\"',;]{8,}")
_USERINFO = re.compile(r"(?<=://)[^/\s@]+(?=@)")
_SECRET_NAME = re.compile(r"(?i)token|secret|passw|credential|api_?key|access_?key|private_?key|auth|session_key")
_MIN_VALUE = 8  # a shorter value ("1", "true") is no secret, and masking it would eat ordinary words
_CONTROLS = re.compile(r"[\x00-\x08\x0b-\x1f\x7f\x80-\x9f\u2028\u2029]")


class Redactor:
    """Knows the secret values of one environment; calling it answers the text without them."""

    def __init__(self, environ: Mapping[str, str]):
        values = {value.strip() for name, value in environ.items() if _SECRET_NAME.search(name)}
        # The longest first: a value that contains another is masked whole.
        self._values = sorted((value for value in values if len(value) >= _MIN_VALUE), key=len, reverse=True)

    def __call__(self, text: str) -> str:
        for value in self._values:
            text = text.replace(value, MASK)
        text = _SHAPES.sub(MASK, text)
        text = _AFTER_A_NAME.sub(lambda found: found.group(1) + MASK, text)
        return _USERINFO.sub(MASK, text)

    def line(self, text: str, limit: int = 300) -> str:
        """The text as one short line without secrets or control characters. Redacted before it is cut, so a cut never
        leaves half a token behind."""
        clean = " ".join(_CONTROLS.sub(" ", self(text)).split())
        return clean if len(clean) <= limit else clean[: limit - 3] + "..."

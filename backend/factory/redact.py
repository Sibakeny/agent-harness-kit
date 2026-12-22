"""Take secrets out of a text before the factory writes it down or posts it.

What goes into the state file, a run's `note`, an attention's `detail`, the log and every text the factory posts
passes through a `Redactor`: the known shapes of tokens, a value that stands after a name that says it is secret, e-mail
addresses, and the values of the environment variables of this process whose names say they are secret. Text written by
an issue's author or by a role is never a reason to skip it. `without_paths` is for what is posted: it takes this
machine's folders out as well.

A value after a secret name is taken out unless it plainly is none: a type, a reference such as `$TOKEN`, a call, a count
of tokens, or the next word of a sentence. When it can be either, it is taken out.

shortcut: a secret in the middle of a sentence, with no known shape and no sign between it and its name ("the password
is hunter2"), stays. Nothing here can tell it from a word; the roles are told not to write one.
"""
from __future__ import annotations

import re
from collections.abc import Iterable, Mapping

MASK = "[redacted]"

_SHAPES = re.compile(
    r"-----BEGIN [A-Z ]*PRIVATE KEY-----.*?(?:-----END [A-Z ]*PRIVATE KEY-----|\Z)"
    r"|github_pat_[A-Za-z0-9_]{20,}"
    r"|gh[pousr]_[A-Za-z0-9]{20,}"
    r"|glpat-[A-Za-z0-9_-]{16,}"
    r"|\bnpm_[A-Za-z0-9]{30,}"
    r"|\bpypi-[A-Za-z0-9_-]{30,}"
    r"|\b[rs]k_(?:live|test)_[A-Za-z0-9]{10,}"
    r"|\bsk-[A-Za-z0-9_-]{16,}"
    r"|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b"
    r"|\bxox[abeoprs]-[A-Za-z0-9-]{10,}"
    r"|(?<=hooks\.slack\.com/services/)[A-Za-z0-9/]+"
    r"|\bAIza[A-Za-z0-9_-]{30,}"
    r"|\beyJ[A-Za-z0-9_=-]{10,}(?:\.[A-Za-z0-9_-]+){0,4}",  # a JWT, or another JSON object in base64
    re.DOTALL,
)
_USERINFO = re.compile(r"(?<=://)(?!git@)[^/\s\"'`<>]+(?=@)")
_EMAIL = re.compile(r"(?<![\w.%+-])(?!git@)[\w.%+-]+(?:@|%40)(?!v?\d+\.\d+\.\d)(?:[A-Za-z0-9-]{1,63}\.){1,8}[A-Za-z]{2,24}(?![A-Za-z0-9])")

# A word that says a value is secret, wherever it stands in a name (`AWS_SECRET_ACCESS_KEY`, `clientSecret`, `db_pwd`), and
# not as the start of another word (`tokenizer`, `secretary`).
_WORD = (
    r"(?:(?i:token|password|passwd|passphrase|secret|credential|authorization"
    r"|(?:api|access|private|secret|session|signing|encryption|master|account|storage|deploy|auth)[_-]?key"
    r"|(?<=[\"'_-])pwd|(?<=_)auth)[sS]?(?![a-z]|I[SZ])|パスワード)"
)
_QUOTE = r"(?:\\{0,3}[\"'`])"
_SCHEME = r"(?:(?i:bearer|basic|token|digest|apikey|negotiate)[ \t]+)?"
_BARE = r"(?:\\\r?\n[ \t]*|[^\s\"'`\u3000-\u9fff\uff00-\uffef])"  # not Japanese: there a sentence goes on without a space
_VALUE = (
    rf"(?:(?P<block>[|>][+-]?[ \t]*\r?\n(?:[ \t]+[^\n]*(?:\n|\Z))+)"  # a YAML block
    rf"|[\[(](?P<listed>[^\[\]()\n]+)[\])]"
    rf"|[fFbBrRuU]{{0,2}}(?:"
    rf"(?P<three>\"\"\"|''')(?P<in_three>.*?)(?P=three)"
    rf"|(?P<slashed>\\{{1,3}}[\"'])(?P<in_slashed>[^\n]*?)(?P=slashed)"
    rf"|(?P<quote>[\"'`])(?P<in_quote>(?:\\.|(?!(?P=quote))[^\\\n])*)(?P=quote)"
    rf"|(?P<open>[\"'`])(?P<in_open>(?:[^\s\"'`]*\r?\n[ \t]*)+[^\s\"'`]*(?=[\"'`])|[^\n]+))"  # over lines, or never closed
    rf"|{_SCHEME}(?P<bare>{_BARE}{{1,200}}))"
)
_NAMED = re.compile(
    rf"(?P<word>{_WORD})(?P<rest>[A-Za-z0-9_-]{{0,40}})"
    rf"(?P<sign>{_QUOTE}?(?:\*\*)?\]?[?!]?[ \t]{{0,8}}"
    # `=` and its kind: the value is on the same line, or on an indented or continued next one; after a colon on any next line.
    r"(?:(?::[ \t]{0,4}(?:str|bytes|string|String|SecretStr|Optional\[str\])(?:[ \t]?\|[ \t]?(?:None|null))?[ \t]?=|:=|=>|={1,3}|!=)"
    r"[ \t]{0,40}(?:\\\r?\n[ \t]*|\r?\n[ \t]+)?"
    rf"|[:：](?:\*\*)?[ \t]{{0,40}}(?:\\?\r?\n[ \t\r\n]{{0,80}}(?:-[ \t]+)?)?)){_VALUE}",
    re.DOTALL,
)
_REST = re.compile(rf"{_BARE}*")
_FLAG = re.compile(rf"(?<![\w-])--?[A-Za-z0-9-]{{0,40}}?(?P<word>{_WORD})(?P<rest>[A-Za-z0-9-]{{0,40}})(?P<sign>[ \t]{{1,8}}){_VALUE}", re.DOTALL)
_IN_A_URL = re.compile(rf"([?&][\w.-]{{0,40}}?(?:{_WORD}|(?i:signature|sig))[\w.-]{{0,40}}=)(?!\[redacted\])[^&#\s\"'`<>)\]]+")
_XML = re.compile(rf"(<[\w.-]{{0,40}}?{_WORD}[\w.-]{{0,40}}>)(?!\[redacted\])[^<\s]+(?=</)")
_CURL_USER = re.compile(r"(?<![\w-])((?:-u|--user)[ \t=]{1,8}[\"']?[^\s:\"']{1,100}:)(?!\d+\b|\[redacted\]|\$)[^\s\"']+")
_SCHEME_ALONE = re.compile(r"\b((?i:bearer|basic)[ \t]+)([A-Za-z0-9._~+/=-]{8,})")

_NOT_VALUES = frozenset(
    "str string int integer number bool boolean bytes float any object none null nil undefined true false yes no on off "
    "required optional unset missing empty invalid expired include omit same-origin await new not lambda".split()
)
_REFERENCE = re.compile(
    r"\[(?i:redacted)|https?://|\$\(|\$\{\{|\$\{[\w.]+(?::?[-=+]?\}|:?\?)|\$[A-Za-z_]\w*[^\w]*\Z|%(?:[sr]|\(\w+\)[sr]|[A-Z_]+%)\W*\Z|<[A-Za-z][^<>\d]*(?:>|\Z)|\{\{|\{[A-Za-z_][\w.]*(?:\[[^\]]*\]|\([^)]*\))?\}"
)
_CODE = re.compile(r"[A-Za-z_]+(?:\.[A-Za-z_]+)*[(\[]|[(\[{]|(?:self|this|cls)\.\w+")  # a call, an index, a literal that goes on
_SAME_THING = re.compile(r"(?:\A|[_.]|[a-z](?=[A-Z]))(?i:token|password|secret|credential|key)[sS]?(?=\Z|[_.A-Z])")  # `token=self.token`, `a: AuthToken`
_ABOUT = re.compile(r"(?i)[_-]?(?:type|source|name|url|uri|endpoint|count|limit|budget|usage|size|length|path|file|field|ttl|expir\w*)s?\Z")
_CHOSEN_BY_A_PERSON = re.compile(r"(?i)pass|pwd|secret|credential|パス")  # may be a short plain word; a token or a key never is
_SECRET_NAME = re.compile(r"(?i)token|secret|passw|credential|api_?key|access_?key|private_?key|auth|session_key")
_MIN_VALUE = 8  # a shorter value ("1", "true") is no secret, and masking it would eat ordinary words
_CONTROLS = re.compile(r"[\x00-\x08\x0b-\x1f\x7f\x80-\x9f\u2028\u2029]")

_FOLDERS = re.compile(
    r"(?<![\w.~-])(?:/private/(?:var|tmp|etc)|/var/folders|/Volumes)/[^\s\"'`<>|)\]},;:]+"
    r"|(?<![\w.-])-(?:Users|home)-[^\s\"'`<>|)\]},;:/]+"  # a path as one name, as some tools call their folders
)
_HOMES = re.compile(r"(?<![\w.~-])(?:/Users/[\w.-]+|/home/[\w.-]+(?=/[^\s/]+/)|[A-Za-z]:\\{1,2}Users\\{1,2}[^\\\s\"'`]+)")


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
        text = _USERINFO.sub(MASK, text)
        text = _IN_A_URL.sub(rf"\g<1>{MASK}", text)
        text = _XML.sub(rf"\g<1>{MASK}", text)
        text = _CURL_USER.sub(rf"\g<1>{MASK}", text)
        text = _values_after(_NAMED, text)
        text = _values_after(_FLAG, text)
        text = _SCHEME_ALONE.sub(lambda found: found[0] if _is_a_word(found[2], 16) else found[1] + MASK, text)
        return _EMAIL.sub(MASK, text)

    def line(self, text: str, limit: int = 300) -> str:
        """The text as one short line without secrets or control characters. Redacted before it is cut, so a cut never
        leaves half a token behind."""
        clean = " ".join(_CONTROLS.sub(" ", self(text)).split())
        return clean if len(clean) <= limit else clean[: limit - 3] + "..."


def without_paths(text: str, known: Iterable[tuple[str, str]]) -> str:
    """The text without this machine's folders: each of `known` as the name given for it, every other home as `~`, and
    temporary folders and volumes as `<path>`."""
    for path, shown in known:
        text = re.sub(re.escape(path) + r"(?![\w-])", lambda _found: shown, text)
    return _HOMES.sub("~", _FOLDERS.sub("<path>", text))


def _values_after(pattern: re.Pattern, text: str) -> str:
    """The text with every value `pattern` finds after a secret name masked, its quotes kept."""
    out, done, at = [], 0, 0
    while found := pattern.search(text, at):
        kind = next(kind for kind in ("block", "listed", "in_three", "in_slashed", "in_quote", "in_open", "bare") if found[kind] is not None)
        start, end = found.span(kind)
        if _is_no_secret(found, kind):
            at = start  # not past the value: another name may stand in it
            continue
        if kind == "bare":
            end = _REST.match(text, end).end()  # the pattern takes a long one in part
            end = start + len(text[start:end].rstrip(".,;:)]}"))
        out += [text[done:start], MASK, "\n" if kind == "block" else ""]
        at = done = end
    return "".join([*out, text[done:]])


def _is_no_secret(found: re.Match, kind: str) -> bool:
    value, name = found[kind].strip(), found["word"] + found["rest"]
    bare = kind == "bare"
    if kind == "listed":  # words and numbers are no secrets; a text in quotes, or letters with digits, can be
        return not re.search(r"[\"'][^\"']{6,}[\"']|[A-Za-z]\d|\d[A-Za-z]", value)
    if not re.search(r"[A-Za-z0-9]", value):  # `...`, `***`, nothing, or Japanese
        return len(value) < _MIN_VALUE or len(set(value)) < 3 or re.search(r"[^\W_]", value) is not None
    if bare and found["sign"].strip() in ("==", "===", "!="):
        return True
    value = re.sub(r"\A(?i:bearer|basic|token)\s+(?=\S)", "", value)
    if _REFERENCE.match(value):
        return True
    first = re.split(r"[,;)\]}|]", value, maxsplit=1)[0].rstrip(".:?!*") if bare else value
    if first.lower() in _NOT_VALUES:
        return True
    if bare and re.fullmatch(r"(?i)tokens", found["word"]) and re.fullmatch(r"\d[\d.,_]*[kKmM]?", first):
        return True  # `max_tokens: 4096`
    if _ABOUT.search(found["rest"]) and not (len(first) >= 12 and re.search(r"\d", first) and re.search(r"[A-Za-z]", first)):
        return True  # `token_source: environment`
    if re.fullmatch(r"[A-Za-z_.]+", first) and _SAME_THING.search(first) and not (bare and _as_in_a_shell(found)):
        return True
    if not bare or _as_in_a_shell(found):
        return False
    if _CODE.match(value):
        return True
    if len(first) >= 8 or not _is_a_word(first, 8):
        return False
    if not _CHOSEN_BY_A_PERSON.search(name):
        return True
    return "=" not in found["sign"] and re.match(r"[ \t]+(?![\w-]+[:=])\S|[\u3000-\u9fff]", found.string[found.end(kind):]) is not None  # a sentence goes on


def _as_in_a_shell(found: re.Match) -> bool:
    """`NAME=value`, where a value is never code."""
    return found["word"].isupper() and found["sign"] == "="


def _is_a_word(text: str, limit: int) -> bool:
    """Whether it reads as words: letters only, each part shorter than `limit`."""
    return all(re.fullmatch(r"[A-Za-z][a-z]*|[A-Z]+", part) and len(part) < limit for part in re.split(r"[-/'_]", text.rstrip(".,;:!?)")))

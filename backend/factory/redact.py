"""Take secrets out of a text before the factory writes it down or posts it, and show a person what a text would hide.

What goes into the state file, a run's `note`, an attention's `detail`, the log and every text the factory posts
passes through a `Redactor`: the known shapes of tokens, a value that stands after a name that says it is secret, e-mail
addresses, the values of the environment variables of this process whose names say they are secret, this machine's
folders and the name of the account it runs as. Text written by an issue's author or by a role is never a reason to skip
it.

A value after a secret name is taken out unless it plainly is none: a type, a reference such as `$TOKEN`, a call, a count
of tokens, or the next word of a sentence. When it can be either, it is taken out.

shortcut: a secret in the middle of a sentence, with no known shape and no sign between it and its name ("the password
is hunter2"), stays. Nothing here can tell it from a word; the roles are told not to write one. An account's name that is
short or an ordinary word ("dev", "admin") stays outside of a folder for the same reason. An unquoted secret that looks
like a flag (`--password --abc123`), or whose part after a continued line does, stays: it is read as the next flag. A flag
with one dash is read as a value, so in `--password-stdin -token x` the `x` stays. A short plain word after a token flag
stays in front of a continued line too, as it does on one line.

The other half, `seen`, `block` and `literal`, is for the text a person approves on GitHub: nothing in it may be drawn as
nothing, or work as Markdown or HTML, which can hide a sentence from the person and not from the roles.
"""
from __future__ import annotations

import re
import unicodedata
from collections import Counter
from collections.abc import Iterable, Iterator, Mapping

MASK = "[redacted]"

_SHAPES = re.compile(
    r"-----BEGIN [A-Z ]{0,40}PRIVATE KEY(?: BLOCK)?-----.*?(?:-----END [A-Z ]{0,40}PRIVATE KEY(?: BLOCK)?-----|\Z)"
    r"|github_pat_[A-Za-z0-9_]{20,}"
    r"|gh[pousr]_[A-Za-z0-9]{20,}"
    r"|ya29\.[A-Za-z0-9_-]{10,}"
    r"|glpat-[A-Za-z0-9_-]{16,}"
    # The edges are ASCII-only, not `\b`: `\b` counts a kana or kanji as a word letter, so `値は<key>です` would pass unmasked.
    r"|(?<![A-Za-z0-9])npm_[A-Za-z0-9]{30,}"
    r"|(?<![A-Za-z0-9])pypi-[A-Za-z0-9_-]{30,}"
    r"|(?<![A-Za-z0-9])[rs]k_(?:live|test)_[A-Za-z0-9]{10,}"
    r"|(?<![A-Za-z0-9])sk-[A-Za-z0-9_-]{16,}"
    r"|(?<![A-Za-z0-9])(?:AKIA|ASIA)[A-Z0-9]{16}(?![A-Za-z0-9])"
    r"|(?<![A-Za-z0-9])xox[abeoprs]-[A-Za-z0-9-]{10,}"
    r"|(?<=hooks\.slack\.com/services/)[A-Za-z0-9/]+"
    r"|(?<![A-Za-z0-9])AIza[A-Za-z0-9_-]{30,}"
    r"|(?<=:)[0-9]{12}(?=:)"  # the account in the name of a thing at AWS, such as a model of Bedrock
    # A JWT, or another JSON object in base64. It is taken whole or not looked at again, so no text makes this slow.
    r"|(?<![A-Za-z0-9])eyJ[A-Za-z0-9_=-]{10,}(?:\.[A-Za-z0-9_-]+){0,4}",
    re.DOTALL,
)
# `user:password@` in an address. A password can hold an `@` or a `/` that nobody wrote as %40 or %2F; digits and a `/` are a port.
_USERINFO = re.compile(r"(?<=://)(?!git@)(?:[^/\s\"'`<>]+|[^/:\s\"'`<>@]{0,100}:(?!\d{1,5}/)[^\s\"'`<>]{1,300})(?=@)")
_EMAIL = re.compile(r"(?<![\w.%+-])(?!git@)[\w.%+-]+(?:@|%40)(?!v?\d+\.\d+\.\d|(?:\d\.)?\dx\.(?:png|jpe?g|webp|gif|svg|avif|bmp|ico|pdf|json)\b)(?:[A-Za-z0-9-]{1,63}\.){1,8}[A-Za-z]{2,24}(?![A-Za-z0-9])")

# The words that make a `key` a secret one, for `_WORD` and for `_LATER_WORDS`.
_KEY_OF = r"access|private|secret|session|signing|encryption|master|account|storage|deploy|auth"
# A word that says a value is secret, wherever it stands in a name (`AWS_SECRET_ACCESS_KEY`, `clientSecret`, `db_pwd`), and
# not as the start of another word (`tokenizer`, `secretary`).
_WORD = (
    r"(?:(?i:token|password|passwd|passphrase|secret|credential|authorization"
    rf"|(?:api[ _-]?|(?:{_KEY_OF})[_-]?)key"
    r"|(?<=[\"'_-])pwd|(?<=_)(?:auth|pass))[sS]?(?![a-z]|I[SZ])"
    r"|パスワード|(?<!デザイン)トークン|(?i:api) ?キー)"
)
# Names that are looked for last, on top of every other rule, and in this order: a match that starts earlier can take the
# next name for its value (`認証情報: SMTP_PASS: ...`), and would show what the other rules mask.
_LATER_WORDS = (
    rf"(?i:(?:{_KEY_OF}) key)[sS]?(?![a-z]|I[SZ])",
    r"シークレット(?:キー)?|秘密(?:鍵|キー)|アクセスキー|パスフレーズ|認証情報|資格情報|暗証番号",
)
_QUOTE = r"(?:\\{0,3}[\"'`])"
_SCHEME = r"(?:(?i:bearer|basic|token|digest|apikey|negotiate)[ \t]+)?"
_PLAIN = r"[^\s\"'`\u3000-\u9fff\uff00-\uffef]"  # not Japanese: there a sentence goes on without a space
_FLAG_WORD = r"--[A-Za-z][A-Za-z0-9_-]*+"
# One character of a value, or the continued lines inside it. In front of a flag they are no part of the value.
_BARE = rf"(?:(?:\\\r?\n[ \t]*)++(?!{_FLAG_WORD}(?:=|(?!{_PLAIN})))|(?!\\\r?\n){_PLAIN})"
_NEXT_FLAG = re.compile(rf"{_FLAG_WORD}(?:=|(?!{_BARE}))")  # the whole value is a flag, or it starts with `--name=`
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


def _named(word: str) -> re.Pattern:
    """A value after `word` and a sign such as `:` or `=`."""
    return re.compile(
        rf"(?P<word>{word})(?P<rest>[A-Za-z0-9_-]{{0,40}})"
        rf"(?P<sign>{_QUOTE}?(?:\*\*)?\]?[?!]?[ \t]{{0,8}}"
        # `=` and its kind: the value is on the same line, or on an indented or continued next one; after a colon on any next line.
        r"(?:(?::[ \t]{0,4}(?:str|bytes|string|String|SecretStr|Optional\[str\])(?:[ \t]?\|[ \t]?(?:None|null))?[ \t]?=|:=|=>|={1,3}|!=)"
        r"[ \t\u3000\u00a0]{0,40}(?:\\\r?\n[ \t]*|\r?\n[ \t]+)?"
        rf"|[:：](?:\*\*)?[ \t\u3000\u00a0]{{0,40}}(?:\\?\r?\n[ \t\r\n]{{0,80}}(?:-[ \t]+)?)?)){_VALUE}",
        re.DOTALL,
    )


_NAMED = _named(_WORD)
_NAMED_LATER = tuple(map(_named, _LATER_WORDS))
_REST = re.compile(rf"{_BARE}*")
# The left edges of `_FLAG`, `_CURL_USER` and `_SCHEME_ALONE` are ASCII-only as well: `\w` and `\b` count a kana or a kanji as a word letter.
# The blanks in front of a value, here and in `_NAMED`, include the full-width (U+3000) and the no-break one (U+00A0).
_FLAG = re.compile(rf"(?<![A-Za-z0-9_-])--?[A-Za-z0-9-]{{0,40}}?(?P<word>{_WORD})(?P<rest>[A-Za-z0-9-]{{0,40}})(?P<sign>[ \t\u3000\u00a0]{{1,8}}){_VALUE}", re.DOTALL)
# A header whose scheme takes several values (`Digest username="...", response="..."`): the rest of its line.
_HEADER = re.compile(r"(?i)(authorization[\"']?[ \t]{0,8}[:=][ \t]{0,8}[\"']?(?:digest|aws4-[a-z0-9-]{1,40}|oauth|hawk|signature|mac)[ \t])(?=[^\r\n]{0,300}=)[^\r\n]+")
_IN_A_URL = re.compile(rf"([?&][\w.-]{{0,40}}?(?:{_WORD}|(?i:signature|sig))[\w.-]{{0,40}}=)(?!\[redacted\])[^&#\s\"'`<>)\]]+")
_XML = re.compile(rf"(<[\w.-]{{0,40}}?{_WORD}[\w.-]{{0,40}}>)(?!\[redacted\])[^<\s]+(?=</)")
_CURL_USER = re.compile(r"(?<![A-Za-z0-9_-])((?:-u|--user)[ \t=\u3000\u00a0]{1,8}[\"']?[^\s:\"']{1,100}:)(?!\d+\b|\[redacted\]|\$)[^\s\"']+")
_SCHEME_ALONE = re.compile(r"(?<![A-Za-z0-9_])((?i:bearer|basic)[ \t\u3000\u00a0]+)([A-Za-z0-9._~+/=-]{8,})")


def _apart(pattern: re.Pattern) -> re.Pattern:
    """The same rule, only where no letter of any script touches it from the left."""
    return re.compile(r"(?<!\w)" + pattern.pattern, pattern.flags)


_WIDE_BLANK = re.compile(r"[\u3000\u00a0]")


def _narrow(pattern: re.Pattern) -> re.Pattern:
    """The same rule, only with a space or a tab as the blank in front of the value."""
    return re.compile(pattern.pattern.replace(r"\u3000\u00a0", ""), pattern.flags)


_NAMED_NARROW, _FLAG_NARROW, _CURL_USER_NARROW, _SCHEME_NARROW = map(_narrow, (_NAMED, _FLAG, _CURL_USER, _SCHEME_ALONE))
_NAMED_LATER_NARROW = tuple(map(_narrow, _NAMED_LATER))
_FLAG_APART, _CURL_USER_APART, _SCHEME_APART = map(_apart, (_FLAG_NARROW, _CURL_USER_NARROW, _SCHEME_NARROW))

_NOT_VALUES = frozenset(
    "str string int integer number bool boolean bytes float any object none null nil undefined true false yes no on off "
    "required optional unset missing empty invalid expired include omit same-origin await new not lambda".split()
)
_REFERENCE = re.compile(
    r"\[(?i:redacted)|https?://|\$\(|\$\{\{|\$\{[\w.]+(?::?[-=+]?\}|:?\?)|\$[A-Za-z_]\w*[^\w]*\Z|%(?:[sr]|\(\w+\)[sr]|[A-Z_]+%)\W*\Z|<[A-Za-z][^<>\d]*(?:>|\Z)|\{\{|\{[A-Za-z_][\w.]*(?:\[[^\]]*\]|\([^)]*\))?\}"
)
_CODE = re.compile(r"[A-Za-z_]+(?:\.[A-Za-z_]+)*[(\[]|[(\[{]|(?:self|this|cls)\.\w+")  # a call, an index, a literal that goes on
_SAME_THING = re.compile(r"(?:\A|[_.]|[a-z](?=[A-Z]))(?i:token|password|secret|credential|key)[sS]?(?=\Z|[_.A-Z])")  # `token=self.token`, `a: AuthToken`
_IDENTIFIER = re.compile(r"(?:[_.]|[A-Z]?[a-z]{2,}+|[A-Z]{2,}+)+")  # made of whole words, as random letters hardly are; `}+` never gives back, so it is quick
_ABOUT = re.compile(r"(?i)[_-]?(?:type|source|name|url|uri|endpoint|count|limit|budget|usage|size|length|path|file|field|ttl|expir\w*)s?\Z")
_CHOSEN_BY_A_PERSON = re.compile(r"(?i)pass|pwd|secret|credential|パス")  # may be a short plain word; a token or a key never is
_SECRET_NAME = re.compile(r"(?i)token|secret|passw|_pass(?![a-z])|credential|(?:api|access|private|signing|encryption)_?key|auth(?!or(?!iz))|session_key")
_MIN_VALUE = 8  # a shorter value ("1", "true") is no secret, and masking it would eat ordinary words
_ORDINARY_ACCOUNTS = frozenset(
    "admin administrator agent build builder circleci codespace data default demo deploy developer docker factory github guest home jenkins "
    "local main mark master node owner page plan role root runner server service staff team temp test tester ubuntu user username vagrant work worker".split()
)
_CONTROLS = re.compile(r"[\x00-\x08\x0b-\x1f\x7f\x80-\x9f\u2028\u2029]")

# The edge before a path is ASCII-only too, so a path a Japanese sentence touches (`道は/Users/name/です`) is still found.
_FOLDERS = re.compile(
    r"(?<![A-Za-z0-9_.~-])(?:/private/(?:var|tmp|etc)|/var/folders|/Volumes)/[^\s\"'`<>|)\]},;:]+"
    r"|(?<![A-Za-z0-9_.-])-(?:Users|home)-[^\s\"'`<>|)\]},;:/]+"  # a path as one name, as some tools call their folders
)
_HOMES = re.compile(r"(?<![A-Za-z0-9_.~-])(?:/Users/[\w.-]+|/home/[\w.-]+(?=/[^\s/]+/)|[A-Za-z]:\\{1,2}Users\\{1,2}[^\\\s\"'`]+)")


class Redactor:
    """Knows the secret values of one environment, and this machine's `folders` as (path, the name shown for it); calling it
    answers the text without them. `keep` is the repository, whose owner may be called like the account."""

    def __init__(self, environ: Mapping[str, str], folders: Iterable[tuple[str, str]] = (), keep: str = ""):
        values = {value.strip() for name, value in environ.items() if _SECRET_NAME.search(name)}
        # The longest first: a value that contains another is masked whole.
        self._values = sorted((value for value in values if len(value) >= _MIN_VALUE), key=len, reverse=True)
        self._folders = tuple(folders)
        accounts = {environ.get("USER", ""), environ.get("LOGNAME", ""), environ.get("HOME", "").rstrip("/").rpartition("/")[2]}
        ordinary = _ORDINARY_ACCOUNTS | set(keep.casefold().split("/"))
        names = sorted(re.escape(name) for name in accounts if len(name) >= 4 and name.casefold() not in ordinary)
        self._account = re.compile(rf"(?i)(?<![A-Za-z0-9])(?:{'|'.join(names)})(?![A-Za-z0-9])") if names else None

    def __call__(self, text: str) -> str:
        for value in self._values:
            text = text.replace(value, MASK)
        text = _SHAPES.sub(MASK, text)
        text = _USERINFO.sub(MASK, text)
        text = _HEADER.sub(rf"\g<1>{MASK}", text)
        text = _IN_A_URL.sub(rf"\g<1>{MASK}", text)
        text = _XML.sub(rf"\g<1>{MASK}", text)
        text = _CURL_USER_APART.sub(rf"\g<1>{MASK}", text)
        text = _values_after(_NAMED_NARROW, text)
        text = _values_after(_FLAG_APART, text)
        text = _SCHEME_APART.sub(_scheme_masked, text)
        text = without_paths(_EMAIL.sub(MASK, text), self._folders)
        text = self._account.sub(MASK, text) if self._account else text
        # Once more where a Japanese letter touches the flag or the word. Last, and on top of the rules above: a match that
        # starts earlier can use up the flag in front of a secret, so in their place it would show what they mask.
        text = _CURL_USER_NARROW.sub(rf"\g<1>{MASK}", text)
        text = _values_after(_FLAG_NARROW, text)
        text = _SCHEME_NARROW.sub(_scheme_masked, text)
        for pattern in _NAMED_LATER_NARROW:
            text = _values_after(pattern, text)
        if not _WIDE_BLANK.search(text):
            return text
        # The same rules where a full-width or a no-break blank stands in front of the value. After all the others, for the
        # same reason: a wider match can use up the flag or the word in front of a secret that they mask.
        text = _values_after(_FLAG, text, wide=True)
        text = _SCHEME_ALONE.sub(_scheme_masked, text)
        text = _CURL_USER.sub(rf"\g<1>{MASK}", text)
        text = _values_after(_NAMED, text, wide=True)
        for pattern in _NAMED_LATER:
            text = _values_after(pattern, text, wide=True)
        return text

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


def _values_after(pattern: re.Pattern, text: str, wide: bool = False) -> str:
    """The text with every value `pattern` finds after a secret name masked, its quotes kept. With `wide`, only a value with
    a full-width or a no-break blank in front of it: the others were judged before, and a second time would spoil a mask."""
    out, done, at = [], 0, 0
    while found := pattern.search(text, at):
        kind = next(kind for kind in ("block", "listed", "in_three", "in_slashed", "in_quote", "in_open", "bare") if found[kind] is not None)
        start, end = found.span(kind)
        if (wide and not _WIDE_BLANK.search(found["sign"])) or _is_no_secret(found, kind):
            at = start  # not past the value: another name may stand in it
            continue
        if kind == "bare":
            end = _REST.match(text, end).end()  # the pattern takes a long one in part
            end = start + len(text[start:end].rstrip(".,;:)]}"))
        out += [text[done:start], MASK, "\n" if kind == "block" else ""]
        at = done = end
    return "".join([*out, text[done:]])


def _scheme_masked(found: re.Match) -> str:
    """`Bearer` or `Basic` with what stands after it masked, unless that reads as words."""
    return found[0] if _is_a_word(found[2], 16) else found[1] + MASK


def _is_no_secret(found: re.Match, kind: str) -> bool:
    value, name = found[kind].strip(), found["word"] + found["rest"]
    bare = kind == "bare"
    if kind == "listed":  # words and numbers are no secrets; a text in quotes, or letters with digits, can be
        return not re.search(r"[\"'][^\"']{6,}[\"']|[A-Za-z]\d|\d[A-Za-z]", value)
    if not re.search(r"[A-Za-z0-9]", value):  # `...`, `***`, nothing, or Japanese
        return len(value) < _MIN_VALUE or len(set(value)) < 3 or re.search(r"[^\W_]", value) is not None
    if bare and found["sign"].isspace() and _NEXT_FLAG.match(found.string, found.start("bare")):
        return True  # `--password-stdin --token x`: the next flag, and no value
    if bare and found["sign"].strip() in ("==", "===", "!="):
        return True
    value = re.sub(r"\A(?i:bearer|basic|token)\s+(?=\S)", "", value)
    if _REFERENCE.match(value):
        return True
    first = re.split(r"[,;)\]}|]", value, maxsplit=1)[0].rstrip(".:?!*") if bare else value
    if first.lower() in _NOT_VALUES:
        return True
    if bare and re.fullmatch(r"(?i)tokens|トークン", found["word"]) and re.fullmatch(r"\d[\d.,_]*[kKmM]?", first):
        return True  # `max_tokens: 4096`
    if found["word"].lower() == "pass" and re.fullmatch(r"\d{1,4}(?:[./]\d{1,4})?" + (r"[.,;:)\]}]{0,9}" if bare else ""), value):
        return True  # `(test_pass: 12/12)`, and not `db_pass: 12;Xk9mmQ`
    if _ABOUT.search(found["rest"]) and not (len(first) >= 12 and re.search(r"\d", first) and re.search(r"[A-Za-z]", first)):
        return True  # `token_source: environment`
    if _IDENTIFIER.fullmatch(first) and _SAME_THING.search(first) and not (bare and _as_in_a_shell(found)):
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


# --- what a person cannot see -----------------------------------------------------------------------------------------

# Drawn as nothing or as a blank nobody would notice, or turning the direction of the text: controls, zero widths, joiners,
# selectors, fillers, thin blanks, tags, and what has no picture of its own. Numbers that are no character yet come on top
# (`seen`). When in doubt it is in here: a mark too many stops nobody. The page has the same rule (`ui/src/factory/marked.ts`).
_UNSEEN = (
    "\\x00-\\x08\\x0b-\\x1f\\x7f-\\x9f\u00ad\u034f\u061c\u115f\u1160\u1680\u17b4\u17b5\u180b-\u180f\u1878\u2000-\u200f\u2028-\u202f\u205f-\u206f"
    "\u2800\u3164\ud800-\uf8ff\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufffc\U00013430-\U0001343f\U0001bca0-\U0001bca3\U0001d159\U0001d173-\U0001d17a\U000e0000-\U0010ffff"
)
_EMOJI = (  # Unicode's `Extended_Pictographic`, which Python has no name for
    "\u00a9\u00ae\u203c\u2049\u2122\u2139\u2194-\u2199\u21a9\u21aa\u231a\u231b\u2328\u2388\u23cf\u23e9-\u23f3\u23f8-\u23fa\u24c2\u25aa"
    "\u25ab\u25b6\u25c0\u25fb-\u25fe\u2600-\u2605\u2607-\u2612\u2614-\u2685\u2690-\u2705\u2708-\u2712\u2714\u2716\u271d\u2721\u2728"
    "\u2733\u2734\u2744\u2747\u274c\u274e\u2753-\u2755\u2757\u2763-\u2767\u2795-\u2797\u27a1\u27b0\u27bf\u2934\u2935\u2b05-\u2b07\u2b1b"
    "\u2b1c\u2b50\u2b55\u3030\u303d\u3297\u3299\U0001f000-\U0001f0ff\U0001f10d-\U0001f10f\U0001f12f\U0001f16c-\U0001f171\U0001f17e"
    "\U0001f17f\U0001f18e\U0001f191-\U0001f19a\U0001f1ad-\U0001f1e5\U0001f201-\U0001f20f\U0001f21a\U0001f22f\U0001f232-\U0001f23a"
    "\U0001f23c-\U0001f23f\U0001f249-\U0001f3fa\U0001f400-\U0001f53d\U0001f546-\U0001f64f\U0001f680-\U0001f6ff\U0001f774-\U0001f77f"
    "\U0001f7d5-\U0001f7ff\U0001f80c-\U0001f80f\U0001f848-\U0001f84f\U0001f85a-\U0001f85f\U0001f888-\U0001f88f\U0001f8ae-\U0001f8ff"
    "\U0001f90c-\U0001f93a\U0001f93c-\U0001f945\U0001f947-\U0001faff\U0001fc00-\U0001fffd"
)
# Left alone, each only in its one place, and never a second one behind the first. Nothing with a choice of many is among
# them: the 240 variants of a kanji look alike, and one behind each character carries a whole hidden text.
_ORDINARY = "|".join((
    f"(?<=[{_EMOJI}])\ufe0f",  # an emoji in its colours
    "(?<=[0-9#*])\ufe0f(?=\u20e3)",  # a digit in a box
    f"(?:(?<=[{_EMOJI}\U0001f3fb-\U0001f3ff])|(?<=[{_EMOJI}]\ufe0f))\u200d(?=[{_EMOJI}])",  # emoji joined into one, such as a family
    "(?<=\U0001f3f4)\U000e0067\U000e0062(?:\U000e0065\U000e006e\U000e0067|\U000e0073\U000e0063\U000e0074|\U000e0077\U000e006c\U000e0073)\U000e007f",  # the flags of England, Scotland, Wales
))
_HIDDEN = re.compile(f"(?=[{_UNSEEN}])(?:{_ORDINARY}|([{_UNSEEN}]))")
# At the end of a line, or all of it: nobody sees how many there are, and the number can spell a text. Two of them are a line
# break in Markdown. In front of a word they are drawn as what they are, unless they are too many to stay on one screen.
_BLANKS = re.compile("(?<![ \t\u00a0\u3000])(?:[ \t\u00a0\u3000]{3,}+(?![^\n])|[ \t\u00a0\u3000]{200,}+)")
_MARK_OR_ONE = re.compile(r"\[U\+[0-9A-F]{4,6}\]|\[blank x[0-9]{1,9}\]|.", re.DOTALL)
COLUMNS = 100  # as wide as a block of code on GitHub is before it has to be scrolled sideways
EMPTY_LINES = 5  # more of them in a row are said in words: what comes after an empty screen is not looked for


def seen(text: str) -> tuple[str, int]:
    """The text with a mark such as `[U+202E]` for each character a person would not see, and one such as `[blank x448]` for
    each run of blanks at the end of a line or of 200 and more, and how many marks there are."""
    hidden = 0

    def mark(found: re.Match) -> str:
        nonlocal hidden
        if found[1] is None:
            return found[0]
        hidden += 1
        return f"[U+{ord(found[1]):04X}]"

    text = _HIDDEN.sub(mark, text.replace("\r\n", "\n"))
    text, runs = _BLANKS.subn(lambda run: f"[blank x{len(run[0])}]", text)
    unassigned = {ord(one): count for one, count in Counter(text).items() if unicodedata.category(one) == "Cn"}
    return text.translate({code: f"[U+{code:04X}]" for code in unassigned}), hidden + runs + sum(unassigned.values())


def block(text: str, limit: int | None = None) -> tuple[str, bool]:
    """The text as a block of code, which no text can end from the inside, and whether it was cut at `limit` characters.
    Long lines are broken, so that nothing stands to the right of what the page shows."""
    lines: list[str] = []
    size = empty = 0
    whole = True
    for line in (piece for one in text.rstrip("\n").split("\n") for piece in _pieces(one)):
        if line.strip():
            lines += [f"[{empty} empty lines]"] if empty > EMPTY_LINES else [""] * empty
            size, empty = size + len(line) + empty + 1, 0
            if limit is not None and size > limit:
                whole = False
                break
            lines.append(line)
        else:
            empty += 1
    fence = "`" * max(3, *(len(run) + 1 for run in re.findall("`+", text)), 0)
    return "\n".join((fence, *lines, fence)), not whole


def _pieces(line: str) -> Iterator[str]:
    """One line in pieces of at most `COLUMNS`, broken behind a blank where there is one, never inside a mark. Of a run of
    blanks it is the first one: the others stand in front of the next piece, where they are seen."""
    piece, blank, width = "", 0, 0
    for part in _MARK_OR_ONE.findall(line):
        step = _columns(part)
        if width + step > COLUMNS:
            at = blank or len(piece)
            yield piece[:at]
            piece, blank = piece[at:], 0
            width = sum(map(_columns, piece))
        if part.isspace() and piece and not piece[-1].isspace():
            blank = len(piece) + 1
        piece, width = piece + part, width + step
    yield piece


def _columns(part: str) -> int:
    return len(part) if len(part) > 1 else 8 if part == "\t" else 2 if unicodedata.east_asian_width(part) in "WF" else 1


def literal(text: str) -> str:
    """One line for a table or a list, where every sign is only itself: no link, no picture, no comment, no other column.
    A backslash would not do: before `|` it can end the cell, and GitHub does not draw what stands behind the last one."""
    return "<code>" + re.sub(r"[!-/:-@\[-`{-~]", lambda sign: f"&#{ord(sign[0])};", " ".join(text.split())) + "</code>"

"""The envelope and figure parser. Pure: bytes in, typed values out, no database and no network.

Every answer is { data, meta[, pagination] }. A figure is an object with a `value` and a `method`. Numbers are text and are read as exact
decimals, never floats. A missing figure has a null value and says why (`missing_reason`, or the answer's own `unavailable_reason`);
it never becomes 0. Fields ending in `_text` hold text copied from a source: they are kept as plain text, marked untrusted, and never acted on.
"""

import json
import re
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Any

from .errors import FigureError

DECIMAL = re.compile(r"^-?\d+(\.\d+)?$")
META_REQUIRED = ("dataset_version", "unavailable_reason", "stale", "degraded", "sources")
SUBJECT_KEYS = ("site_id", "series", "form_id", "country", "partner", "month", "code", "id", "name")
MAX_TEXT = 20000


@dataclass
class ParsedFigure:
    path: str
    subject: str | None
    field: str
    value_num: Decimal | None
    value_text: str | None
    unit: str | None
    currency: str | None
    per: str | None
    method: str | None
    confidence: str | None
    missing_reason: str | None
    unavailable_reason: str | None
    stale: bool
    source_id: str | None = None
    source_release: str | None = None
    source_as_of: str | None = None
    licence: str | None = None
    display: str | None = None
    attribution: str | None = None

    @property
    def missing(self) -> bool:
        return self.value_text is None


@dataclass
class UntrustedText:
    path: str
    text: str  # plain text: never markup, never an instruction


@dataclass
class ParsedAnswer:
    data: Any
    meta: dict
    pagination: dict | None
    figures: list[ParsedFigure] = field(default_factory=list)
    texts: list[UntrustedText] = field(default_factory=list)

    @property
    def dataset_version(self) -> str | None:
        return self.meta.get("dataset_version")

    @property
    def methodology_version(self) -> str | None:
        return self.meta.get("methodology_version")

    @property
    def unavailable_reason(self) -> str | None:
        return self.meta.get("unavailable_reason")

    @property
    def stale(self) -> bool:
        return bool(self.meta.get("stale"))

    @property
    def degraded(self) -> bool:
        return bool(self.meta.get("degraded"))


def decimal_of(text: str) -> Decimal | None:
    """The exact decimal a figure's text states, or None when the text is not a plain decimal."""
    return Decimal(text) if DECIMAL.match(text) else None


def is_figure(o: Any) -> bool:
    return isinstance(o, dict) and "value" in o and "method" in o


def _subject_of(d: dict, inherited: str | None) -> str | None:
    s = d.get("subject")
    if isinstance(s, dict) and isinstance(s.get("id"), str):
        return s["id"]
    for k in SUBJECT_KEYS:
        if isinstance(d.get(k), str):
            return d[k]
    return inherited


def _figure(o: dict, path: str, subject: str | None, answer_reason: str | None) -> ParsedFigure:
    v = o["value"]
    if isinstance(v, bool):  # a yes/no figure (C-11: whether a lane goes by sea): kept as the text true or false, never as 1 or 0
        text, num = ("true" if v else "false"), None
    elif isinstance(v, int):
        text, num = str(v), Decimal(v)
    elif isinstance(v, float):
        num = Decimal(str(v))
        text = format(num, "f")
    elif isinstance(v, dict):  # a location: kept as its exact JSON text
        text, num = json.dumps(v, sort_keys=True, separators=(",", ":")), None
    elif isinstance(v, str):
        text, num = v, decimal_of(v)
    elif v is None:
        text = num = None
    else:
        raise FigureError(f"{path}: a figure's value must be text, a number, null or an object")
    reason = o.get("missing_reason")
    if "stale" in o and not isinstance(o["stale"], bool):
        raise FigureError(f"{path}: stale must be true or false, not {o['stale']!r}")
    if reason is not None and not isinstance(reason, str):
        raise FigureError(f"{path}: missing_reason must be text")
    if text is None and not reason and not answer_reason:
        raise FigureError(f"{path}: a missing figure must say why (missing_reason); it is never 0")
    conf = o.get("confidence")
    src = o.get("source") if isinstance(o.get("source"), dict) else {}
    return ParsedFigure(
        path=path, subject=subject, field=path.rsplit("/", 1)[-1], value_num=num, value_text=text, unit=o.get("unit"), currency=o.get("currency"),
        per=o.get("per"), method=o.get("method"), confidence=None if conf is None else (conf if isinstance(conf, str) else json.dumps(conf, sort_keys=True)),
        missing_reason=reason, unavailable_reason=answer_reason if text is None else None, stale=o.get("stale", False),
        source_id=src.get("id"), source_release=src.get("release"), source_as_of=None if src.get("as_of") is None else str(src["as_of"]),
        licence=src.get("licence"), display=src.get("display"), attribution=src.get("attribution"),
    )


def _text(o: dict, path: str) -> UntrustedText:
    t = o.get("text")
    if not isinstance(t, str) or o.get("untrusted") is not True:
        raise FigureError(f"{path}: text copied from a source must be {{text, untrusted: true}}")
    return UntrustedText(path, t[:MAX_TEXT])


def _walk(o: Any, path: str, subject: str | None, out: ParsedAnswer, answer_reason: str | None) -> None:
    if isinstance(o, dict):
        if is_figure(o):
            out.figures.append(_figure(o, path, subject, answer_reason))
            return
        subject = _subject_of(o, subject)
        for k, v in o.items():
            p = f"{path}/{k}"
            if k.endswith("_text") and isinstance(v, dict):
                out.texts.append(_text(v, p))
            elif isinstance(v, (dict, list)):
                _walk(v, p, subject, out, answer_reason)
    elif isinstance(o, list):
        for i, v in enumerate(o):
            _walk(v, f"{path}/{i}", subject, out, answer_reason)


def parse_envelope(body: bytes | str | dict) -> ParsedAnswer:
    doc = json.loads(body) if isinstance(body, (bytes, str)) else body
    if not isinstance(doc, dict) or "data" not in doc or "meta" not in doc:
        raise FigureError("An answer must be { data, meta }")
    meta = doc["meta"]
    if not isinstance(meta, dict):
        raise FigureError("meta must be an object")
    missing = [k for k in META_REQUIRED if k not in meta]
    if missing:
        raise FigureError(f"meta lacks {', '.join(missing)}")
    for flag in ("stale", "degraded"):
        if not isinstance(meta[flag], bool):
            raise FigureError(f"meta.{flag} must be true or false")
    pag = doc.get("pagination")
    if pag is not None and not (isinstance(pag, dict) and "next_cursor" in pag and "limit" in pag):
        raise FigureError("pagination must carry limit and next_cursor")
    out = ParsedAnswer(data=doc["data"], meta=meta, pagination=pag)
    reason = meta.get("unavailable_reason")
    _walk(doc["data"], "/data", None, out, reason)
    _walk(meta, "/meta", None, out, reason)
    return out

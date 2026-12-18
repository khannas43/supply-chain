"""Nothing secret reaches a log. Secrets and tokens are registered as they appear and removed from every Credibl log line."""

import logging

log = logging.getLogger("credibl")
_secrets: set[str] = set()


def register(value: str | None) -> None:
    if value and len(value) >= 4:
        _secrets.add(value)


def scrub(text: str) -> str:
    for s in sorted(_secrets, key=len, reverse=True):
        text = text.replace(s, "[redacted]")
    return text


class _Filter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.msg, record.args = scrub(record.getMessage()), None
        return True


log.addFilter(_Filter())

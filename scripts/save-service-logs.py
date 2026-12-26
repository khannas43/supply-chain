#!/usr/bin/env python3
"""Save the API and worker container logs with secrets removed: save-service-logs.py <out file>.

scripts/gate.sh calls this when a row has failed, before it recreates the containers and the logs are gone. Removed: every value
in .env whose name says password, secret, token or key, anything that looks like a token, and passwords inside URLs.
"""

import re
import subprocess
import sys
from pathlib import Path

SECRET_NAME = re.compile(r"PASSWORD|SECRET|TOKEN|KEY", re.I)
TOKEN_SHAPES = (
    re.compile(r"eyJ[\w-]+\.[\w-]+\.[\w-]*"),
    re.compile(r"(?i)(bearer\s+)[\w.~+/=-]+"),
    re.compile(r"(?i)((?:access_token|refresh_token|id_token|client_secret|password|api[_-]?key|x-api-key|token)[\"']?\s*[=:]\s*[\"']?)[^\s\"'&,}]+"),
    re.compile(r"(://[^/\s:@]+:)[^/\s@]+(?=@)"),
)


def env_secrets(path: Path) -> list[str]:
    if not path.is_file():
        return []
    values = []
    for line in path.read_text().splitlines():
        name, sep, value = line.partition("=")
        value = value.strip().strip("\"'")
        if sep and not name.lstrip().startswith("#") and SECRET_NAME.search(name) and len(value) >= 4:
            values.append(value)
    return sorted(values, key=len, reverse=True)


def clean(text: str, secrets: list[str]) -> str:
    for value in secrets:
        text = text.replace(value, "[removed]")
    for shape in TOKEN_SHAPES:
        text = shape.sub(lambda m: (m.group(1) if m.groups() else "") + "[removed]", text)
    return text


def main(out: str) -> None:
    root = Path(__file__).resolve().parent.parent
    logs = subprocess.run(["docker", "compose", "logs", "--no-color", "--timestamps", "api", "worker"], cwd=root, capture_output=True, text=True, errors="replace")
    Path(out).write_text(clean(logs.stdout + logs.stderr, env_secrets(root / ".env")))


if __name__ == "__main__":
    main(sys.argv[1])

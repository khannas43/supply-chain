"""Every HTTP route uses require_access unless it is in EXEMPT."""

from fastapi.routing import APIRoute

from app.access_rule import is_exempt
from app.main import app


def _uses_require_access(dependant) -> bool:
    if dependant is None:
        return False
    if getattr(getattr(dependant, "call", None), "__access_channel__", None):
        return True
    return any(_uses_require_access(dep) for dep in (dependant.dependencies or []))


def _all_routes(routes):
    for route in routes:
        yield route
        nested = getattr(route, "routes", None)
        if nested:
            yield from _all_routes(nested)


def test_every_route_uses_require_access_or_is_listed_exempt():
    offenders = []
    for route in _all_routes(app.routes):
        path = getattr(route, "path", None)
        if not path or is_exempt(path):
            continue
        if isinstance(route, APIRoute) and _uses_require_access(route.dependant):
            continue
        methods = ",".join(sorted(getattr(route, "methods", None) or [])) or type(route).__name__
        offenders.append(f"{methods} {path}")
    assert not offenders, "ungated routes (add require_access or list them in EXEMPT):\n" + "\n".join(offenders)

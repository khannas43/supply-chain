"""Dev-header identities whose username matches a seeded app_user row.

find_person looks up preferred_username / X-Actor-Id first, then display name.
Existing tests keep role.title() as the display name; the id is what matches.
"""

IDS = {
    "viewer": "executive.viewer",
    "analyst": "risk.analyst.a",
    "manager": "procurement.manager",
    "steward": "data.steward",
    "admin": "platform.admin",
}


def who(role, id_=None, name=None):
    return {
        "X-Actor-Id": id_ or IDS[role],
        "X-Actor-Name": name or role.title(),
        "X-Actor-Role": role,
    }

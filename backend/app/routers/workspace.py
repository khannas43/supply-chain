"""Shared documents, per-user workspace, original quote files and the audit trail.

The prototype screens used to keep all of this in the browser. Here it is kept in the database: the shared documents are checked
by the server and versioned (a stale save is refused), quote files are stored exactly as uploaded with their checksum, and every
change writes an audit event that cannot be edited or deleted.
"""

import hashlib
import json
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import audit, clock, docstore
from ..access_rule import require_access
from ..auth import Actor, current_actor, read_role, require_role
from ..deps import get_session
from ..models import AppDoc, AuditEvent, QuoteFile, UserDoc
from ..workspace_schemas import (
    DOC_MODELS, AuditEventOut, DocIn, DocKey, DocOut, QuoteFileIn, QuoteFileOut, WorkspaceIn,
)

router = APIRouter(prefix="/api", tags=["workspace"], dependencies=[Depends(require_access("api"))])
EXPORT = Depends(require_access("export"))

# who may change each shared document (the role matrix: Configuration, Data & quotes and Source health are for these roles)
EDITORS = ("analyst", "steward", "admin")
# who may read each one: scoring settings and quotes shape every comparison, so every role reads them; readiness is a team screen
READERS: dict[str, tuple[str, ...]] = {
    "settings": ("viewer", "analyst", "manager", "steward", "admin"),
    "quotes": ("viewer", "analyst", "manager", "steward", "admin"),
    "readiness": EDITORS,
}
AUDIT_PREFIX = {"settings": "settings.", "quotes": "quotes.", "readiness": "readiness."}


def _iso(d: datetime | None) -> str | None:
    return d.isoformat() if d else None


def _out(doc: AppDoc | None) -> DocOut:
    if doc is None:
        return DocOut(value=None, version=0)
    return DocOut(value=doc.value, version=doc.version, updatedAt=_iso(doc.updated_at), updatedBy=doc.updated_by)


@router.get("/state/{key}", response_model=DocOut)
def get_doc(key: DocKey, session: Session = Depends(get_session), actor: Actor | None = Depends(current_actor)) -> DocOut:
    if not actor.has(*READERS[key]):
        raise HTTPException(403, f"Requires one of: {', '.join(READERS[key])}")
    return _out(session.get(AppDoc, key))


@router.put("/state/{key}", response_model=DocOut)
def put_doc(key: DocKey, body: DocIn, session: Session = Depends(get_session), actor: Actor = Depends(require_role(*EDITORS))) -> DocOut:
    try:
        value = DOC_MODELS[key].model_validate(body.value).model_dump(mode="json", exclude_none=False)
    except ValidationError as exc:
        first = exc.errors()[0]
        raise HTTPException(422, f"{'.'.join(str(p) for p in first['loc']) or key}: {first['msg']}") from None
    for a in body.audit:
        if not a.event.startswith(AUDIT_PREFIX[key]):
            raise HTTPException(422, f"An audit event for {key} must start with {AUDIT_PREFIX[key]}")
    current = session.get(AppDoc, key, with_for_update=True)
    have = current.version if current else 0
    changed = "Someone else changed {key} (version {have}). Reload and try again"
    if body.version != have:
        raise HTTPException(409, changed.format(key=key, have=have))
    now = clock.now()
    if current is None:
        if not docstore.insert_first(session, AppDoc, key=key, value=value, version=1, updated_at=now, updated_by=actor.name):
            raise HTTPException(409, changed.format(key=key, have=session.get(AppDoc, key).version))
        new_version = 1
    else:
        current.value, current.version, current.updated_at, current.updated_by = value, have + 1, now, actor.name
        new_version = have + 1
    for a in body.audit:
        audit.record(session, actor.name, a.event, key, a.detail)
    session.commit()
    return DocOut(value=value, version=new_version, updatedAt=now.isoformat(), updatedBy=actor.name)


# ---- the signed-in user's own workspace: requirement, selected suppliers, weightings, scenario ----


@router.get("/me/workspace", response_model=DocOut)
def get_workspace(session: Session = Depends(get_session), actor: Actor = Depends(current_actor)) -> DocOut:
    doc = session.get(UserDoc, (actor.id, "workspace"))
    return DocOut(value=doc.value if doc else None, version=1 if doc else 0, updatedAt=_iso(doc.updated_at) if doc else None)


@router.put("/me/workspace", response_model=DocOut)
def put_workspace(body: WorkspaceIn, session: Session = Depends(get_session), actor: Actor = Depends(current_actor)) -> DocOut:
    if len(json.dumps(body.value)) > 20_000:
        raise HTTPException(413, "The workspace is too large")
    now = clock.now()
    doc = session.get(UserDoc, (actor.id, "workspace"))
    if doc is None and not docstore.insert_first(session, UserDoc, user_id=actor.id, key="workspace", value=body.value, updated_at=now):
        doc = session.get(UserDoc, (actor.id, "workspace"), with_for_update=True)
    if doc is not None:
        doc.value, doc.updated_at = body.value, now
    session.commit()
    return DocOut(value=body.value, version=1, updatedAt=now.isoformat())


# ---- original quote files ----


def _file_out(f: QuoteFile) -> QuoteFileOut:
    return QuoteFileOut(id=f.id, fileName=f.file_name, sha256=f.sha256, sizeBytes=f.size_bytes, accepted=f.accepted,
                        rejected=f.rejected, uploadedBy=f.uploaded_by, uploadedAt=f.uploaded_at.isoformat())


@router.post("/quote-files", response_model=QuoteFileOut, status_code=201)
def store_quote_file(body: QuoteFileIn, session: Session = Depends(get_session), actor: Actor = Depends(require_role(*EDITORS))) -> QuoteFileOut:
    """Keep the file exactly as it came, with a checksum the server computed. It cannot be changed afterwards."""
    data = body.text.encode("utf-8")
    f = QuoteFile(file_name=body.fileName, sha256=hashlib.sha256(data).hexdigest(), size_bytes=len(data), content=data,
                  mapping_version=body.mappingVersion, accepted=body.accepted, rejected=body.rejected,
                  uploaded_by=actor.name, uploaded_at=clock.now())
    session.add(f)
    session.flush()
    audit.record(session, actor.name, "quotes.file_stored", "quotes", json.dumps({"fileId": f.id, "file": f.file_name, "sha256": f.sha256}))
    session.commit()
    return _file_out(f)


@router.get("/quote-files", response_model=list[QuoteFileOut])
def list_quote_files(session: Session = Depends(get_session), _a: Actor = Depends(require_role(*EDITORS))) -> list[QuoteFileOut]:
    return [_file_out(f) for f in session.scalars(select(QuoteFile).order_by(QuoteFile.id.desc()).limit(100))]


@router.get("/quote-files/{file_id}/content", dependencies=[EXPORT])
def quote_file_content(file_id: int, session: Session = Depends(get_session), _a: Actor = Depends(require_role(*EDITORS))) -> Response:
    f = session.get(QuoteFile, file_id)
    if f is None:
        raise HTTPException(404, f"Quote file {file_id} not found")
    return Response(f.content, media_type="text/csv", headers={"X-Content-SHA256": f.sha256, "Content-Disposition": f'attachment; filename="{f.file_name}"'})


# ---- the audit trail ----


@router.get("/audit", response_model=list[AuditEventOut])
def list_audit(
    ref: str | None = Query(None, max_length=100), limit: int = Query(200, ge=1, le=500),
    session: Session = Depends(get_session), _a: Actor | None = Depends(read_role("analyst", "steward", "admin")),
) -> list[AuditEventOut]:
    """Newest first. Open to the roles that can change settings, so each of them can see what was changed and by whom."""
    q = select(AuditEvent).order_by(AuditEvent.id.desc()).limit(limit)
    if ref:
        q = q.where(AuditEvent.ref == ref)
    return [AuditEventOut(id=e.id, at=e.at.isoformat(), actor=e.actor, event=e.event, ref=e.ref, detail=e.detail) for e in session.scalars(q)]

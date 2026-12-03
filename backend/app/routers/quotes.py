"""Client quotes, the load log, and the original uploaded file."""

import base64
import hashlib
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import chain, clock, docstore
from ..access_rule import require_access
from ..auth import Actor, current_actor, require_capability
from ..deps import get_session
from ..models import QuoteFile
from ..workspace_schemas import Quote

router = APIRouter(prefix="/api/quotes", tags=["quotes"])
API = Depends(require_access("api"))
EXPORT = Depends(require_access("export"))
KEY = "quotes"
EDITORS = require_capability("data.import", "config.edit")
EMPTY: dict[str, Any] = {"quotes": {}, "meta": {}, "log": []}


class CandidateIn(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str | None = None
    name: str | None = None


class RowIn(BaseModel):
    model_config = ConfigDict(extra="ignore")
    line: int
    raw: dict[str, str] = Field(default_factory=dict)
    status: Literal["accepted", "warning", "rejected"]
    messages: list[str] = Field(default_factory=list)
    supplierId: str | None = None
    quote: dict[str, Any] | None = None
    candidates: list[CandidateIn] = Field(default_factory=list)


class CommitIn(BaseModel):
    model_config = ConfigDict(extra="ignore")
    fileName: str = Field(min_length=1, max_length=300)
    text: str | None = Field(default=None, max_length=2_000_000)
    contentBase64: str | None = None
    mappingVersion: str = Field(default="quote-template v2", max_length=60)
    rows: list[RowIn]


class IdIn(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(min_length=1, max_length=60)


def _state(value: dict | None) -> dict[str, Any]:
    if not value:
        return {"quotes": {}, "meta": {}, "log": []}
    return {"quotes": dict(value.get("quotes") or {}), "meta": dict(value.get("meta") or {}), "log": list(value.get("log") or [])}


def _view(value: dict | None, version: int) -> dict[str, Any]:
    return {**_state(value), "version": version}


def _bytes(body: CommitIn) -> tuple[bytes, str]:
    if body.contentBase64:
        try:
            data = base64.b64decode(body.contentBase64, validate=True)
        except Exception as exc:
            raise HTTPException(422, "The quote file could not be read.") from exc
    elif body.text is not None:
        data = body.text.encode("utf-8")
    else:
        raise HTTPException(422, "A quote file is required.")
    if not data:
        raise HTTPException(422, "A quote file is required.")
    if len(data) > 2_000_000:
        raise HTTPException(422, "The file is larger than 2 MB. Split it or remove unused sheets.")
    media = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" if body.fileName.lower().endswith(".xlsx") else "text/csv"
    return data, media


def _row_out(row: RowIn, quote: dict | None) -> dict[str, Any]:
    return {
        "line": row.line,
        "raw": row.raw,
        "status": row.status,
        "messages": row.messages,
        "supplierId": row.supplierId,
        "quote": quote,
        "candidates": [c.model_dump(exclude_none=True) for c in row.candidates],
    }


@router.get("", dependencies=[API])
def get_quotes(session: Session = Depends(get_session), _actor: Actor = Depends(current_actor)) -> dict:
    value, version = docstore.read(session, KEY)
    return _view(value, version)


@router.put("", dependencies=[API])
def put_quotes(body: dict, session: Session = Depends(get_session), actor: Actor = Depends(EDITORS)) -> dict:
    """Replace the shared quote document. Used when a browser still holds a copy and the server has none."""
    if not isinstance(body, dict) or not isinstance(body.get("quotes", {}), dict) or not isinstance(body.get("meta", {}), dict) or not isinstance(body.get("log", []), list):
        raise HTTPException(422, "The quote document is not valid.")
    saved = {"quotes": body.get("quotes") or {}, "meta": body.get("meta") or {}, "log": list(body.get("log") or [])[:100]}
    version = docstore.write(session, KEY, saved, actor.name)
    session.commit()
    return _view(saved, version)


@router.post("/commit", dependencies=[API])
def commit_quotes(payload: dict, session: Session = Depends(get_session), actor: Actor = Depends(EDITORS)) -> dict:
    try:
        body = CommitIn.model_validate(payload)
    except ValidationError as exc:
        raise HTTPException(422, "The quote file could not be read.") from exc
    data, media = _bytes(body)
    stored_rows = []
    accepted_rows = []
    for row in body.rows:
        quote = None
        if row.quote is not None:
            try:
                quote = Quote.model_validate(row.quote).model_dump(exclude_none=True)
            except ValidationError as exc:
                raise HTTPException(422, f"Line {row.line}: the quote is not valid.") from exc
        stored_rows.append(_row_out(row, quote))
        if row.status != "rejected" and row.supplierId and quote is not None:
            accepted_rows.append((row.supplierId, quote))
    current, _version = docstore.read(session, KEY)
    state = _state(current)
    at = clock.now().isoformat()
    for supplier_id, quote in accepted_rows:
        state["quotes"][supplier_id] = quote
        state["meta"][supplier_id] = {"file": body.fileName, "loadedAt": at, "by": actor.name}
    rejected = len(body.rows) - len(accepted_rows)
    entry = {"at": at, "by": actor.name, "file": body.fileName, "accepted": len(accepted_rows), "rejected": rejected}
    state["log"] = [entry, *state["log"]][:100]
    chain.quote_event(session, entry)
    file = QuoteFile(
        file_name=body.fileName, sha256=hashlib.sha256(data).hexdigest(), size_bytes=len(data), content=data,
        mapping_version=body.mappingVersion, accepted=len(accepted_rows), rejected=rejected, uploaded_by=actor.name,
        uploaded_at=clock.now(), media_type=media, rows=stored_rows,
    )
    session.add(file)
    version = docstore.write(session, KEY, state, actor.name)
    session.commit()
    return {**_view(state, version), "fileId": file.id, "sha256": file.sha256}


@router.post("/remove", dependencies=[API])
def remove_quote(body: IdIn, session: Session = Depends(get_session), actor: Actor = Depends(EDITORS)) -> dict:
    current, _version = docstore.read(session, KEY)
    state = _state(current)
    state["quotes"][body.id] = None
    state["meta"].pop(body.id, None)
    at = clock.now().isoformat()
    note = f"Removed the quote for {body.id}; price falls back to the indicative reference"
    entry = {"at": at, "by": actor.name, "file": "–", "accepted": 0, "rejected": 0, "note": note}
    state["log"] = [entry, *state["log"]][:100]
    chain.quote_event(session, entry)
    version = docstore.write(session, KEY, state, actor.name)
    session.commit()
    return _view(state, version)


@router.post("/reset", dependencies=[API])
def reset_quotes(session: Session = Depends(get_session), actor: Actor = Depends(EDITORS)) -> dict:
    at = clock.now().isoformat()
    state = {
        "quotes": {}, "meta": {},
        "log": [{"at": at, "by": actor.name, "file": "–", "accepted": 0, "rejected": 0, "note": "Reset to the preloaded representative sample"}],
    }
    chain.quote_event(session, state["log"][0])
    version = docstore.write(session, KEY, state, actor.name)
    session.commit()
    return _view(state, version)


@router.get("/files/{file_id}", dependencies=[API])
def quote_file(file_id: int, session: Session = Depends(get_session), _actor: Actor = Depends(current_actor)) -> dict:
    row = session.get(QuoteFile, file_id)
    if row is None:
        raise HTTPException(404, f"Quote file {file_id} not found")
    return {
        "id": row.id, "fileName": row.file_name, "sha256": row.sha256, "sizeBytes": row.size_bytes,
        "accepted": row.accepted, "rejected": row.rejected, "uploadedBy": row.uploaded_by,
        "uploadedAt": row.uploaded_at.isoformat(), "mediaType": row.media_type, "rows": row.rows or [],
    }


@router.get("/files/{file_id}/content", dependencies=[EXPORT])
def quote_file_content(file_id: int, session: Session = Depends(get_session), _actor: Actor = Depends(current_actor)) -> Response:
    row = session.get(QuoteFile, file_id)
    if row is None:
        raise HTTPException(404, f"Quote file {file_id} not found")
    return Response(row.content, media_type=row.media_type or "text/csv", headers={"X-Content-SHA256": row.sha256})


@router.get("/files", dependencies=[API])
def list_files(session: Session = Depends(get_session), _actor: Actor = Depends(current_actor)) -> list[dict]:
    rows = session.scalars(select(QuoteFile).order_by(QuoteFile.id.desc()).limit(100))
    return [{"id": row.id, "fileName": row.file_name, "sha256": row.sha256, "accepted": row.accepted, "rejected": row.rejected} for row in rows]

"""Reads the figures out of a collected Credibl answer. Called by the worker for the Credibl sources; the pipeline does the rest."""

from sqlalchemy import delete
from sqlalchemy.orm import Session

from ..models import CreditblFigure, Ingestion
from .parse import parse_envelope
from .products import SOURCE_IDS

MAPPING_VERSION = "credibl draft-0.1 (figures)"


def is_credibl_source(source_id: str) -> bool:
    return source_id in SOURCE_IDS


def process_ingestion(session: Session, ing: Ingestion, body: bytes) -> int:
    """Parse the answer and keep its figures. Safe to run twice: the figures of this ingestion are replaced. Raises FigureError on a broken answer."""
    parsed = parse_envelope(body)
    session.execute(delete(CreditblFigure).where(CreditblFigure.ingestion_id == ing.id))
    session.add_all([
        CreditblFigure(
            ingestion_id=ing.id, path=f.path[:300], subject=(f.subject or None) and f.subject[:100], field=f.field[:80], value_num=f.value_num,
            value_text=f.value_text, unit=f.unit, currency=f.currency, per=f.per, method=f.method, confidence=f.confidence,
            missing_reason=f.missing_reason, unavailable_reason=f.unavailable_reason, stale=f.stale, source_id=f.source_id,
            source_release=f.source_release, source_as_of=f.source_as_of, licence=f.licence, display=f.display, attribution=f.attribution,
        )
        for f in parsed.figures
    ])
    session.flush()
    return len(parsed.figures)

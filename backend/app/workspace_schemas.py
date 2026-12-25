"""Shapes of the shared documents the browser keeps on the server. The server checks them, so a bad value cannot be saved
whatever the browser sends."""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

DIMENSIONS = ("price", "security", "logistics", "geo")


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Weights(_Strict):
    price: int = Field(ge=0, le=100)
    security: int = Field(ge=0, le=100)
    logistics: int = Field(ge=0, le=100)
    geo: int = Field(ge=0, le=100)

    @model_validator(mode="after")
    def total_100(self) -> "Weights":
        if self.price + self.security + self.logistics + self.geo != 100:
            raise ValueError("weights must total 100")
        return self


class Profile(_Strict):
    id: str = Field(min_length=1, max_length=60)
    label: str = Field(min_length=1, max_length=60)
    weights: Weights


class SettingsDoc(_Strict):
    comparisonLimit: int | None = None
    capRule: int | None = None
    greenBelow: float = Field(ge=1, le=5)
    redAbove: float = Field(ge=1, le=5)
    minCoverage: float = Field(ge=0.5, le=1)
    priceGoodPct: float = Field(gt=0, lt=5)
    priceBadPct: float = Field(gt=0, lt=5)
    weightMin: int = Field(ge=0, le=100)
    weightMax: int = Field(ge=0, le=100)
    weights: Weights
    profiles: list[Profile] = Field(max_length=20)
    worldMonitorTier: Literal["unconfirmed", "business"]

    @field_validator("comparisonLimit")
    @classmethod
    def cap_bounds(cls, v: int | None) -> int | None:
        if v is None:
            return v
        if v < 2 or v > 1000:
            raise ValueError("comparison cap out of range")
        return v

    @model_validator(mode="after")
    def consistent(self) -> "SettingsDoc":
        if self.greenBelow >= self.redAbove:
            raise ValueError("green must be below red")
        if self.priceGoodPct >= self.priceBadPct:
            raise ValueError("the best-score price level must be below the worst-score level")
        if self.weightMin > self.weightMax:
            raise ValueError("the least weight cannot exceed the most")
        for w in [self.weights, *(p.weights for p in self.profiles)]:
            for d in DIMENSIONS:
                if not self.weightMin <= getattr(w, d) <= self.weightMax:
                    raise ValueError(f"a weighting for {d} is outside the allowed range")
        if len({p.label.strip().lower() for p in self.profiles}) != len(self.profiles):
            raise ValueError("two profiles have the same name")
        return self


class Fx(_Strict):
    currency: str = Field(min_length=3, max_length=3)
    rate: float = Field(gt=0)
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


class Split(_Strict):
    freightUsd: float = Field(ge=0)
    insuranceUsd: float = Field(ge=0)
    handlingUsd: float = Field(ge=0)


class Quote(_Strict):
    priceUsdPerT: float = Field(gt=0)
    freightUsd: float = Field(ge=0)
    tariffPct: float = Field(ge=0, le=100)
    leadWeeks: float = Field(gt=0)
    quotedOn: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    insuranceUsd: float | None = Field(default=None, ge=0)
    handlingUsd: float | None = Field(default=None, ge=0)
    split: Split | None = None
    paymentTerms: str | None = Field(default=None, max_length=200)
    fx: Fx | None = None
    # the supplier's own assay: WO3 content as a share above 0 and up to 1; absent means the requirement's assay or the minimum specification
    assay: float | None = Field(default=None, gt=0, le=1)
    missing: list[Literal["freight", "insurance", "handling", "tariff"]] | None = None


class QuoteMeta(_Strict):
    file: str = Field(max_length=300)
    loadedAt: str
    by: str = Field(max_length=200)
    fileId: int | None = None


class QuotesDoc(_Strict):
    quotes: dict[str, Quote | None]  # None: the quote was removed, so the price falls back to the reference
    meta: dict[str, QuoteMeta]

    @field_validator("quotes", "meta")
    @classmethod
    def sane_keys(cls, v: dict) -> dict:
        if len(v) > 500 or any(not k or len(k) > 60 for k in v):
            raise ValueError("too many suppliers or a bad supplier id")
        return v


class ReadyItem(_Strict):
    status: Literal["awaiting", "received", "confirmed", "blocked"]
    note: str = Field(default="", max_length=500)
    by: str | None = Field(default=None, max_length=200)
    at: str | None = None


class ReadinessDoc(_Strict):
    items: dict[str, ReadyItem]

    @field_validator("items")
    @classmethod
    def sane_keys(cls, v: dict) -> dict:
        if len(v) > 100 or any(not k or len(k) > 60 for k in v):
            raise ValueError("too many items or a bad item id")
        return v


class AuditIn(_Strict):
    event: str = Field(min_length=3, max_length=100, pattern=r"^[a-z]+\.[a-z_]+$")
    detail: str = Field(default="", max_length=4000)


class DocIn(_Strict):
    value: dict[str, Any]
    version: int = Field(ge=0)  # the version the browser last saw; 0 when there is none yet
    audit: list[AuditIn] = Field(default_factory=list, max_length=50)


class DocOut(BaseModel):
    value: dict[str, Any] | None
    version: int
    updatedAt: str | None = None
    updatedBy: str | None = None


class QuoteFileIn(_Strict):
    fileName: str = Field(min_length=1, max_length=300)
    text: str = Field(max_length=2_000_000)
    accepted: int = Field(ge=0)
    rejected: int = Field(ge=0)
    mappingVersion: str = Field(max_length=60)


class QuoteFileOut(BaseModel):
    id: int
    fileName: str
    sha256: str
    sizeBytes: int
    accepted: int
    rejected: int
    uploadedBy: str
    uploadedAt: str


class WorkspaceIn(_Strict):
    value: dict[str, Any]


class AuditEventOut(BaseModel):
    id: int
    at: str
    actor: str
    event: str
    ref: str
    detail: str


DocKey = Literal["settings", "quotes", "readiness"]
DOC_MODELS: dict[str, type[BaseModel]] = {"settings": SettingsDoc, "quotes": QuotesDoc, "readiness": ReadinessDoc}

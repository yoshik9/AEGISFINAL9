"""
AEGIS — GenericTelemetryRecord
==============================
A source-independent schema that wraps any telemetry input
(CSV / JSON / XLSX / live host) into a single common structure.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Dict, List, Optional

import pandas as pd


@dataclass
class GenericTelemetryRecord:
    """
    Unified telemetry envelope that is source-agnostic.

    Attributes
    ----------
    record_id   : Unique identifier for this record batch.
    source      : Origin label, e.g. "csv", "json", "xlsx", "live".
    timestamp   : When the record was created.
    raw_df      : The underlying DataFrame (rows × features).
    features    : Column names present in raw_df.
    metadata    : Free-form dict carrying extra info (filename, shape, etc.).
    """

    record_id: str = field(default_factory=lambda: str(uuid.uuid4()))
    source: str = "unknown"
    timestamp: datetime = field(default_factory=datetime.utcnow)
    raw_df: pd.DataFrame = field(default_factory=pd.DataFrame)
    features: List[str] = field(default_factory=list)
    metadata: Dict[str, Any] = field(default_factory=dict)

    # ------------------------------------------------------------------
    # Factory helpers
    # ------------------------------------------------------------------

    @classmethod
    def from_dataframe(
        cls,
        df: pd.DataFrame,
        source: str = "file",
        metadata: Optional[Dict[str, Any]] = None,
    ) -> "GenericTelemetryRecord":
        """Wrap an existing DataFrame into a GenericTelemetryRecord."""
        return cls(
            source=source,
            raw_df=df.copy(),
            features=list(df.columns),
            metadata=metadata or {},
        )

    @classmethod
    def from_live(
        cls,
        metrics: Dict[str, Any],
        metadata: Optional[Dict[str, Any]] = None,
    ) -> "GenericTelemetryRecord":
        """
        Wrap a single live telemetry snapshot (dict of metric → value)
        into a single-row GenericTelemetryRecord.
        """
        df = pd.DataFrame([metrics])
        return cls(
            source="live",
            raw_df=df,
            features=list(df.columns),
            metadata=metadata or {},
        )

    # ------------------------------------------------------------------
    # Serialisation
    # ------------------------------------------------------------------

    def to_dict(self) -> Dict[str, Any]:
        """Return a JSON-serialisable representation (without the DataFrame)."""
        return {
            "record_id": self.record_id,
            "source": self.source,
            "timestamp": self.timestamp.isoformat(),
            "features": self.features,
            "shape": list(self.raw_df.shape),
            "metadata": self.metadata,
        }

    def __repr__(self) -> str:
        return (
            f"GenericTelemetryRecord(source={self.source!r}, "
            f"shape={self.raw_df.shape}, id={self.record_id[:8]})"
        )

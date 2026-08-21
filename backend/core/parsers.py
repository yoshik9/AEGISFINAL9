"""
AEGIS — Format Parsers
======================
Convert CSV / JSON / XLSX files (or raw dicts from live telemetry)
into a GenericTelemetryRecord.  No schema changes are made — the
original columns are preserved exactly.
"""

from __future__ import annotations

import io
import json
import os
from pathlib import Path
from typing import Any, Dict, Union

import pandas as pd

from core.telemetry_record import GenericTelemetryRecord


# ---------------------------------------------------------------------------
# Public parse dispatcher
# ---------------------------------------------------------------------------

def parse_file(
    file_obj,
    filename: str,
) -> GenericTelemetryRecord:
    """
    Auto-detect format from the filename extension and return a
    GenericTelemetryRecord.

    Parameters
    ----------
    file_obj : file-like object (from Flask request.files)
    filename : original filename string
    """
    ext = Path(filename).suffix.lower()

    if ext == ".csv":
        return _parse_csv(file_obj, filename)
    elif ext == ".json":
        return _parse_json(file_obj, filename)
    elif ext in (".xlsx", ".xls"):
        return _parse_xlsx(file_obj, filename)
    else:
        raise ValueError(
            f"Unsupported file format '{ext}'. "
            "AEGIS accepts CSV, JSON, and XLSX/XLS files."
        )


def parse_live(metrics: Dict[str, Any]) -> GenericTelemetryRecord:
    """
    Wrap a psutil live-telemetry dict into a GenericTelemetryRecord.

    Parameters
    ----------
    metrics : dict of metric_name → numeric value
    """
    return GenericTelemetryRecord.from_live(
        metrics=metrics,
        metadata={"source_detail": "psutil_host_collector"},
    )


# ---------------------------------------------------------------------------
# Format-specific parsers
# ---------------------------------------------------------------------------

def _parse_csv(file_obj, filename: str) -> GenericTelemetryRecord:
    """Parse a CSV file into a GenericTelemetryRecord."""
    try:
        content = file_obj.read()
        df = pd.read_csv(io.BytesIO(content))
    except Exception as exc:
        raise ValueError(f"Failed to parse CSV '{filename}': {exc}") from exc

    return GenericTelemetryRecord.from_dataframe(
        df=df,
        source="csv",
        metadata={
            "filename": filename,
            "original_shape": list(df.shape),
        },
    )


def _parse_json(file_obj, filename: str) -> GenericTelemetryRecord:
    """
    Parse a JSON file into a GenericTelemetryRecord.
    Supports:
      - Array of objects: [{...}, {...}]
      - Pandas orient='records', orient='columns', orient='index'
      - Nested single object with list values (columnar)
    """
    try:
        content = file_obj.read()
        raw = json.loads(content)
    except Exception as exc:
        raise ValueError(f"Failed to read JSON '{filename}': {exc}") from exc

    try:
        if isinstance(raw, list):
            df = pd.DataFrame(raw)
        elif isinstance(raw, dict):
            df = pd.DataFrame(raw)
        else:
            raise ValueError("JSON root must be a list or object.")
    except Exception as exc:
        raise ValueError(f"Failed to build DataFrame from JSON '{filename}': {exc}") from exc

    return GenericTelemetryRecord.from_dataframe(
        df=df,
        source="json",
        metadata={
            "filename": filename,
            "original_shape": list(df.shape),
        },
    )


def _parse_xlsx(file_obj, filename: str) -> GenericTelemetryRecord:
    """Parse the first sheet of an XLSX/XLS file."""
    try:
        content = file_obj.read()
        df = pd.read_excel(io.BytesIO(content), sheet_name=0, engine="openpyxl")
    except Exception as exc:
        raise ValueError(f"Failed to parse XLSX '{filename}': {exc}") from exc

    return GenericTelemetryRecord.from_dataframe(
        df=df,
        source="xlsx",
        metadata={
            "filename": filename,
            "original_shape": list(df.shape),
        },
    )

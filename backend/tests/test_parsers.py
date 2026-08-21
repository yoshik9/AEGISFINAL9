"""
AEGIS Tests — Parsers
"""
import io
import json
import pytest
import pandas as pd

import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent.parent))

from core.parsers import parse_file, parse_live
from core.telemetry_record import GenericTelemetryRecord


# ── Helpers ────────────────────────────────────────────────────────────────

def _make_csv_bytes(df: pd.DataFrame) -> io.BytesIO:
    buf = io.BytesIO()
    df.to_csv(buf, index=False)
    buf.seek(0)
    return buf


def _make_json_bytes(data) -> io.BytesIO:
    buf = io.BytesIO(json.dumps(data).encode())
    buf.seek(0)
    return buf


def _make_xlsx_bytes(df: pd.DataFrame) -> io.BytesIO:
    buf = io.BytesIO()
    df.to_excel(buf, index=False, engine="openpyxl")
    buf.seek(0)
    return buf


# ── CSV ────────────────────────────────────────────────────────────────────

class TestCSVParser:
    def test_basic_csv(self):
        df = pd.DataFrame({"a": [1, 2, 3], "b": [4.0, 5.0, 6.0], "label": ["x", "y", "x"]})
        record = parse_file(_make_csv_bytes(df), "test.csv")
        assert isinstance(record, GenericTelemetryRecord)
        assert record.source == "csv"
        assert record.raw_df.shape == (3, 3)
        assert list(record.features) == ["a", "b", "label"]

    def test_csv_with_missing(self):
        df = pd.DataFrame({"x": [1, None, 3], "y": [None, 2, None]})
        record = parse_file(_make_csv_bytes(df), "missing.csv")
        assert record.raw_df.isnull().sum().sum() > 0

    def test_bad_extension_raises(self):
        buf = io.BytesIO(b"a,b\n1,2")
        with pytest.raises(ValueError, match="Unsupported file format"):
            parse_file(buf, "data.txt")


# ── JSON ────────────────────────────────────────────────────────────────────

class TestJSONParser:
    def test_array_of_objects(self):
        data = [{"a": 1, "b": 2}, {"a": 3, "b": 4}]
        record = parse_file(_make_json_bytes(data), "data.json")
        assert record.source == "json"
        assert record.raw_df.shape == (2, 2)

    def test_columnar_dict(self):
        data = {"a": [1, 2, 3], "b": [4, 5, 6]}
        record = parse_file(_make_json_bytes(data), "col.json")
        assert record.raw_df.shape == (3, 2)

    def test_bad_json_raises(self):
        buf = io.BytesIO(b"not valid json{{")
        with pytest.raises(ValueError, match="Failed to read JSON"):
            parse_file(buf, "bad.json")


# ── XLSX ────────────────────────────────────────────────────────────────────

class TestXLSXParser:
    def test_basic_xlsx(self):
        df = pd.DataFrame({"col1": [10, 20], "col2": ["a", "b"]})
        record = parse_file(_make_xlsx_bytes(df), "test.xlsx")
        assert record.source == "xlsx"
        assert record.raw_df.shape == (2, 2)


# ── Live ────────────────────────────────────────────────────────────────────

class TestLiveParser:
    def test_live_record(self):
        metrics = {"cpu_percent": 45.2, "memory_percent": 67.1}
        record = parse_live(metrics)
        assert record.source == "live"
        assert record.raw_df.shape == (1, 2)
        assert "cpu_percent" in record.features

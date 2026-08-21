"""
AEGIS Tests — Flask API Endpoints
"""
import io
import json
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent.parent))

import pandas as pd
import pytest

from app import app as flask_app


@pytest.fixture
def client():
    flask_app.config["TESTING"] = True
    with flask_app.test_client() as c:
        yield c


def _csv_bytes(df: pd.DataFrame) -> io.BytesIO:
    buf = io.BytesIO()
    df.to_csv(buf, index=False)
    buf.seek(0)
    return buf


class TestHealthEndpoint:
    def test_health(self, client):
        resp = client.get("/api/health")
        assert resp.status_code == 200
        data = resp.get_json()
        assert data["status"] == "ok"


class TestUploadEndpoint:
    def test_upload_csv_classification(self, client):
        import numpy as np
        np.random.seed(1)
        n = 100
        df = pd.DataFrame({
            "feature_a": np.random.randn(n),
            "feature_b": np.random.randn(n),
            "label": np.random.choice(["A", "B", "C"], n),
        })
        data = {"file": (io.BytesIO(df.to_csv(index=False).encode()), "test.csv")}
        resp = client.post("/api/upload", data=data, content_type="multipart/form-data")
        assert resp.status_code == 200
        result = resp.get_json()
        assert result["status"] == "success"
        assert "model" in result
        assert "diagnosis" in result
        assert "recommendations" in result

    def test_upload_no_file_returns_400(self, client):
        resp = client.post("/api/upload")
        assert resp.status_code == 400

    def test_upload_bad_extension_returns_400(self, client):
        buf = io.BytesIO(b"a,b\n1,2")
        data = {"file": (buf, "bad.txt")}
        resp = client.post("/api/upload", data=data, content_type="multipart/form-data")
        assert resp.status_code == 400

    def test_upload_json_file(self, client):
        payload = [{"x": 1, "y": 2, "label": "a"}, {"x": 3, "y": 4, "label": "b"}] * 20
        buf = io.BytesIO(json.dumps(payload).encode())
        data = {"file": (buf, "data.json")}
        resp = client.post("/api/upload", data=data, content_type="multipart/form-data")
        assert resp.status_code == 200


class TestAlertsEndpoint:
    def test_get_alerts(self, client):
        resp = client.get("/api/alerts")
        assert resp.status_code == 200
        data = resp.get_json()
        assert "alerts" in data
        assert isinstance(data["alerts"], list)

    def test_clear_alerts(self, client):
        resp = client.post("/api/alerts/clear")
        assert resp.status_code == 200


class TestLiveSnapshot:
    def test_snapshot_returns_metrics(self, client):
        resp = client.get("/api/live/snapshot")
        assert resp.status_code == 200
        data = resp.get_json()
        assert "metrics" in data

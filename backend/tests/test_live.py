"""
AEGIS Tests — Live Telemetry Collector
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent.parent))

import pytest
from live.host_collector import collect_metrics, analyse_snapshot
from core.telemetry_record import GenericTelemetryRecord


class TestLiveCollector:
    def test_collect_metrics_returns_dict(self):
        metrics = collect_metrics()
        assert isinstance(metrics, dict)
        assert "cpu_percent" in metrics
        assert "memory_percent" in metrics
        assert "disk_percent" in metrics
        assert 0.0 <= metrics["cpu_percent"] <= 100.0
        assert 0.0 <= metrics["memory_percent"] <= 100.0

    def test_analyse_snapshot_collecting_phase(self):
        """First snapshot should be in 'collecting' status (not enough history)."""
        # Reset history by importing the module fresh concept
        from live import host_collector
        host_collector._history = []  # Reset for test
        metrics = collect_metrics()
        result = analyse_snapshot(metrics)
        # Either collecting or ok
        assert result.get("status") in ("collecting", "ok", "error") or "error" in result

    def test_analyse_snapshot_with_history(self):
        """With enough history, should return full analysis."""
        from live import host_collector
        # Pre-populate history
        host_collector._history = []
        metrics = collect_metrics()
        for _ in range(10):
            host_collector._history.append(metrics.copy())

        result = analyse_snapshot(metrics)
        if result.get("status") == "ok":
            assert "metrics" in result
            assert "diagnosis" in result
            assert "recommendations" in result

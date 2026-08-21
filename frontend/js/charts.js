/**
 * AEGIS — Chart Utilities
 * High-performance wrappers around Chart.js for sparklines, model comparisons,
 * feature importance breakdown, real-time multi-metric trends, and anomaly timelines.
 */

const CHART_COLORS = {
  blue:    { line: "#3b82f6", fill: "rgba(59,130,246,0.12)" },
  green:   { line: "#10b981", fill: "rgba(16,185,129,0.12)" },
  amber:   { line: "#f59e0b", fill: "rgba(245,158,11,0.12)"  },
  red:     { line: "#ef4444", fill: "rgba(239,68,68,0.12)"   },
  indigo:  { line: "#6366f1", fill: "rgba(99,102,241,0.12)"  },
  purple:  { line: "#8b5cf6", fill: "rgba(139,92,246,0.12)"  },
};

const MAX_SPARKLINE_POINTS = 30;

const Charts = {
  _instances: {},

  /**
   * Create or update a sparkline chart.
   */
  updateSparkline(canvasId, colorKey, newValue, label = "") {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;

    const color = CHART_COLORS[colorKey] || CHART_COLORS.blue;

    if (this._instances[canvasId]) {
      const chart = this._instances[canvasId];
      const dataset = chart.data.datasets[0];
      dataset.data.push(newValue);
      if (dataset.data.length > MAX_SPARKLINE_POINTS) dataset.data.shift();
      chart.data.labels.push("");
      if (chart.data.labels.length > MAX_SPARKLINE_POINTS) chart.data.labels.shift();
      chart.update("none");
      return;
    }

    const ctx = canvas.getContext("2d");
    const chart = new Chart(ctx, {
      type: "line",
      data: {
        labels: [""],
        datasets: [{
          label,
          data: [newValue],
          borderColor: color.line,
          backgroundColor: color.fill,
          borderWidth: 2,
          pointRadius: 0,
          fill: true,
          tension: 0.35,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        scales: {
          x: { display: false },
          y: { display: false, min: 0, suggestedMax: 100 },
        },
        elements: { line: { borderCapStyle: "round" } },
      },
    });

    this._instances[canvasId] = chart;
  },

  /**
   * Render Model Comparison Bar Chart (Upload & Analyze).
   */
  renderModelComparison(canvasId, allScores = {}, bestModelName = "") {
    this.destroy(canvasId);
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;

    const labels = Object.keys(allScores);
    if (!labels.length) return;

    // Extract primary score metric
    const firstObj = Object.values(allScores).find(v => !v.error) || {};
    const metricName = Object.keys(firstObj).find(k => k !== "error") || "Score";
    const scores = labels.map(l => (allScores[l]?.[metricName] != null ? Number(allScores[l][metricName]) : 0));

    // Find index of winning best model
    let bestIdx = labels.findIndex(l => l === bestModelName);
    if (bestIdx === -1 && scores.length) {
      const maxScore = Math.max(...scores);
      bestIdx = scores.indexOf(maxScore);
    }

    const bgColors = labels.map((_, i) => i === bestIdx ? "#3b82f6" : "rgba(148, 163, 184, 0.65)");
    const borderColors = labels.map((_, i) => i === bestIdx ? "#1d4ed8" : "#94a3b8");

    const ctx = canvas.getContext("2d");
    this._instances[canvasId] = new Chart(ctx, {
      type: "bar",
      data: {
        labels: labels.map((l, i) => i === bestIdx ? `${l} ★` : l),
        datasets: [{
          label: metricName,
          data: scores,
          backgroundColor: bgColors,
          borderColor: borderColors,
          borderWidth: labels.map((_, i) => i === bestIdx ? 2 : 1),
          borderRadius: 6,
          borderSkipped: false,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const isBest = ctx.dataIndex === bestIdx ? " ★ Selected Best Model" : "";
                return `${metricName}: ${ctx.raw.toFixed(4)}${isBest}`;
              },
            },
          },
        },
        scales: {
          y: {
            beginAtZero: true,
            grid: { color: "rgba(0,0,0,0.05)" },
            ticks: { font: { family: "JetBrains Mono", size: 11 } },
          },
          x: {
            grid: { display: false },
            ticks: { font: { family: "Inter", size: 11, weight: "500" } },
          },
        },
      },
    });
  },

  /**
   * Render Horizontal Bar Chart for Feature Importances.
   */
  renderFeatureImportance(canvasId, features = []) {
    this.destroy(canvasId);
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;

    const topFeats = features.slice(0, 8);
    const labels = topFeats.map(f => f.name);
    const values = topFeats.map(f => (f.importance * 100));

    const ctx = canvas.getContext("2d");
    this._instances[canvasId] = new Chart(ctx, {
      type: "bar",
      indexAxis: "y",
      data: {
        labels,
        datasets: [{
          label: "Importance (%)",
          data: values,
          backgroundColor: "rgba(99, 102, 241, 0.85)",
          borderRadius: 4,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: {
            beginAtZero: true,
            suggestedMax: 100,
            grid: { color: "rgba(0,0,0,0.05)" },
            ticks: { callback: (v) => v + "%", font: { family: "JetBrains Mono", size: 10 } },
          },
          y: {
            grid: { display: false },
            ticks: { font: { family: "Inter", size: 11 } },
          },
        },
      },
    });
  },

  /**
   * Render Real-Time Multi-Metric Telemetry Trend Line Chart (Live Monitor).
   */
  renderTelemetryTrend(canvasId, historyData = []) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;

    const labels = historyData.map((_, i) => `-` + (historyData.length - i) + `s`);
    const cpus = historyData.map(d => d.cpu_percent || 0);
    const mems = historyData.map(d => d.memory_percent || 0);
    const disks = historyData.map(d => d.disk_percent || 0);

    if (this._instances[canvasId]) {
      const chart = this._instances[canvasId];
      chart.data.labels = labels;
      chart.data.datasets[0].data = cpus;
      chart.data.datasets[1].data = mems;
      chart.data.datasets[2].data = disks;
      chart.update("none");
      return;
    }

    const ctx = canvas.getContext("2d");
    this._instances[canvasId] = new Chart(ctx, {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label: "CPU Usage %",
            data: cpus,
            borderColor: "#3b82f6",
            backgroundColor: "rgba(59,130,246,0.08)",
            borderWidth: 2,
            tension: 0.3,
            pointRadius: 2,
            fill: true,
          },
          {
            label: "Memory Usage %",
            data: mems,
            borderColor: "#6366f1",
            backgroundColor: "rgba(99,102,241,0.08)",
            borderWidth: 2,
            tension: 0.3,
            pointRadius: 2,
            fill: true,
          },
          {
            label: "Disk Usage %",
            data: disks,
            borderColor: "#f59e0b",
            backgroundColor: "rgba(245,158,11,0.08)",
            borderWidth: 2,
            tension: 0.3,
            pointRadius: 2,
            fill: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { position: "top", labels: { font: { family: "Inter", size: 11 } } },
          tooltip: { mode: "index", intersect: false },
        },
        scales: {
          x: { grid: { color: "rgba(0,0,0,0.04)" }, ticks: { font: { family: "JetBrains Mono", size: 10 } } },
          y: { min: 0, max: 100, grid: { color: "rgba(0,0,0,0.05)" }, ticks: { font: { family: "JetBrains Mono", size: 10 } } },
        },
      },
    });
  },

  /**
   * Render Anomaly Timeline Chart.
   */
  renderAnomalyTimeline(canvasId, scoreHistory = []) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;

    const labels = scoreHistory.map((_, i) => `#${i + 1}`);
    const scores = scoreHistory.map(s => (s * 100));

    if (this._instances[canvasId]) {
      const chart = this._instances[canvasId];
      chart.data.labels = labels;
      chart.data.datasets[0].data = scores;
      chart.update("none");
      return;
    }

    const ctx = canvas.getContext("2d");
    this._instances[canvasId] = new Chart(ctx, {
      type: "line",
      data: {
        labels,
        datasets: [{
          label: "Anomaly Score %",
          data: scores,
          borderColor: "#ef4444",
          backgroundColor: "rgba(239,68,68,0.12)",
          borderWidth: 2,
          pointRadius: 3,
          tension: 0.2,
          fill: true,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { display: false },
          y: { min: 0, suggestedMax: 100, grid: { color: "rgba(0,0,0,0.05)" }, ticks: { font: { family: "JetBrains Mono", size: 10 } } },
        },
      },
    });
  },

  /**
   * Destroy a chart instance.
   */
  destroy(canvasId) {
    if (this._instances[canvasId]) {
      this._instances[canvasId].destroy();
      delete this._instances[canvasId];
    }
  },

  /**
   * Pick sparkline color based on current value.
   */
  colorForValue(value, warnAt = 70, critAt = 85) {
    if (value >= critAt) return "red";
    if (value >= warnAt) return "amber";
    return "green";
  },
};

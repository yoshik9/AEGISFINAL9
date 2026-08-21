/**
 * AEGIS — Chart Utilities
 * Thin wrappers around Chart.js for sparklines and bar charts.
 */

const CHART_COLORS = {
  blue:    { line: "#3b82f6", fill: "rgba(59,130,246,0.12)" },
  green:   { line: "#10b981", fill: "rgba(16,185,129,0.12)" },
  amber:   { line: "#f59e0b", fill: "rgba(245,158,11,0.12)"  },
  red:     { line: "#ef4444", fill: "rgba(239,68,68,0.12)"   },
  indigo:  { line: "#6366f1", fill: "rgba(99,102,241,0.12)"  },
};

const MAX_SPARKLINE_POINTS = 40;

const Charts = {
  _instances: {},

  /**
   * Create or update a sparkline chart.
   * @param {string} canvasId  - ID of the <canvas> element
   * @param {string} colorKey  - Key from CHART_COLORS
   * @param {number} newValue  - New data point to append
   * @param {string} [label]   - Dataset label
   */
  updateSparkline(canvasId, colorKey, newValue, label = "") {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;

    const color = CHART_COLORS[colorKey] || CHART_COLORS.blue;

    if (this._instances[canvasId]) {
      const chart = this._instances[canvasId];
      const data = chart.data.datasets[0].data;
      data.push(newValue);
      if (data.length > MAX_SPARKLINE_POINTS) data.shift();
      chart.data.labels.push("");
      if (chart.data.labels.length > MAX_SPARKLINE_POINTS) chart.data.labels.shift();
      chart.update("none"); // skip animation for performance
      return;
    }

    // Create new chart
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
          tension: 0.4,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        scales: {
          x: { display: false },
          y: {
            display: false,
            min: 0,
            suggestedMax: 100,
          },
        },
        elements: { line: { borderCapStyle: "round" } },
      },
    });

    this._instances[canvasId] = chart;
  },

  /**
   * Destroy a chart instance.
   * @param {string} canvasId
   */
  destroy(canvasId) {
    if (this._instances[canvasId]) {
      this._instances[canvasId].destroy();
      delete this._instances[canvasId];
    }
  },

  /**
   * Pick sparkline color based on current value.
   * @param {number} value
   * @param {number} warnAt  - threshold for amber
   * @param {number} critAt  - threshold for red
   * @returns {string} colorKey
   */
  colorForValue(value, warnAt = 70, critAt = 85) {
    if (value >= critAt) return "red";
    if (value >= warnAt) return "amber";
    return "green";
  },
};

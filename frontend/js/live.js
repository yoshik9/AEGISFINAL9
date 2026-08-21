/**
 * AEGIS — Live Monitor Module
 * Manages the SSE connection to /api/live/stream and updates the dashboard.
 */

const Live = {
  _evtSource: null,
  _paused: false,
  _activeAlerts: [],
  _filterSeverity: "ALL",

  init() {
    const toggleBtn = document.getElementById("live-toggle-btn");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => {
        if (this._paused) {
          this._connect();
          toggleBtn.textContent = "Pause";
          this._paused = false;
        } else {
          this._disconnect();
          toggleBtn.textContent = "Resume";
          this._paused = true;
          document.getElementById("live-status-text").textContent = "Paused";
        }
      });
    }

    // Alerts filter buttons
    document.querySelectorAll(".filter-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".filter-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        this._filterSeverity = btn.dataset.severity || "ALL";
        Dashboard.renderAlerts(this._activeAlerts, this._filterSeverity);
      });
    });

    // Clear alerts button
    const clearAlertsBtn = document.getElementById("clear-alerts-btn");
    if (clearAlertsBtn) {
      clearAlertsBtn.addEventListener("click", async () => {
        await Api.clearAlerts();
        this._activeAlerts = [];
        Dashboard.renderAlerts([], this._filterSeverity);
      });
    }
  },

  /**
   * Start the SSE stream.
   */
  start() {
    if (!this._paused) this._connect();
  },

  /**
   * Stop the SSE stream.
   */
  stop() {
    this._disconnect();
  },

  _connect() {
    this._disconnect(); // close any existing connection

    const url = Api.liveStreamUrl();
    this._evtSource = new EventSource(url);

    this._evtSource.onopen = () => {
      document.getElementById("live-status-text").textContent = "Connected — receiving telemetry";
      document.getElementById("live-indicator").querySelector(".pulse-dot").style.background = "#10b981";
    };

    this._evtSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        Dashboard.renderLive(data);

        // Accumulate alerts
        if (data.active_alerts && data.active_alerts.length > 0) {
          this._mergeAlerts(data.active_alerts);
          Dashboard.renderAlerts(this._activeAlerts, this._filterSeverity);
        }
      } catch (e) {
        console.warn("SSE parse error:", e);
      }
    };

    this._evtSource.onerror = () => {
      document.getElementById("live-status-text").textContent = "Reconnecting...";
      document.getElementById("live-indicator").querySelector(".pulse-dot").style.background = "#f59e0b";
    };
  },

  _disconnect() {
    if (this._evtSource) {
      this._evtSource.close();
      this._evtSource = null;
    }
  },

  _mergeAlerts(newAlerts) {
    // Merge by alert ID, keep unique
    const existingIds = new Set(this._activeAlerts.map(a => a.id));
    newAlerts.forEach(a => {
      if (!existingIds.has(a.id)) {
        this._activeAlerts.unshift(a); // newest first
      } else {
        // Update existing
        const idx = this._activeAlerts.findIndex(e => e.id === a.id);
        if (idx !== -1) this._activeAlerts[idx] = a;
      }
    });
    // Keep most recent 50
    if (this._activeAlerts.length > 50) {
      this._activeAlerts = this._activeAlerts.slice(0, 50);
    }
  },
};

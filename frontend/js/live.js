/**
 * AEGIS — Live Monitor Module
 * Manages the SSE connection to /api/live/stream, stress test simulation, and live report exports.
 */

const Live = {
  _evtSource: null,
  _paused: false,
  _stressActive: false,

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

    // Stress simulator button
    const stressBtn = document.getElementById("live-stress-btn");
    if (stressBtn) {
      stressBtn.addEventListener("click", () => {
        this._stressActive = !this._stressActive;
        stressBtn.textContent = this._stressActive ? "⚡ Reset Stress Spike" : "⚡ Simulate Load Spike";
        if (this._stressActive) {
          this._injectStressSpike();
        }
      });
    }

    // Report Export buttons for Live Monitor
    const livePdfBtn = document.getElementById("live-export-pdf-btn");
    if (livePdfBtn) {
      livePdfBtn.addEventListener("click", () => {
        Reports.exportPDF("live", Dashboard.lastLiveData);
      });
    }

    const liveCsvBtn = document.getElementById("live-export-csv-btn");
    if (liveCsvBtn) {
      liveCsvBtn.addEventListener("click", () => {
        Reports.exportCSV("live", Dashboard.lastLiveData);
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
      const dot = document.getElementById("live-indicator")?.querySelector(".pulse-dot");
      if (dot) dot.style.background = "#10b981";
    };

    this._evtSource.onmessage = (event) => {
      try {
        let data = JSON.parse(event.data);

        // Apply stress spike override if simulation mode is active
        if (this._stressActive && data.metrics) {
          data.metrics.cpu_percent = 94.8;
          data.metrics.memory_percent = 89.2;
          data.metrics.process_count = (data.metrics.process_count || 200) + 120;
          data.model = data.model || {};
          data.model.score = 0.88;
          data.diagnosis = {
            confidence_tier: "HIGH",
            confidence_score: 0.92,
            summary: "CRITICAL: Simulated CPU and memory load spike detected across host processes.",
            evidence: ["CPU usage exceeded 90% threshold", "Memory usage approaching OOM danger zone"],
          };
          data.active_alerts = data.active_alerts || [];
          data.active_alerts.unshift({
            id: "stress_cpu_critical",
            severity: "CRITICAL",
            title: "Simulated CPU Spike Critical",
            message: "Host CPU utilisation spiked to 94.8% — process contention high.",
            timestamp: Date.now() / 1000,
            source: "live",
          });
        }

        Dashboard.renderLive(data);

      } catch (e) {
        console.warn("SSE parse error:", e);
      }
    };

    this._evtSource.onerror = () => {
      document.getElementById("live-status-text").textContent = "Reconnecting...";
      const dot = document.getElementById("live-indicator")?.querySelector(".pulse-dot");
      if (dot) dot.style.background = "#f59e0b";
    };
  },

  _disconnect() {
    if (this._evtSource) {
      this._evtSource.close();
      this._evtSource = null;
    }
  },

  _injectStressSpike() {
    if (Dashboard.lastLiveData) {
      const simulated = { ...Dashboard.lastLiveData };
      simulated.metrics = {
        ...(simulated.metrics || {}),
        cpu_percent: 94.8,
        memory_percent: 89.2,
      };
      simulated.model = { score: 0.88 };
      simulated.diagnosis = {
        confidence_tier: "HIGH",
        confidence_score: 0.92,
        summary: "CRITICAL: Simulated CPU and memory load spike detected across host processes.",
        evidence: ["CPU usage exceeded 90% threshold", "Memory usage approaching OOM danger zone"],
      };
      simulated.active_alerts = [
        {
          id: "stress_cpu_critical",
          severity: "CRITICAL",
          title: "Simulated CPU Spike Critical",
          message: "Host CPU utilisation spiked to 94.8% — process contention high.",
          timestamp: Date.now() / 1000,
          source: "live",
        },
      ];
      Dashboard.renderLive(simulated);
    }
  },
};

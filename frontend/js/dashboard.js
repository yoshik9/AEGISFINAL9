/**
 * AEGIS — Dashboard Renderer
 * Populates all UI sections, manages interactive charts, live updates, and alert feed.
 */

const Dashboard = {
  lastUploadData: null,
  lastLiveData: null,
  liveHistoryBuffer: [],
  anomalyHistoryBuffer: [],

  /**
   * Render complete analysis results from a file upload.
   * @param {object} data - API response from /api/upload
   */
  render(data) {
    this.lastUploadData = data;
    document.getElementById("results-area").style.display = "block";
    document.getElementById("error-panel").style.display = "none";

    this._renderOverviewCards(data);
    this._renderDatasetUnderstanding(data);
    this._renderModelPanel(data);
    this._renderExplainability(data.explainability);
    this._renderDiagnosis(data.diagnosis);
    this._renderRecommendations(data.recommendations, "recs-list", "rec-count-badge");

    // Render interactive charts
    if (data.model?.all_scores) {
      Charts.renderModelComparison("chart-model-comp", data.model.all_scores, data.model.name);
    }
    if (data.explainability?.features) {
      Charts.renderFeatureImportance("chart-feat-imp", data.explainability.features);
    }

    // Merge alerts into AlertStore
    const uploadAlerts = (data.new_alerts && data.new_alerts.length)
      ? data.new_alerts
      : (data.active_alerts || []);
    if (typeof AlertStore !== "undefined" && uploadAlerts.length) {
      AlertStore.mergeAlerts(uploadAlerts, "upload");
    }
  },

  // ── Overview cards ─────────────────────────────────────────────────
  _renderOverviewCards(data) {
    const shape = data.understanding?.shape || {};
    this._setText("val-rows", (shape.rows ?? "—").toLocaleString());
    this._setText("val-cols", shape.columns ?? "—");

    const taskLabel = (data.task || "unknown");
    this._setText("val-task", taskLabel.charAt(0).toUpperCase() + taskLabel.slice(1));

    const model = data.model || {};
    const score = model.score;
    const metric = model.metric || "";
    this._setText("label-score", metric || "Score");
    this._setText("val-score", score != null ? score.toFixed(4) : "—");
  },

  // ── Dataset Understanding ─────────────────────────────────────────
  _renderDatasetUnderstanding(data) {
    const und = data.understanding || {};
    const shape = und.shape || {};

    const srcBadge = document.getElementById("source-badge");
    if (srcBadge) srcBadge.textContent = (data.source || "file").toUpperCase();

    const grid = document.getElementById("stat-grid");
    if (grid) {
      const missingVals = Object.values(und.missing_pct || {});
      const avgMissing = missingVals.length
        ? (missingVals.reduce((a, b) => a + b, 0) / missingVals.length).toFixed(1)
        : "0";

      grid.innerHTML = `
        ${this._statItem("Rows", (shape.rows ?? "—").toLocaleString())}
        ${this._statItem("Columns", shape.columns ?? "—")}
        ${this._statItem("Duplicates", und.duplicates ?? "—")}
        ${this._statItem("Avg Missing %", avgMissing + "%")}
        ${this._statItem("Task", (data.task || "—").toUpperCase())}
        ${this._statItem("Target", data.task_target || "None")}
      `;
    }

    const notes = und.notes || [];
    const notesBox = document.getElementById("notes-box");
    const notesList = document.getElementById("notes-list");
    if (notesBox && notesList) {
      if (notes.length > 0) {
        notesBox.style.display = "block";
        notesList.innerHTML = notes.map(n => `<li>${this._esc(n)}</li>`).join("");
      } else {
        notesBox.style.display = "none";
      }
    }
  },

  // ── Model Panel ───────────────────────────────────────────────────
  _renderModelPanel(data) {
    const model = data.model || {};
    const reason = document.getElementById("task-reason");
    if (reason) reason.textContent = data.task_reason || "";

    const winnerName = document.getElementById("winner-name");
    const winnerScore = document.getElementById("winner-score");
    if (winnerName) winnerName.textContent = model.name || "—";
    if (winnerScore) {
      const metric = model.metric || "Score";
      const score = model.score != null ? model.score.toFixed(4) : "—";
      winnerScore.textContent = `${metric}: ${score}`;
    }

    const allScores = model.all_scores || {};
    const sampleEntry = Object.values(allScores).find(v => !v.error) || {};
    const scoreKeys = Object.keys(sampleEntry).filter(k => k !== "error");

    const th1 = document.getElementById("th-metric1");
    const th2 = document.getElementById("th-metric2");
    if (th1) th1.textContent = scoreKeys[0] || "Score 1";
    if (th2) th2.textContent = scoreKeys[1] || "Score 2";

    const tbody = document.getElementById("model-table-body");
    if (tbody) {
      tbody.innerHTML = Object.entries(allScores).map(([name, scores]) => {
        const isBest = name === model.name;
        const s1 = scores[scoreKeys[0]] != null ? Number(scores[scoreKeys[0]]).toFixed(4) : (scores.error || "—");
        const s2 = scoreKeys[1] && scores[scoreKeys[1]] != null ? Number(scores[scoreKeys[1]]).toFixed(4) : "—";
        return `<tr class="${isBest ? "best-row" : ""}">
          <td>${this._esc(name)}${isBest ? " ★" : ""}</td>
          <td>${this._esc(String(s1))}</td>
          <td>${this._esc(String(s2))}</td>
        </tr>`;
      }).join("");
    }
  },

  // ── Explainability ────────────────────────────────────────────────
  _renderExplainability(expl) {
    if (!expl) return;
    const badge = document.getElementById("expl-method-badge");
    if (badge) badge.textContent = expl.method || "";

    const sumEl = document.getElementById("expl-summary");
    if (sumEl) sumEl.textContent = expl.summary || "";

    const barsEl = document.getElementById("feature-bars");
    if (barsEl) {
      const features = expl.features || [];
      const maxImp = features.length ? features[0].importance : 1;
      barsEl.innerHTML = features.slice(0, 10).map((f, i) => {
        const pct = maxImp > 0 ? (f.importance / maxImp * 100).toFixed(1) : 0;
        return `
          <div class="feature-bar-row">
            <div class="feature-bar-name" title="${this._esc(f.name)}">${this._esc(f.name)}</div>
            <div class="feature-bar-track">
              <div class="feature-bar-fill" style="width:${pct}%"></div>
            </div>
            <div class="feature-bar-val">${(f.importance * 100).toFixed(2)}%</div>
          </div>`;
      }).join("");
    }
  },

  // ── Diagnosis ─────────────────────────────────────────────────────
  _renderDiagnosis(diag) {
    if (!diag) return;
    const tier = diag.confidence_tier || "LOW";
    const score = diag.confidence_score || 0;

    const badge = document.getElementById("confidence-badge");
    if (badge) {
      badge.textContent = tier;
      badge.className = `confidence-badge ${tier}`;
    }

    const sumEl = document.getElementById("diagnosis-summary");
    if (sumEl) sumEl.textContent = diag.summary || "";

    const fill = document.getElementById("confidence-fill");
    const pct  = document.getElementById("confidence-pct");
    if (fill) {
      const fillColor =
        tier === "HIGH" ? "var(--grad-emerald)" :
        tier === "MEDIUM" ? "var(--grad-amber)" : "var(--grad-red)";
      fill.style.background = fillColor;
      fill.style.width = (score * 100).toFixed(0) + "%";
    }
    if (pct) pct.textContent = (score * 100).toFixed(0) + "%";

    const evidList = document.getElementById("evidence-list");
    if (evidList) {
      evidList.innerHTML = (diag.evidence || []).map(e => `<li>${this._esc(e)}</li>`).join("");
    }

    const caveats = diag.caveats || [];
    const cavBox = document.getElementById("caveats-box");
    const cavList = document.getElementById("caveats-list");
    if (cavBox && cavList) {
      if (caveats.length > 0) {
        cavBox.style.display = "block";
        cavList.innerHTML = caveats.map(c => `<li>${this._esc(c)}</li>`).join("");
      } else {
        cavBox.style.display = "none";
      }
    }
  },

  // ── Recommendations ───────────────────────────────────────────────
  _renderRecommendations(recs, listId, countId) {
    const listEl = document.getElementById(listId);
    const countEl = document.getElementById(countId);
    if (!listEl) return;

    if (countEl) countEl.textContent = (recs || []).length;

    if (!recs || recs.length === 0) {
      listEl.innerHTML = `<div class="empty-state">No recommendations at this time.</div>`;
      return;
    }

    listEl.innerHTML = recs.map((r) => `
      <div class="rec-card ${r.priority}">
        <div class="rec-header">
          <span class="rec-priority">${r.priority}</span>
          <span class="rec-title">${this._esc(r.title)}</span>
        </div>
        <div class="rec-detail">${this._esc(r.detail)}</div>
        ${r.triggered_by ? `<div class="rec-trigger">Triggered by: ${this._esc(r.triggered_by)}</div>` : ""}
      </div>`).join("");
  },

  // ── Live Monitor ──────────────────────────────────────────────────
  renderLive(data) {
    if (!data) return;

    const metrics = data.metrics || {};
    this.lastLiveData = data;

    // Buffer telemetry history for trends
    if (metrics.cpu_percent != null) {
      this.liveHistoryBuffer.push({ ...metrics, timestamp: Date.now() });
      if (this.liveHistoryBuffer.length > 25) this.liveHistoryBuffer.shift();
    }

    const score = data.model?.score ?? 0;
    this.anomalyHistoryBuffer.push(score);
    if (this.anomalyHistoryBuffer.length > 25) this.anomalyHistoryBuffer.shift();

    // Baseline collecting state vs active streaming
    if (data.status === "collecting") {
      const msg = data.message || "Collecting baseline data...";
      document.getElementById("live-status-text").textContent = msg;
    } else if (data.error) {
      document.getElementById("live-status-text").textContent = "Error: " + data.error;
    } else {
      document.getElementById("live-status-text").textContent = "Streaming live host telemetry";
    }

    // Status bar metrics
    document.getElementById("live-history-count").textContent = data.history_size || this.liveHistoryBuffer.length;

    const allScores = data.model?.all_scores?.["Isolation Forest"] || {};
    const anomalyRate = allScores.anomaly_rate_pct;
    document.getElementById("live-anomaly-rate").textContent =
      anomalyRate != null ? anomalyRate.toFixed(1) + "%" : "—";

    const diag = data.diagnosis || {};
    document.getElementById("live-confidence").textContent =
      diag.confidence_tier ? `${diag.confidence_tier} (${((diag.confidence_score||0)*100).toFixed(0)}%)` : "—";

    // Sparklines
    const cpu  = metrics.cpu_percent    ?? 0;
    const mem  = metrics.memory_percent ?? 0;
    const disk = metrics.disk_percent   ?? 0;
    const proc = metrics.process_count  ?? 0;

    this._updateSparklineCard("cpu",  cpu,  "cpu_percent",    "blue",   "%");
    this._updateSparklineCard("mem",  mem,  "memory_percent", "indigo", "%");
    this._updateSparklineCard("disk", disk, "disk_percent",   "amber",  "%");
    this._updateSparklineCard("proc", proc, "process_count",  "green",  "");

    // Real-time Trend & Anomaly Charts
    if (this.liveHistoryBuffer.length > 1) {
      Charts.renderTelemetryTrend("chart-live-trend", this.liveHistoryBuffer);
    }
    if (this.anomalyHistoryBuffer.length > 1) {
      Charts.renderAnomalyTimeline("chart-live-anomaly", this.anomalyHistoryBuffer);
    }

    // Anomaly gauge
    this._updateGauge(score);

    // Live diag summary
    const liveDiagEl = document.getElementById("live-diag-summary");
    if (liveDiagEl) liveDiagEl.textContent = diag.summary || "Host monitoring active.";

    // Feature bars
    const liveBars = document.getElementById("live-feature-bars");
    if (liveBars && data.explainability?.features) {
      const features = data.explainability.features || [];
      const maxImp = features.length ? features[0].importance : 1;
      liveBars.innerHTML = features.slice(0, 6).map(f => {
        const pct = maxImp > 0 ? (f.importance / maxImp * 100).toFixed(1) : 0;
        return `
          <div class="feature-bar-row">
            <div class="feature-bar-name" title="${this._esc(f.name)}">${this._esc(f.name)}</div>
            <div class="feature-bar-track">
              <div class="feature-bar-fill" style="width:${pct}%"></div>
            </div>
            <div class="feature-bar-val">${(f.importance * 100).toFixed(1)}%</div>
          </div>`;
      }).join("");
    }

    // Live recommendations
    if (data.recommendations && data.recommendations.length) {
      this._renderRecommendations(data.recommendations, "live-recs-list", null);
    }

    // Alerts integration
    if (typeof AlertStore !== "undefined" && data.active_alerts) {
      AlertStore.mergeAlerts(data.active_alerts, "live");
    }
  },

  _updateSparklineCard(key, value, metricKey, colorKey, unit) {
    const valEl = document.getElementById(`sv-${key}`);
    if (valEl) valEl.textContent = typeof value === "number" ? value.toFixed(1) + unit : value;

    const badgeEl = document.getElementById(`sb-${key}`);
    if (badgeEl) badgeEl.textContent = unit || "#";

    const color = Charts.colorForValue(
      value,
      metricKey === "process_count" ? 300 : 70,
      metricKey === "process_count" ? 500 : 85
    );

    const cardEl = document.getElementById(`sc-${key}`);
    if (cardEl) {
      cardEl.style.borderColor =
        color === "red"   ? "#fca5a5" :
        color === "amber" ? "#fde68a" : "rgba(0,0,0,0.07)";
    }

    Charts.updateSparkline(`chart-${key}`, colorKey, value);
  },

  _updateGauge(score) {
    const arc = document.getElementById("gauge-arc");
    const text = document.getElementById("gauge-text");
    if (!arc || !text) return;
    const pct = Math.min(1, Math.max(0, score));
    const dash = 173 * pct;
    arc.setAttribute("stroke-dashoffset", 173 - dash);
    text.textContent = (pct * 100).toFixed(0) + "%";
  },

  // ── Alerts ────────────────────────────────────────────────────────
  renderAlerts(alerts, filterSeverity = "ALL", filterSource = "ALL") {
    const feed = document.getElementById("alerts-feed");
    const empty = document.getElementById("alerts-empty");
    if (!feed) return;

    let filtered = alerts;
    if (filterSeverity !== "ALL") {
      filtered = filtered.filter(a => a.severity === filterSeverity);
    }
    if (filterSource !== "ALL") {
      filtered = filtered.filter(a => (a.source || "live") === filterSource);
    }

    if (filtered.length === 0) {
      if (empty) empty.style.display = "block";
      feed.querySelectorAll(".alert-item").forEach(el => el.remove());
      return;
    }

    if (empty) empty.style.display = "none";
    feed.querySelectorAll(".alert-item").forEach(el => el.remove());

    filtered.forEach(alert => {
      const el = document.createElement("div");
      el.className = `alert-item ${alert.severity}`;
      el.dataset.alertId = alert.id;
      const ts = alert.timestamp ? new Date(alert.timestamp * 1000).toLocaleTimeString() : "";
      const sourceLabel = alert.source === "upload" ? "Upload Analysis" : "Live Host";

      el.innerHTML = `
        <div class="alert-sev-dot"></div>
        <div class="alert-body">
          <div class="alert-title">
            ${this._esc(alert.title)}
            <span class="alert-source-tag">${sourceLabel}</span>
          </div>
          <div class="alert-msg">${this._esc(alert.message)}</div>
        </div>
        <span class="alert-sev-label">${alert.severity}</span>
        <span class="alert-time">${ts}</span>
      `;
      feed.appendChild(el);
    });
  },

  // ── Helpers ───────────────────────────────────────────────────────
  _setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  },

  _statItem(label, value) {
    return `<div class="stat-item">
      <div class="stat-item-label">${label}</div>
      <div class="stat-item-value">${this._esc(String(value))}</div>
    </div>`;
  },

  _esc(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  },
};

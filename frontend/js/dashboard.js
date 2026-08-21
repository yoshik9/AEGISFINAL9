/**
 * AEGIS — Dashboard Renderer
 * Populates all UI sections from the API analysis result.
 */

const Dashboard = {
  /**
   * Render the complete analysis results from an upload.
   * @param {object} data - API response from /api/upload
   */
  render(data) {
    document.getElementById("results-area").style.display = "block";
    document.getElementById("error-panel").style.display = "none";

    this._renderOverviewCards(data);
    this._renderDatasetUnderstanding(data);
    this._renderModelPanel(data);
    this._renderExplainability(data.explainability);
    this._renderDiagnosis(data.diagnosis);
    this._renderRecommendations(data.recommendations, "recs-list", "rec-count-badge");
    this._updateAlertCount(data.active_alerts);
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

    // Source badge
    const srcBadge = document.getElementById("source-badge");
    if (srcBadge) srcBadge.textContent = (data.source || "file").toUpperCase();

    // Stat grid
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

    // Notes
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
    const task = data.task || "unsupervised";
    const model = data.model || {};
    const reason = document.getElementById("task-reason");
    if (reason) reason.textContent = data.task_reason || "";

    // Winner
    const winnerName = document.getElementById("winner-name");
    const winnerScore = document.getElementById("winner-score");
    if (winnerName) winnerName.textContent = model.name || "—";
    if (winnerScore) {
      const metric = model.metric || "Score";
      const score = model.score != null ? model.score.toFixed(4) : "—";
      winnerScore.textContent = `${metric}: ${score}`;
    }

    // Table headers
    const allScores = model.all_scores || {};
    const sampleEntry = Object.values(allScores).find(v => !v.error) || {};
    const scoreKeys = Object.keys(sampleEntry).filter(k => k !== "error");

    const th1 = document.getElementById("th-metric1");
    const th2 = document.getElementById("th-metric2");
    if (th1) th1.textContent = scoreKeys[0] || "Score 1";
    if (th2) th2.textContent = scoreKeys[1] || "Score 2";

    // Table rows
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
      barsEl.innerHTML = features.slice(0, 12).map((f, i) => {
        const pct = maxImp > 0 ? (f.importance / maxImp * 100).toFixed(1) : 0;
        return `
          <div class="feature-bar-row" style="animation-delay:${i * 40}ms">
            <div class="feature-bar-name" title="${this._esc(f.name)}">${this._esc(f.name)}</div>
            <div class="feature-bar-track">
              <div class="feature-bar-fill" data-pct="${pct}" style="width:0%"></div>
            </div>
            <div class="feature-bar-val">${(f.importance * 100).toFixed(2)}%</div>
          </div>`;
      }).join("");

      // Animate bars after paint
      requestAnimationFrame(() => {
        barsEl.querySelectorAll(".feature-bar-fill").forEach(el => {
          el.style.width = el.dataset.pct + "%";
        });
      });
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
      requestAnimationFrame(() => { fill.style.width = (score * 100).toFixed(0) + "%"; });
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

    listEl.innerHTML = recs.map((r, i) => `
      <div class="rec-card ${r.priority}" style="animation-delay:${i * 60}ms">
        <div class="rec-header">
          <span class="rec-priority">${r.priority}</span>
          <span class="rec-title">${this._esc(r.title)}</span>
        </div>
        <div class="rec-detail">${this._esc(r.detail)}</div>
        <div class="rec-trigger">Triggered by: ${this._esc(r.triggered_by)}</div>
      </div>`).join("");
  },

  // ── Live Monitor ──────────────────────────────────────────────────
  renderLive(data) {
    if (!data || data.status === "collecting") {
      const msg = data?.message || "Collecting baseline data...";
      document.getElementById("live-status-text").textContent = msg;
      return;
    }
    if (data.error) {
      document.getElementById("live-status-text").textContent = "Error: " + data.error;
      return;
    }

    const metrics = data.metrics || {};

    // Status bar
    document.getElementById("live-status-text").textContent = "Streaming live telemetry";
    document.getElementById("live-history-count").textContent = data.history_size || "—";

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

    // Anomaly gauge
    const meanScore = data.model?.score ?? 0;
    this._updateGauge(meanScore);

    // Live diag summary
    const liveDiagEl = document.getElementById("live-diag-summary");
    if (liveDiagEl) liveDiagEl.textContent = diag.summary || "Analysis running...";

    // Feature bars
    const liveBars = document.getElementById("live-feature-bars");
    if (liveBars && data.explainability) {
      const features = data.explainability.features || [];
      const maxImp = features.length ? features[0].importance : 1;
      liveBars.innerHTML = features.slice(0, 8).map(f => {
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
    if (data.recommendations) {
      this._renderRecommendations(data.recommendations, "live-recs-list", null);
    }

    // Alerts
    this._updateAlertCount(data.active_alerts);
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

    // Change sparkline card border color on high values
    const cardEl = document.getElementById(`sc-${key}`);
    if (cardEl) {
      cardEl.style.borderColor =
        color === "red"   ? "#fca5a5" :
        color === "amber" ? "#fde68a" : "rgba(0,0,0,0.07)";
    }

    Charts.updateSparkline(`chart-${key}`, colorKey, value);
  },

  _updateGauge(score) {
    // Arc length = 173 (π * r where r=55)
    const arc = document.getElementById("gauge-arc");
    const text = document.getElementById("gauge-text");
    if (!arc || !text) return;
    const pct = Math.min(1, Math.max(0, score));
    const dash = 173 * pct;
    arc.setAttribute("stroke-dashoffset", 173 - dash);
    text.textContent = (pct * 100).toFixed(0) + "%";
  },

  // ── Alerts ────────────────────────────────────────────────────────
  renderAlerts(alerts, filterSeverity = "ALL") {
    const feed = document.getElementById("alerts-feed");
    const empty = document.getElementById("alerts-empty");
    if (!feed) return;

    const filtered = filterSeverity === "ALL"
      ? alerts
      : alerts.filter(a => a.severity === filterSeverity);

    if (filtered.length === 0) {
      if (empty) empty.style.display = "block";
      // Remove all alert items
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
      el.innerHTML = `
        <div class="alert-sev-dot"></div>
        <div class="alert-body">
          <div class="alert-title">${this._esc(alert.title)}</div>
          <div class="alert-msg">${this._esc(alert.message)}</div>
        </div>
        <span class="alert-sev-label">${alert.severity}</span>
        <span class="alert-time">${ts}</span>
      `;
      feed.appendChild(el);
    });
  },

  _updateAlertCount(alerts) {
    const count = (alerts || []).length;
    const badge = document.getElementById("alert-count");
    if (badge) {
      badge.style.display = count > 0 ? "flex" : "none";
      badge.textContent = count;
    }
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

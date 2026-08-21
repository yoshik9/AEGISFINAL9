/**
 * AEGIS — Report Generation & Download Module
 * Supports PDF generation (styled print export), CSV export, and JSON export.
 */

const Reports = {
  /**
   * Export PDF report (styled print window).
   * @param {'upload'|'live'} type
   * @param {object} data
   */
  exportPDF(type, data) {
    if (!data) return alert("No analysis data available to export.");

    const timestamp = new Date().toLocaleString();
    const printWin = window.open("", "_blank", "width=900,height=750");

    let title = type === "upload"
      ? `AEGIS Telemetry Analysis Report — ${data.filename || "Uploaded Dataset"}`
      : `AEGIS Live Host Telemetry Report`;

    let contentHtml = "";

    if (type === "upload") {
      const shape = data.understanding?.shape || {};
      const model = data.model || {};
      const diag = data.diagnosis || {};
      const recs = data.recommendations || [];
      const expl = data.explainability?.features || [];

      contentHtml = `
        <div class="report-header">
          <h1>🛡️ AEGIS Telemetry Analysis Report</h1>
          <p class="subtitle">Adaptive Telemetry Intelligence Platform | B.Tech Capstone Project</p>
          <div class="meta-grid">
            <div><strong>File:</strong> ${data.filename || "File"}</div>
            <div><strong>Source:</strong> ${(data.source || "file").toUpperCase()}</div>
            <div><strong>Generated:</strong> ${timestamp}</div>
            <div><strong>Task Detected:</strong> ${(data.task || "unsupervised").toUpperCase()}</div>
          </div>
        </div>

        <div class="section">
          <h2>1. Executive Summary</h2>
          <table class="data-table">
            <tr><th>Metric</th><th>Value</th></tr>
            <tr><td>Total Rows</td><td>${(shape.rows || 0).toLocaleString()}</td></tr>
            <tr><td>Total Columns</td><td>${shape.columns || 0}</td></tr>
            <tr><td>Target Column</td><td>${data.task_target || "Auto-detected / Unsupervised"}</td></tr>
            <tr><td>Best Performing Model</td><td><strong>${model.name || "N/A"}</strong></td></tr>
            <tr><td>Evaluation Score (${model.metric || "Score"})</td><td><strong>${model.score != null ? model.score.toFixed(4) : "N/A"}</strong></td></tr>
            <tr><td>Diagnosis Confidence</td><td>${diag.confidence_tier || "N/A"} (${((diag.confidence_score || 0) * 100).toFixed(0)}%)</td></tr>
          </table>
        </div>

        <div class="section">
          <h2>2. System Diagnosis</h2>
          <p class="diag-text">${diag.summary || "No diagnosis details provided."}</p>
          ${diag.evidence && diag.evidence.length ? `
            <h3>Evidence Base</h3>
            <ul>${diag.evidence.map(e => `<li>${e}</li>`).join("")}</ul>
          ` : ""}
        </div>

        <div class="section">
          <h2>3. Top Feature Importance Breakdown</h2>
          <table class="data-table">
            <tr><th>Feature Name</th><th>Importance Weight</th></tr>
            ${expl.slice(0, 10).map(f => `<tr><td>${f.name}</td><td>${(f.importance * 100).toFixed(2)}%</td></tr>`).join("")}
          </table>
        </div>

        <div class="section">
          <h2>4. Actionable Recommendations (${recs.length})</h2>
          ${recs.map(r => `
            <div class="rec-item priority-${r.priority}">
              <strong>[${r.priority}] ${r.title}</strong>
              <p>${r.detail}</p>
              <small>Triggered by: ${r.triggered_by}</small>
            </div>
          `).join("")}
        </div>
      `;
    } else {
      // Live monitor PDF
      const metrics = data.metrics || {};
      const diag = data.diagnosis || {};
      const recs = data.recommendations || [];

      contentHtml = `
        <div class="report-header">
          <h1>🛡️ AEGIS Live Host Telemetry Snapshot Report</h1>
          <p class="subtitle">Adaptive Telemetry Intelligence Platform | Host Observability</p>
          <div class="meta-grid">
            <div><strong>Host Status:</strong> Active Streaming</div>
            <div><strong>Generated:</strong> ${timestamp}</div>
            <div><strong>History Size:</strong> ${data.history_size || 0} snapshots</div>
            <div><strong>Confidence:</strong> ${diag.confidence_tier || "N/A"}</div>
          </div>
        </div>

        <div class="section">
          <h2>1. Live Host Metrics</h2>
          <table class="data-table">
            <tr><th>Resource</th><th>Metric Value</th></tr>
            <tr><td>CPU Utilisation</td><td>${(metrics.cpu_percent || 0).toFixed(1)}%</td></tr>
            <tr><td>Memory Utilisation</td><td>${(metrics.memory_percent || 0).toFixed(1)}% (${metrics.memory_used_mb || 0} MB / ${metrics.memory_total_mb || 0} MB)</td></tr>
            <tr><td>Disk Utilisation</td><td>${(metrics.disk_percent || 0).toFixed(1)}% (${metrics.disk_used_gb || 0} GB / ${metrics.disk_total_gb || 0} GB)</td></tr>
            <tr><td>Active Processes</td><td>${metrics.process_count || 0} pids</td></tr>
            <tr><td>Network Sent / Recv</td><td>${metrics.net_bytes_sent_mb || 0} MB / ${metrics.net_bytes_recv_mb || 0} MB</td></tr>
          </table>
        </div>

        <div class="section">
          <h2>2. Live Anomaly Diagnosis</h2>
          <p class="diag-text">${diag.summary || "Host operating normally."}</p>
        </div>

        <div class="section">
          <h2>3. Active Recommendations</h2>
          ${recs.map(r => `
            <div class="rec-item priority-${r.priority}">
              <strong>[${r.priority}] ${r.title}</strong>
              <p>${r.detail}</p>
            </div>
          `).join("")}
        </div>
      `;
    }

    printWin.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>${title}</title>
        <style>
          body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; color: #111827; padding: 2rem; line-height: 1.5; }
          .report-header { border-bottom: 2px solid #3b82f6; padding-bottom: 1rem; margin-bottom: 1.5rem; }
          h1 { margin: 0; color: #1e3a8a; font-size: 1.5rem; }
          .subtitle { margin: 0.25rem 0 1rem; color: #6b7280; font-size: 0.85rem; }
          .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; background: #f3f4f6; padding: 0.75rem; border-radius: 6px; font-size: 0.85rem; }
          .section { margin-bottom: 1.5rem; }
          h2 { font-size: 1.1rem; color: #1f2937; border-bottom: 1px solid #e5e7eb; padding-bottom: 0.3rem; margin-bottom: 0.75rem; }
          h3 { font-size: 0.95rem; margin-top: 0.5rem; color: #374151; }
          .data-table { width: 100%; border-collapse: collapse; margin-top: 0.5rem; font-size: 0.85rem; }
          .data-table th, .data-table td { border: 1px solid #e5e7eb; padding: 0.5rem 0.75rem; text-align: left; }
          .data-table th { background: #f9fafb; font-weight: 600; }
          .diag-text { font-size: 0.9rem; background: #eff6ff; border-left: 4px solid #3b82f6; padding: 0.75rem; border-radius: 4px; }
          .rec-item { padding: 0.6rem 0.8rem; border-radius: 6px; margin-bottom: 0.5rem; font-size: 0.85rem; border: 1px solid #e5e7eb; }
          .priority-CRITICAL { background: #fff1f2; border-color: #fecdd3; }
          .priority-HIGH { background: #fff7ed; border-color: #fed7aa; }
          .priority-MEDIUM { background: #fffbeb; border-color: #fde68a; }
          .priority-LOW { background: #eff6ff; border-color: #dbeafe; }
          .rec-item p { margin: 0.2rem 0; color: #4b5563; }
          .rec-item small { color: #9ca3af; }
          @media print { body { padding: 0; } }
        </style>
      </head>
      <body>
        ${contentHtml}
        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); }, 400);
          };
        </script>
      </body>
      </html>
    `);
    printWin.document.close();
  },

  /**
   * Export CSV summary file.
   * @param {'upload'|'live'} type
   * @param {object} data
   */
  exportCSV(type, data) {
    if (!data) return alert("No analysis data available to export.");

    let csvContent = "";
    let filename = "";

    if (type === "upload") {
      filename = `aegis_analysis_${data.filename || "upload"}.csv`;
      csvContent += "AEGIS TELEMETRY ANALYSIS SUMMARY REPORT\n";
      csvContent += `Filename,${data.filename || "file"}\n`;
      csvContent += `Task,${data.task || "unsupervised"}\n`;
      csvContent += `Best Model,${data.model?.name || "N/A"}\n`;
      csvContent += `Score Metric,${data.model?.metric || "Score"}\n`;
      csvContent += `Score Value,${data.model?.score ?? "N/A"}\n\n`;

      csvContent += "FEATURE IMPORTANCE BREAKDOWN\n";
      csvContent += "Feature Name,Importance Weight (%)\n";
      (data.explainability?.features || []).forEach(f => {
        csvContent += `"${f.name}",${(f.importance * 100).toFixed(4)}\n`;
      });

      csvContent += "\nRECOMMENDATIONS\n";
      csvContent += "Priority,Title,Detail,Triggered By\n";
      (data.recommendations || []).forEach(r => {
        csvContent += `"${r.priority}","${r.title.replace(/"/g, '""')}","${r.detail.replace(/"/g, '""')}","${r.triggered_by.replace(/"/g, '""')}"\n`;
      });

    } else {
      filename = `aegis_live_telemetry_${Date.now()}.csv`;
      const metrics = data.metrics || {};
      csvContent += "AEGIS LIVE HOST TELEMETRY SNAPSHOT\n";
      csvContent += `Timestamp,${new Date().toISOString()}\n`;
      csvContent += `CPU (%),${metrics.cpu_percent || 0}\n`;
      csvContent += `Memory (%),${metrics.memory_percent || 0}\n`;
      csvContent += `Memory Used (MB),${metrics.memory_used_mb || 0}\n`;
      csvContent += `Disk (%),${metrics.disk_percent || 0}\n`;
      csvContent += `Process Count,${metrics.process_count || 0}\n`;
      csvContent += `Net Sent (MB),${metrics.net_bytes_sent_mb || 0}\n`;
      csvContent += `Net Recv (MB),${metrics.net_bytes_recv_mb || 0}\n`;
    }

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
  },

  /**
   * Export JSON raw payload.
   * @param {object} data
   * @param {string} filename
   */
  exportJSON(data, filename = "aegis_report.json") {
    if (!data) return alert("No analysis data available to export.");
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
  },
};

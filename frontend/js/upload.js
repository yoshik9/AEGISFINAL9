/**
 * AEGIS — Upload Module
 * Handles drag-and-drop, file selection, progress animation, and pipeline trigger.
 */

const Upload = {
  _selectedFile: null,

  init() {
    const zone  = document.getElementById("upload-zone");
    const input = document.getElementById("file-input");
    const browseBtn = document.getElementById("browse-btn");
    const analyseBtn = document.getElementById("analyse-btn");
    const clearBtn = document.getElementById("clear-btn");
    const errorDismiss = document.getElementById("error-dismiss");

    if (!zone) return;

    // Click zone → open file picker
    zone.addEventListener("click", (e) => {
      if (e.target === browseBtn || browseBtn.contains(e.target)) return;
      input.click();
    });
    browseBtn.addEventListener("click", (e) => { e.stopPropagation(); input.click(); });

    // File input change
    input.addEventListener("change", () => {
      if (input.files[0]) this._selectFile(input.files[0]);
    });

    // Drag and drop
    zone.addEventListener("dragover", (e) => {
      e.preventDefault();
      zone.classList.add("drag-over");
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("drag-over"));
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      zone.classList.remove("drag-over");
      const file = e.dataTransfer.files[0];
      if (file) this._selectFile(file);
    });

    // Analyse
    analyseBtn.addEventListener("click", () => this._runAnalysis());

    // Clear
    clearBtn.addEventListener("click", () => this._clear());

    // Error dismiss
    if (errorDismiss) {
      errorDismiss.addEventListener("click", () => {
        document.getElementById("error-panel").style.display = "none";
      });
    }

    // Export report listeners
    document.getElementById("export-pdf-btn")?.addEventListener("click", () => {
      Reports.exportPDF("upload", Dashboard.lastUploadData);
    });

    document.getElementById("export-csv-btn")?.addEventListener("click", () => {
      Reports.exportCSV("upload", Dashboard.lastUploadData);
    });
  },

  _selectFile(file) {
    const allowed = [".csv", ".json", ".xlsx", ".xls"];
    const ext = "." + file.name.split(".").pop().toLowerCase();
    if (!allowed.includes(ext)) {
      this._showError(`Unsupported format: ${ext}. Please upload CSV, JSON, or XLSX.`);
      return;
    }

    this._selectedFile = file;
    document.getElementById("selected-filename").textContent = file.name;
    document.getElementById("selected-filesize").textContent = this._formatSize(file.size);

    const icon = document.getElementById("file-icon-type");
    const extUpper = ext.replace(".", "").toUpperCase();
    if (icon) {
      icon.textContent = extUpper;
      icon.style.background =
        extUpper === "CSV"  ? "linear-gradient(135deg,#10b981,#059669)" :
        extUpper === "JSON" ? "linear-gradient(135deg,#f59e0b,#d97706)" :
                              "linear-gradient(135deg,#3b82f6,#2563eb)";
    }

    document.getElementById("file-selected").style.display = "flex";
    document.getElementById("results-area").style.display = "none";
    document.getElementById("error-panel").style.display = "none";
  },

  async _runAnalysis() {
    if (!this._selectedFile) return;

    const target = document.getElementById("target-input")?.value.trim() || "";

    // Show progress
    document.getElementById("progress-container").style.display = "block";
    document.getElementById("results-area").style.display = "none";
    document.getElementById("error-panel").style.display = "none";

    this._setStatus("loading", "Analysing...");

    const steps = ["step-parse", "step-understand", "step-prepare", "step-model", "step-diagnose"];
    const pcts  = [10, 25, 50, 80, 100];
    let stepIdx = 0;

    const progressInterval = setInterval(() => {
      if (stepIdx < steps.length) {
        this._setProgress(pcts[stepIdx]);
        steps.forEach((id, i) => {
          const el = document.getElementById(id);
          if (!el) return;
          if (i < stepIdx) el.className = "progress-step done";
          else if (i === stepIdx) el.className = "progress-step active";
          else el.className = "progress-step";
        });
        stepIdx++;
      }
    }, 600);

    try {
      const data = await Api.upload(this._selectedFile, target);

      clearInterval(progressInterval);
      this._setProgress(100);
      steps.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.className = "progress-step done";
      });

      setTimeout(() => {
        document.getElementById("progress-container").style.display = "none";
        Dashboard.render(data);
        this._setStatus("ok", "Analysis complete");
      }, 400);

    } catch (err) {
      clearInterval(progressInterval);
      document.getElementById("progress-container").style.display = "none";
      this._showError(err.message || "Unknown error during analysis.");
      this._setStatus("error", "Error");
    }
  },

  _clear() {
    this._selectedFile = null;
    document.getElementById("file-selected").style.display = "none";
    document.getElementById("results-area").style.display = "none";
    document.getElementById("progress-container").style.display = "none";
    document.getElementById("error-panel").style.display = "none";
    document.getElementById("file-input").value = "";
    document.getElementById("target-input").value = "";
    this._setStatus("", "Ready");
  },

  _showError(msg) {
    const panel = document.getElementById("error-panel");
    const msgEl = document.getElementById("error-msg");
    if (panel) panel.style.display = "block";
    if (msgEl) msgEl.textContent = msg;
    this._setStatus("error", "Error");
  },

  _setProgress(pct) {
    const bar = document.getElementById("progress-bar");
    if (bar) bar.style.width = pct + "%";
  },

  _setStatus(type, text) {
    const dot  = document.getElementById("status-dot");
    const txt  = document.getElementById("status-text");
    if (dot) dot.className = `status-dot ${type}`;
    if (txt) txt.textContent = text;
  },

  _formatSize(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / 1024 / 1024).toFixed(1) + " MB";
  },
};

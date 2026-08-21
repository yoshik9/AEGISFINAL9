/**
 * AEGIS — Main Entry Point & Global Alert Store
 * Centralized state management for alerts, toasts, tab switching, and health checking.
 */

const AlertStore = {
  _alerts: [],
  _filterSeverity: "ALL",
  _filterSource: "ALL",

  init() {
    // Severity filter buttons
    document.querySelectorAll(".filter-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".filter-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        this._filterSeverity = btn.dataset.severity || "ALL";
        this.render();
      });
    });

    // Source filter buttons
    document.querySelectorAll(".source-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".source-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        this._filterSource = btn.dataset.source || "ALL";
        this.render();
      });
    });

    // Clear all alerts button
    const clearBtn = document.getElementById("clear-alerts-btn");
    if (clearBtn) {
      clearBtn.addEventListener("click", async () => {
        try {
          await Api.clearAlerts();
        } catch {}
        this._alerts = [];
        this.render();
      });
    }
  },

  /**
   * Merge new alerts from Upload or Live stream into central store.
   */
  mergeAlerts(newAlerts = [], defaultSource = "live") {
    if (!newAlerts || !newAlerts.length) return;

    const existingIds = new Set(this._alerts.map(a => a.id));
    let hasNewCriticalOrHigh = false;

    newAlerts.forEach(a => {
      const alertObj = {
        ...a,
        source: a.source || defaultSource,
      };

      if (!existingIds.has(alertObj.id)) {
        this._alerts.unshift(alertObj); // newest first

        // Selective Toast Popup Policy:
        // 1. Upload & Analyze: Only pop out the primary "Telemetry Dataset Analyzed" summary toast
        // 2. Live Host: Pop out toast for live alerts as they occur
        if (alertObj.source === "upload") {
          if (alertObj.id.startsWith("ds_upload_") || alertObj.title.includes("Dataset Analyzed")) {
            this.showToast("[Upload Analysis] Dataset Analyzed", alertObj.message, alertObj.severity);
          }
        } else if (alertObj.source === "live") {
          this.showToast(`[Live Host] ${alertObj.title}`, alertObj.message, alertObj.severity);
        }
      } else {
        const idx = this._alerts.findIndex(e => e.id === alertObj.id);
        if (idx !== -1) this._alerts[idx] = alertObj;
      }
    });

    // Cap at 100 recent alerts
    if (this._alerts.length > 100) {
      this._alerts = this._alerts.slice(0, 100);
    }

    this.render();
  },

  render() {
    // Update badge count
    const badge = document.getElementById("alert-count");
    if (badge) {
      badge.style.display = this._alerts.length > 0 ? "flex" : "none";
      badge.textContent = this._alerts.length;
    }

    Dashboard.renderAlerts(this._alerts, this._filterSeverity, this._filterSource);
  },

  showToast(title, message, severity = "HIGH") {
    const container = document.getElementById("toast-container");
    if (!container) return;

    const toast = document.createElement("div");
    toast.className = `toast ${severity}`;
    toast.innerHTML = `
      <div>
        <div class="toast-title">${title}</div>
        <div class="toast-body">${message}</div>
      </div>
    `;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translateY(10px)";
      toast.style.transition = "all 0.3s ease";
      setTimeout(() => toast.remove(), 300);
    }, 4500);
  },
};

(function () {
  "use strict";

  // ── Tab switching ────────────────────────────────────────────────────────
  function initTabs() {
    const navBtns = document.querySelectorAll(".nav-btn[data-tab]");
    const panels  = document.querySelectorAll(".tab-panel");

    navBtns.forEach(btn => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.tab;

        navBtns.forEach(b => b.classList.remove("active"));
        panels.forEach(p => p.classList.remove("active"));

        btn.classList.add("active");
        const panel = document.getElementById(`tab-${target}`);
        if (panel) panel.classList.add("active");

        if (target === "live") {
          Live.start();
        }
      });
    });
  }

  // ── Health check ─────────────────────────────────────────────────────────
  async function checkHealth() {
    const ok = await Api.health();
    const dot  = document.getElementById("status-dot");
    const text = document.getElementById("status-text");
    if (ok) {
      if (dot)  dot.className  = "status-dot ok";
      if (text) text.textContent = "Connected";
    } else {
      if (dot)  dot.className  = "status-dot error";
      if (text) text.textContent = "Backend offline";
      showOfflineBanner();
    }
  }

  function showOfflineBanner() {
    const banner = document.createElement("div");
    banner.style.cssText = `
      position: fixed; top: 68px; left: 50%; transform: translateX(-50%);
      background: #fef2f2; border: 1.5px solid #fca5a5; color: #dc2626;
      padding: 0.6rem 1.25rem; border-radius: 8px; font-size: 0.85rem;
      font-weight: 600; z-index: 999; box-shadow: 0 4px 16px rgba(0,0,0,0.1);
    `;
    banner.textContent = "⚠ AEGIS backend is offline. Start the Flask server on port 5000.";
    document.body.appendChild(banner);
    setTimeout(() => banner.remove(), 8000);
  }

  // ── Initial alert fetch ───────────────────────────────────────────────────
  async function loadInitialAlerts() {
    try {
      const alerts = await Api.getAlerts();
      if (alerts.length > 0) {
        AlertStore.mergeAlerts(alerts, "live");
      }
    } catch {
      // Ignore — backend may be starting up
    }
  }

  // ── Boot ─────────────────────────────────────────────────────────────────
  document.addEventListener("DOMContentLoaded", () => {
    AlertStore.init();
    initTabs();
    Upload.init();
    Live.init();

    checkHealth();
    loadInitialAlerts();

    // Start SSE in background for live telemetry
    Live.start();

    console.log("🛡️ AEGIS — Adaptive Telemetry Intelligence Platform loaded.");
  });
})();

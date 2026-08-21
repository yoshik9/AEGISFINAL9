/**
 * AEGIS — Main Entry Point
 * Initialises all modules, handles tab switching, and performs health check.
 */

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

        // Start/stop live stream based on tab visibility
        if (target === "live") {
          Live.start();
        } else {
          // Keep SSE running in background for alerts, but don't re-render live UI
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
        Live._mergeAlerts(alerts);
        Dashboard.renderAlerts(alerts, "ALL");
      }
    } catch {
      // Ignore — backend may be starting up
    }
  }

  // ── Boot ─────────────────────────────────────────────────────────────────
  document.addEventListener("DOMContentLoaded", () => {
    initTabs();
    Upload.init();
    Live.init();

    checkHealth();
    loadInitialAlerts();

    // Start SSE in background immediately for live alerts
    Live.start();

    console.log("🛡️  AEGIS — Adaptive Telemetry Intelligence Platform loaded.");
  });
})();

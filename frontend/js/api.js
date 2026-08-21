/**
 * AEGIS — API Layer
 * All fetch wrappers for communicating with the Flask backend.
 */

const API_BASE = window.location.origin;

const Api = {
  /**
   * Upload a file and run the full AEGIS pipeline.
   * @param {File} file
   * @param {string} [targetCol]
   * @returns {Promise<object>}
   */
  async upload(file, targetCol = "") {
    const form = new FormData();
    form.append("file", file);
    if (targetCol) form.append("target", targetCol);

    const resp = await fetch(`${API_BASE}/api/upload`, {
      method: "POST",
      body: form,
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || "Upload failed");
    return data;
  },

  /**
   * Fetch the latest live telemetry snapshot.
   * @returns {Promise<object>}
   */
  async liveSnapshot() {
    const resp = await fetch(`${API_BASE}/api/live/snapshot`);
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || "Snapshot failed");
    return data;
  },

  /**
   * Fetch all active alerts.
   * @returns {Promise<object[]>}
   */
  async getAlerts() {
    const resp = await fetch(`${API_BASE}/api/alerts`);
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || "Alerts fetch failed");
    return data.alerts || [];
  },

  /**
   * Clear all alerts on the server.
   */
  async clearAlerts() {
    await fetch(`${API_BASE}/api/alerts/clear`, { method: "POST" });
  },

  /**
   * Health check.
   * @returns {Promise<boolean>}
   */
  async health() {
    try {
      const resp = await fetch(`${API_BASE}/api/health`);
      return resp.ok;
    } catch {
      return false;
    }
  },

  /**
   * Return the SSE stream URL.
   */
  liveStreamUrl() {
    return `${API_BASE}/api/live/stream`;
  },
};

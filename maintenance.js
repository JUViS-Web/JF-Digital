(() => {
  "use strict";

  const config = window.JUVIS_CONFIG || {};
  const endpoint = String(config.SUPABASE_URL || "").replace(/\/$/, "");
  const publicKey = config.SUPABASE_ANON_KEY || "";

  function renderNotice(period) {
    const notice = document.getElementById("maintenanceNotice");
    const text = document.getElementById("maintenanceText");
    const dates = document.getElementById("maintenanceDates");
    if (!notice || !text || !dates) return;

    if (!period) {
      notice.classList.add("hidden");
      return;
    }

    const start = new Date(period.starts_at);
    const end = new Date(period.ends_at);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= new Date()) {
      notice.classList.add("hidden");
      return;
    }

    notice.classList.remove("hidden");
    const heading = notice.querySelector("h2");
    if (heading) heading.textContent = new Date() >= start
      ? "JUVIS befindet sich in Wartungsarbeiten"
      : "Wartungsarbeiten angekündigt";

    text.textContent = [period.title, period.message].filter(Boolean).join(" – ");
    dates.textContent = "Offline ab: " + start.toLocaleString("de-DE") +
      " Uhr | Wieder verfügbar ab: " + end.toLocaleString("de-DE") + " Uhr";
  }

  async function loadMaintenanceNotice() {
    if (!endpoint || !publicKey) {
      renderNotice(null);
      return;
    }
    const now = new Date();
    const until = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const query = new URLSearchParams({
      select: "title,starts_at,ends_at,message",
      starts_at: "lte." + until.toISOString(),
      ends_at: "gt." + now.toISOString(),
      order: "starts_at.asc",
      limit: "1"
    });
    try {
      const response = await fetch(endpoint + "/rest/v1/jf_manager_maintenance_periods?" + query.toString(), {
        headers: { apikey: publicKey, Authorization: "Bearer " + publicKey }
      });
      if (!response.ok) throw new Error("Wartungsinformationen konnten nicht geladen werden.");
      const periods = await response.json();
      renderNotice(Array.isArray(periods) ? periods[0] || null : null);
    } catch (error) {
      console.warn("JF DIGITAL Wartungshinweis:", error);
      renderNotice(null);
    }
  }

  loadMaintenanceNotice();
  window.addEventListener("focus", loadMaintenanceNotice);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) loadMaintenanceNotice();
  });
  window.setInterval(loadMaintenanceNotice, 5 * 60 * 1000);
})();
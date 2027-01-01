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
    dates.textContent = (new Date() >= start ? "Wartung seit: " : "Geplant ab: ") +
      start.toLocaleString("de-DE") + " Uhr | Voraussichtlich verfügbar ab: " +
      end.toLocaleString("de-DE") + " Uhr";
  }

  async function loadMaintenanceNotice() {
    if (!endpoint || !publicKey) {
      renderNotice(null);
      return;
    }
    const now = new Date();
    const until = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const query = new URLSearchParams({
      select: "id,title,starts_at,ends_at,message",
      starts_at: "lte." + until.toISOString(),
      ends_at: "gt." + now.toISOString(),
      order: "starts_at.asc",
      limit: "20"
    });
    try {
      const response = await fetch(endpoint + "/rest/v1/jf_manager_maintenance_periods?" + query.toString(), {
        cache: "no-store",
        headers: { apikey: publicKey, Authorization: "Bearer " + publicKey, Accept: "application/json" }
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error("HTTP " + response.status + (detail ? ": " + detail.slice(0, 180) : ""));
      }
      const periods = await response.json();
      const list = Array.isArray(periods) ? periods : [];
      const currentTime = Date.now();
      const current = list.find(period => new Date(period.starts_at).getTime() <= currentTime && new Date(period.ends_at).getTime() > currentTime);
      const next = list.find(period => new Date(period.starts_at).getTime() > currentTime && new Date(period.ends_at).getTime() > currentTime);
      renderNotice(current || next || null);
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
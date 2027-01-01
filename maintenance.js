(() => {
  "use strict";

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
    const client = window.JUVIS_SUPABASE_CLIENT;
    if (!client?.auth || typeof client.from !== "function") {
      renderNotice(null);
      return;
    }

    try {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData?.session) {
        renderNotice(null);
        return;
      }

      const now = new Date();
      const until = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      const { data, error } = await client.from("jf_manager_maintenance_periods")
        .select("id,title,starts_at,ends_at,message")
        .lte("starts_at", until.toISOString())
        .gt("ends_at", now.toISOString())
        .order("starts_at", { ascending: true })
        .limit(20);
      if (error) throw error;

      const periods = Array.isArray(data) ? data : [];
      const currentTime = Date.now();
      const current = periods.find(period => new Date(period.starts_at).getTime() <= currentTime && new Date(period.ends_at).getTime() > currentTime);
      const next = periods.find(period => new Date(period.starts_at).getTime() > currentTime && new Date(period.ends_at).getTime() > currentTime);
      renderNotice(current || next || null);
    } catch (error) {
      console.warn("JF DIGITAL Wartungshinweis:", error);
      renderNotice(null);
    }
  }

  window.JUVIS_MAINTENANCE = { load: loadMaintenanceNotice };
  window.addEventListener("focus", loadMaintenanceNotice);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) loadMaintenanceNotice();
  });
})();

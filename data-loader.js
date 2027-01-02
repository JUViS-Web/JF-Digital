(() => {
  let getSupabase = () => null;
  let getCache = () => ({});
  let canViewAttendance = () => false;
  let canManageFegedienst = () => false;
  let canManageServiceGroups = () => false;
  let render = () => {};
  let showMessage = () => {};
  let activeLoad = null;

  function activeYear(cache) {
    const today = new Date().toISOString().slice(0, 10);
    return (cache.serviceYears || []).find(year => !year.is_archived && year.start_date <= today && year.end_date >= today) || null;
  }

  function keepCurrentYearEvents(cache, rows) {
    const year = activeYear(cache);
    if (!year) return rows;

    // Termine des aktiven Dienstjahres bleiben vollständig sichtbar.
    // Zusätzlich werden zukünftige Termine aus bereits angelegten,
    // nicht archivierten Folge-Dienstjahren geladen. Sonst verschwinden
    // z. B. Februar-Termine bereits am 1. Januar aus Kalender und Dashboard.
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const availableYears = new Set((cache.serviceYears || [])
      .filter(item => !item.is_archived)
      .map(item => String(item.id)));
    const visible = rows.filter(event => {
      if (String(event.service_year_id || "") === String(year.id)) return true;
      const start = event.starts_at ? new Date(event.starts_at) : null;
      const isFuture = start && Number.isFinite(start.getTime()) && start >= today;
      const belongsToOpenYear = !event.service_year_id || availableYears.has(String(event.service_year_id));
      return Boolean(isFuture && belongsToOpenYear);
    });
    const visibleIds = new Set(visible.map(event => String(event.id)));
    cache.archivedEvents = rows.filter(event => !visibleIds.has(String(event.id)));
    return visible;
  }

  function supabaseClient() {
    // Der Callback aus app.js bleibt die bevorzugte Quelle. Der globale
    // Client dient als Fallback, falls ein Modulstart vor init() erfolgt.
    const client = getSupabase?.() || window.JUVIS_SUPABASE_CLIENT || null;
    if (!client || typeof client.from !== "function") {
      throw new Error("Supabase-Client ist noch nicht initialisiert. Bitte Seite neu laden und erneut anmelden.");
    }
    return client;
  }

  async function db(table) {
    const orderColumn =
      table === "events" ? "starts_at" :
      table === "exercises" ? "planned_date" :
      table === "event_registrations" ? "responded_at" :
      "created_at";

    const { data, error } = await supabaseClient()
      .from(table)
      .select("*")
      .order(orderColumn, {
        ascending: true,
        nullsFirst: false
      });

    if (error) throw error;
    return data || [];
  }

  async function load() {
    if (activeLoad) return activeLoad;
    activeLoad = loadInternal();
    try { return await activeLoad; }
    finally { activeLoad = null; }
  }

  async function loadInternal() {
    const cache = getCache();
    const cacheIdentity = { loaderCache: cache, appCacheMatches: cache === window.JUVIS_APP_CACHE_DIAGNOSTICS?.cacheRef,
      before: { members: Array.isArray(cache.members) ? cache.members.length : String(cache.members), awards: Array.isArray(cache.awards) ? cache.awards.length : String(cache.awards) } };
    const failures = [];

    // Bereits geladene Daten bleiben sichtbar, bis ein neuer Abruf erfolgreich
    // abgeschlossen ist. Ein einzelner Timeout darf nicht alle Ansichten leeren.

    const tasks = [
      ["Dienstjahre", async () => { cache.serviceYears = await db("service_years"); }],
      ["Mitglieder", async () => { cache.members = await db("members"); }],
      ["Dienstplan", async () => { cache.events = keepCurrentYearEvents(cache, await db("events")); }],
      ["Übungsdaten", async () => { const rows = await db("exercises"); const year = activeYear(cache); cache.archivedExercises = year ? rows.filter(row => row.service_year_id !== year.id) : []; cache.exercises = year ? rows.filter(row => row.service_year_id === year.id) : rows; }],
      ["Bekleidung", async () => { cache.clothing = await db("clothing"); }],
      ["Dokumente und Links", async () => { cache.docs = await db("documents"); }],
      ["Geburtstage", async () => {
        const { data, error } = await supabaseClient().rpc("juvis_get_calendar_birthdays");
        if (error) throw error;
        cache.birthdays = data || [];
      }],
      ["Teilnehmerzuordnungen", async () => { const eventIds = new Set((cache.events || []).map(event => String(event.id))); cache.eventParticipants = (await db("event_participants")).filter(row => eventIds.has(String(row.event_id))); }],
      ["Dienst-Anmeldungen", async () => { const eventIds = new Set((cache.events || []).map(event => String(event.id))); cache.eventRegistrations = (await db("event_registrations")).filter(row => eventIds.has(String(row.event_id))); }],
      ["Dienstgruppen", async () => {
        if (!canManageServiceGroups()) return;
        cache.serviceGroups = await db("service_groups");
        cache.serviceGroupMembers = await db("service_group_members");
      }],
      ["Anwesenheit", async () => {
        if (canViewAttendance()) { const eventIds = new Set((cache.events || []).map(event => String(event.id))); cache.attendance = (await db("attendance")).filter(row => eventIds.has(String(row.event_id))); }
      }],
      ["Fegedienst", async () => {
        if (!canManageFegedienst()) return;
        const eventIds = new Set((cache.events || []).map(event => String(event.id)));
        cache.fegedienstRecords = (await db("fegedienst_records")).filter(row => eventIds.has(String(row.event_id)));
        const recordIds = new Set(cache.fegedienstRecords.map(row => String(row.id)));
        cache.fegedienstMembers = (await db("fegedienst_members")).filter(row => recordIds.has(String(row.record_id)));
      }],
      ["Auszeichnungen", async () => { cache.awards = await db("member_awards"); }]
    ];

    // Ein Datenbankabruf zur Zeit. Gleichzeitige Modulstarts hatten den
    // Supabase-Verbindungspool mit PGRST003/57014-Timeouts erschoepft.
    let nextTask = 0;
    async function worker() {
      while (nextTask < tasks.length) {
        const index = nextTask++;
        const [label, run] = tasks[index];
        let lastError = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            await run();
            lastError = null;
            break;
          } catch (error) {
            lastError = error;
            const code = String(error?.code || "");
            const status = Number(error?.status || error?.statusCode || 0);
            const message = String(error?.message || error || "").toLowerCase();
            const transient = code === "PGRST003" || code === "57014" ||
              status === 502 || status === 503 || status === 504 ||
              message.includes("timeout") || message.includes("fetch failed") ||
              message.includes("network");
            if (!transient || attempt === 2) break;
            await new Promise(resolve => setTimeout(resolve, 350 * (attempt + 1)));
          }
        }
        if (lastError) {
          failures.push(label + ": " + (lastError?.message || String(lastError)));
          console.error("JF DIGITAL – " + label + " konnten nicht geladen werden:", lastError);
        }
      }
    }

    await worker();

    cacheIdentity.beforeRender = { members: Array.isArray(cache.members) ? cache.members.length : String(cache.members), awards: Array.isArray(cache.awards) ? cache.awards.length : String(cache.awards) };
    try {
      render();
    } catch (error) {
      failures.push("Darstellung: " + (error?.message || String(error)));
      console.error("JF DIGITAL – Daten konnten nicht dargestellt werden:", error);
    }

    // Diagnosewerte für die Fehlersuche: unterscheiden zwischen Daten,
    // die Supabase geliefert hat, und Elementen, die tatsächlich gerendert wurden.
    window.JUVIS_DATA_DIAGNOSTICS = {
      loadedAt: new Date().toISOString(),
      cacheIdentity: { appCacheMatches: cacheIdentity.appCacheMatches, before: cacheIdentity.before, beforeRender: cacheIdentity.beforeRender,
        afterRender: { members: Array.isArray(cache.members) ? cache.members.length : String(cache.members), awards: Array.isArray(cache.awards) ? cache.awards.length : String(cache.awards) },
        reset: window.JUVIS_APP_CACHE_DIAGNOSTICS?.lastReset || null },
      clientReady: Boolean(getSupabase?.() || window.JUVIS_SUPABASE_CLIENT),
      counts: {
        members: (cache.members || []).length,
        events: (cache.events || []).length,
        awards: (cache.awards || []).length,
        participants: (cache.eventParticipants || []).length,
        clothing: (cache.clothing || []).length,
        serviceGroups: (cache.serviceGroups || []).length,
        serviceGroupMembers: (cache.serviceGroupMembers || []).length,
        attendance: (cache.attendance || []).length,
        documents: (cache.docs || []).length
      },
      rendered: {
        members: (document.getElementById("memberList")?.querySelectorAll("[data-open-member]").length || 0) + (document.getElementById("formerMemberList")?.querySelectorAll("[data-open-member]").length || 0),
        awards: document.getElementById("awardList")?.querySelectorAll(".entry").length || 0,
        dashboardStats: document.getElementById("dashboardStats")?.querySelectorAll(".dashboard-stat").length || 0
      },
      failures: [...failures]
    };
    console.info("JF DIGITAL – Datenstatus:", window.JUVIS_DATA_DIAGNOSTICS);

    const renderProblems = [];
    if (window.JUVIS_DATA_DIAGNOSTICS.counts.members > 0 &&
        window.JUVIS_DATA_DIAGNOSTICS.rendered.members === 0) renderProblems.push("Mitgliederliste");
    if (window.JUVIS_DATA_DIAGNOSTICS.counts.awards > 0 &&
        window.JUVIS_DATA_DIAGNOSTICS.rendered.awards === 0) renderProblems.push("Auszeichnungen");
    if (window.JUVIS_DATA_DIAGNOSTICS.rendered.dashboardStats === 0) renderProblems.push("Dashboard-Kennzahlen");

    if (renderProblems.length) {
      showMessage("Supabase hat Daten geliefert (" +
        window.JUVIS_DATA_DIAGNOSTICS.counts.members + " Mitglieder, " +
        window.JUVIS_DATA_DIAGNOSTICS.counts.events + " Dienste, " +
        window.JUVIS_DATA_DIAGNOSTICS.counts.awards + " Auszeichnungen). " +
        "Diese Bereiche wurden im Browser nicht dargestellt: " + renderProblems.join(", ") + ".");
    }

    if (failures.length) {
      showMessage("Einige Daten konnten nicht geladen werden. Andere Bereiche bleiben weiterhin nutzbar. " + failures.join(" · "));
    }

    return { success: failures.length === 0, failures };
  }

  function init(options = {}) {
    getSupabase = options.getSupabase || getSupabase;
    getCache = options.getCache || getCache;
    canViewAttendance = options.canViewAttendance || canViewAttendance;
    canManageFegedienst = options.canManageFegedienst || canManageFegedienst;
    canManageServiceGroups = options.canManageServiceGroups || canManageServiceGroups;
    render = options.render || render;
    showMessage = options.showMessage || showMessage;
  }

  window.JUVIS_DATA_LOADER = { init, db, load };
})();

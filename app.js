(() => {
  
  const cfg = window.JUVIS_CONFIG || {};
 

  const configured =
    cfg.SUPABASE_URL?.includes("supabase.co") &&
    !cfg.SUPABASE_URL.includes("DEIN-PROJEKT") &&
    cfg.SUPABASE_ANON_KEY &&
    !cfg.SUPABASE_ANON_KEY.includes("DEIN_");

  const $ = id => document.getElementById(id);

  // Login-Ereignisse sofort registrieren, bevor weitere App-Module initialisiert werden.
  // So bleibt die Anmeldung bedienbar, falls ein nachgelagerter Bereich einen JS-Fehler auslöst.
  $("authSubmit")?.addEventListener("click", event => {
    event.preventDefault();
    handleAuth();
  });

  $("password")?.addEventListener("keydown", event => {
    if (event.key === "Enter" && !$("authSubmit")?.disabled) {
      event.preventDefault();
      handleAuth();
    }
  });

  // Navigation früh registrieren: optionale Modul-Initialisierungen dürfen
  // die Menübedienung nicht durch einen vorherigen JavaScript-Fehler blockieren.
  // Navigation
  $("logout").onclick = async () => {
    if (!sb) return;

    const { error } = await sb.auth.signOut();

    if (error) {
      msg("Abmelden fehlgeschlagen: " + error.message);
    }
  };


$("nav").onclick = event => {
  const button = event.target.closest("[data-page]");

  if (button) {
    showPage(button.dataset.page);
    $("appLayout").classList.remove("nav-open");
    $("mobileMoreButton")?.setAttribute("aria-expanded", "false");
  }
};

$("mobileTabbar")?.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;

  if (button.id === "mobileMoreButton") {
    const open = $("appLayout").classList.toggle("nav-open");
    button.setAttribute("aria-expanded", String(open));
    return;
  }

  if (button.dataset.page) showPage(button.dataset.page);
});

// Dienstbuch direkt aus dem Kalender öffnen
const calendarView = $("calendarView");

if (calendarView) {
  calendarView.addEventListener("click", event => {
    const button = event.target.closest("[data-open-service-book]");
    if (!button) return;

    window.currentServiceBookEventId =
      button.dataset.openServiceBook;

    showPage("serviceBook");
    renderServiceBook();
  });
}


$("mobileNavClose").addEventListener("click", () => {
  $("appLayout").classList.remove("nav-open");
  $("mobileMoreButton")?.setAttribute("aria-expanded", "false");
});

// Auf iPad lässt sich die obere Island auch über ihre freie Fläche öffnen.
$("nav").addEventListener("click", event => {
  const tablet = window.matchMedia("(min-width: 721px) and (max-width: 1100px)").matches;
  if (!tablet || event.target.closest("[data-page], a, #logout, #mobileNavClose")) return;

  const layout = $("appLayout");
  const expanded = layout.classList.toggle("nav-expanded");
  $("navToggle").setAttribute("aria-expanded", String(expanded));
  $("navToggle").setAttribute(
    "aria-label",
    expanded ? "Navigation einklappen" : "Navigation ausklappen"
  );
  $("navToggle").setAttribute(
    "title",
    expanded ? "Navigation einklappen" : "Navigation ausklappen"
  );
  $("navToggle").innerHTML = '<span aria-hidden="true">' + (expanded ? "‹" : "☰") + '</span>';
});

$("navToggle").addEventListener("click", () => {
  const layout = $("appLayout");
  const mobile = window.matchMedia("(max-width: 720px)").matches;

  if (mobile) {
    const open = layout.classList.toggle("nav-open");

    $("navToggle").setAttribute("aria-expanded", String(open));
    $("navToggle").setAttribute(
      "aria-label",
      open ? "Navigationsmenü schließen" : "Navigationsmenü öffnen"
    );
    $("navToggle").textContent = open ? "✕ Menü schließen" : "☰ Menü";
  } else {
    const expanded = layout.classList.toggle("nav-expanded");

    $("navToggle").setAttribute("aria-expanded", String(expanded));
    $("navToggle").setAttribute(
      "aria-label",
      expanded ? "Navigation einklappen" : "Navigation ausklappen"
    );
    $("navToggle").setAttribute(
      "title",
      expanded ? "Navigation einklappen" : "Navigation ausklappen"
    );
    $("navToggle").innerHTML = '<span aria-hidden="true">' + (expanded ? "‹" : "☰") + '</span>';
  }
});




  
  let sb = null;

  // Supabase-Start erfolgt erst nach der Initialisierung aller Module.
  // So kann die wiederhergestellte Sitzung niemals den Datenloader mit
  // seinem leeren Standard-Cache aufrufen.
  let user = null;
  let profile = null;
  let signingInUserId = null;
  let signedInUserId = null;
  
  const cache = {
  members: [],
  birthdays: [],
  events: [],
  exercises: [],
  clothing: [],
  docs: [],
  attendance: [],
  awards: [],
  fegedienstRecords: [],
  fegedienstMembers: [],
  serviceGroups: [],
  serviceGroupMembers: [],
  eventParticipants: [],
  eventRegistrations: []
};

  // Temporary cache identity diagnostics: compare the app cache with the loader cache.
  window.JUVIS_APP_CACHE_DIAGNOSTICS = { cacheRef: cache, lastReset: null, renderSnapshots: [] };

  const labels = {
    home: "Übersicht",
    memberPortal: "Mein Bereich",
    messages: "Mitteilungen",
    messenger: "Chat",
    polls: "Umfragen",
    members: "Mitglieder",
    awards: "Auszeichnungen",
    events: "Dienstplan",
    serviceGroups: "Dienstgruppen",
    serviceBook: "Dienstbuch",
    absences: "Fehlzeiten",
    fegedienst: "Fegedienst",
    clothing: "Bekleidung",
    lockerManagement: "Spindverwaltung",
    docs: "Dokumente & Links",
    scanner: "Barcode-Scanner",
    admin: "Administration",
    pushAdmin: "Mitteilungen senden",
    pager: "Pager",
    settings: "Einstellungen",
    supportAdmin: "Support-Tickets"
  };

  window.addEventListener("error", e => {
    console.error("JUVIS-Fehler:", e.message, e.lineno);
  });

  window.addEventListener("unhandledrejection", event => {
    const reason = event.reason;
    const detail = reason?.stack || reason?.message || String(reason);
    console.error("JUVIS – nicht behandelter asynchroner Fehler:", reason);
    window.JUVIS_LAST_ASYNC_ERROR = detail;
    msg("Ein Hintergrundvorgang ist fehlgeschlagen: " +
      (reason?.message || String(reason)) +
      (reason?.stack ? " · " + reason.stack.split("\n").slice(1,3).join(" | ") : ""));
  });

  function msg(text, auth = false) {
    const el = $(auth ? "authMessage" : "message");
    if (!el) return;
    el.textContent = text;
    el.classList.remove("hidden");
  }

  function clearMsg(auth = false) {
    const el = $(auth ? "authMessage" : "message");
    if (el) {
      el.textContent = "";
      el.classList.add("hidden");
    }
  }

  function role() {
    const currentRole = profile?.role || "member";

    // Abwärtskompatibilität für bestehende Konten aus dem alten Rollensystem.
    if (currentRole === "leader") return "betreuer";

    return currentRole;
  }

  function hasPermission(permission) {
    const permissions = window.JUVIS_PERMISSIONS;
    if (!permissions || typeof permissions.hasPermission !== "function") {
      console.error("JUVIS-Berechtigungssystem wurde nicht geladen.");
      return false;
    }

    return permissions.hasPermission(role(), permission);
  }

  function isAdmin() {
    return hasPermission("system.manage");
  }

  function canManageUsers() {
    return hasPermission("users.create_accounts") &&
      hasPermission("users.assign_roles");
  }

  function canSendPush() {
    return hasPermission("push.send_groups") || hasPermission("push.send_members");
  }

  function canSendPushBroad() {
    return hasPermission("push.send_groups");
  }

  function canSendPushMembers() {
    return hasPermission("push.send_members");
  }

  function canManageEvents() {
    return hasPermission("events.create") || hasPermission("events.update");
  }

  function canManageAwards() {
    return hasPermission("members.create");
  }

  function canAddTable(table) {
    const permissions = {
      members: "members.create",
      events: "events.create",
      exercises: "services.create",
      clothing: "clothing.assign",
      documents: "documents.upload",
      member_awards: "members.update"
    };
    return Boolean(permissions[table] && hasPermission(permissions[table]));
  }

  function canDeleteTable(table) {
    const permissions = {
      members: "members.deactivate",
      events: "events.delete",
      exercises: "services.delete",
      clothing: "members.update",
      documents: "documents.delete",
      member_awards: "members.update"
    };
    return Boolean(permissions[table] && hasPermission(permissions[table]));
  }

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[char]));
  }

  function formObj(form) {
    return Object.fromEntries(new FormData(form).entries());
  }

  function canAccessPage(page) {
    const rules = {
      home: true,
      settings: true,
      memberPortal: true,
      messages: hasPermission("messages.receive"),
      messenger: hasPermission("messages.receive"),
      polls: hasPermission("polls.view"),
      members: hasPermission("members.view_list") ||
        hasPermission("profile.view_own") || hasPermission("children.view_assigned"),
      awards: canManageAwards(),
      events: hasPermission("services.view") || hasPermission("events.view") ||
        hasPermission("children.services.view"),
      serviceGroups: isAdmin() || hasPermission("events.manage_participants"),
      fegedienst: hasPermission("services.create"),
      clothing: hasPermission("clothing.view") || hasPermission("clothing.assign") ||
        hasPermission("equipment.view_stock"),
      docs: hasPermission("documents.view") || hasPermission("documents.view_shared") ||
        hasPermission("documents.view_released"),
      scanner: ["admin", "jf_wart", "jugendsprecher", "betreuer"].includes(role()),
      lockerManagement: role() === "admin" || hasPermission("lockers.view") || hasPermission("lockers.create") || hasPermission("lockers.update"),
      attendance: hasPermission("attendance.view_all") || hasPermission("attendance.create"),
      absences: hasPermission("attendance.view_all") ||
        ["member", "erziehungsberechtigte", "jugendsprecher", "stv_jugendsprecher", "sonstige_funktion"].includes(role()),
      serviceBook: hasPermission("attendance.view_all"),
      lockerInspection: ["admin","leader","jf_wart","jf_stellvertreter","betreuer","member","sonstige_funktion"].includes(role()),
      admin: isAdmin(),
      pushAdmin: canSendPush(),
      pager: hasPermission("pager.respond") || hasPermission("pager.create"),
      supportAdmin: isAdmin()
    };
    return Boolean(rules[page]);
  }

  window.JUVIS_PAGE_ACCESS_DIAGNOSTICS = {
    checkedAt: null,
    lastAttempt: null,
    pages: () => Object.fromEntries(
      ["serviceGroups","messenger","messages","polls","absences","clothing"].map(page => [page, canAccessPage(page)])
    )
  };

  function updateRoleNavigation() {
    document.querySelectorAll("#nav button[data-page]").forEach(button => {
      const page = button.dataset.page;
      if (page === "admin" || page === "pushAdmin") return;
      button.classList.toggle("hidden", !canAccessPage(page));
    });
    const addEventButton = $("addEventButton");
    if (addEventButton) addEventButton.hidden = !hasPermission("events.create");
    $("adminNav")?.classList.toggle("hidden", !canAccessPage("admin"));
    $("pushAdminNav")?.classList.toggle("hidden", !canAccessPage("pushAdmin"));
    $("supportAdminNav")?.classList.toggle("hidden", !canAccessPage("supportAdmin"));
    renderSidebarIcons();
    renderMobileNavigation();
  }

  const navigationIcons = {
    home: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="5" rx="2"/><rect x="13" y="10" width="8" height="11" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/>',
    memberPortal: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    members: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    awards: '<path d="m12 3 2.2 4.5 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7L12 3Z"/><path d="M8 16.5 7 22l5-2.5 5 2.5-1-5.5"/>',
    events: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M8 14h3M8 17h7"/>',
    serviceGroups: '<path d="M3 7h18M3 12h18M3 17h18"/><circle cx="7" cy="7" r="2"/><circle cx="17" cy="12" r="2"/><circle cx="10" cy="17" r="2"/>',
    messages: '<path d="M21 11.5a8.5 8.5 0 0 1-9 8.5 9.5 9.5 0 0 1-4-.8L3 21l1.8-4.5A8.5 8.5 0 1 1 21 11.5Z"/><path d="M8 11h8M8 15h5"/>',
    messenger: '<path d="M8 10h8M8 14h5"/><path d="M21 11.5a8.5 8.5 0 0 1-9 8.5 9.5 9.5 0 0 1-4-.8L3 21l1.8-4.5A8.5 8.5 0 1 1 21 11.5Z"/><path d="M16 3.5a8.5 8.5 0 0 1 5 7.8"/>',
    lockerInspection: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 3v18M15 8h.01M15 13l1.5 1.5L19 12"/>',
    polls: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h4"/>',
    attendance: '<path d="m5 12 4 4L19 6"/><circle cx="12" cy="12" r="10"/>',
    absences: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    fegedienst: '<path d="m5 12 4 4L19 6"/><path d="M21 12a9 9 0 1 1-5.3-8.2"/>',
    clothing: '<path d="m8 4 4 2 4-2 5 4-3 4-2-2v10H8V10l-2 2-3-4 5-4Z"/>',
    docs: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h8"/>',
    scanner: '<path d="M4 7V4h3M17 4h3v3M20 17v3h-3M7 20H4v-3M4 12h16M8 9v6M12 9v6M16 9v6"/>',
    lockerManagement: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 3v18M15 8h.01M15 16h.01"/>',
    supportAdmin: '<path d="M4 18v-3a8 8 0 0 1 16 0v3"/><path d="M4 18h3v-5H4zM17 13h3v5h-3z"/><path d="M12 21h2"/>',
    admin: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 2Z"/>',
    pushAdmin: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
    pager: '<path d="M12 3a7 7 0 0 0-7 7v4l-2 3h18l-2-3v-4a7 7 0 0 0-7-7Z"/><path d="M9 21h6M12 7v4M12 14h.01"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 2Z"/>',
    logout: '<path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/>',
    publicSupport: '<path d="M14 3h7v7M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'
  };

  function createNavigationIcon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.classList.add("juvis-nav-svg");
    svg.innerHTML = navigationIcons[name] || navigationIcons.docs;
    return svg;
  }

  function renderSidebarIcons() {
    document.querySelectorAll("#nav [data-page]").forEach(button => {
      const page = button.dataset.page;
      const slot = button.querySelector(".nav-icon");
      if (!slot) return;
      slot.replaceChildren(createNavigationIcon(page));
    });
    const supportLink = document.querySelector("#nav .support-nav-link .nav-icon");
    if (supportLink) supportLink.replaceChildren(createNavigationIcon("publicSupport"));
    const logoutIcon = document.querySelector("#nav #logout .nav-icon");
    if (logoutIcon) logoutIcon.replaceChildren(createNavigationIcon("logout"));
  }

  function renderMobileNavigation(activePage) {
    const bar = $("mobileTabbar");
    if (!bar) return;

    const currentRole = role();
    let primaryPages;

    if (currentRole === "admin") {
      primaryPages = [
        { page: "home", label: "Übersicht" },
        { page: "events", label: "Plan" },
        { page: "supportAdmin", label: "Support" }
      ];
    } else if (["jf_wart", "jf_stellvertreter", "betreuer"].includes(currentRole)) {
      primaryPages = [
        { page: "home", label: "Übersicht" },
        { page: "events", label: "Dienstplan" },
        { page: "messages", label: "Mitteilungen" }
      ];
    } else {
      primaryPages = [
        { page: "home", label: "Übersicht" },
        { page: "events", label: "Dienstplan" },
        { page: "absences", label: "Fehlzeiten" }
      ];
    }

    bar.replaceChildren();
    primaryPages.filter(item => canAccessPage(item.page)).forEach(item => {
      const source = document.querySelector('#nav [data-page="' + item.page + '"]');
      if (!source || source.classList.contains("hidden")) return;

      const button = document.createElement("button");
      button.type = "button";
      button.className = "mobile-tab";
      button.dataset.page = item.page;
      button.setAttribute("aria-label", item.label);
      const iconNode = createNavigationIcon(item.page);
      iconNode.classList.add("mobile-tab-icon");
      const label = document.createElement("span");
      label.className = "mobile-tab-label";
      label.textContent = item.label;
      button.append(iconNode, label);
      if (activePage === item.page) {
        button.classList.add("active");
        button.setAttribute("aria-current", "page");
      }
      bar.append(button);
    });

    const more = document.createElement("button");
    more.type = "button";
    more.className = "mobile-tab mobile-tab-more";
    more.id = "mobileMoreButton";
    more.setAttribute("aria-label", "Alle Menüpunkte öffnen");
    const moreIcon = createNavigationIcon("more");
    moreIcon.classList.add("mobile-tab-icon");
    const moreLabel = document.createElement("span");
    moreLabel.className = "mobile-tab-label";
    moreLabel.textContent = "Mehr";
    more.append(moreIcon, moreLabel);
    if (activePage && !primaryPages.some(item => item.page === activePage)) more.classList.add("active");
    more.setAttribute("aria-expanded", String($("appLayout")?.classList.contains("nav-open")));
    bar.append(more);
  }
  function showPage(page) {
    window.JUVIS_PAGE_ACCESS_DIAGNOSTICS.lastAttempt = {
      page,
      allowed: canAccessPage(page),
      at: new Date().toISOString()
    };
    window.JUVIS_PAGE_ACCESS_DIAGNOSTICS.checkedAt = new Date().toISOString();
    if (page !== "scanner") window.JUVIS_SCANNER_UI?.stopCamera?.();
    if (!canAccessPage(page)) {
      msg("Du hast keine Berechtigung für diesen Bereich.");
      return;
    }
    try {
  localStorage.setItem("juvis_last_page", page);
} catch (error) {
  console.warn("Reiter konnte nicht gespeichert werden:", error);
}
    
    if (page === "memberPortal") {
      window.JUVIS_MEMBER_PORTAL_UI?.init({
        getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
        getUser: () => user,
        getRole: role,
        getMembers: () => cache.members,
        getEvents: () => cache.events,
        getParticipants: () => cache.eventParticipants,
        escapeHtml: esc
      });
      window.JUVIS_MEMBER_PORTAL_UI?.load().catch(error => msg("Mitgliederbereich konnte nicht geladen werden: " + error.message));
    }

    if (page === "messages") {
      window.JUVIS_MESSAGES_UI?.load().catch(error => {
        console.error("Mitteilungen konnten nicht geladen werden:", error);
        msg("Mitteilungen konnten nicht geladen werden: " + (error?.message || String(error)));
      });
    }

    if (page === "messenger") {
      window.JUVIS_MESSENGER_UI?.load();
    }

    if (page === "polls") {
      window.JUVIS_POLLS_UI?.load().catch(error => {
        console.error("Umfragen konnten nicht geladen werden:", error);
        msg("Umfragen konnten nicht geladen werden: " + (error?.message || String(error)));
      });
    }

    if (page === "pager") {
      window.JUVIS_PAGER_UI?.load();
    }

    if (page === "settings") {
      window.JUVIS_SETTINGS_UI?.load();
      window.JUVIS_CALENDAR_SUBSCRIPTION_UI?.load();
    }

    if (page === "lockerManagement") {
      window.JUVIS_LOCKER_MANAGEMENT_UI?.init({
        getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
        getUserId: () => user?.id,
        getMembers: () => cache.members,
        canManage: () => role() === "admin" || hasPermission("lockers.create") || hasPermission("lockers.update"),
        escapeHtml: esc,
        showMessage: msg
      });
      window.JUVIS_LOCKER_MANAGEMENT_UI?.load().catch(error => {
        console.error("Spindverwaltung:", error);
        msg("Spindverwaltung konnte nicht geladen werden: " + (error?.message || String(error)));
      });
    }

    if (page === "docs") {
      window.JUVIS_DOCUMENTS_UI?.init({
        getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
        getDocuments: () => cache.docs,
        escapeHtml: esc,
        makeRemoveButton: removeButton,
        saveRecord: add,
        canUpload: () => role() === "admin" || hasPermission("documents.upload"),
        getAllowedAudiences: () => {
          if (role() === "admin" || hasPermission("documents.update")) return ["staff","members","guardians","all"];
          if (role() === "betreuer") return ["staff","members"];
          if (["jugendsprecher","stv_jugendsprecher"].includes(role())) return ["members"];
          return [];
        }
      });
      window.JUVIS_DOCUMENTS_UI?.diagnose?.().catch(error => {
        console.error("Dokumente & Links:", error);
        msg("Dokumente & Links konnten nicht geprüft werden: " + (error?.message || String(error)));
      });
    }

    if (page === "supportAdmin") {
      window.JUVIS_SUPPORT_ADMIN_UI?.load();
    }

    if (page === "pushAdmin" && !canSendPush()) {
      msg("Du hast keine Berechtigung, Push-Mitteilungen zu versenden.");
      return;
    }

    if (page === "admin" && !isAdmin() && !canManageUsers()) {
      msg("Du hast keine Berechtigung für die Benutzerverwaltung.");
      return;
    }

    document.querySelectorAll(".page").forEach(section => {
      section.classList.toggle("hidden", section.id !== page);
    });

    // Kernansichten beim Öffnen erneut aus dem zentralen Cache aufbauen.
    // So bleiben sie auch dann aktuell, wenn der initiale Render vor dem
    // vollständigen Seitenaufbau oder während eines Modulstarts erfolgte.
    try {
      if (page === "home") window.JUVIS_DASHBOARD_UI?.render();
      if (page === "members") window.JUVIS_MEMBER_UI?.renderMemberLists(
        cache.members || [],
        $("memberSearch")?.value || "",
        $("formerMemberSearch")?.value || ""
      );
      if (page === "awards") window.JUVIS_AWARDS_UI?.render(
        cache.awards || [], cache.members || [], esc, removeButton
      );
      if (page === "events") renderCalendar();
      if (page === "clothing") window.JUVIS_CLOTHING_UI?.renderList();
      if (page === "docs") window.JUVIS_DOCUMENTS_UI?.render();
      if (page === "serviceGroups") window.JUVIS_SERVICE_GROUPS_UI?.render();
      if (page === "fegedienst") renderFegedienst();
    } catch (error) {
      console.error("JF DIGITAL – Ansicht konnte beim Öffnen nicht aktualisiert werden:", page, error);
      msg("Ansicht konnte nicht aktualisiert werden: " + (error?.message || String(error)));
    }
    renderCoreDataFallback();

    document.querySelectorAll("#nav button[data-page]").forEach(button => {
      button.classList.toggle("active", button.dataset.page === page);
    });

    $("pageTitle").textContent = labels[page] || page;
    renderMobileNavigation(page);
    $("appLayout")?.classList.remove("nav-open");
    $("mobileMoreButton")?.setAttribute("aria-expanded", "false");
    clearMsg();

    if (page === "scanner" && !window.ZXingBrowser?.BrowserMultiFormatReader) {
      msg("Barcode-Bibliothek konnte nicht geladen werden. Prüfe die Internetverbindung und lade die Seite neu.");
    }
    
        if (page === "absences") {
      renderAbsences();
    }
  }


  async function load() {
    return window.JUVIS_DATA_LOADER.load();
  }


  function removeButton(table, id) {
    return window.JUVIS_DATA_ACTIONS.removeButton(table, id);
  }

function renderFegedienst() {
  window.JUVIS_FEGEDIENST_UI.render(cache, esc, hasPermission("services.create"));
}

  function renderCoreDataFallback() {
    // Letzte Schutzebene: Die zentral geladenen Stammdaten dürfen nicht
    // unsichtbar bleiben, nur weil ein einzelnes UI-Modul nicht rendert.
    const memberList = $("memberList");
    const awardList = $("awardList");

    if (memberList && Array.isArray(cache.members) && cache.members.length) {
      if (memberList.querySelectorAll("[data-open-member]").length === 0) {
        const query = String($("memberSearch")?.value || "").trim().toLocaleLowerCase("de");
        const active = cache.members.filter(member =>
          member && (member.leave_date == null || String(member.leave_date).trim() === "")
        ).filter(member =>
          `${member.first_name || ""} ${member.last_name || ""}`.toLocaleLowerCase("de").includes(query)
        );
        memberList.innerHTML = active.map(member => `
          <button type="button" class="member-card" data-open-member="${esc(member.id)}">
            <span class="member-card-icon">♙</span>
            <span class="member-card-info">
              <strong>${esc(member.first_name)} ${esc(member.last_name)}</strong>
              <small>Aktives Mitglied · Spind ${esc(member.locker_number || "–")}</small>
            </span>
            <span class="member-card-arrow" aria-hidden="true">›</span>
          </button>
        `).join("") || '<p class="muted">Keine aktiven Mitglieder gefunden.</p>';
        console.error("JF DIGITAL: Mitglieder wurden durch den zentralen Render-Fallback dargestellt.");
      }
      const formerList = $("formerMemberList");
      if (formerList && hasPermission("members.view_former") &&
          formerList.querySelectorAll("[data-open-member]").length === 0) {
        const former = cache.members.filter(member =>
          member && member.leave_date != null && String(member.leave_date).trim() !== ""
        );
        formerList.innerHTML = former.map(member => `
          <button type="button" class="member-card" data-open-member="${esc(member.id)}">
            <span class="member-card-icon">♙</span>
            <span class="member-card-info">
              <strong>${esc(member.first_name)} ${esc(member.last_name)}</strong>
              <small>Ausgetreten am ${esc(member.leave_date)} · Spind ${esc(member.locker_number || "–")}</small>
            </span>
            <span class="member-card-arrow" aria-hidden="true">›</span>
          </button>
        `).join("") || '<p class="muted">Keine ausgetretenen Mitglieder gefunden.</p>';
        console.error("JF DIGITAL: Ausgetretene Mitglieder wurden durch den zentralen Render-Fallback dargestellt.");
      }
      window.JUVIS_MEMBER_UI?.bindMemberCardButtons?.();
    }

    if (awardList && Array.isArray(cache.awards) && cache.awards.length &&
        awardList.querySelectorAll(".entry").length === 0) {
      awardList.innerHTML = cache.awards.filter(Boolean).map(award => {
        const member = (cache.members || []).find(item => String(item.id) === String(award.member_id));
        return `
          <div class="entry">
            <div class="icon">★</div>
            <div class="grow">
              <b>${esc(award.title || "Auszeichnung")}</b>
              <small>
                Mitglied: ${member ? esc((member.first_name || "") + " " + (member.last_name || "")) : "Unbekannt"}<br>
                Datum: ${award.awarded_on ? new Date(award.awarded_on + "T00:00:00").toLocaleDateString("de-DE") : "–"}
                ${award.notes ? "<br>Notiz: " + esc(award.notes) : ""}
              </small>
            </div>
            ${removeButton("member_awards", award.id)}
          </div>
        `;
      }).join("");
      console.error("JF DIGITAL: Auszeichnungen wurden durch den zentralen Render-Fallback dargestellt.");
    }

    window.JUVIS_CORE_RENDER_DIAGNOSTICS = {
      memberData: Array.isArray(cache.members) ? cache.members.length : "not-array",
      memberDom: (memberList?.querySelectorAll("[data-open-member]").length || 0) + ($("formerMemberList")?.querySelectorAll("[data-open-member]").length || 0),
      awardData: Array.isArray(cache.awards) ? cache.awards.length : "not-array",
      awardDom: awardList?.querySelectorAll(".entry").length || 0,
      memberUiAvailable: typeof window.JUVIS_MEMBER_UI?.renderMemberLists === "function",
      awardsUiAvailable: typeof window.JUVIS_AWARDS_UI?.render === "function"
    };
  }

  function render() {
    const safe = (label, callback) => {
      try {
        const result = callback();
        if (result && typeof result.catch === "function") {
          result.catch(error => {
            console.error("JF DIGITAL – " + label + ":", error);
            msg(label + " konnten nicht dargestellt werden: " + (error?.message || String(error)));
          });
        }
      } catch (error) {
        console.error("JF DIGITAL – " + label + ":", error);
        msg(label + " konnten nicht dargestellt werden: " + (error?.message || String(error)));
      }
    };

    // Jeder Bereich wird unabhängig dargestellt. Ein Fehler in einem Modul
    // darf die übrigen Listen und Ansichten nicht mehr abbrechen.
    safe("Dashboard", () => window.JUVIS_DASHBOARD_UI?.render());
    safe("Mitglieder", () => window.JUVIS_MEMBER_UI.renderMemberLists(
      cache.members,
      $("memberSearch")?.value || "",
      $("formerMemberSearch")?.value || ""
    ));
    safe("Auswahlfelder", () => {
      window.JUVIS_AWARDS_UI.updateMemberSelect(cache.members, esc);
      window.JUVIS_CLOTHING_UI.updateMemberSelect();
      window.JUVIS_SCANNER_UI?.updateMembers();
    });
    safe("Auszeichnungen", () => window.JUVIS_AWARDS_UI.render(cache.awards, cache.members, esc, removeButton));
    safe("Kalender", renderCalendar);
    safe("Dienstgruppen", () => window.JUVIS_SERVICE_GROUPS_UI?.render());
    if (!document.getElementById("memberPortal")?.classList.contains("hidden")) {
      safe("Mitgliederbereich", () => window.JUVIS_MEMBER_PORTAL_UI?.render());
    }
    safe("Bekleidung", () => window.JUVIS_CLOTHING_UI.renderList());
    safe("Dokumente und Links", () => window.JUVIS_DOCUMENTS_UI.render());
    safe("Anwesenheit", renderAttendance);
    safe("Löschfunktionen", bindDeleteButtons);
    safe("Dienstplanaktionen", () => window.JUVIS_EVENT_ACTIONS.bindEditButtons());
    safe("Fegedienst", renderFegedienst);
    renderCoreDataFallback();
  }

  let calendarMode = "week";
let calendarDate = new Date();

function getCalendarBirthdays() {
  const base = new Date(calendarDate);
  let rangeStart, rangeEnd;
  if (calendarMode === "day") {
    rangeStart = new Date(base.getFullYear(), base.getMonth(), base.getDate());
    rangeEnd = new Date(rangeStart);
    rangeEnd.setDate(rangeEnd.getDate() + 1);
  } else if (calendarMode === "week") {
    rangeStart = new Date(base.getFullYear(), base.getMonth(), base.getDate());
    rangeStart.setDate(rangeStart.getDate() - ((rangeStart.getDay() + 6) % 7));
    rangeEnd = new Date(rangeStart);
    rangeEnd.setDate(rangeEnd.getDate() + 7);
  } else {
    rangeStart = new Date(base.getFullYear(), base.getMonth(), 1);
    rangeEnd = new Date(base.getFullYear(), base.getMonth() + 1, 1);
  }

  const result = [];
  for (const member of cache.birthdays || []) {
    const month = Number(member.birth_month);
    const day = Number(member.birth_day);
    if (!month || !day) continue;
    for (let year = rangeStart.getFullYear(); year <= rangeEnd.getFullYear(); year++) {
      const lastDay = new Date(year, month, 0).getDate();
      const birthday = new Date(year, month - 1, Math.min(day, lastDay), 6, 0, 0);
      if (birthday < rangeStart || birthday >= rangeEnd) continue;
      result.push({
        id: "birthday-" + member.member_id + "-" + year,
        title: "🎂 " + member.first_name + " " + member.last_name,
        starts_at: birthday.toISOString(),
        ends_at: new Date(birthday.getTime() + 30 * 60 * 1000).toISOString(),
        color: "#7952a8",
        type: "birthday"
      });
    }
  }
  return result;
}

let calendarInitialPositioned = false;

function renderCalendar() {
  // Beim ersten Öffnen die Woche des nächsten Dienstes zeigen, falls die
  // aktuelle Woche keine Termine enthält. Danach bleibt die Navigation frei.
  if (!calendarInitialPositioned && (cache.events || []).length) {
    const now = new Date();
    const weekStart = new Date(now);
    weekStart.setHours(0,0,0,0);
    weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 7);
    const hasCurrentWeekEvent = cache.events.some(event => {
      const start = new Date(event.starts_at);
      return Number.isFinite(start.getTime()) && start >= weekStart && start < weekEnd;
    });
    if (!hasCurrentWeekEvent) {
      const next = cache.events
        .filter(event => event.starts_at && new Date(event.starts_at).getTime() >= now.getTime())
        .sort((a,b) => new Date(a.starts_at) - new Date(b.starts_at))[0];
      if (next) calendarDate = new Date(next.starts_at);
    }
    calendarInitialPositioned = true;
  }
  window.JUVIS_CALENDAR_UI?.render({
    getEvents: () => [...cache.events, ...getCalendarBirthdays()],
    calendarDate,
    calendarMode,
    canManage: canManageEvents,
    getRegistrations: () => cache.eventRegistrations,
    canViewRegistrations: () => hasPermission("events.view_registrations"),
    canOpenServiceBook: () => hasPermission("attendance.view_all"),
    removeButton,
    escapeHtml: esc
  });
}



  
  window.JUVIS_CALENDAR_UI?.bindNavigation({
  getCalendarDate: () => calendarDate,
  setCalendarDate: value => { calendarDate = value; },
  getCalendarMode: () => calendarMode,
  setCalendarMode: value => { calendarMode = value; },
  canCreate: () => hasPermission("events.create"),
  getEvents: () => [...cache.events, ...getCalendarBirthdays()],
  canOpenServiceBook: () => hasPermission("attendance.view_all"),
  canEdit: () => hasPermission("events.update"),
  canDelete: () => hasPermission("events.delete"),
  canCancel: () => hasPermission("services.cancel"),
  getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
  getUserId: () => user?.id,
  reload: load,
  showMessage: msg,
  showPage,
  renderServiceBook,
  render: renderCalendar
});

function renderAttendance() {
  window.JUVIS_ATTENDANCE_UI.render();
}

window.JUVIS_ATTENDANCE_UI.init({
  getMembers: () => cache.members,
  getAttendance: () => cache.attendance,
  getEventParticipants: () => cache.eventParticipants,
  getRegistrations: () => cache.eventRegistrations,
  canManage: () => hasPermission("attendance.create"),
  canEditExisting: () => hasPermission("attendance.update"),
  requestCorrection: async (memberId, data) => {
    if (!hasPermission("attendance.correction_request")) throw new Error("Keine Berechtigung.");
    const { error } = await sb.from("attendance_correction_requests").insert({
      event_id: $("attendanceEvent").value,
      member_id: memberId,
      requested_by: user?.id,
      ...data
    });
    if (error) throw error;
    msg("Korrekturantrag wurde an den Jugendfeuerwehrwart übermittelt.");
    return true;
  },
  escapeHtml: esc
});



function renderServiceBookAttendance() {
  window.JUVIS_SERVICE_BOOK_ATTENDANCE_UI.render();
}

async function renderServiceBook() {
  return window.JUVIS_SERVICE_BOOK_UI.render();
}

window.JUVIS_SERVICE_BOOK_UI.init({
  getEvents: () => cache.events,
  getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
  canManage: () => hasPermission("services.update"),
  canView: () => hasPermission("attendance.view_all"),
  escapeHtml: esc,
  renderAttendance,
  renderServiceBookAttendance
});

window.JUVIS_SERVICE_BOOK_ATTENDANCE_UI.init({
  getMembers: () => cache.members,
  getAttendance: () => cache.attendance,
  getEventParticipants: () => cache.eventParticipants,
  getRegistrations: () => cache.eventRegistrations,
  getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
  canManage: () => hasPermission("attendance.update"),
  canView: () => hasPermission("attendance.view_all"),
  escapeHtml: esc
});

window.JUVIS_SERVICE_BOOK_ACTIONS.init({
  getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
  getUserId: () => user?.id,
  canManage: () => hasPermission("services.update"),
  refreshServiceBook: renderServiceBook
});

async function renderAbsences() {
  return window.JUVIS_ABSENCES_UI.render();
}

window.JUVIS_ABSENCES_UI.init({
  getMembers: () => cache.members,
  getEvents: () => cache.events,
  getAttendance: () => cache.attendance,
  getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
  getUser: () => user,
  getRole: role,
  canManage: () => ["admin", "jf_wart", "jf_stellvertreter", "betreuer"].includes(role()),
  canEdit: () => hasPermission("attendance.update"),
  escapeHtml: esc
});
window.JUVIS_ABSENCES_UI.bindFilters(renderAbsences);
window.JUVIS_SERVICE_BOOK_UI.bindBackButton(showPage);


  function bindDeleteButtons() {
    window.JUVIS_DATA_ACTIONS.bindDeleteButtons();
  }

  async function add(table, data) {
    return window.JUVIS_DATA_ACTIONS.add(table, data);
  }

  async function signedIn(authUser) {
    if (!sb || !authUser) return;
    if (signedInUserId === authUser.id || signingInUserId === authUser.id) return;

    signingInUserId = authUser.id;
    user = authUser;

    try {
      const { data, error } = await sb
        .from("profiles")
        .select("*")
        .eq("id", authUser.id)
        .maybeSingle();

      if (error) throw error;

      if (!data || data.is_active === false) {
        await sb.auth.signOut();
        signingInUserId = null;
        signedInUserId = null;
        user = null;
        profile = null;
        msg("Dieses JUViS-Benutzerkonto ist deaktiviert oder nicht mehr freigeschaltet.", true);
        return;
      }
      profile = data;
      // Temporary diagnosis: verify which organization the authenticated profile resolves to.
      window.JUVIS_SESSION_DIAGNOSTICS = {
        profileOrganizationId: String(data.organization_id || ""),
        profileRole: String(data.role || ""),
        profileActive: data.is_active !== false,
        authProfileMatch: String(data.id || "") === String(authUser.id || ""),
        checkedAt: new Date().toISOString()
      };
      // Rollenrechte werden zentral in JF Manager gepflegt und hier übernommen.
      try {
        const { data: configuredPermissions, error: permissionError } = await sb
          .from("jf_manager_role_permissions")
          .select("role,permission_key,enabled")
          .like("permission_key", "jf_digital.%");
        if (permissionError) throw permissionError;
        window.JUVIS_PERMISSIONS?.setOverrides?.(configuredPermissions || []);
      } catch (permissionError) {
        console.error("Konfigurierbare JF-Digital-Rechte konnten nicht geladen werden:", permissionError);
        window.JUVIS_PERMISSIONS?.setOverrides?.([]);
      }
      window.JUVIS_PROFILE_UI?.show();

      window.JUVIS_PUSH_UI?.init({ supabase: sb, user: authUser }).catch(error => {
        console.error("JUVIS Push-Status konnte nicht geladen werden:", error);
      });

      $("authView").classList.add("hidden");
      $("appView").classList.remove("hidden");

      updateRoleNavigation();
      window.JUVIS_PAGER_UI?.init({
        getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
        getUser: () => user,
        getRole: role,
        canCreate: () => hasPermission("pager.create"),
        escapeHtml: esc
      });
      $("technicalMaintenancePanel").hidden = !isAdmin();

      $("welcome").textContent =
        (authUser.email || "Angemeldet") +
        " · Rolle: " +
        window.JUVIS_PERMISSIONS.getRoleLabel(role());

      $("connection").textContent = "Angemeldet";
      window.JUVIS_MAINTENANCE?.load?.();

      let lastPage = "home";

try {
  lastPage = localStorage.getItem("juvis_last_page") || "home";
} catch (error) {
  console.warn("Gespeicherter Reiter konnte nicht geladen werden:", error);
}

const allowedPages = [
  "home",
  "settings",
  "messages",
  "messenger",
  "polls",
  "members",
  "events",
  "serviceGroups",
  "attendance",
  "absences",
  "serviceBook",
  "fegedienst",
  "clothing",
  "lockerManagement",
  "docs",
  "scanner",
  "admin",
  "pushAdmin",
  "pager"
];

const requestedPage = new URLSearchParams(window.location.search).get("page");
if (requestedPage && allowedPages.includes(requestedPage)) {
  lastPage = requestedPage;
}

if (!allowedPages.includes(lastPage)) {
  lastPage = "home";
}

if (lastPage === "admin" && !isAdmin() && !canManageUsers()) {
  lastPage = "home";
}
if (lastPage === "pushAdmin" && !canSendPush()) {
  lastPage = "home";
}

// Zuerst die zentralen Stammdaten laden. Seitenmodule dürfen erst danach
      // eigene Abfragen starten, damit sie den Start-Ladevorgang nicht überholen.
      const pagerParams = new URLSearchParams(window.location.search);
      const pagerAlarmId = pagerParams.get("pager_alarm");
      const pagerAction = pagerParams.get("pager_action");
      if (pagerAlarmId && pagerAction) {
        await window.JUVIS_PAGER_UI?.respondFromNotification(pagerAlarmId, pagerAction);
      }
      const loadResult = await load();
      window.JUVIS_APP_CACHE_DIAGNOSTICS && (window.JUVIS_APP_CACHE_DIAGNOSTICS.afterLoad = {
        time: new Date().toISOString(), members: Array.isArray(cache.members) ? cache.members.length : String(cache.members),
        awards: Array.isArray(cache.awards) ? cache.awards.length : String(cache.awards),
        cacheRef: cache
      });
      if (!loadResult?.success) {
        console.warn("JF DIGITAL: Zentrale Datenladung mit Fehlern abgeschlossen.", loadResult?.failures || []);
      }
      showPage(lastPage);

      // Nach dem Einblenden der App-Ansicht alle datenabhängigen Oberflächen
      // nochmals aus dem vollständig geladenen gemeinsamen Cache aufbauen.
      render();
      window.JUVIS_APP_CACHE_DIAGNOSTICS && (window.JUVIS_APP_CACHE_DIAGNOSTICS.afterRender = {
        time: new Date().toISOString(), members: Array.isArray(cache.members) ? cache.members.length : String(cache.members),
        awards: Array.isArray(cache.awards) ? cache.awards.length : String(cache.awards)
      });

      const dataStatus = window.JUVIS_DATA_DIAGNOSTICS;
      if (dataStatus) {
        dataStatus.rendered = {
          members: (document.getElementById("memberList")?.querySelectorAll("[data-open-member]").length || 0) + (document.getElementById("formerMemberList")?.querySelectorAll("[data-open-member]").length || 0),
          awards: document.getElementById("awardList")?.querySelectorAll(".entry").length || 0,
          dashboardStats: document.getElementById("dashboardStats")?.querySelectorAll(".dashboard-stat").length || 0
        };
      }
      if (dataStatus && (
        (dataStatus.counts.members > 0 && dataStatus.rendered.members === 0) ||
        (dataStatus.counts.awards > 0 && dataStatus.rendered.awards === 0)
      )) {
        console.warn("JF DIGITAL – Daten vorhanden, aber Darstellung unvollständig:", dataStatus);
        msg("Daten sind geladen, werden aber nicht vollständig angezeigt. Mitglieder: " +
          dataStatus.counts.members + " geladen / " + dataStatus.rendered.members +
          " angezeigt; Auszeichnungen: " + dataStatus.counts.awards +
          " geladen / " + dataStatus.rendered.awards + " angezeigt.");
      } else if (loadResult?.failures?.length) {
        msg("Datenabruf unvollständig: " + loadResult.failures.join(" · "));
      }
      await window.JUVIS_GUARDIAN_ABSENCE_UI?.load();
      await window.JUVIS_ATTENDANCE_CORRECTIONS_UI?.load();

      if (isAdmin()) {
        await window.JUVIS_ADMIN_UI.loadMaintenanceSettings();
        await window.JUVIS_ADMIN_UI.loadMaintenancePeriods();
      }
      if (canManageUsers()) {
        await window.JUVIS_ADMIN_UI.loadUsers();
      }
      signedInUserId = authUser.id;
    } catch (error) {
      msg("Benutzerdaten konnten nicht geladen werden: " + error.message);
    } finally {
      if (signingInUserId === authUser.id) signingInUserId = null;
    }
  }

  function signedOut() {
    signingInUserId = null;
    signedInUserId = null;
    user = null;
    profile = null;
    cache.members = [];
    cache.events = [];
    if (window.JUVIS_APP_CACHE_DIAGNOSTICS) {
      window.JUVIS_APP_CACHE_DIAGNOSTICS.lastReset = { time: new Date().toISOString(), reason: "signedOut", stack: new Error().stack };
    }
    cache.exercises = [];
    cache.clothing = [];
    cache.docs = [];
    cache.attendance = [];
    cache.serviceGroups = [];
    cache.serviceGroupMembers = [];
    cache.eventParticipants = [];
    cache.eventRegistrations = [];

    $("appView").classList.add("hidden");
    $("authView").classList.remove("hidden");
    $("adminNav").classList.add("hidden");
    $("connection").textContent = "Nicht angemeldet";
  }

    async function handleAuth() {
      
      clearMsg(true);

      if (!sb?.auth) {
  msg(
    "Diagnose:\n" +
    "Konfiguration vorhanden: " + !!configured + "\n" +
    "Supabase geladen: " + !!window.supabase + "\n" +
    "createClient verfügbar: " + typeof window.supabase?.createClient + "\n" +
    "Client initialisiert: " + !!sb + "\n\n" +
    "Initialisierungsfehler:\n" +
    (window.JUVIS_INIT_ERROR || "Kein Fehler im Initialisierungs-Catch gespeichert."),
    true
  );
  return;
}

    const email = $("username").value.trim();
    const password = $("password").value;

    if (!email || !password) {
      msg("Bitte E-Mail und Passwort eingeben.", true);
      return;
    }

    const button = $("authSubmit");
    button.disabled = true;

    try {
      const { data, error } = await sb.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      if (!data?.session) {
        throw new Error("Die Anmeldung konnte nicht abgeschlossen werden.");
      }
    } catch (error) {
      console.error("Anmeldefehler:", error);
      msg("Anmeldefehler: " + (error?.message || String(error)), true);
    } finally {
      button.disabled = false;
    }
  }
  
  
async function boot() {
  if (!configured || !window.supabase) {
    $("authView").classList.remove("hidden");
    msg(
      "Diagnose: configured = " + !!configured +
      " | Supabase-Bibliothek geladen = " + !!window.supabase,
      true
    );
    $("authSubmit").disabled = true;
    return;
  }

  try {
    sb = window.supabase.createClient(
      cfg.SUPABASE_URL,
      cfg.SUPABASE_ANON_KEY
    );
    window.JUVIS_SUPABASE_CLIENT = sb;
    window.dispatchEvent(new Event("juvis:supabase-ready"));

    const { data, error } = await sb.auth.getSession();

    if (error) {
      msg("Sitzung konnte nicht geprüft werden: " + error.message, true);
    }

    if (data?.session) {
      await signedIn(data.session.user);
    }

    sb.auth.onAuthStateChange((event, session) => {
      // Token-Refreshes sind kein neuer Login und dürfen keinen kompletten
      // Daten- und Modulstart auslösen.
      if (event === "SIGNED_OUT") {
        signedOut();
      } else if (event === "SIGNED_IN" && session?.user && user?.id !== session.user.id) {
        setTimeout(() => signedIn(session.user), 0);
      }
    });
  } catch (error) {
  window.JUVIS_INIT_ERROR = error?.stack || error?.message || String(error);

  console.error("JUVIS-Initialisierungsfehler:", error);

  msg(
    "JUVIS-Initialisierungsfehler:\n" +
    window.JUVIS_INIT_ERROR,
    true
  );

  $("authSubmit").disabled = true;
  }
}

// Supabase wurde bereits am Anfang der App initialisiert.

  // Login-Handler sind am Anfang der Datei registriert.





  // Kritische Seitenmodule werden vor dem asynchronen Login-/Datenstart
  // initialisiert. Ein Fehler in einem nachgelagerten Formularmodul darf
  // diese Bereiche nicht uninitialisiert lassen.
  window.JUVIS_MODULE_INIT_DIAGNOSTICS = window.JUVIS_MODULE_INIT_DIAGNOSTICS || {};
  function initializeCriticalModule(name, callback) {
    try {
      callback();
      window.JUVIS_MODULE_INIT_DIAGNOSTICS[name] = { initialized: true, at: new Date().toISOString(), error: null };
    } catch (error) {
      window.JUVIS_MODULE_INIT_DIAGNOSTICS[name] = { initialized: false, at: new Date().toISOString(), error: error?.stack || error?.message || String(error) };
      console.error("JF DIGITAL – Modulinitialisierung fehlgeschlagen:", name, error);
    }
  }

  initializeCriticalModule("dienstgruppen", () => {
    window.JUVIS_SERVICE_GROUPS_UI.init({
      getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
      getMembers: () => cache.members, getCache: () => cache,
      canManage: () => isAdmin() || hasPermission("events.manage_participants"),
      showMessage: msg, reload: load
    });
    window.JUVIS_SERVICE_GROUPS_UI.bind();
  });
  initializeCriticalModule("umfragen", () => window.JUVIS_POLLS_UI.init({
    getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
    getUser: () => user, getProfile: () => profile, getRole: role,
    canCreate: () => hasPermission("polls.create"),
    canManage: () => hasPermission("polls.manage"),
    canViewResults: () => hasPermission("polls.view_results")
  }));
  initializeCriticalModule("mitteilungen", () => {
    window.JUVIS_MESSAGE_FORMS_UI.init({
      getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
      getUser: () => user, getRole: role,
      canManage: () => ["admin","jf_wart","jf_stellvertreter","betreuer","leader","jugendsprecher","stv_jugendsprecher"].includes(role())
    });
    window.JUVIS_MESSAGES_UI.init({
      getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
      getUser: () => user, getRole: role,
      canSend: () => hasPermission("messages.send_members") || hasPermission("messages.send_groups"),
      canSendBroad: () => hasPermission("messages.send_groups")
    });
  });
  initializeCriticalModule("chat", () => window.JUVIS_MESSENGER_UI.init({
    getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
    getUser: () => user, getRole: role
  }));
  initializeCriticalModule("bekleidung", () => window.JUVIS_CLOTHING_UI.init({
    getMembers: () => cache.members, getClothing: () => cache.clothing,
    getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
    getUserId: () => user?.id,
    canManage: () => hasPermission("clothing.assign"),
    escapeHtml: esc, formObject: formObj, makeRemoveButton: removeButton,
    showMessage: msg, reload: load
  }));

window.JUVIS_DATA_LOADER.init({
  getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
  getCache: () => cache,
  canViewAttendance: () => hasPermission("attendance.view_all"),
  canManageFegedienst: () => hasPermission("services.create"),
  canManageServiceGroups: () => isAdmin() || hasPermission("events.manage_participants"),
  render,
  showMessage: msg
});

  // Supabase erst starten, wenn der gemeinsame Anwendungscache und der
  // Datenloader verbunden sind. Nachgelagerte UI-Module blockieren den Login nicht.
  // Erst starten, nachdem die synchronen UI-Module vollständig initialisiert sind.
  // Der Timer bleibt auch dann aktiv, wenn ein optionales Modul davor einen Fehler wirft.
  setTimeout(() => boot(), 0);

  // Formulare
  window.JUVIS_MEMBER_UI.init({
    canViewList: () => hasPermission("members.view_list"),
    canCreateMembers: () => hasPermission("members.create"),
    canEditAnyMember: () => hasPermission("members.update"),
    canEditOwnProfile: () => hasPermission("profile.update_own_personal_data"),
    canDeleteMembers: () => hasPermission("members.deactivate"),
    canViewFormerMembers: () => hasPermission("members.view_former"),
    canManageAwards,
    showMessage: msg,
    getMember: memberId => cache.members.find(item => String(item.id) === String(memberId)),
    escapeHtml: esc,
    getFormData: formObj,
    saveMember: async (memberData, editingId) => {
      if (editingId) {
        const { error } = await sb
          .from("members")
          .update(memberData)
          .eq("id", editingId);
        if (error) throw error;
        return true;
      }
      return await add("members", memberData);
    },
    reloadMembers: load,
    deleteMemberRecord: async memberId => {
      const { error } = await sb
        .from("members")
        .delete()
        .eq("id", memberId);
      if (error) throw error;
    },
    renderAll: render
  });

  window.JUVIS_MEMBER_UI.bindFormerMembersPanel();

window.JUVIS_MEMBER_UI.bindDeleteMemberButton();


window.JUVIS_MEMBER_UI.bindMemberFormButtons();
    window.JUVIS_MEMBER_UI.bindMemberFormSubmit();
  



window.JUVIS_CALENDAR_UI.bindEventForm({
  canCreate: () => hasPermission("events.create"),
  canUpdate: () => hasPermission("events.update"),
  showMessage: msg,
  getFormData: formObj,
  saveEvent: async (eventData, editingId) => {
    let savedEventId = editingId;
    if (editingId) {
      const { data, error } = await sb
        .from("events")
        .update(eventData)
        .eq("id", editingId)
        .select("id")
        .single();
      if (error) throw error;
      savedEventId = data.id;
    } else {
      const { data, error } = await sb
        .from("events")
        .insert({ ...eventData, created_by: user?.id })
        .select("id")
        .single();
      if (error) throw error;
      savedEventId = data.id;
    }
    // Nicht berechtigte Terminbearbeiter dürfen den gespeicherten Teilnehmerkreis nicht verändern.
    if (editingId && !hasPermission("events.manage_participants")) return true;
    const selection = window.JUVIS_SERVICE_GROUPS_UI.getEventSelection();
    const { error: participantError } = await sb.rpc("juvis_set_event_participants", {
      p_event_id: savedEventId,
      p_scope: selection.scope,
      p_group_ids: selection.group_ids,
      p_member_ids: selection.member_ids
    });
    if (participantError) throw participantError;
    return true;
  },
  reload: load
});

window.JUVIS_FEGEDIENST_ACTIONS.init({
  getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
  getUserId: () => user?.id
});

window.JUVIS_FEGEDIENST_UI.bindFormSubmit({
  canManage: () => hasPermission("services.create"),
  showMessage: msg,
  reload: load,
  saveRecord: data => window.JUVIS_FEGEDIENST_ACTIONS.saveRecord(data)

});







window.JUVIS_ATTENDANCE_CORRECTIONS_UI.init({
  getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
  canReview: () => hasPermission("attendance.correction_approve"),
  canView: () => ["admin","jf_wart","jf_stellvertreter"].includes(role()),
  getMember: memberId => cache.members.find(member => String(member.id) === String(memberId)),
  getEvent: eventId => cache.events.find(event => String(event.id) === String(eventId)),
  reloadData: load
});

window.JUVIS_ATTENDANCE_ACTIONS.init({
  canManage: () => hasPermission("attendance.create"),
  canEditExisting: () => hasPermission("attendance.update"),
  canRequestCorrection: () => hasPermission("attendance.correction_request"),
  getAttendance: () => cache.attendance,
  showMessage: msg,
  getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
  getUserId: () => user?.id,
  getCurrentEventId: () => window.currentServiceBookEventId,
  setCurrentEventId: eventId => { window.currentServiceBookEventId = eventId; },
  reload: load,
  render,
  renderServiceBook,
  showPage
});



window.JUVIS_DATA_ACTIONS.init({
  getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
  getUserId: () => user?.id,
  canAdd: canAddTable,
  canDelete: canDeleteTable,
  showMessage: msg,
  clearMessage: clearMsg,
  reload: load,
  escapeHtml: esc
});

window.JUVIS_EVENT_ACTIONS.init({
  getEvents: () => cache.events,
  canManage: () => hasPermission("events.update"),
  showMessage: msg,
  dateTimeLocalValue: value => window.JUVIS_DATE_UTILS.dateTimeLocalValue(value)
});

window.JUVIS_GUARDIAN_ABSENCE_UI.init({
  getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
  getUser: () => user,
  getRole: role,
  getMembers: () => cache.members,
  getEvents: () => cache.events,
  canReview: () => hasPermission("attendance.update")
});

window.JUVIS_MEMBER_PORTAL_UI.init({
  getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
  getUser: () => user,
  getRole: role,
  getMembers: () => cache.members,
  getEvents: () => cache.events,
  getParticipants: () => cache.eventParticipants,
  escapeHtml: esc
});

window.JUVIS_DASHBOARD_UI.init({
  getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
  getRole: role,
  getUser: () => user,
  getCache: () => cache,
  showPage
});

window.JUVIS_PROFILE_UI.init({
  getUser: () => user,
  getProfile: () => profile,
  getRole: role,
  saveProfile: async data => {
    if (role() !== "erziehungsberechtigte") throw new Error("Keine Berechtigung.");
    const { error: profileError } = await sb.from("profiles")
      .update({ display_name: data.display_name, phone: data.phone || null })
      .eq("id", user.id);
    if (profileError) throw profileError;
    profile = { ...profile, display_name: data.display_name, phone: data.phone || null };

    let emailPending = false;
    if (data.email && data.email !== user.email) {
      const { error: emailError } = await sb.auth.updateUser({ email: data.email });
      if (emailError) throw emailError;
      emailPending = true;
    }
    return { emailPending };
  }
});

window.JUVIS_ADMIN_UI.init({
  getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null, getUser: () => user, isAdmin, canManageUsers,
  getMembers: () => cache.members, reloadData: load, escapeHtml: esc, showMessage: msg
});

window.JUVIS_SETTINGS_UI?.init({
  getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
  getUser: () => user
});

window.JUVIS_CALENDAR_SUBSCRIPTION_UI?.init({
  getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
  getUser: () => user
});

window.JUVIS_PUSH_ADMIN_UI.init({
  getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
  getUser: () => user,
  canSend: canSendPush,
  canSendBroad: canSendPushBroad,
  canSendMembers: canSendPushMembers,
  escapeHtml: esc
});

window.JUVIS_AWARDS_UI.init({
  getFormData: formObj,
  createAward: awardData => add("member_awards", awardData)
});

window.JUVIS_SCANNER_UI.init({
  getClothing: () => cache.clothing,
  getMembers: () => cache.members,
  getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
  canScan: () => ["admin", "jf_wart", "jugendsprecher", "betreuer"].includes(role()),
  showMessage: msg,
  reload: load
});

window.JUVIS_LOCKER_MANAGEMENT_UI.init({
  getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
  getUserId: () => user?.id,
  getMembers: () => cache.members,
  canManage: () => role() === "admin" || hasPermission("lockers.create") || hasPermission("lockers.update"),
  escapeHtml: esc,
  showMessage: msg
});

window.JUVIS_DOCUMENTS_UI.init({
  getSupabase: () => sb || window.JUVIS_SUPABASE_CLIENT || null,
  getDocuments: () => cache.docs,
  escapeHtml: esc,
  makeRemoveButton: removeButton,
  saveRecord: add,
  canUpload: () => hasPermission("documents.upload"),
  getAllowedAudiences: () => {
    if (hasPermission("documents.update")) return ["staff","members","guardians","all"];
    if (role() === "betreuer") return ["staff","members"];
    if (["jugendsprecher","stv_jugendsprecher"].includes(role())) return ["members"];
    return [];
  }
});

  window.setupClothingSizes();

})();

(function () {
  "use strict";
  if (window.JUVIS_CORE_RENDER_WATCH) return;

  const startedAt = new Date().toISOString();
  const events = [];
  const modules = {
    dienstgruppen: { object: "JUVIS_SERVICE_GROUPS_UI", methods: ["load", "render"], selectors: ["#serviceGroupList", "#serviceGroupMemberPicker"] },
    chat: { object: "JUVIS_MESSENGER_UI", methods: ["load"], selectors: ["#messengerConversationList", "#messengerGroupList", "#messengerMessageList"] },
    mitteilungen: { object: "JUVIS_MESSAGES_UI", methods: ["load"], selectors: ["#messageInbox"] },
    umfragen: { object: "JUVIS_POLLS_UI", methods: ["load"], selectors: ["#pollList", "#pollArchive"] },
    fehlzeiten: { object: "JUVIS_ABSENCES_UI", methods: ["render"], selectors: ["#absenceSummary", "#absenceList"] },
    bekleidung: { object: "JUVIS_CLOTHING_UI", methods: ["renderList"], selectors: ["#clothingList", "#standardClothingRequests"] },
    spindverwaltung: { object: "JUVIS_LOCKER_MANAGEMENT_UI", methods: ["load", "render"], selectors: ["#lockerList", "#lockerManagementStatus"] },
    dokumente: { object: "JUVIS_DOCUMENTS_UI", methods: ["render"], selectors: ["#docList", "#docFormStatus"] },
    meinBereich: { object: "JUVIS_MEMBER_PORTAL_UI", methods: ["load", "render"], selectors: ["#memberPortalContent", "#memberPortalStatus"] }
  };
  const state = {};
  Object.keys(modules).forEach(name => state[name] = { calls: {}, errors: [], lastSuccess: null });

  function elementState(selector) {
    const el = document.querySelector(selector);
    if (!el) return { exists: false, children: 0, text: "" };
    return {
      exists: true,
      children: el.children?.length || 0,
      text: (el.innerText || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 220)
    };
  }
  function count(selector) {
    return document.querySelectorAll(selector).length;
  }
  function moduleSnapshot() {
    const result = {};
    for (const [name, config] of Object.entries(modules)) {
      result[name] = {
        calls: { ...state[name].calls },
        errors: state[name].errors.slice(-5),
        lastSuccess: state[name].lastSuccess,
        dom: config.selectors.map(selector => ({ selector, ...elementState(selector) }))
      };
    }
    return result;
  }
  function snapshot() {
    const data = window.JUVIS_DATA_DIAGNOSTICS || {};
    return {
      time: new Date().toISOString(),
      page: document.querySelector(".page:not(.hidden)")?.id || "unbekannt",
      dataLoad: {
        loadedAt: data.loadedAt || null,
        clientReady: data.clientReady ?? null,
        cacheIdentity: data.cacheIdentity || null,
        counts: data.counts || null,
        failures: data.failures || []
      },
      appCache: (() => {
        const cache = window.JUVIS_APP_CACHE_DIAGNOSTICS?.cacheRef || {};
        return Object.fromEntries(["members","awards","serviceGroups","serviceGroupMembers","clothing","attendance","events"].map(key => [
          key, Array.isArray(cache[key]) ? cache[key].length : (cache[key] == null ? String(cache[key]) : typeof cache[key])
        ]));
      })(),
      moduleAvailability: Object.fromEntries(Object.entries(modules).map(([name, config]) => {
        const object = window[config.object];
        return [name, {
          exists: Boolean(object),
          methods: Object.fromEntries(config.methods.map(method => [method, typeof object?.[method] === "function"])),
          debug: typeof object?.getDiagnosticSnapshot === "function" ? object.getDiagnosticSnapshot() : null
        }];
      })),
      targetedDiagnostics: {
        spindverwaltung: window.JUVIS_LOCKER_MANAGEMENT_UI?.getDiagnosticSnapshot?.() || window.JUVIS_LOCKER_DIAGNOSTICS || null,
        dokumente: window.JUVIS_DOCUMENTS_UI?.getDiagnosticSnapshot?.() || window.JUVIS_DOCUMENTS_DIAGNOSTICS || null,
        meinBereich: window.JUVIS_MEMBER_PORTAL_UI?.getDiagnosticSnapshot?.() || null
      },
      moduleInitialization: window.JUVIS_MODULE_INIT_DIAGNOSTICS || null,
      pageAccess: {
        pages: window.JUVIS_PAGE_ACCESS_DIAGNOSTICS?.pages?.() || null,
        lastAttempt: window.JUVIS_PAGE_ACCESS_DIAGNOSTICS?.lastAttempt || null
      },
      rendered: {
        members: count("#memberList [data-open-member], #formerMemberList [data-open-member]"),
        awards: count("#awardList .entry"),
        serviceGroups: count("#serviceGroupList .service-group-card"),
        chatConversations: count("#messengerConversationList [data-chat-id]"),
        chatGroups: count("#messengerGroupList [data-group-id]"),
        chatMessages: count("#messengerMessageList .messenger-bubble"),
        messages: count("#messageInbox .entry, #messageInbox article, #messageInbox [data-message-id]"),
        polls: count("#pollList [data-poll-card]"),
        archivedPolls: count("#pollArchive [data-poll-card]"),
        absences: count("#absenceList .entry"),
        clothing: count("#clothingList .entry")
      },
      modules: moduleSnapshot(),
      session: window.JUVIS_SESSION_DIAGNOSTICS || null,
      script: document.querySelector('script[src*="app.js"]')?.src || "nicht gefunden"
    };
  }
  function record(name, method, operation, detail) {
    events.push({ time: new Date().toISOString(), module: name, method, operation, detail: String(detail || "").slice(0, 500) });
    if (events.length > 80) events.shift();
  }
  function installWrappers() {
    for (const [name, config] of Object.entries(modules)) {
      const object = window[config.object];
      if (!object) continue;
      for (const method of config.methods) {
        const original = object[method];
        if (typeof original !== "function" || original.__coreWatchWrapped) continue;
        const wrapped = function (...args) {
          state[name].calls[method] = (state[name].calls[method] || 0) + 1;
          record(name, method, "aufgerufen");
          let result;
          try {
            result = original.apply(this, args);
          } catch (error) {
            state[name].errors.push({ method, message: error?.message || String(error), time: new Date().toISOString() });
            record(name, method, "synchroner Fehler", error?.stack || error);
            updatePanel();
            throw error;
          }
          if (result && typeof result.then === "function") {
            return result.then(value => {
              state[name].lastSuccess = new Date().toISOString();
              record(name, method, "erfolgreich");
              updatePanel();
              return value;
            }).catch(error => {
              state[name].errors.push({ method, message: error?.message || String(error), time: new Date().toISOString() });
              if (state[name].errors.length > 10) state[name].errors.shift();
              record(name, method, "asynchroner Fehler", error?.stack || error);
              updatePanel();
              throw error;
            });
          }
          state[name].lastSuccess = new Date().toISOString();
          record(name, method, "erfolgreich");
          updatePanel();
          return result;
        };
        wrapped.__coreWatchWrapped = true;
        object[method] = wrapped;
      }
    }
  }

  let panel, output;
  function report() {
    return JSON.stringify({
      diagnostic: "JF DIGITAL module-load-render-watch v2",
      startedAt,
      current: snapshot(),
      targetedRun: window.JUVIS_TARGETED_DIAGNOSTIC_RUN || null,
      recentEvents: events.slice(-50)
    }, null, 2);
  }
  function updatePanel() {
    if (!output) return;
    const data = snapshot();
    output.textContent =
      "Ansicht: " + data.page + "\n" +
      "Dienstgruppen: " + data.rendered.serviceGroups + " | Chat: " + data.rendered.chatConversations + " | Mitteilungen: " + data.rendered.messages + "\n" +
      "Umfragen: " + data.rendered.polls + " | Fehlzeiten: " + data.rendered.absences + " | Bekleidung: " + data.rendered.clothing + "\n" +
      "Letzte Datenladung: " + (data.dataLoad.loadedAt || "noch keine") + "\n" +
      "Fehler erfasst: " + Object.values(data.modules).reduce((sum, item) => sum + item.errors.length, 0) + "\\n" +
      "Bereichsdiagnose: Spindverwaltung / Dokumente / Mein Bereich";
  }
  function mount() {
    if (panel || !document.body) return;
    panel = document.createElement("section");
    panel.id = "juvisCoreRenderWatch";
    panel.style.cssText = "position:fixed;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:2147483000;width:min(410px,calc(100vw - 24px));padding:12px;border:1px solid #9aa4b2;border-radius:14px;background:Canvas;color:CanvasText;box-shadow:0 8px 32px #0003;font:12px/1.45 system-ui;display:none";
    const heading = document.createElement("strong");
    heading.textContent = "JF DIGITAL – Moduldiagnose";
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "Schließen";
    close.style.cssText = "float:right;padding:4px 8px";
    close.onclick = () => { panel.style.display = "none"; };
    output = document.createElement("pre");
    output.style.cssText = "white-space:pre-wrap;overflow-wrap:anywhere;max-height:190px;overflow:auto;margin:10px 0";
    const copy = document.createElement("button");
    copy.type = "button";
    copy.textContent = "Diagnose kopieren";
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(report());
        copy.textContent = "Kopiert";
      } catch (_) {
        output.textContent = report();
        copy.textContent = "Text markieren und kopieren";
      }
    };
    const runTargeted = document.createElement("button");
    runTargeted.type = "button";
    runTargeted.textContent = "Bereichsdiagnose starten";
    runTargeted.style.cssText = "margin:8px 8px 0 0";
    runTargeted.onclick = async () => {
      runTargeted.disabled = true;
      runTargeted.textContent = "Prüfe Bereiche …";
      const jobs = [
        ["Spindverwaltung", () => window.JUVIS_LOCKER_MANAGEMENT_UI?.load?.()],
        ["Dokumente & Links", () => window.JUVIS_DOCUMENTS_UI?.diagnose?.()],
        ["Mein Bereich", () => window.JUVIS_MEMBER_PORTAL_UI?.load?.()]
      ];
      const results = await Promise.all(jobs.map(async ([name, run]) => {
        try { await run(); return { name, result: "ok" }; }
        catch (error) { return { name, result: "error", message: error?.message || String(error) }; }
      }));
      window.JUVIS_TARGETED_DIAGNOSTIC_RUN = { time: new Date().toISOString(), results };
      updatePanel();
      output.textContent = report();
      runTargeted.disabled = false;
      runTargeted.textContent = "Bereichsdiagnose erneut starten";
    };
    const refresh = document.createElement("button");
    refresh.type = "button";
    refresh.textContent = "Aktualisieren";
    refresh.style.marginLeft = "8px";
    refresh.onclick = updatePanel;
    panel.append(heading, close, output, runTargeted, copy, refresh);
    document.body.append(panel);
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.id = "juvisCoreRenderWatchToggle";
    trigger.textContent = "Diagnose";
    trigger.style.cssText = "position:fixed;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:2147482999;border:1px solid #9aa4b2;border-radius:999px;padding:8px 13px;background:Canvas;color:CanvasText;box-shadow:0 3px 14px #0003;font:600 12px system-ui";
    trigger.onclick = () => { panel.style.display = panel.style.display === "none" ? "block" : "none"; updatePanel(); };
    document.body.append(trigger);
    updatePanel();
  }

  window.JUVIS_CORE_RENDER_WATCH = { snapshot, report, events, modules: state, update: updatePanel };
  installWrappers();
  const timer = window.setInterval(installWrappers, 250);
  window.setTimeout(() => window.clearInterval(timer), 30000);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
})();
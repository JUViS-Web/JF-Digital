(function () {
  "use strict";
  if (window.JUVIS_CORE_RENDER_WATCH) return;

  const startedAt = new Date().toISOString();
  const events = [];
  const calls = { memberRender: 0, awardsRender: 0 };
  const ids = new Set(["memberList", "formerMemberList", "awardList"]);
  const nativeInnerHTML = Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML");
  const nativeReplaceChildren = Element.prototype.replaceChildren;
  const nativeAppendChild = Element.prototype.appendChild;

  function count(id, selector) {
    return document.getElementById(id)?.querySelectorAll(selector).length || 0;
  }
  function snapshot() {
    return {
      time: new Date().toISOString(),
      page: document.querySelector(".page:not(.hidden)")?.id || "unbekannt",
      members: count("memberList", "[data-open-member]"),
      formerMembers: count("formerMemberList", "[data-open-member]"),
      awards: count("awardList", ".entry"),
      cache: {
        members: window.JUVIS_DATA_LOAD_DIAGNOSTICS?.loaded?.members ?? window.JUVIS_CORE_RENDER_DIAGNOSTICS?.loaded?.members ?? null,
        awards: window.JUVIS_DATA_LOAD_DIAGNOSTICS?.loaded?.awards ?? window.JUVIS_CORE_RENDER_DIAGNOSTICS?.loaded?.awards ?? null
      },
      calls: { ...calls },
      coreRender: window.JUVIS_CORE_RENDER_DIAGNOSTICS || null,
      dataLoad: window.JUVIS_DATA_LOAD_DIAGNOSTICS || null,
      script: document.querySelector('script[src*="app.js"]')?.src || "nicht gefunden"
    };
  }
  function record(operation, node) {
    if (!node || !ids.has(node.id)) return;
    events.push({
      time: new Date().toISOString(),
      target: node.id,
      operation,
      children: node.children?.length ?? null,
      text: (node.textContent || "").trim().slice(0, 100),
      stack: new Error().stack?.split("\n").slice(2, 8).join("\n") || ""
    });
    if (events.length > 40) events.shift();
    updatePanel();
  }

  if (nativeInnerHTML?.set) {
    Object.defineProperty(Element.prototype, "innerHTML", {
      configurable: nativeInnerHTML.configurable,
      enumerable: nativeInnerHTML.enumerable,
      get: nativeInnerHTML.get,
      set(value) {
        nativeInnerHTML.set.call(this, value);
        record("innerHTML gesetzt", this);
      }
    });
  }
  if (nativeReplaceChildren) {
    Element.prototype.replaceChildren = function (...nodes) {
      const result = nativeReplaceChildren.apply(this, nodes);
      record("replaceChildren", this);
      return result;
    };
  }
  if (nativeAppendChild) {
    Element.prototype.appendChild = function (node) {
      const result = nativeAppendChild.call(this, node);
      record("appendChild", this);
      return result;
    };
  }

  function wrapRender(object, key, counter) {
    if (!object || typeof object[key] !== "function" || object[key].__coreWatchWrapped) return;
    const original = object[key];
    const wrapped = function (...args) {
      calls[counter]++;
      events.push({
        time: new Date().toISOString(),
        target: key,
        operation: "Renderfunktion aufgerufen",
        children: null,
        text: "Argumente: " + args.map(value => Array.isArray(value) ? "Array(" + value.length + ")" : typeof value).join(", "),
        stack: new Error().stack?.split("\n").slice(2, 7).join("\n") || ""
      });
      if (events.length > 40) events.shift();
      return original.apply(this, args);
    };
    wrapped.__coreWatchWrapped = true;
    object[key] = wrapped;
  }

  function installWrappers() {
    wrapRender(window.JUVIS_MEMBER_UI, "renderMemberLists", "memberRender");
    wrapRender(window.JUVIS_AWARDS_UI, "render", "awardsRender");
  }

  let panel, output;
  function updatePanel() {
    if (!output) return;
    const data = snapshot();
    output.textContent =
      "Ansicht: " + data.page + "\n" +
      "Mitglieder sichtbar: " + data.members + " | Ehemalige: " + data.formerMembers + "\n" +
      "Auszeichnungen sichtbar: " + data.awards + "\n" +
      "Renderaufrufe: Mitglieder " + calls.memberRender + " | Auszeichnungen " + calls.awardsRender + "\n" +
      "Geladen laut Diagnose: Mitglieder " + data.cache.members + " | Auszeichnungen " + data.cache.awards + "\n" +
      "Letzte DOM-Änderung: " + (events.length ? events[events.length - 1].target + " – " + events[events.length - 1].operation : "noch keine erfasst");
  }

  function report() {
    return JSON.stringify({
      diagnostic: "JF DIGITAL core-render-watch v1",
      startedAt,
      current: snapshot(),
      recentChanges: events.slice(-25)
    }, null, 2);
  }

  function mount() {
    if (panel || !document.body) return;
    panel = document.createElement("section");
    panel.id = "juvisCoreRenderWatch";
    panel.style.cssText = "position:fixed;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:2147483000;width:min(390px,calc(100vw - 24px));padding:12px;border:1px solid #9aa4b2;border-radius:14px;background:Canvas;color:CanvasText;box-shadow:0 8px 32px #0003;font:12px/1.45 system-ui;display:none";
    const heading = document.createElement("strong");
    heading.textContent = "JF DIGITAL – Renderdiagnose";
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "Schließen";
    close.style.cssText = "float:right;padding:4px 8px";
    close.onclick = () => { panel.style.display = "none"; };
    output = document.createElement("pre");
    output.style.cssText = "white-space:pre-wrap;overflow-wrap:anywhere;max-height:180px;overflow:auto;margin:10px 0";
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
    const refresh = document.createElement("button");
    refresh.type = "button";
    refresh.textContent = "Aktualisieren";
    refresh.style.marginLeft = "8px";
    refresh.onclick = updatePanel;
    panel.append(heading, close, output, copy, refresh);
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

  window.JUVIS_CORE_RENDER_WATCH = { snapshot, report, events, calls, update: updatePanel };
  installWrappers();
  const timer = window.setInterval(installWrappers, 500);
  window.setTimeout(() => window.clearInterval(timer), 15000);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
  const observer = new MutationObserver(updatePanel);
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
(() => {
  "use strict";

  const db = window.JUVIS_SUPABASE_CLIENT;
  if (!db) {
    console.error("JF DIGITAL Bekleidungsmeldungen: gemeinsamer Supabase-Client ist nicht verfügbar.");
    return;
  }
  const $ = id => document.getElementById(id);
  const staffRoles = ["admin", "jf_wart", "jf_stellvertreter", "betreuer"];
  let currentUser = null;
  let currentRole = "member";
  let currentMember = null;
  let ownClothing = [];
  let initialized = false;

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[char]));
  }

  function ensurePanel() {
    const section = $("clothing");
    if (!section || $("clothingReportsPanel")) return;
    const panel = document.createElement("div");
    panel.className = "panel";
    panel.id = "clothingReportsPanel";
    panel.innerHTML = `
      <div class="row row-space-between">
        <div><h2>Bekleidung melden</h2><p class="muted">Melde ein Kleidungsstück, das nicht passt, verloren gegangen oder beschädigt ist.</p></div>
        <button type="button" class="secondary" id="clothingReportsRefresh">Aktualisieren</button>
      </div>
      <div id="clothingMemberReportArea">
        <form id="clothingReportForm" class="clothing-report-form">
          <label for="clothingReportItem">Kleidungsstück</label>
          <select id="clothingReportItem" required><option value="">Wird geladen …</option></select>
          <label for="clothingReportReason">Meldegrund</label>
          <select id="clothingReportReason" required>
            <option value="too_small">Zu klein</option>
            <option value="too_large">Zu groß</option>
            <option value="lost">Verloren gegangen</option>
            <option value="damaged">Beschädigt</option>
          </select>
          <label for="clothingReportDescription">Zusätzliche Angaben (optional)</label>
          <textarea id="clothingReportDescription" maxlength="1000" rows="2" placeholder="z. B. benötigte Größe oder weitere Informationen"></textarea>
          <button type="submit" id="clothingReportSubmit">Meldung absenden</button>
          <p id="clothingReportStatus" class="muted tiny" role="status" aria-live="polite"></p>
        </form>
        <div class="clothing-report-divider"></div>
        <h3>Meine Meldungen</h3>
        <div id="myClothingReports"><p class="muted">Meldungen werden geladen …</p></div>
      </div>
      <div id="staffClothingReportsArea" class="hidden">
        <div class="clothing-report-divider"></div>
        <div class="row row-space-between"><h3>Eingegangene Meldungen</h3><span id="clothingReportCount" class="muted tiny"></span></div>
        <p id="staffClothingReportsStatus" class="muted tiny" role="status" aria-live="polite"></p>\n        <div id="allClothingReports"><p class="muted">Meldungen werden geladen …</p></div>
      </div>`;
    const listPanel = $("clothingList")?.closest(".panel");
    if (listPanel) listPanel.insertAdjacentElement("afterend", panel);
    else section.appendChild(panel);
    $("clothingReportsRefresh").addEventListener("click", loadAll);
    $("clothingReportForm").addEventListener("submit", submitReport);
  }

  function setStatus(message, error = false) {
    const target = $("clothingReportStatus");
    if (!target) return;
    target.textContent = message;
    target.classList.toggle("error", error);
  }

  function statusLabel(status) {
    return status === "completed" ? "Erledigt" :
      status === "in_progress" ? "In Bearbeitung" : "Neu";
  }

  function reasonLabel(reason) {
    return ({too_small:"Zu klein",too_large:"Zu groß",lost:"Verloren gegangen",damaged:"Beschädigt"})[reason] || "Unbekannt";
  }

  function dateLabel(value) {
    return value ? new Date(value).toLocaleDateString("de-DE") : "–";
  }

  async function loadMemberContext() {
    currentMember = null;
    ownClothing = [];
    if (!currentUser) return;

    const { data: member, error: memberError } = await db
      .from("members")
      .select("id,first_name,last_name")
      .eq("auth_user_id", currentUser.id)
      .maybeSingle();
    if (memberError) throw memberError;
    currentMember = member || null;

    if (!currentMember) return;
    const { data, error } = await db
      .from("clothing")
      .select("id,item,size")
      .eq("member_id", currentMember.id)
      .order("item", { ascending: true });
    if (error) throw error;
    ownClothing = data || [];
  }

  function renderItemOptions() {
    const select = $("clothingReportItem");
    if (!select) return;
    if (!currentMember) {
      select.innerHTML = '<option value="">Kein Mitgliedsprofil verknüpft</option>';
      select.disabled = true;
      return;
    }
    if (!ownClothing.length) {
      select.innerHTML = '<option value="">Keine Bekleidungsstücke zugeordnet</option>';
      select.disabled = true;
      return;
    }
    select.disabled = false;
    select.innerHTML = '<option value="">Kleidungsstück auswählen …</option>' +
      ownClothing.map(item => `<option value="${esc(item.id)}">${esc(item.item)} · Größe ${esc(item.size || "–")}</option>`).join("");
  }

  function renderReport(report, staffView = false) {
    const clothing = report.clothing || {};
    const member = report.members || {};
    const statusControl = staffView ? `
      <div class="clothing-report-actions">
        <label for="report-status-${esc(report.id)}">Status</label>
        <select id="report-status-${esc(report.id)}" data-report-status="${esc(report.id)}">
          <option value="new" ${report.status === "new" ? "selected" : ""}>Neu</option>
          <option value="in_progress" ${report.status === "in_progress" ? "selected" : ""}>In Bearbeitung</option>
          <option value="completed" ${report.status === "completed" ? "selected" : ""}>Erledigt</option>
        </select>
        <label for="report-note-${esc(report.id)}">Rückmeldung (optional)</label>
        <textarea id="report-note-${esc(report.id)}" data-report-note maxlength="1000" rows="2" placeholder="Rückmeldung an das Mitglied">${esc(report.resolution_note || "")}</textarea>
        <button type="button" class="secondary" data-save-report="${esc(report.id)}">Änderung speichern</button>
      </div>` : (report.resolution_note ? `<p class="muted tiny">Rückmeldung: ${esc(report.resolution_note)}</p>` : "");
    return `
      <article class="entry clothing-report-entry">
        <div class="grow">
          <strong>${esc(clothing.item || "Kleidungsstück")} · ${reasonLabel(report.reason)}</strong>
          <small>${staffView ? esc([member.first_name, member.last_name].filter(Boolean).join(" ")) + " · " : ""}${dateLabel(report.created_at)} · ${statusLabel(report.status)}</small>
          ${report.description ? `<p>${esc(report.description)}</p>` : ""}
          ${statusControl}
        </div>
      </article>`;
  }

  async function loadOwnReports() {
    const target = $("myClothingReports");
    if (!target) return;
    if (!currentMember) {
      target.innerHTML = '<p class="muted">Dein Mitgliedsprofil ist noch nicht mit diesem Benutzerkonto verknüpft. Bitte wende dich an die Jugendfeuerwehrleitung.</p>';
      return;
    }
    const { data, error } = await db
      .from("clothing_reports")
      .select("id,reason,description,status,resolution_note,created_at,clothing(item,size)")
      .eq("member_id", currentMember.id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    target.innerHTML = (data || []).map(item => renderReport(item)).join("") ||
      '<p class="muted">Du hast bisher keine Bekleidung gemeldet.</p>';
  }

  async function loadStaffReports() {
    const target = $("allClothingReports");
    if (!target) return;
    const { data, error } = await db
      .from("clothing_reports")
      .select("id,member_id,reason,description,status,resolution_note,created_at,clothing(item,size),members(first_name,last_name)")
      .order("created_at", { ascending: false });
    if (error) throw error;
    $("clothingReportCount").textContent = (data || []).length + " Meldung(en)";
    target.innerHTML = (data || []).map(item => renderReport(item, true)).join("") ||
      '<p class="muted">Es liegen keine Bekleidungsmeldungen vor.</p>';
    target.querySelectorAll("[data-save-report]").forEach(button => {
      button.addEventListener("click", () => updateReport(button.dataset.saveReport));
    });
  }

  async function updateReport(reportId) {
    const status = document.getElementById("report-status-" + reportId)?.value;
    const note = document.getElementById("report-note-" + reportId)?.value.trim() || null;
    if (!["new", "in_progress", "completed"].includes(status)) return;
    try {
      const { error } = await db.from("clothing_reports").update({
        status,
        resolution_note: note,
        reviewed_by: currentUser.id,
        reviewed_at: new Date().toISOString()
      }).eq("id", reportId);
      if (error) throw error;
      await loadStaffReports();
    } catch (error) {
      setStatus("Status konnte nicht gespeichert werden: " + error.message, true);
    }
  }

  async function submitReport(event) {
    event.preventDefault();
    if (!currentUser || !currentMember) {
      setStatus("Dein Mitgliedsprofil ist nicht verknüpft.", true);
      return;
    }
    const clothingId = $("clothingReportItem").value;
    const reason = $("clothingReportReason").value;
    const description = $("clothingReportDescription").value.trim();
    if (!clothingId || !["too_small", "too_large", "lost", "damaged"].includes(reason)) {
      setStatus("Bitte Kleidungsstück und Meldegrund auswählen.", true);
      return;
    }
    const button = $("clothingReportSubmit");
    button.disabled = true;
    setStatus("Meldung wird gesendet …");
    try {
      const { error } = await db.from("clothing_reports").insert({
        member_id: currentMember.id,
        clothing_id: clothingId,
        reason,
        description: description || null,
        created_by: currentUser.id
      });
      if (error) throw error;
      $("clothingReportForm").reset();
      setStatus("Deine Meldung wurde übermittelt.");
      await loadOwnReports();
    } catch (error) {
      setStatus("Meldung konnte nicht gesendet werden: " + error.message, true);
    } finally {
      button.disabled = false;
    }
  }

  async function loadAll() {
    if (!currentUser) return;
    try {
      await loadMemberContext();
      renderItemOptions();
      await loadOwnReports();
      if (staffRoles.includes(currentRole)) await loadStaffReports();
    } catch (error) {
      setStatus("Bekleidungsmeldungen konnten nicht geladen werden: " + error.message, true);
      console.error("JUVIS Bekleidungsmeldungen:", error);
    }
  }

  async function handleSession(session) {
    currentUser = session?.user || null;
    currentRole = "member";
    if (!currentUser) {
      $("clothingReportsPanel")?.classList.add("hidden");
      return;
    }
    try {
      const { data, error } = await db.from("profiles")
        .select("role").eq("id", currentUser.id).maybeSingle();
      if (error) throw error;
      currentRole = data?.role || "member";
      $("clothingReportsPanel")?.classList.remove("hidden");
      await loadAll();
      // Staff accounts can also submit reports when they have a linked member profile.
      $("clothingMemberReportArea")?.classList.toggle("hidden", !currentMember);
      $("staffClothingReportsArea")?.classList.toggle("hidden", !staffRoles.includes(currentRole));
    } catch (error) {
      setStatus("Benutzerkonto konnte nicht geprüft werden: " + error.message, true);
    }
  }

  function init() {
    if (initialized) return;
    initialized = true;
    ensurePanel();
    db.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") {
        setTimeout(() => handleSession(session), 0);
      }
    });
    db.auth.getSession().then(({ data, error }) => {
      if (error) throw error;
      return handleSession(data.session);
    }).catch(error => setStatus("Anmeldung konnte nicht geprüft werden: " + error.message, true));
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();

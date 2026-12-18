(() => {
  "use strict";
  let sb = null, hasPermission = () => false, showMessage = () => {}, reload = async () => {}, getMember = () => null;
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[ch]));
  const date = value => value ? new Date(value + "T00:00:00").toLocaleDateString("de-DE") : "–";
  const canStatus = () => hasPermission("members.status.manage");
  const canConsent = () => hasPermission("members.consent.manage");
  const canPdf = () => hasPermission("members.export_pdf");
  const STATUS_LABELS = {active:"Aktiv",on_leave:"Beurlaubt",transferred:"Übergang",left:"Ausgetreten"};
  function statusLabel(status) { return STATUS_LABELS[status] || "Unbekannt"; }

  async function loadRows(table, memberId, orderColumn) {
    const {data,error} = await sb.from(table).select("*").eq("member_id",memberId)
      .order(orderColumn,{ascending:false});
    if (error) throw error;
    return data || [];
  }

  function ensurePanel() {
    let panel = $("memberPhase1Panel");
    if (!panel) {
      panel = document.createElement("section");
      panel.id = "memberPhase1Panel";
      panel.className = "phase1-panel";
      $("memberDetailContent")?.insertAdjacentElement("afterend", panel);
    }
    return panel;
  }

  async function render(member) {
    const panel = ensurePanel();
    if (!panel || !member) return;
    panel.innerHTML = '<p class="muted">Mitgliederstatus und Einwilligungen werden geladen …</p>';
    let leaves = [], consents = [], errors = [];
    if (canStatus()) {
      try { leaves = await loadRows("member_leaves",member.id,"start_date"); }
      catch (e) { errors.push("Beurlaubungen: " + e.message); }
    }
    if (canConsent()) {
      try { consents = await loadRows("member_consents",member.id,"recorded_on"); }
      catch (e) { errors.push("Einwilligungen: " + e.message); }
    }
    const status = member.membership_status || (member.leave_date ? "left" : "active");
    panel.innerHTML = `
      <div class="phase1-heading"><h3>Mitgliederstatus</h3><span class="phase1-status phase1-${esc(status)}">${esc(statusLabel(status))}</span></div>
      <div class="phase1-grid">
        <div><small>Eintritt</small><b>${date(member.join_date)}</b></div>
        <div><small>Austritt</small><b>${date(member.leave_date)}</b></div>
        <div><small>Übertrittsdatum</small><b>${date(member.transfer_date)}</b></div>
      </div>
      ${canStatus() ? `
        <div class="phase1-actions">
          <label for="phase1MemberStatus">Status ändern</label>
          <select id="phase1MemberStatus">
            <option value="active" ${status==="active"?"selected":""}>Aktiv</option>
            <option value="on_leave" ${status==="on_leave"?"selected":""}>Beurlaubt</option>
            <option value="transferred" ${status==="transferred"?"selected":""}>Übergang in die Einsatzabteilung</option>
            <option value="left" ${status==="left"?"selected":""}>Ausgetreten</option>
          </select>
          <button type="button" class="secondary" data-phase1="save-status">Status speichern</button>
        </div>
        <div class="phase1-actions">
          <h4>Beurlaubung erfassen</h4>
          <div class="phase1-grid">
            <label>Beginn<input type="date" id="phase1LeaveStart" required></label>
            <label>Ende (optional)<input type="date" id="phase1LeaveEnd"></label>
          </div>
          <label>Begründung<textarea id="phase1LeaveReason" rows="2" maxlength="1000" placeholder="Begründung der Beurlaubung" required></textarea></label>
          <button type="button" data-phase1="add-leave">Beurlaubung speichern</button>
        </div>` : ""}
      <div class="phase1-actions">
        <h4>Beurlaubungshistorie</h4>
        ${canStatus() ? (leaves.length ? leaves.map(row=>`<div class="phase1-record"><b>${date(row.start_date)} – ${date(row.end_date)}</b><span>${esc(row.reason)}</span></div>`).join("") : '<p class="muted">Keine Beurlaubungen dokumentiert.</p>') : '<p class="muted">Keine Berechtigung zur Einsicht.</p>'}
      </div>
      <div class="phase1-actions">
        <h3>Datenschutz & Einwilligungen</h3>
        ${canConsent() ? `
          <label>Einwilligungsbereich<input id="phase1ConsentType" maxlength="120" placeholder="z. B. Fotoveröffentlichung"></label>
          <label>Erteilt durch (Mitglied / Erziehungsberechtigte)<input id="phase1ConsentBy" maxlength="160" placeholder="Name der einwilligenden Person" required></label>
          <div class="phase1-grid">
            <label>Status<select id="phase1ConsentStatus"><option value="granted">Erteilt</option><option value="denied">Nicht erteilt</option><option value="revoked">Widerrufen</option></select></label>
            <label>Nachweisart<select id="phase1ConsentMethod"><option value="paper">Schriftlich</option><option value="digital">Digital</option><option value="other">Sonstiger Nachweis</option></select></label>
            <label>Erfasst am<input type="date" id="phase1ConsentDate" value="${new Date().toISOString().slice(0,10)}"></label>
            <label>Gültig bis (optional)<input type="date" id="phase1ConsentUntil"></label>
          </div>
          <label>Notiz (optional)<textarea id="phase1ConsentNotes" rows="2" maxlength="1000"></textarea></label>
          <button type="button" data-phase1="add-consent">Einwilligung dokumentieren</button>
          <div class="phase1-record-list">${consents.length ? consents.map(row=>`<div class="phase1-record"><b>${esc(row.consent_type)} · ${({granted:"Erteilt",denied:"Nicht erteilt",revoked:"Widerrufen"})[row.status]}</b><span>Erteilt durch: ${esc(row.consented_by)} · Nachweis: ${({paper:"Schriftlich",digital:"Digital",other:"Sonstiger Nachweis"})[row.consent_method]}</span><span>Erfasst: ${date(row.recorded_on)} · Gültig bis: ${date(row.valid_until)}</span>${row.notes ? `<span>${esc(row.notes)}</span>` : ""}</div>`).join("") : '<p class="muted">Noch keine Einwilligungen dokumentiert.</p>'}</div>
        ` : '<p class="muted">Einwilligungsdaten sind nur für Administrator und Jugendfeuerwehrleitung zugänglich.</p>'}
      </div>
      <div class="phase1-actions">
        <h4>Stammdatenblatt</h4>
        <p class="muted tiny">Erstellt ein druckfertiges PDF über die Druckfunktion des Geräts.</p>
        ${canPdf() ? '<button type="button" class="secondary" data-phase1="pdf">Stammdatenblatt erstellen</button>' : '<p class="muted">Keine Berechtigung zum Erstellen.</p>'}
      </div>
      ${errors.length ? `<p class="phase1-error">${errors.map(esc).join("<br>")}</p>` : ""}
    `;
    panel.dataset.memberId = member.id;
    panel.onclick = event => handleAction(event,member);
  }

  async function handleAction(event, member) {
    const button = event.target.closest("[data-phase1]");
    if (!button) return;
    const action = button.dataset.phase1;
    button.disabled = true;
    try {
      if (action === "save-status") {
        if (!canStatus()) throw new Error("Keine Berechtigung.");
        const status = $("phase1MemberStatus").value;
        if (status === "on_leave") throw new Error("Bitte erfasse eine Beurlaubung mit Zeitraum und Begründung über das Formular darunter.");
        const {error} = await sb.rpc("juvis_set_member_status",{
          p_member_id:member.id,p_status:status
        });
        if (error) throw error;
        showMessage("Mitgliederstatus wurde gespeichert.");
        await reload();
        await render(getMember(member.id) || {...member,membership_status:status});
      }
      if (action === "add-leave") {
        if (!canStatus()) throw new Error("Keine Berechtigung.");
        const start = $("phase1LeaveStart").value, end = $("phase1LeaveEnd").value;
        const reason = $("phase1LeaveReason").value.trim();
        if (!start || !reason) throw new Error("Beginn und Begründung sind erforderlich.");
        if (end && end < start) throw new Error("Das Enddatum liegt vor dem Beginn.");
        const {error} = await sb.rpc("juvis_record_member_leave",{
          p_member_id:member.id,p_start_date:start,p_end_date:end||null,p_reason:reason
        });
        if (error) throw error;
        showMessage("Beurlaubung wurde gespeichert.");
        await reload();
        await render({...member,membership_status:"on_leave"});
      }
      if (action === "add-consent") {
        if (!canConsent()) throw new Error("Keine Berechtigung.");
        const type = $("phase1ConsentType").value.trim(), status = $("phase1ConsentStatus").value;
        const consentedBy = $("phase1ConsentBy").value.trim(), method = $("phase1ConsentMethod").value;
        const recorded = $("phase1ConsentDate").value, until = $("phase1ConsentUntil").value;
        if (type.length < 2 || consentedBy.length < 2 || !recorded) throw new Error("Bereich, einwilligende Person und Erfassungsdatum sind erforderlich.");
        if (until && until < recorded) throw new Error("Das Gültigkeitsende liegt vor dem Erfassungsdatum.");
        const user = (await sb.auth.getUser()).data.user;
        const {error} = await sb.from("member_consents").insert({
          member_id:member.id,consent_type:type,status,consented_by:consentedBy,consent_method:method,
          recorded_on:recorded,valid_until:until||null,notes:$("phase1ConsentNotes").value.trim()||null,recorded_by:user?.id
        });
        if (error) throw error;
        showMessage("Einwilligung wurde dokumentiert.");
        await render(member);
      }
      if (action === "pdf") printMember(member);
    } catch (error) {
      showMessage("Phase 1: " + (error?.message || String(error)));
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  }

  function printMember(member) {
    if (!canPdf()) return;
    const status = statusLabel(member.membership_status || (member.leave_date ? "left" : "active"));
    const rows = [
      ["Vorname",member.first_name],["Nachname",member.last_name],["Geburtsdatum",date(member.birth_date)],
      ["Eintrittsdatum",date(member.join_date)],["Austrittsdatum",date(member.leave_date)],
      ["Mitgliederstatus",status],["E-Mail",member.email],["Telefon",member.phone],
      ["Straße",member.street],["PLZ",member.postal_code],["Ort",member.city],
      ["Erziehungsberechtigte",member.guardian_name],["Telefon Erziehungsberechtigte",member.guardian_phone],
      ["Notfallkontakt",member.emergency_contact_name],["Telefon Notfallkontakt",member.emergency_contact_phone],
      ["Einsatzposition",member.known_position],["Spindnummer",member.locker_number],["Notiz",member.notes]
    ];
    const popup = window.open("","_blank");
    if (!popup) { showMessage("Der PDF-Dialog wurde blockiert. Bitte Pop-ups für JF Digital erlauben."); return; }
    popup.document.write(`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Stammdatenblatt – ${esc(member.first_name)} ${esc(member.last_name)}</title><style>
      body{font:14px Arial,sans-serif;color:#111;margin:28mm 22mm}h1{font-size:22px;border-bottom:2px solid #222;padding-bottom:10px}
      .subtitle{color:#555;margin-bottom:24px}.row{display:grid;grid-template-columns:38% 1fr;border-bottom:1px solid #ddd;padding:9px 4px;gap:12px}
      .label{color:#555}.value{font-weight:600;white-space:pre-wrap}footer{margin-top:30px;font-size:11px;color:#666}
      @media print{body{margin:18mm}button{display:none}}
    </style></head><body><h1>JF DIGITAL – Stammdatenblatt</h1><p class="subtitle">Mitgliederkartei · Stand: ${date(new Date().toISOString().slice(0,10))}</p>
    ${rows.map(([label,value])=>`<div class="row"><span class="label">${esc(label)}</span><span class="value">${esc(value||"–")}</span></div>`).join("")}
    <footer>Vertrauliche personenbezogene Daten. Nur für berechtigte Zwecke verwenden und sicher aufbewahren.</footer>
    <script>window.onload=()=>window.print();</script></body></html>`);
    popup.document.close();
  }

  function init(options={}) {
    sb = options.getSupabase || sb;
    hasPermission = options.hasPermission || hasPermission;
    showMessage = options.showMessage || showMessage;
    reload = options.reload || reload;
    getMember = options.getMember || getMember;
    document.addEventListener("jf:member-opened",event=>render(event.detail?.member));
  }
  window.JF_PHASE1_UI = {init,render};
})();

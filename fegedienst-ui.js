(() => {
  const $ = id => document.getElementById(id);
  let currentData = null;
  let escape = value => String(value ?? "");
  let canManageCurrent = false;

  function activeMembers(data) {
    return (data.members || []).filter(member => !member.leave_date)
      .slice().sort((a,b) => `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`,"de"));
  }

  function recordForEvent(eventId) {
    return (currentData?.fegedienstRecords || []).find(record => String(record.event_id) === String(eventId));
  }

  function updateMemberCheckboxes() {
    const nobody = $("fegedienstNobody");
    const list = $("fegedienstMemberList");
    if (!nobody || !list) return;
    list.querySelectorAll('input[name="fegedienst_member"]').forEach(input => {
      input.disabled = !canManageCurrent || nobody.checked;
      if (nobody.checked) input.checked = false;
    });
  }

  function applyRecordToForm() {
    const eventId = $("fegedienstEvent")?.value;
    const record = eventId ? recordForEvent(eventId) : null;
    const form = $("fegedienstForm");
    if (!form) return;
    form.querySelectorAll('input[name="fegedienst_member"]').forEach(input => {
      input.checked = Boolean(record && (currentData.fegedienstMembers || []).some(row =>
        String(row.record_id) === String(record.id) && String(row.member_id) === String(input.value)
      ));
    });
    $("fegedienstNobody").checked = Boolean(record?.nobody_swept);
    $("fegedienstNotes").value = record?.notes || "";
    const submit = form.querySelector('button[type="submit"]');
    if (submit) submit.textContent = record ? "Änderungen speichern" : "Fegedienst speichern";
    updateMemberCheckboxes();
    document.querySelectorAll("[data-fegedienst-suggestion]").forEach(button => {
      button.setAttribute("aria-pressed", "false");
      button.classList.remove("is-selected");
    });
  }

  function setup() {
    const form = $("fegedienstForm");
    const nobody = $("fegedienstNobody");
    const memberList = $("fegedienstMemberList");
    const eventSelect = $("fegedienstEvent");
    if (!form || !nobody || !memberList || !eventSelect) return;
    form.querySelectorAll("input,select,textarea,button").forEach(control => {
      control.disabled = !canManageCurrent;
    });
    nobody.onchange = updateMemberCheckboxes;
    memberList.onchange = event => {
      if (event.target.matches('input[name="fegedienst_member"]') && event.target.checked) {
        nobody.checked = false;
        updateMemberCheckboxes();
      }
    };
    eventSelect.onchange = () => render(currentData, escape, canManageCurrent);
    applyRecordToForm();
  }

  function render(data, escapeHtml, canManage) {
    currentData = data || {};
    escape = escapeHtml || (value => String(value ?? ""));
    canManageCurrent = Boolean(canManage);
    const eventSelect = $("fegedienstEvent");
    const memberList = $("fegedienstMemberList");
    const history = $("fegedienstHistory");
    const stats = $("fegedienstStats");
    if (!eventSelect || !memberList || !history || !stats) return;

    const previousEventId = eventSelect.value;
    const events = currentData.events || [];
    const members = currentData.members || [];
    const records = currentData.fegedienstRecords || [];
    const recordMembers = currentData.fegedienstMembers || [];
    const attendance = currentData.attendance || [];
    const sortedEvents = events.slice().sort((a,b) => new Date(b.starts_at) - new Date(a.starts_at));

    eventSelect.innerHTML = '<option value="">Bitte Dienst auswählen</option>' + sortedEvents.map(event => {
      const date = event.starts_at ? new Date(event.starts_at).toLocaleDateString("de-DE") : "Ohne Datum";
      return `<option value="${escape(event.id)}">${escape(date)} – ${escape(event.title)}</option>`;
    }).join("");
    if (sortedEvents.some(event => String(event.id) === String(previousEventId))) eventSelect.value = previousEventId;

    const active = activeMembers(currentData);
    memberList.innerHTML = active.map(member => `
      <label class="fegedienst-member">
        <input type="checkbox" name="fegedienst_member" value="${escape(member.id)}">
        <span>${escape(member.first_name)} ${escape(member.last_name)}</span>
      </label>
    `).join("") || '<p class="muted">Keine aktiven Mitglieder vorhanden.</p>';

    const eventForRecord = id => events.find(event => String(event.id) === String(id));
    history.innerHTML = records.slice().sort((a,b) => new Date(eventForRecord(b.event_id)?.starts_at || 0) - new Date(eventForRecord(a.event_id)?.starts_at || 0)).map(record => {
      const event = eventForRecord(record.event_id);
      const assigned = recordMembers.filter(row => String(row.record_id) === String(record.id))
        .map(row => members.find(member => String(member.id) === String(row.member_id))).filter(Boolean);
      const names = record.nobody_swept ? "Niemand hat gefegt" :
        assigned.map(member => `${escape(member.first_name)} ${escape(member.last_name)}`).join(", ") || "Keine Mitglieder eingetragen";
      return `
        <article class="fegedienst-history-item">
          <div class="fegedienst-history-icon">✓</div>
          <div class="fegedienst-history-copy">
            <strong>${escape(event?.title || "Unbekannter Dienst")}</strong>
            <span>${event?.starts_at ? escape(new Date(event.starts_at).toLocaleDateString("de-DE")) : "Ohne Datum"}</span>
            <p>${names}</p>
            ${record.notes ? `<small>${escape(record.notes)}</small>` : ""}
          </div>
          <div class="fegedienst-history-actions">
            <span class="fegedienst-history-status">Erfasst</span>
            ${canManageCurrent ? `<button type="button" class="secondary tiny" data-fegedienst-edit="${escape(record.event_id)}">Bearbeiten</button>` : ""}
          </div>
        </article>`;
    }).join("") || '<p class="muted">Noch keine Fegedienste erfasst.</p>';

    const counts = active.map(member => {
      const memberRows = recordMembers.filter(row => String(row.member_id) === String(member.id) &&
        records.some(record => String(record.id) === String(row.record_id) && !record.nobody_swept));
      const dates = memberRows.map(row => {
        const record = records.find(item => String(item.id) === String(row.record_id));
        const event = eventForRecord(record?.event_id);
        return event?.starts_at ? new Date(event.starts_at) : null;
      }).filter(Boolean).sort((a,b) => b-a);
      return {id:member.id,name:`${member.first_name} ${member.last_name}`,count:memberRows.length,lastDate:dates[0] || null};
    }).sort((a,b) => a.count-b.count || (a.lastDate?.getTime() || 0)-(b.lastDate?.getTime() || 0) || a.name.localeCompare(b.name,"de"));

    const selectedEventId = eventSelect.value;
    const eligible = counts.filter(item => {
      const attendanceRecord = attendance.find(row => String(row.event_id) === String(selectedEventId) && String(row.member_id) === String(item.id));
      const status = attendanceRecord?.status || "present";
      return status === "present" || status === "late";
    });
    const suggestions = [0,1,2].map(index => eligible.slice(index*3,index*3+3)).filter(group => group.length);
    const suggestionsHtml = suggestions.length ? suggestions.map((group,index) => `
      <button type="button" class="fegedienst-suggestion" data-fegedienst-suggestion="${index}" aria-pressed="false" ${canManageCurrent ? "" : "disabled"}>
        <span class="fegedienst-suggestion-top"><b>Vorschlag ${index+1}</b><span>${group.length} Mitglieder <span aria-hidden="true">↗</span></span></span>
        <span class="fegedienst-suggestion-members">${group.map(item => `
          <span class="fegedienst-suggestion-person"><span class="fegedienst-avatar">${escape(item.name.split(/\s+/).map(part => part[0] || "").slice(0,2).join("").toUpperCase())}</span><span><b>${escape(item.name)}</b><small>${item.count} bisherige Fegedienste</small></span></span>
        `).join("")}</span>
        <span class="fegedienst-suggestion-hint">Antippen, um diese drei auszuwählen</span>
      </button>`).join("") : '<p class="muted">Für diesen Dienst stehen keine anwesenden Mitglieder zur Auswahl.</p>';

    const totalSweeps = counts.reduce((sum,item) => sum + item.count,0);
    const neverSwept = counts.filter(item => item.count === 0).length;
    stats.innerHTML = `
      <div class="fegedienst-stats-summary">
        <div><span>Aktive Mitglieder</span><strong>${counts.length}</strong></div>
        <div><span>Erfasste Fegedienste</span><strong>${records.length}</strong></div>
        <div><span>Gesamte Einsätze</span><strong>${totalSweeps}</strong></div>
        <div><span>Noch nie eingeteilt</span><strong>${neverSwept}</strong></div>
      </div>
      <section class="fegedienst-stat-section">
        <div class="fegedienst-section-heading"><div><h3>Auswahlvorschläge</h3><p>Die Vorschläge berücksichtigen die bisherige Verteilung und die Anwesenheit.</p></div></div>
        <div class="fegedienst-suggestion-grid">${suggestionsHtml}</div>
      </section>
      <section class="fegedienst-stat-section">
        <div class="fegedienst-section-heading"><div><h3>Gesamtübersicht</h3><p>Sortiert nach bisheriger Anzahl der Fegedienste – wer seltener dran war, steht weiter oben.</p></div><span class="fegedienst-count-label">${counts.length} Mitglieder</span></div>
        <div class="fegedienst-overview-list">${counts.map((item,index) => `
          <div class="fegedienst-overview-row">
            <span class="fegedienst-overview-rank">${index+1}</span>
            <span class="fegedienst-avatar">${escape(item.name.split(/\s+/).map(part => part[0] || "").slice(0,2).join("").toUpperCase())}</span>
            <span class="fegedienst-overview-name"><b>${escape(item.name)}</b><small>${item.lastDate ? "Zuletzt " + escape(item.lastDate.toLocaleDateString("de-DE")) : "Noch kein Fegedienst"}</small></span>
            <strong class="fegedienst-overview-count">${item.count}<small>${item.count === 1 ? "Einsatz" : "Einsätze"}</small></strong>
          </div>`).join("") || '<p class="muted">Keine aktiven Mitglieder vorhanden.</p>'}</div>
      </section>`;

    history.querySelectorAll("[data-fegedienst-edit]").forEach(button => {
      button.addEventListener("click", () => {
        eventSelect.value = button.dataset.fegedienstEdit;
        applyRecordToForm();
        $("fegedienstForm")?.scrollIntoView({behavior:"smooth",block:"center"});
      });
    });

    stats.querySelectorAll("[data-fegedienst-suggestion]").forEach(button => {
      button.addEventListener("click", () => {
        if (!canManageCurrent) return;
        const group = suggestions[Number(button.dataset.fegedienstSuggestion)] || [];
        memberList.querySelectorAll('input[name="fegedienst_member"]').forEach(input => {
          input.checked = group.some(item => String(item.id) === String(input.value));
        });
        $("fegedienstNobody").checked = false;
        updateMemberCheckboxes();
        stats.querySelectorAll("[data-fegedienst-suggestion]").forEach(item => {
          const selected = item === button;
          item.classList.toggle("is-selected", selected);
          item.setAttribute("aria-pressed", String(selected));
        });
        $("fegedienstForm")?.scrollIntoView({behavior:"smooth",block:"nearest"});
      });
    });

    setup();
  }

  function bindFormSubmit(options = {}) {
    const form = $("fegedienstForm");
    if (!form) return;
    form.onsubmit = async event => {
      event.preventDefault();
      if (!options.canManage?.()) {
        options.showMessage?.("Keine Berechtigung für den Fegedienst.");
        return;
      }
      const eventId = form.event_id.value;
      const nobodySwept = $("fegedienstNobody").checked;
      const notes = $("fegedienstNotes").value.trim();
      const selectedMembers = [...form.querySelectorAll('input[name="fegedienst_member"]:checked')].map(input => input.value);
      if (!eventId) return options.showMessage?.("Bitte wähle einen Dienst aus.");
      if (nobodySwept && selectedMembers.length) return options.showMessage?.("Wähle entweder Mitglieder oder „Niemand hat gefegt“.");
      if (!nobodySwept && !selectedMembers.length) return options.showMessage?.("Wähle mindestens ein Mitglied oder „Niemand hat gefegt“.");
      const button = form.querySelector('button[type="submit"]');
      const oldText = button?.textContent;
      if (button) { button.disabled = true; button.textContent = "Wird gespeichert …"; }
      try {
        await options.saveRecord({eventId,nobodySwept,notes,selectedMembers});
        options.showMessage?.("Fegedienst wurde gespeichert bzw. aktualisiert.");
        await options.reload?.();
      } catch (error) {
        options.showMessage?.("Fegedienst konnte nicht gespeichert werden: " + error.message);
      } finally {
        if (button) { button.disabled = !canManageCurrent; button.textContent = oldText || "Fegedienst speichern"; }
      }
    };
  }

  window.JUVIS_FEGEDIENST_UI = { setup, render, bindFormSubmit };
})();
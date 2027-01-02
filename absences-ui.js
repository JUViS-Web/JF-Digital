(() => {
  let getMembers = () => [];
  let getEvents = () => [];
  let getAttendance = () => [];
  let lastRenderSnapshot = null;
  let canEdit = () => false;
  let getSupabase = () => null;
  let canManage = () => false;
  let getRole = () => "";
  let getUser = () => null;
  let escapeHtml = value => String(value ?? "");

  async function renderOwn() {
    const list = $("absenceList");
    const summary = $("absenceSummary");
    const filterGrid = document.querySelector("#absences .form-grid");
    if (filterGrid) filterGrid.hidden = true;
    const heading = document.querySelector("#absences h2");
    const intro = document.querySelector("#absences > .panel > .muted");
    if (heading) heading.textContent = "Meine Fehlzeiten";
    if (intro) intro.textContent = "Hier siehst du deine Abmeldungen und erfassten Fehlzeiten mit ihrem aktuellen Status.";
    const role = getRole();
    const user = getUser();
    let memberIds = [];

    if (role === "erziehungsberechtigte") {
      const { data, error } = await getSupabase()
        .from("guardian_member_links")
        .select("member_id")
        .eq("guardian_user_id", user?.id);
      if (error) {
        list.textContent = "Zugeordnete Mitglieder konnten nicht geladen werden: " + error.message;
        return;
      }
      memberIds = (data || []).map(item => item.member_id);
    } else {
      memberIds = getMembers()
        .filter(member => String(member.auth_user_id) === String(user?.id))
        .map(member => member.id);
    }

    if (!memberIds.length) {
      summary.textContent = "";
      list.innerHTML = '<p class="muted">Deinem Konto ist derzeit kein Mitglied zugeordnet.</p>';
      return;
    }

    list.textContent = "Deine Fehlzeiten werden geladen …";
    const [attendanceResult, registrationResult] = await Promise.all([
      getSupabase().from("attendance").select("*")
        .in("member_id", memberIds).in("status", ["absent", "excused"]),
      getSupabase().from("event_registrations").select("*")
        .in("member_id", memberIds).eq("status", "declined")
    ]);

    if (attendanceResult.error && registrationResult.error) {
      list.textContent = "Fehlzeiten konnten nicht geladen werden: " + attendanceResult.error.message;
      return;
    }

    const rows = new Map();
    (registrationResult.data || []).forEach(item => {
      rows.set(String(item.member_id) + ":" + String(item.event_id), {
        ...item,
        absenceStatus: "Abgemeldet",
        absenceReason: item.reason || "Keine Begründung angegeben",
        absenceDate: item.responded_at
      });
    });
    (attendanceResult.data || []).forEach(item => {
      const key = String(item.member_id) + ":" + String(item.event_id);
      const existing = rows.get(key) || {};
      rows.set(key, {
        ...existing,
        ...item,
        absenceStatus: item.status === "excused" ? "Entschuldigt abwesend" : "Als abwesend erfasst",
        absenceReason: item.excuse_reason || existing.absenceReason || (item.status === "excused" ? "Entschuldigt" : "Noch kein Grund hinterlegt"),
        absenceDate: item.created_at || existing.absenceDate
      });
    });

    const absences = [...rows.values()].sort((a, b) =>
      String(b.absenceDate || "").localeCompare(String(a.absenceDate || ""))
    );
    summary.innerHTML = '<p><strong>' + absences.length + '</strong> eigene Fehlzeiten</p>';

    list.innerHTML = absences.map(item => {
      const member = getMembers().find(entry => String(entry.id) === String(item.member_id));
      const event = getEvents().find(entry => String(entry.id) === String(item.event_id));
      const dateValue = event?.starts_at || item.absenceDate;
      return '<article class="entry"><div class="grow">' +
        '<strong>' + escapeHtml(member ? member.first_name + " " + member.last_name : "Mitglied") + '</strong>' +
        '<small>' + escapeHtml(event?.title || "Dienst / Veranstaltung") + '</small>' +
        '<small>' + escapeHtml(dateValue ? new Date(dateValue).toLocaleDateString("de-DE") : "Datum nicht verfügbar") + '</small>' +
        '<p><strong>' + escapeHtml(item.absenceStatus) + '</strong></p>' +
        '<p>' + escapeHtml(item.absenceReason) + '</p>' +
        '</div></article>';
    }).join("") || '<p class="muted">Bisher sind keine Fehlzeiten vorhanden.</p>';
  }

  async function render() {
  const list = $("absenceList");
  const summary = $("absenceSummary");
  const memberFilter = $("absenceMemberFilter");
  const reasonFilter = $("absenceReasonFilter");
  const fromFilter = $("absenceFrom");
  const toFilter = $("absenceTo");

  if (!canManage()) {
    await renderOwn();
    return;
  }

  const filterGrid = document.querySelector("#absences .form-grid");
  if (filterGrid) filterGrid.hidden = false;
  const heading = document.querySelector("#absences h2");
  const intro = document.querySelector("#absences > .panel > .muted");
  if (heading) heading.textContent = "Fehlzeitenübersicht";
  if (intro) intro.textContent = "Übersicht aller erfassten Abwesenheiten.";

  const selectedMember = memberFilter.value;

  memberFilter.innerHTML =
    '<option value="">Alle Mitglieder</option>' +
    getMembers()
      .filter(member => !member.leave_date)
      .slice()
      .sort((a, b) =>
        `${a.last_name} ${a.first_name}`.localeCompare(
          `${b.last_name} ${b.first_name}`, "de"
        )
      )
      .map(member => `
        <option value="${escapeHtml(member.id)}">
          ${escapeHtml(member.first_name)} ${escapeHtml(member.last_name)}
        </option>
      `).join("");

  memberFilter.value = selectedMember;

  list.textContent = "Fehlzeiten werden geladen …";

  // Die zentrale Datenladung enthält bereits alle Anwesenheitseinträge.
  // Die Fehlzeitenübersicht nutzt denselben Cache statt einen zweiten,
  // abweichenden REST-Aufruf mit eigenem Filter auszuführen.
  const attendance = getAttendance();
  const statusCounts = attendance.reduce((counts, item) => {
    const status = String(item.status || "(leer)").toLowerCase();
    counts[status] = (counts[status] || 0) + 1;
    return counts;
  }, {});
  const absentRows = attendance.filter(item => ["absent", "excused"].includes(String(item.status || "").toLowerCase()));
  lastRenderSnapshot = {
    at: new Date().toISOString(),
    attendanceIsArray: Array.isArray(attendance),
    attendanceCount: attendance.length,
    statusCounts,
    absentCount: absentRows.length,
    unexcusedCount: absentRows.filter(item => String(item.status || "").toLowerCase() === "absent").length,
    excusedCount: absentRows.filter(item => String(item.status || "").toLowerCase() === "excused").length,
    memberCount: getMembers().length,
    eventCount: getEvents().length,
    canManage: Boolean(canManage())
  };

  let absences = absentRows.map(item => {
    const member = getMembers().find(entry => String(entry.id) === String(item.member_id));
    const event = getEvents().find(entry => String(entry.id) === String(item.event_id));
    return {
      ...item,
      first_name: member?.first_name || "Unbekannt",
      last_name: member?.last_name || "Mitglied",
      event_title: event?.title || "Dienst",
      event_date: event?.starts_at || item.created_at,
      absence_status: String(item.status || "").toLowerCase()
    };
  });

  if (memberFilter.value) {
    absences = absences.filter(item =>
      String(item.member_id) === String(memberFilter.value)
    );
  }

  if (reasonFilter.value) {
  absences = absences.filter(item => {
    const reason = item.excuse_reason || (String(item.status || item.absence_status || "").toLowerCase() === "excused" ? "Entschuldigt" : "Unentschuldigt");

    return reason === reasonFilter.value ||
      reason.startsWith(reasonFilter.value + ": ");
  });
}

  if (fromFilter.value) {
    absences = absences.filter(item =>
      item.event_date >= fromFilter.value
    );
  }

  if (toFilter.value) {
    absences = absences.filter(item =>
      item.event_date.slice(0, 10) <= toFilter.value
    );
  }

  const unexcused = absences.filter(item =>
    item.absence_status !== "excused" && (!item.excuse_reason || item.excuse_reason === "Unentschuldigt")
  ).length;

  summary.innerHTML = `
    <p><strong>${absences.length}</strong> Fehlzeiten insgesamt</p>
    <p style="color:#ef4444;">
      <strong>${unexcused}</strong> unentschuldigte Fehlzeiten
    </p>
  `;

    list.innerHTML = absences.map(item => {
    const reason = item.excuse_reason || (item.absence_status === "excused" ? "Entschuldigt" : "Unentschuldigt");
    const isUnexcused = item.absence_status !== "excused" && reason === "Unentschuldigt";

    return `
      <div class="entry">
        <div class="grow">
          <strong>${escapeHtml(item.first_name)} ${escapeHtml(item.last_name)}</strong>
          <small>${escapeHtml(item.event_title)}</small>
          <small>${escapeHtml(new Date(item.event_date).toLocaleDateString("de-DE"))}</small>

          <p style="color:${isUnexcused ? "#ef4444" : "inherit"};">
            ${escapeHtml(reason)}
          </p>

          ${canEdit() ? `<select data-absence-reason="${escapeHtml(item.id)}">
            <option value="">Bitte Grund auswählen</option>
            <option value="Krank">Krank</option>
            <option value="Urlaub">Urlaub</option>
            <option value="Feier">Feier</option>
            <option value="Abwesend">Abwesend</option>
            <option value="Unentschuldigt">Unentschuldigt</option>
          </select>

          <button type="button" class="tiny"
            data-save-absence="${escapeHtml(item.id)}">
            Grund speichern
          </button>` : ""}
        </div>
      </div>
    `;
  }).join("") || '<p class="muted">Keine Fehlzeiten gefunden.</p>';
    list.querySelectorAll("[data-save-absence]").forEach(button => {
    button.addEventListener("click", async () => {
      const absenceId = button.dataset.saveAbsence;
      const select = list.querySelector(
        `[data-absence-reason="${absenceId}"]`
      );

      const reason = select.value;

      if (!reason) {
        window.JF_DIALOG.alert("Bitte zuerst einen Abwesenheitsgrund auswählen.");
        return;
      }

      button.disabled = true;
      button.textContent = "Wird gespeichert …";

      try {
        const { error } = await getSupabase()
          .from("attendance")
          .update({
            excuse_reason: reason
          })
          .eq("id", absenceId);

        if (error) throw error;

        await render();
      } catch (error) {
        window.JF_DIALOG.alert("Fehler beim Speichern: " + error.message);
        button.disabled = false;
        button.textContent = "Grund speichern";
      }
    });
  });
}

  function bindFilters(render) {
    ["absenceMemberFilter", "absenceReasonFilter", "absenceFrom", "absenceTo"]
      .forEach(id => {
        document.getElementById(id)?.addEventListener("change", render);
      });
  }

  function init(options = {}) {
    getMembers = options.getMembers || (() => []);
    getEvents = options.getEvents || (() => []);
    getAttendance = options.getAttendance || (() => []);
    getSupabase = options.getSupabase || (() => null);
    canManage = options.canManage || (() => false);
    canEdit = options.canEdit || (() => false);
    getRole = options.getRole || (() => "");
    getUser = options.getUser || (() => null);
    escapeHtml = options.escapeHtml || (value => String(value ?? ""));
  }

  window.JUVIS_ABSENCES_UI = {
    init, render, bindFilters,
    getDiagnosticSnapshot: () => lastRenderSnapshot
  };
})();

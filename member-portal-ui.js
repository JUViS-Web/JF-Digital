(() => {
  const $ = id => document.getElementById(id);
  let getSupabase = () => null;
  let getUser = () => null;
  let getRole = () => "";
  let getMembers = () => [];
  let getEvents = () => [];
  let getParticipants = () => [];
  let escapeHtml = value => String(value ?? "");
  let guardianLinks = [];
  let directlyLinkedMember = null;
  let resolvedUser = null;
  const diagnostic = { checkedAt: null, stages: {}, errors: [], linkedMethod: null, linkedCount: 0 };

  const date = value => value
    ? new Date(value).toLocaleDateString("de-DE")
    : "–";

  function getLinkedMembers() {
    const user = getUser() || resolvedUser;
    if (!user) return [];
    const members = getMembers();
    const own = members.filter(member =>
      String(member.auth_user_id || "") === String(user.id || "") && !member.leave_date
    );
    if (directlyLinkedMember && !directlyLinkedMember.leave_date &&
        !own.some(member => String(member.id) === String(directlyLinkedMember.id))) {
      own.push(directlyLinkedMember);
    }
    const children = getRole() === "erziehungsberechtigte"
      ? members.filter(member =>
          guardianLinks.some(link => link.member_id === member.id) &&
          !member.leave_date
        )
      : [];
    return [...new Map([...own, ...children].map(member => [member.id, member])).values()];
  }

  async function load() {
    diagnostic.checkedAt = new Date().toISOString();
    diagnostic.stages = {};
    diagnostic.errors = [];
    diagnostic.linkedMethod = null;
    diagnostic.linkedCount = 0;
    const client = getSupabase();
    let currentUser = getUser();
    diagnostic.stages = {
      userAvailableFromApp: Boolean(currentUser?.id),
      supabaseAvailable: Boolean(client && typeof client.from === "function"),
      role: getRole() || "unbekannt",
      cachedMembers: Array.isArray(getMembers()) ? getMembers().length : null
    };
    if (!client || typeof client.from !== "function") throw new Error("Supabase-Client ist nicht verfügbar.");
    if (!currentUser?.id && client.auth?.getUser) {
      const authResult = await client.auth.getUser();
      if (authResult.error) {
        diagnostic.errors.push({ stage: "auth_get_user", message: authResult.error.message });
        throw authResult.error;
      }
      currentUser = authResult.data?.user || null;
      diagnostic.stages.userRecoveredFromSupabase = Boolean(currentUser?.id);
    }
    resolvedUser = currentUser || null;
    diagnostic.stages.userAvailable = Boolean(currentUser?.id);
    diagnostic.stages.supabaseAvailable = true;
    if (!currentUser?.id) throw new Error("Kein angemeldetes Benutzerkonto verfügbar (weder App-Sitzung noch Supabase auth.getUser).");
    if (getRole() === "erziehungsberechtigte") {
      const { data, error } = await getSupabase()
        .from("guardian_member_links")
        .select("member_id,relationship_label")
        .eq("guardian_user_id", getUser()?.id);
      diagnostic.stages.guardianLinksQuery = error ? "error" : "ok";
      if (error) { diagnostic.errors.push({ stage: "guardian_member_links", message: error.message }); throw error; }
      guardianLinks = data || [];
      diagnostic.linkedCount = guardianLinks.length;
      diagnostic.linkedMethod = "guardian_member_links";
    } else {
      guardianLinks = [];
      directlyLinkedMember = null;
      const currentUser = getUser();
      if (currentUser?.id) {
        const client = getSupabase();
        if (!client || typeof client.from !== "function") {
          throw new Error("Datenbankverbindung ist noch nicht verfügbar.");
        }
        const { data: linked, error: linkedError } = await client
          .from("members")
          .select("*")
          .eq("auth_user_id", currentUser.id)
          .is("leave_date", null)
          .maybeSingle();
        diagnostic.stages.authUserIdQuery = linkedError ? "error" : "ok";
        if (linkedError) { diagnostic.errors.push({ stage: "auth_user_id", message: linkedError.message }); throw linkedError; }
        directlyLinkedMember = linked || null;
        diagnostic.stages.authUserIdMatches = linked ? 1 : 0;
        if (linked) diagnostic.linkedMethod = "auth_user_id";

        // Ältere Mitgliedsdatensätze besitzen teilweise noch keine auth_user_id.
        // In diesem Fall darf ausschließlich ein eindeutiger E-Mail-Treffer
        // zum angemeldeten Konto als Fallback verwendet werden.
        if (!directlyLinkedMember && currentUser.email) {
          const { data: emailMatch, error: emailError } = await client
            .from("members")
            .select("*")
            .eq("email", String(currentUser.email).trim())
            .is("leave_date", null)
            .maybeSingle();
          diagnostic.stages.emailQuery = emailError ? "error" : "ok";
          if (emailError) { diagnostic.errors.push({ stage: "email", message: emailError.message }); throw emailError; }
          diagnostic.stages.emailMatches = emailMatch ? 1 : 0;
          if (emailMatch &&
              (!emailMatch.auth_user_id || String(emailMatch.auth_user_id) === String(currentUser.id))) {
            directlyLinkedMember = emailMatch;
            diagnostic.linkedMethod = "email";
          } else if (emailMatch?.auth_user_id) {
            diagnostic.stages.emailMatchRejected = "Datensatz ist bereits einem anderen Benutzerkonto zugeordnet";
          }
        }
      }
    }
    diagnostic.linkedCount = getLinkedMembers().length;
    diagnostic.stages.render = "started";
    try {
      await render();
      diagnostic.stages.render = "ok";
    } catch (error) {
      diagnostic.stages.render = "error";
      diagnostic.errors.push({ stage: "render", message: error?.message || String(error) });
      throw error;
    }
  }

  async function respond(eventId, memberId, status, button, reason = null) {
    if (!["registered", "declined"].includes(status)) return;
    if (status === "declined" && !reason) return;
    button.disabled = true;
    const statusNode = $("memberPortalStatus");
    if (statusNode) statusNode.textContent = "Rückmeldung wird gespeichert …";
    try {
      const { error } = await getSupabase()
        .from("event_registrations")
        .upsert({
          event_id: eventId,
          member_id: memberId,
          status,
          reason: status === "declined" ? reason : null,
          responded_by: (getUser() || resolvedUser)?.id,
          responded_at: new Date().toISOString()
        }, { onConflict: "event_id,member_id" });
      if (error) throw error;
      await render();
      const member = getMembers().find(item => String(item.id) === String(memberId));
      const event = getEvents().find(item => String(item.id) === String(eventId));
      if (statusNode) {
        statusNode.textContent = (status === "registered" ? "Anmeldung" : "Abmeldung") +
          " für " + (member ? member.first_name + " " + member.last_name : "das Mitglied") +
          " · " + (event?.title || "Veranstaltung") + " wurde gespeichert.";
      }
    } catch (error) {
      if (statusNode) statusNode.textContent = "Rückmeldung fehlgeschlagen: " + error.message;
      button.disabled = false;
    }
  }

  async function render() {
    const root = $("memberPortalContent");
    if (!root) return;
    const guardianMode = getRole() === "erziehungsberechtigte";
    const heading = document.querySelector("#memberPortal h2");
    const intro = document.querySelector("#memberPortal .row .muted");
    if (heading) heading.textContent = guardianMode ? "Elternbereich" : "Mein Bereich";
    if (intro) intro.textContent = guardianMode
      ? "Veranstaltungen und Rückmeldungen für deine zugeordneten Kinder"
      : "Persönliche Mitgliedsdaten und Rückmeldungen zu Veranstaltungen";
    const linked = getLinkedMembers();
    if (!linked.length) {
      root.innerHTML = '<div class="member-portal-empty"><strong>Kein Mitgliedskonto verknüpft</strong><p class="muted">Für dieses Benutzerkonto wurde kein passender aktiver Mitgliedsdatensatz gefunden. Bitte lasse in der Administration die Kontozuordnung prüfen.</p></div>';
      return;
    }

    const { data: registrations, error } = await getSupabase()
      .from("event_registrations")
      .select("event_id,member_id,status,reason,responded_at");
    if (error) throw error;

    const participantRows = getParticipants();
    const events = getEvents()
      .filter(event => new Date(event.starts_at) > new Date())
      .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));

    const guardianNotice = guardianMode
      ? '<div class="notice member-portal-notice"><b>Wichtig:</b> Melde jedes Kind direkt beim jeweiligen Dienst an oder ab. Eine Abmeldung gilt nur für diesen Termin. Dafür musst du keine zusätzliche Abwesenheit erfassen.</div>'
      : "";

    root.innerHTML = guardianNotice + linked.map(member => {
      const name = escapeHtml(member.first_name + " " + member.last_name);
      const isGuardianChild = guardianLinks.some(link => link.member_id === member.id);
      const relationship = guardianLinks.find(link => link.member_id === member.id)?.relationship_label;
      const memberEvents = events.filter(event =>
        participantRows.some(row => row.event_id === event.id && row.member_id === member.id)
      );
      const registrationByEvent = new Map(
        (registrations || [])
          .filter(row => row.member_id === member.id)
          .map(row => [row.event_id, row])
      );

      const eventHtml = memberEvents.map(event => {
        const registration = registrationByEvent.get(event.id);
        const status = registration?.status;
        const statusLabel = status === "registered"
          ? '<span class="status-pill success">Angemeldet</span>'
          : status === "declined"
            ? '<span class="status-pill">Abgemeldet · ' + escapeHtml(registration?.reason || "ohne Begründung") + '</span>'
            : '<span class="status-pill">Noch keine Rückmeldung</span>';
        const enabled = event.registration_enabled !== false;
        const buttons = enabled ? `
          <div class="row member-event-actions">
            <button type="button" data-member-register="${escapeHtml(event.id)}" data-member-id="${escapeHtml(member.id)}" aria-label="${guardianMode ? "Kind " : ""}anmelden: ${name}" ${status === "registered" ? "disabled" : ""}>Anmelden</button>
            <button type="button" class="secondary" data-member-decline="${escapeHtml(event.id)}" data-member-id="${escapeHtml(member.id)}" aria-label="${guardianMode ? "Kind " : ""}abmelden: ${name}" ${status === "declined" ? "disabled" : ""}>Abmelden</button>
          </div>` : '<p class="muted tiny">Für diesen Termin ist keine Online-Anmeldung vorgesehen.</p>';
        return `
          <article class="entry member-event-entry">
            <div class="grow">
              <b>${escapeHtml(event.title)}</b>
              <small>${escapeHtml(new Date(event.starts_at).toLocaleString("de-DE"))}${event.location ? " · " + escapeHtml(event.location) : ""}</small>
              ${event.description ? '<p>' + escapeHtml(event.description) + '</p>' : ""}
              <p>${statusLabel}</p>
              ${buttons}
            </div>
          </article>`;
      }).join("") || '<p class="muted">Für dieses Mitglied sind derzeit keine zukünftigen Veranstaltungen eingetragen.</p>';

      return `
        <section class="panel member-portal-card">
          <h2>${name}${isGuardianChild ? ' <span class="muted tiny">(' + escapeHtml(relationship || "zugeordnetes Kind") + ')</span>' : ""}</h2>
          <div class="member-portal-profile">
            <span><small>Geburtsdatum</small><b>${date(member.birth_date)}</b></span>
            <span><small>Eintritt</small><b>${date(member.join_date)}</b></span>
            <span><small>Spind</small><b>${escapeHtml(member.locker_number || "–")}</b></span>
            <span><small>Funktion</small><b>${escapeHtml(member.known_position || "–")}</b></span>
          </div>
          <h3>Kommende Veranstaltungen</h3>
          ${eventHtml}
        </section>`;
    }).join("");

    root.querySelectorAll("[data-member-register]").forEach(button => {
      button.addEventListener("click", () => respond(
        button.dataset.memberRegister, button.dataset.memberId, "registered", button
      ));
    });
    const declineDialog = document.createElement("dialog");
    declineDialog.className = "juvis-dialog";
    declineDialog.innerHTML = '<div class="juvis-dialog-content"><div class="juvis-dialog-header"><div><h2>Abmeldung</h2><p class="muted" id="memberDeclineTarget"></p></div><button type="button" class="secondary" data-decline-close>✕</button></div><label for="memberDeclineReason">Begründung auswählen</label><select id="memberDeclineReason"><option value="Krank">Krank</option><option value="Urlaub">Urlaub</option><option value="Feier">Feier</option><option value="Abwesend">Abwesend</option><option value="Unentschuldigt">Unentschuldigt</option><option value="Freitext">Sonstiger Grund</option></select><div id="memberDeclineFreeTextWrap" hidden><label for="memberDeclineFreeText">Eigene Begründung</label><textarea id="memberDeclineFreeText" rows="2" maxlength="300"></textarea></div><div class="juvis-dialog-actions"><button type="button" class="secondary" data-decline-cancel>Abbrechen</button><button type="button" data-decline-confirm>Abmelden</button></div></div>';
    root.appendChild(declineDialog);
    const reasonSelect = declineDialog.querySelector("#memberDeclineReason");
    const freeTextWrap = declineDialog.querySelector("#memberDeclineFreeTextWrap");
    const freeText = declineDialog.querySelector("#memberDeclineFreeText");
    let pendingDecline = null;
    const closeDeclineDialog = () => { if (declineDialog.open) declineDialog.close(); pendingDecline = null; };
    reasonSelect.addEventListener("change", () => { freeTextWrap.hidden = reasonSelect.value !== "Freitext"; });
    declineDialog.querySelectorAll("[data-decline-close], [data-decline-cancel]").forEach(button => button.addEventListener("click", closeDeclineDialog));
    declineDialog.querySelector("[data-decline-confirm]").addEventListener("click", async () => {
      if (!pendingDecline) return;
      let reason = reasonSelect.value;
      if (reason === "Freitext") { const custom = freeText.value.trim(); if (!custom) { freeText.focus(); return; } reason = "Freitext: " + custom; }
      const target = pendingDecline; closeDeclineDialog();
      await respond(target.eventId, target.memberId, "declined", target.button, reason);
    });
    root.querySelectorAll("[data-member-decline]").forEach(button => button.addEventListener("click", () => {
      pendingDecline = { eventId: button.dataset.memberDecline, memberId: button.dataset.memberId, button };
      reasonSelect.value = "Krank"; freeText.value = ""; freeTextWrap.hidden = true;
      const member = getMembers().find(item => String(item.id) === String(button.dataset.memberId));
      const event = getEvents().find(item => String(item.id) === String(button.dataset.memberDecline));
      declineDialog.querySelector("#memberDeclineTarget").textContent = (member ? member.first_name + " " + member.last_name : "Mitglied") + " · " + (event?.title || "Veranstaltung");
      declineDialog.showModal();
    }));
  }

  function init(options = {}) {
    getSupabase = options.getSupabase || getSupabase;
    getUser = options.getUser || getUser;
    getRole = options.getRole || getRole;
    getMembers = options.getMembers || getMembers;
    getEvents = options.getEvents || getEvents;
    getParticipants = options.getParticipants || getParticipants;
    escapeHtml = options.escapeHtml || escapeHtml;
    $("refreshMemberPortal")?.addEventListener("click", () => {
      load().catch(error => {
        const status = $("memberPortalStatus");
        if (status) status.textContent = "Mitgliederbereich konnte nicht geladen werden: " + error.message;
      });
    });
  }

  window.JUVIS_MEMBER_PORTAL_UI = {
    init, load, render,
    getDiagnosticSnapshot: () => ({
      ...diagnostic,
      userAvailable: Boolean(getUser()?.id),
      role: getRole() || "unbekannt",
      cachedMembers: Array.isArray(getMembers()) ? getMembers().length : null,
      linkedCount: getLinkedMembers().length
    })
  };
})();
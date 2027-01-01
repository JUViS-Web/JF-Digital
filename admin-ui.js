(() => {
  const $ = id => document.getElementById(id);
  let getSupabase = () => null, getUser = () => null, isAdmin = () => false, canManageUsers = () => false;
  let escapeHtml = value => String(value ?? ""), showMessage = () => {};
  let getMembers = () => [];
  let reloadData = async () => {};

  async function loadMaintenanceSettings() {
    const select = $("maintenanceToggle"), output = $("adminMessage");
    if (!select || !isAdmin()) return;
    const { data, error } = await getSupabase().from("app_settings")
      .select("maintenance_mode").eq("id", true).single();
    if (error) {
      if (output) output.textContent = "Einstellung konnte nicht geladen werden: " + error.message;
      return;
    }
    select.value = String(data.maintenance_mode);
  }



  const maintenanceTable = "jf_manager_maintenance_periods";
  let editingMaintenanceId = null;

  function maintenanceDateValue(value) {
    if (!value) return "";
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "";
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  }

  function closeMaintenanceEditor() {
    const overlay = $("maintenanceEditorOverlay");
    if (overlay) {
      overlay.classList.add("hidden");
      overlay.setAttribute("aria-hidden", "true");
    }
    $("maintenanceEditorForm")?.reset();
    editingMaintenanceId = null;
  }

  function openMaintenanceEditor(period = null) {
    if (!isAdmin()) return;
    editingMaintenanceId = period?.id || null;
    $("maintenanceEditorTitle").textContent = period ? "Wartungsfenster bearbeiten" : "Wartungsfenster erstellen";
    $("maintenancePeriodTitle").value = period?.title || "";
    $("maintenancePeriodMessage").value = period?.message || "";
    $("maintenancePeriodStart").value = maintenanceDateValue(period?.starts_at);
    $("maintenancePeriodEnd").value = maintenanceDateValue(period?.ends_at);
    $("maintenancePeriodSave").textContent = period ? "Änderungen speichern" : "Wartungsfenster erstellen";
    const overlay = $("maintenanceEditorOverlay");
    overlay?.classList.remove("hidden");
    overlay?.setAttribute("aria-hidden", "false");
    $("maintenancePeriodTitle")?.focus();
  }

  function renderMaintenancePeriods(periods = []) {
    const list = $("maintenancePeriodList");
    if (!list) return;
    if (!periods.length) {
      list.innerHTML = '<p class="muted">Es sind noch keine Wartungsfenster hinterlegt.</p>';
      return;
    }
    const now = Date.now();
    list.innerHTML = periods.map(period => {
      const start = new Date(period.starts_at);
      const end = new Date(period.ends_at);
      const active = start.getTime() <= now && end.getTime() > now;
      const upcoming = start.getTime() > now;
      const state = active ? "Läuft gerade" : upcoming ? "Geplant" : "Beendet";
      const cls = active ? "is-active" : upcoming ? "is-upcoming" : "is-ended";
      return `
        <article class="maintenance-period-row ${cls}">
          <div class="maintenance-period-main">
            <div class="maintenance-period-title-line"><strong>${escapeHtml(period.title || "Wartungsarbeiten")}</strong><span class="maintenance-period-state">${state}</span></div>
            <p>${escapeHtml(period.message || "Keine zusätzliche Beschreibung.")}</p>
            <small>${escapeHtml(start.toLocaleString("de-DE"))} – ${escapeHtml(end.toLocaleString("de-DE"))}</small>
          </div>
          <div class="maintenance-period-actions">
            <button type="button" class="secondary tiny" data-edit-maintenance="${escapeHtml(period.id)}">Bearbeiten</button>
            <button type="button" class="secondary tiny danger" data-delete-maintenance="${escapeHtml(period.id)}">Löschen</button>
          </div>
        </article>`;
    }).join("");
    list.querySelectorAll("[data-edit-maintenance]").forEach(button => {
      button.addEventListener("click", () => {
        const period = periods.find(item => String(item.id) === button.dataset.editMaintenance);
        if (period) openMaintenanceEditor(period);
      });
    });
    list.querySelectorAll("[data-delete-maintenance]").forEach(button => {
      button.addEventListener("click", async () => {
        const period = periods.find(item => String(item.id) === button.dataset.deleteMaintenance);
        if (!period || !isAdmin()) return;
        if (!await window.JF_DIALOG.confirm("Wartungsfenster „" + (period.title || "Wartungsarbeiten") + "“ wirklich löschen?")) return;
        button.disabled = true;
        const status = $("maintenancePeriodsStatus");
        try {
          const { error } = await getSupabase().from(maintenanceTable).delete().eq("id", period.id);
          if (error) throw error;
          await loadMaintenancePeriods();
          if (status) status.textContent = "Wartungsfenster gelöscht.";
        } catch (error) {
          if (status) status.textContent = "Löschen fehlgeschlagen: " + error.message;
          button.disabled = false;
        }
      });
    });
  }

  async function loadMaintenancePeriods() {
    const list = $("maintenancePeriodList");
    if (!list || !isAdmin()) return;
    list.innerHTML = '<p class="muted">Wartungsfenster werden geladen …</p>';
    try {
      const { data, error } = await getSupabase().from(maintenanceTable)
        .select("id,title,starts_at,ends_at,message")
        .order("starts_at", { ascending: true });
      if (error) throw error;
      renderMaintenancePeriods(Array.isArray(data) ? data : []);
      $("maintenancePeriodsStatus").textContent = "";
    } catch (error) {
      list.innerHTML = '<p class="dangertext">Wartungsfenster konnten nicht geladen werden.</p>';
      $("maintenancePeriodsStatus").textContent = "Datenbankzugriff fehlgeschlagen: " + error.message;
    }
  }

  async function saveMaintenancePeriod(event) {
    event.preventDefault();
    if (!isAdmin()) return;
    const form = $("maintenanceEditorForm");
    const button = $("maintenancePeriodSave");
    const status = $("maintenancePeriodsStatus");
    const start = new Date($("maintenancePeriodStart").value);
    const end = new Date($("maintenancePeriodEnd").value);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
      status.textContent = "Bitte einen gültigen Zeitraum mit Ende nach Beginn angeben.";
      return;
    }
    const payload = {
      title: $("maintenancePeriodTitle").value.trim(),
      message: $("maintenancePeriodMessage").value.trim() || null,
      starts_at: start.toISOString(),
      ends_at: end.toISOString()
    };
    if (!payload.title) {
      status.textContent = "Bitte einen Titel eingeben.";
      return;
    }
    button.disabled = true;
    status.textContent = "Wartungsfenster wird gespeichert …";
    try {
      const query = getSupabase().from(maintenanceTable);
      const result = editingMaintenanceId
        ? await query.update(payload).eq("id", editingMaintenanceId)
        : await query.insert(payload);
      if (result.error) throw result.error;
      closeMaintenanceEditor();
      status.textContent = "Wartungsfenster gespeichert.";
      await loadMaintenancePeriods();
    } catch (error) {
      status.textContent = "Speichern fehlgeschlagen: " + error.message;
    } finally {
      button.disabled = false;
    }
  }

  async function handleMemberLinkClick(event) {
    const button = event.target.closest("[data-save-member-link]");
    if (!button) return;
    if (!canManageUsers()) {
      showMessage("Du hast keine Berechtigung zur Kontenzuordnung.");
      return;
    }
    const id = button.dataset.saveMemberLink;
    const select = $("adminUsers").querySelector(`[data-member-link-user="${CSS.escape(id)}"]`);
    const memberId = select?.value;
    if (!memberId) {
      $("adminMessage").textContent = "Bitte ein Mitglied auswählen.";
      return;
    }
    if (!await window.JF_DIALOG.confirm("Dieses Benutzerkonto dem ausgewählten Mitglied zuordnen?")) return;

    button.disabled = true;
    try {
      const { error } = await getSupabase().rpc("juvis_admin_link_member_account", {
        target_user_id: id,
        target_member_id: memberId
      });
      if (error) throw error;
      $("adminMessage").textContent = "Mitgliedskonto wurde zugeordnet.";
      await reloadData();
      await loadUsers();
    } catch (error) {
      $("adminMessage").textContent = "Zuordnung fehlgeschlagen: " + error.message;
      button.disabled = false;
    }
  }

  async function saveMaintenanceSettings() {
    const select = $("maintenanceToggle"), output = $("adminMessage");
    const button = $("saveMaintenance"), user = getUser();
    if (!select || !output || !button || !isAdmin() || !user) return;
    button.disabled = true;
    output.textContent = "Wird gespeichert …";
    try {
      const { error } = await getSupabase().from("app_settings").update({
        maintenance_mode: select.value === "true",
        updated_at: new Date().toISOString(), updated_by: user.id
      }).eq("id", true);
      if (error) throw error;
      output.textContent = "Einstellung erfolgreich gespeichert.";
    } catch (error) {
      output.textContent = "Speichern fehlgeschlagen: " + error.message;
    } finally {
      button.disabled = !getSupabase()?.auth;
    }
  }

  async function loadUsers() {
    updateAccountLinkFields();
    const container = $("adminUsers");
    if (!container || !canManageUsers()) return;
    container.innerHTML = '<p class="muted">Benutzer werden geladen …</p>';
    try {
      const { data, error } = await getSupabase().rpc("juvis_admin_list_users");
      if (error) throw error;
      if (!Array.isArray(data) || data.length === 0) {
        container.innerHTML = '<p class="muted">Keine Benutzer gefunden.</p>';
        return;
      }
      container.innerHTML = data.map(account => {
        const id = account.user_id || account.id;
        const email = account.email || "Keine E-Mail";
        const storedRole = account.user_role || account.role || "member";
        const currentRole = storedRole === "leader" ? "betreuer" : storedRole;
        if (!id) return "";
        const roles = [
          ["member", "Mitglied"],
          ["jf_wart", "Jugendfeuerwehrwart"],
          ["jf_stellvertreter", "Stellvertreter Jugendfeuerwehrwart"],
          ["betreuer", "Betreuer"],
          ["jugendsprecher", "Jugendsprecher"],
          ["stv_jugendsprecher", "Stellvertreter Jugendsprecher"],
          ["erziehungsberechtigte", "Erziehungsberechtigte"],
          ["sonstige_funktion", "Sonstige Funktion"]
        ];
        if (isAdmin()) roles.push(["admin", "Administrator"]);
        if (currentRole === "admin" && !isAdmin()) {
          roles.push(["admin", "Administrator"]);
        }
        const protectedAdmin = currentRole === "admin" && !isAdmin();
        const currentUser = getUser();
        const canDeleteTarget = (!currentUser || String(currentUser.id) !== String(id)) && !protectedAdmin;
        const linkedMember = getMembers().find(member => String(member.auth_user_id || "") === String(id));
        const canLinkMember = ["admin","member","sonstige_funktion","jugendsprecher","stv_jugendsprecher"].includes(currentRole) || storedRole === "leader";
        const memberOptions = getMembers().filter(member =>
          !member.leave_date && (!member.auth_user_id || String(member.auth_user_id) === String(id))
        );
        return `
          <div class="entry">
            <div class="grow"><b>${escapeHtml(email)}</b><small>Benutzerrolle</small></div>
            <select data-role-user="${escapeHtml(id)}" ${protectedAdmin ? "disabled" : ""}>
              ${roles.map(([value, label]) => `<option value="${value}" ${currentRole === value ? "selected" : ""}>${label}</option>`).join("")}
            </select>
            <button type="button" class="tiny" data-save-role="${escapeHtml(id)}" ${protectedAdmin ? "disabled" : ""}>Rolle speichern</button>
            ${canDeleteTarget ? `<button type="button" class="tiny danger" data-delete-user="${escapeHtml(id)}" data-delete-label="${escapeHtml(account.display_name || account.username || email)}">Benutzer löschen</button>` : ""}
            ${canLinkMember ? `
              <div class="member-account-link">
                <label>Mitgliedsprofil zuordnen</label>
                <select data-member-link-user="${escapeHtml(id)}">
                  <option value="">Mitglied auswählen …</option>
                  ${memberOptions.map(member => `<option value="${escapeHtml(member.id)}" ${linkedMember?.id === member.id ? "selected" : ""}>${escapeHtml(member.first_name + " " + member.last_name)}</option>`).join("")}
                </select>
                <button type="button" class="tiny" data-save-member-link="${escapeHtml(id)}" ${linkedMember ? "disabled" : ""}>Mitglied zuordnen</button>
                ${linkedMember ? `<small>Verknüpft mit: ${escapeHtml(linkedMember.first_name + " " + linkedMember.last_name)}</small>` : ""}
              </div>
            ` : ""}
          </div>`;
      }).join("");
    } catch (error) {
      container.innerHTML = '<p class="dangertext">Benutzer konnten nicht geladen werden.</p>';
      $("adminMessage").textContent = "Benutzerverwaltung: " + error.message;
    }
  }

  async function handleUserDeleteClick(event) {
    const button = event.target.closest("[data-delete-user]");
    if (!button) return;
    if (!canManageUsers()) {
      showMessage("Du hast keine Berechtigung, Benutzerkonten zu löschen.");
      return;
    }
    const id = button.dataset.deleteUser;
    const label = button.dataset.deleteLabel || "dieses Benutzerkonto";
    if (!await window.JF_DIALOG.confirm("Benutzerkonto von " + label + " wirklich dauerhaft löschen? Der Mitgliederdatensatz bleibt erhalten.")) return;
    button.disabled = true;
    try {
      const { data, error } = await getSupabase().functions.invoke("juvis-admin-delete-user", { body: { user_id: id } });
      if (error) {
        const detail = error.context?.json?.error || error.message;
        throw new Error(detail || "Benutzerkonto konnte nicht gelöscht werden.");
      }
      if (!data?.success) throw new Error(data?.error || "Benutzerkonto konnte nicht gelöscht werden.");
      $("adminMessage").textContent = data.warning || "Benutzerkonto wurde gelöscht.";
      await reloadData();
      await loadUsers();
    } catch (error) {
      $("adminMessage").textContent = "Löschen fehlgeschlagen: " + error.message;
      button.disabled = false;
    }
  }
  async function handleUserRoleClick(event) {
    const button = event.target.closest("[data-save-role]");
    if (!button) return;
    if (!canManageUsers()) {
      showMessage("Du hast keine Berechtigung, Benutzerrollen zu ändern.");
      return;
    }
    const id = button.dataset.saveRole;
    const select = $("adminUsers").querySelector(`[data-role-user="${CSS.escape(id)}"]`);
    const user = getUser();
    if (!select) return;
    if (user && id === user.id) {
      $("adminMessage").textContent = "Du kannst deine eigene Benutzerrolle nicht ändern.";
      await loadUsers();
      return;
    }
    if (!await window.JF_DIALOG.confirm("Benutzerrolle wirklich ändern?")) {
      await loadUsers();
      return;
    }
    button.disabled = true;
    try {
      const { error } = await getSupabase().rpc("juvis_admin_set_role", {
        target_user_id: id, new_role: select.value
      });
      if (error) throw error;
      $("adminMessage").textContent = "Benutzerrolle erfolgreich geändert.";
      await reloadData();
      updateAccountLinkFields();
      await loadUsers();
    } catch (error) {
      $("adminMessage").textContent = "Rollenänderung fehlgeschlagen: " + error.message;
    } finally {
      button.disabled = false;
    }
  }


  function updateAccountLinkFields() {
    const role = $("newUserRole")?.value;
    const memberWrap = $("newUserMemberLinkWrap");
    const childrenWrap = $("newUserChildrenLinkWrap");
    const memberSelect = $("newUserMemberId");
    const childSelect = $("newUserChildIds");
    const needsMember = ["admin","member","sonstige_funktion","jugendsprecher","stv_jugendsprecher"].includes(role);
    const needsChildren = role === "erziehungsberechtigte";
    if (memberWrap) memberWrap.classList.toggle("hidden", !needsMember);
    if (childrenWrap) childrenWrap.classList.toggle("hidden", !needsChildren);

    if (memberSelect && !needsMember) memberSelect.value = "";
    if (childSelect && !needsChildren) {
      [...childSelect.options].forEach(option => { option.selected = false; });
    }

    if (memberSelect && needsMember) {
      const current = memberSelect.value;
      const available = getMembers().filter(member => !member.leave_date && !member.auth_user_id);
      memberSelect.innerHTML = '<option value="">Bitte Mitglied auswählen</option>' +
        available.map(member => '<option value="' + escapeHtml(member.id) + '">' +
          escapeHtml(member.first_name + " " + member.last_name) + '</option>').join("");
      if (available.some(member => String(member.id) === current)) memberSelect.value = current;
    }

    if (childSelect && needsChildren) {
      const selected = new Set([...childSelect.selectedOptions].map(option => option.value));
      childSelect.innerHTML = getMembers().filter(member => !member.leave_date).map(member =>
        '<option value="' + escapeHtml(member.id) + '">' +
        escapeHtml(member.first_name + " " + member.last_name) + '</option>'
      ).join("");
      [...childSelect.options].forEach(option => { option.selected = selected.has(option.value); });
    }
  }

  async function createUser(event) {
    event.preventDefault();
    const form = $("createJuvisUserForm");
    const button = $("createJuvisUserButton");
    const status = $("createJuvisUserStatus");
    if (!form || !button || !status || !canManageUsers()) return;

    const values = Object.fromEntries(new FormData(form).entries());
    const childMemberIds = values.role === "erziehungsberechtigte" && $("newUserChildIds")
      ? [...$("newUserChildIds").selectedOptions].map(option => option.value)
      : [];
    const memberId = ["admin", "member", "sonstige_funktion", "jugendsprecher", "stv_jugendsprecher"].includes(values.role)
      ? (values.member_id || null)
      : null;
    if (["admin","member","sonstige_funktion","jugendsprecher","stv_jugendsprecher"].includes(values.role) && !memberId) {
      status.textContent = "Bitte das zugehörige Mitglied auswählen.";
      return;
    }
    if (values.role === "erziehungsberechtigte" && childMemberIds.length === 0) {
      status.textContent = "Bitte mindestens ein Kind zuordnen.";
      return;
    }
    if (values.role === "admin" && !isAdmin()) {
      status.textContent = "Nur Administratoren dürfen Administratorrechte vergeben.";
      return;
    }

    button.disabled = true;
    status.textContent = "Benutzerkonto wird erstellt …";
    try {
      const { data, error } = await getSupabase().functions.invoke("juvis-admin-create-user", {
        body: {
          display_name: values.display_name,
          username: values.username,
          email: values.email,
          password: values.password,
          role: values.role,
          member_id: memberId,
          child_member_ids: childMemberIds
        }
      });
      if (error) {
        let detail = "";
        let responseStatus = "";
        try {
          const response = error.context;
          if (response && typeof response.clone === "function") {
            responseStatus = response.status ? String(response.status) : "";
            const rawBody = await response.clone().text();
            if (rawBody) {
              try {
                const payload = JSON.parse(rawBody);
                detail = payload?.error || payload?.message || rawBody;
              } catch (_) {
                detail = rawBody;
              }
            }
          }
        } catch (readError) {
          detail = readError?.message || "";
        }
        const statusText = responseStatus ? " (HTTP " + responseStatus + ")" : "";
        throw new Error((detail || error.message || "Benutzerkonto konnte nicht erstellt werden.") + statusText);
      }
      if (!data?.success) throw new Error(data?.error || "Benutzerkonto konnte nicht erstellt werden.");
      form.reset();
      status.textContent = "Benutzerkonto wurde erstellt. Zugangsdaten sicher an die betreffende Person übermitteln.";
      await loadUsers();
    } catch (error) {
      status.textContent = "Erstellen fehlgeschlagen: " + error.message;
    } finally {
      button.disabled = false;
    }
  }

  function init(options = {}) {
    getSupabase = options.getSupabase || getSupabase;
    getUser = options.getUser || getUser;
    isAdmin = options.isAdmin || isAdmin;
    canManageUsers = options.canManageUsers || canManageUsers;
    getMembers = options.getMembers || getMembers;
    reloadData = options.reloadData || reloadData;
    escapeHtml = options.escapeHtml || escapeHtml;
    showMessage = options.showMessage || showMessage;
    $("adminUsers")?.addEventListener("click", handleUserRoleClick);
    $("adminUsers")?.addEventListener("click", handleMemberLinkClick);
    $("adminUsers")?.addEventListener("click", handleUserDeleteClick);
    $("createJuvisUserForm")?.addEventListener("submit", createUser);
    $("newUserRole")?.addEventListener("change", updateAccountLinkFields);
    $("newUserAdminOption")?.classList.toggle("hidden", !isAdmin());
    updateAccountLinkFields();
    $("saveMaintenance")?.addEventListener("click", saveMaintenanceSettings);
    $("maintenancePeriodAdd")?.addEventListener("click", () => openMaintenanceEditor());
    $("maintenanceEditorForm")?.addEventListener("submit", saveMaintenancePeriod);
    $("maintenanceEditorClose")?.addEventListener("click", closeMaintenanceEditor);
    $("maintenanceEditorCancel")?.addEventListener("click", closeMaintenanceEditor);
    $("maintenanceEditorOverlay")?.addEventListener("click", event => {
      if (event.target.id === "maintenanceEditorOverlay") closeMaintenanceEditor();
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !$("maintenanceEditorOverlay")?.classList.contains("hidden")) closeMaintenanceEditor();
    });
  }

  window.JUVIS_ADMIN_UI = { init, loadUsers, loadMaintenanceSettings, loadMaintenancePeriods };
})();
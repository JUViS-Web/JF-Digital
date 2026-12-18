(() => {
  let canViewList = () => false;
  let canCreateMembers = () => false;
  let canEditAnyMember = () => false;
  let canEditOwnProfile = () => false;
  let canDeleteMembers = () => false;
  let canViewFormerMembers = () => false;
  let showMessage = () => {};
  let getMember = () => null;
  let escapeHtml = value => String(value ?? "");
  let getFormData = form => Object.fromEntries(new FormData(form));
  let saveMember = async () => false;
  let reloadMembers = async () => {};
  let deleteMemberRecord = async () => { throw new Error("Löschfunktion nicht verfügbar."); };
  let renderAll = null;

  function hideMemberPanels() {
    document.getElementById("memberFormPanel")?.classList.add("hidden");
    document.getElementById("memberDetailPanel")?.classList.add("hidden");
  }

  function openNewMemberForm() {
    if (!canCreateMembers()) {
      showMessage("Du hast keine Berechtigung, Mitglieder anzulegen.");
      return;
    }

    hideMemberPanels();

    window.editingMemberId = null;
    const newForm = document.getElementById("memberForm");
    newForm?.reset();
    if (newForm) Array.from(newForm.elements).forEach(field => { field.disabled = false; });
    const title = document.getElementById("memberFormTitle");
    if (title) title.textContent = "Neues Mitglied anlegen";

    document.getElementById("memberFormPanel")?.classList.remove("hidden");

    const cancelButton = document.getElementById("cancelMemberEdit");
    if (cancelButton) cancelButton.hidden = false;

    document.getElementById("memberFormPanel")?.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }

  function openMemberDetails(memberId) {
    const member = getMember(memberId);

    if (!member) {
      showMessage("Mitglied konnte nicht gefunden werden.");
      return;
    }

    hideMemberPanels();

    const date = value => value
      ? new Date(value + "T00:00:00").toLocaleDateString("de-DE")
      : "–";

    document.getElementById("memberDetailName").textContent =
      `${member.first_name} ${member.last_name}`;

    const details = [
      ["Vorname", member.first_name],
      ["Nachname", member.last_name],
      ["Geburtsdatum", date(member.birth_date)],
      ["Eintrittsdatum", date(member.join_date)],
      ["Austrittsdatum", date(member.leave_date)],
      ["Einsatzposition", member.known_position || "Keine angegeben"],
      ["Spindnummer", member.locker_number || "Keine angegeben"],
      ["E-Mail", member.email || "Keine hinterlegt"],
      ["Telefon", member.phone || "Keine Telefonnummer hinterlegt"],
      ["Notiz", member.notes || "Keine Notiz"]
    ];

    document.getElementById("memberDetailContent").innerHTML = details.map(([label, value]) => `
      <div class="entry">
        <div class="grow">
          <small class="muted">${escapeHtml(label)}</small>
          <b>${escapeHtml(value)}</b>
        </div>
      </div>
    `).join("");

    const panel = document.getElementById("memberDetailPanel");
    panel.dataset.memberId = member.id;
    const editButton = document.getElementById("editMemberButton");
    const deleteButton = document.getElementById("deleteMemberButton");
    const canEditThisMember = canEditAnyMember() || canEditOwnProfile();
    if (editButton) editButton.hidden = !canEditThisMember;
    if (deleteButton) deleteButton.hidden = !canDeleteMembers();
    panel.classList.remove("hidden");
    document.dispatchEvent(new CustomEvent("jf:member-opened", { detail: { member } }));
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function bindMemberCardButtons() {
    document.querySelectorAll("[data-open-member]").forEach(button => {
      button.onclick = () => openMemberDetails(button.dataset.openMember);
    });
  }

  function openEditMemberForm() {
    const panel = document.getElementById("memberDetailPanel");
    const member = getMember(panel?.dataset.memberId);

    if (!member) {
      showMessage("Mitglied konnte nicht gefunden werden.");
      return;
    }

    const ownProfileOnly = !canEditAnyMember() && canEditOwnProfile();
    if (!canEditAnyMember() && !ownProfileOnly) {
      showMessage("Du hast keine Berechtigung, dieses Profil zu bearbeiten.");
      return;
    }

    hideMemberPanels();
    window.editingMemberId = member.id;

    const title = document.getElementById("memberFormTitle");
    if (title) title.textContent = "Mitglied bearbeiten";

    const form = document.getElementById("memberForm");
    Array.from(form.elements).forEach(field => { field.disabled = false; });
    form.elements.first_name.value = member.first_name || "";
    form.elements.last_name.value = member.last_name || "";
    form.elements.birth_date.value = member.birth_date || "";
    form.elements.join_date.value = member.join_date || "";
    form.elements.leave_date.value = member.leave_date || "";
    form.elements.known_position.value = member.known_position || "";
    form.elements.locker_number.value = member.locker_number || "";
    form.elements.email.value = member.email || "";
    if (form.elements.phone) form.elements.phone.value = member.phone || "";
    form.elements.notes.value = member.notes || "";

    // Mitglieder dürfen ausschließlich persönliche Kontaktdaten ändern.
    ["first_name", "last_name", "join_date", "leave_date", "known_position", "locker_number", "notes"]
      .forEach(name => {
        if (form.elements[name]) form.elements[name].disabled = ownProfileOnly;
      });
    if (ownProfileOnly) {
      form.elements.birth_date.disabled = false;
      form.elements.email.disabled = false;
      if (form.elements.phone) form.elements.phone.disabled = false;
    }

    document.getElementById("memberFormPanel").classList.remove("hidden");
    document.getElementById("cancelMemberEdit").hidden = false;
    document.getElementById("memberFormPanel").scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }

  function cancelMemberEdit() {
    window.editingMemberId = null;
    document.getElementById("memberForm").reset();
    document.getElementById("memberFormPanel").classList.add("hidden");
    document.getElementById("cancelMemberEdit").hidden = true;
    document.getElementById("memberFormTitle").textContent = "Neues Mitglied anlegen";
    showMessage("Vorgang abgebrochen.");
  }

  function bindMemberFormButtons() {
    const editButton = document.getElementById("editMemberButton");
    if (editButton) editButton.onclick = openEditMemberForm;

    const cancelButton = document.getElementById("cancelMemberEdit");
    if (cancelButton) cancelButton.onclick = cancelMemberEdit;
  }

  async function handleMemberFormSubmit(event) {
    event.preventDefault();

    const form = event.target;
    const data = getFormData(form);

    const ownProfileOnly = !canEditAnyMember() && canEditOwnProfile();
    const memberData = ownProfileOnly
      ? {
          birth_date: data.birth_date || null,
          email: data.email || null,
          phone: data.phone || null
        }
      : {
          first_name: data.first_name.trim(),
          last_name: data.last_name.trim(),
          birth_date: data.birth_date || null,
          join_date: data.join_date || null,
          leave_date: data.leave_date || null,
          known_position: data.known_position.trim() || null,
          locker_number: data.locker_number.trim() || null,
          email: data.email || null,
          phone: data.phone || null,
          notes: data.notes || null
        };

    try {
      const editingId = window.editingMemberId;
      const saved = await saveMember(memberData, editingId);
      if (!saved) return;

      if (editingId) {
        window.editingMemberId = null;
        showMessage("Mitglied erfolgreich aktualisiert.");
      } else {
        showMessage("Mitglied erfolgreich angelegt.");
      }

      form.reset();
      document.getElementById("cancelMemberEdit").hidden = true;
      document.getElementById("memberFormPanel").classList.add("hidden");
      document.getElementById("memberDetailPanel").classList.add("hidden");
      document.getElementById("memberFormTitle").textContent = "Neues Mitglied anlegen";
      await reloadMembers();
    } catch (error) {
      showMessage("Speichern fehlgeschlagen: " + error.message);
    }
  }

  function bindMemberFormSubmit() {
    const form = document.getElementById("memberForm");
    if (form) form.onsubmit = handleMemberFormSubmit;
  }

  async function handleDeleteMember() {
    if (!canDeleteMembers()) {
      showMessage("Du hast keine Berechtigung, Mitglieder zu löschen.");
      return;
    }

    const panel = document.getElementById("memberDetailPanel");
    const member = getMember(panel?.dataset.memberId);

    if (!member) {
      showMessage("Mitglied konnte nicht gefunden werden.");
      return;
    }

    const fullName = `${member.first_name} ${member.last_name}`;
    const confirmed = await window.JF_DIALOG.confirm(
      `Möchtest du das Mitglied ${fullName} wirklich endgültig löschen?\n\n` +
      "Dieser Vorgang kann nicht rückgängig gemacht werden."
    );

    if (!confirmed) return;

    const button = document.getElementById("deleteMemberButton");
    button.disabled = true;

    try {
      await deleteMemberRecord(member.id);
      panel.classList.add("hidden");
      showMessage(`Mitglied ${fullName} wurde gelöscht.`);
      await reloadMembers();
    } catch (error) {
      showMessage("Mitglied konnte nicht gelöscht werden: " + error.message);
    } finally {
      button.disabled = false;
    }
  }

  function bindDeleteMemberButton() {
    const button = document.getElementById("deleteMemberButton");
    if (button) button.onclick = handleDeleteMember;
  }

  function renderMemberLists(members, activeSearch, formerSearch) {
    const activeQuery = String(activeSearch || "").toLowerCase();
    const addButton = document.getElementById("addMemberButton");
    const formerButton = document.getElementById("showFormerMembersButton");
    if (addButton) addButton.hidden = !canCreateMembers();
    if (formerButton) formerButton.hidden = !canViewFormerMembers();

    // Die Datenbank liefert bei Mitgliedern und Erziehungsberechtigten bereits
    // ausschließlich das eigene Profil bzw. verknüpfte Kinderprofile zurück.
    const visibleMembers = members;
    const formerQuery = String(formerSearch || "").toLowerCase();

    document.getElementById("memberList").innerHTML = visibleMembers
      .filter(member => !member.leave_date && !["left","transferred"].includes(member.membership_status))
      .filter(member => `${member.first_name} ${member.last_name}`.toLowerCase().includes(activeQuery))
      .map(member => `
        <button type="button" class="member-card" data-open-member="${escapeHtml(member.id)}">
          <span class="member-card-icon">♙</span>
          <span class="member-card-info">
            <strong>${escapeHtml(member.first_name)} ${escapeHtml(member.last_name)}</strong>
            <small>
              ${member.membership_status === "on_leave" ? "Beurlaubt" : member.membership_status === "transferred" ? "Übergang" : (member.leave_date || member.membership_status === "left") ? "Ausgetreten" : "Aktives Mitglied"}
              · Spind ${escapeHtml(member.locker_number || "–")}
            </small>
          </span>
          <span class="member-card-arrow" aria-hidden="true">›</span>
        </button>
      `).join("") || '<p class="muted">Keine Mitglieder gefunden.</p>';

    document.getElementById("formerMemberList").innerHTML = (canViewFormerMembers() ? members : [])
      .filter(member => !!member.leave_date || ["left","transferred"].includes(member.membership_status))
      .filter(member => `${member.first_name} ${member.last_name}`.toLowerCase().includes(formerQuery))
      .map(member => `
        <button type="button" class="member-card" data-open-member="${escapeHtml(member.id)}">
          <span class="member-card-icon">♙</span>
          <span class="member-card-info">
            <strong>${escapeHtml(member.first_name)} ${escapeHtml(member.last_name)}</strong>
            <small>
              ${member.membership_status === "transferred" ? "Übergang am " + escapeHtml(member.transfer_date || member.leave_date || "–") : "Ausgetreten am " + escapeHtml(member.leave_date || "–")}
              · Spind ${escapeHtml(member.locker_number || "–")}
            </small>
          </span>
          <span class="member-card-arrow" aria-hidden="true">›</span>
        </button>
      `).join("") || '<p class="muted">Keine ausgetretenen Mitglieder gefunden.</p>';

    bindMemberCardButtons();
  }

  function bindFormerMembersPanel() {
    const showButton = document.getElementById("showFormerMembersButton");
    if (showButton) showButton.onclick = () => {
      hideMemberPanels();
      document.getElementById("formerMembersPanel").classList.remove("hidden");
    };

    const closeButton = document.getElementById("closeFormerMembersButton");
    if (closeButton) closeButton.onclick = () => {
      document.getElementById("formerMembersPanel").classList.add("hidden");
    };

    const searchInput = document.getElementById("formerMemberSearch");
    if (searchInput) searchInput.addEventListener("input", () => {
      if (typeof renderAll === "function") renderAll();
    });

    const closeDetailButton = document.getElementById("closeMemberDetail");
    if (closeDetailButton) closeDetailButton.onclick = () => {
      document.getElementById("memberDetailPanel").classList.add("hidden");
    };
  }

  function init(options = {}) {
    canViewList = options.canViewList || (() => false);
    canCreateMembers = options.canCreateMembers || (() => false);
    canEditAnyMember = options.canEditAnyMember || (() => false);
    canEditOwnProfile = options.canEditOwnProfile || (() => false);
    canDeleteMembers = options.canDeleteMembers || (() => false);
    canViewFormerMembers = options.canViewFormerMembers || (() => false);
    showMessage = options.showMessage || (() => {});
    getMember = options.getMember || (() => null);
    escapeHtml = options.escapeHtml || (value => String(value ?? ""));
    getFormData = options.getFormData || (form => Object.fromEntries(new FormData(form)));
    saveMember = options.saveMember || (async () => false);
    reloadMembers = options.reloadMembers || (async () => {});
    deleteMemberRecord = options.deleteMemberRecord || (async () => { throw new Error("Löschfunktion nicht verfügbar."); });
    renderAll = options.renderAll || null;

    const addButton = document.getElementById("addMemberButton");
    if (addButton) addButton.onclick = openNewMemberForm;
  }

  window.JUVIS_MEMBER_UI = {
    init,
    hideMemberPanels,
    bindMemberCardButtons,
    bindMemberFormButtons,
    bindMemberFormSubmit,
    bindDeleteMemberButton,
    renderMemberLists,
    bindFormerMembersPanel
  };
})();
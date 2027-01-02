(() => {
  "use strict";
  let getSupabase = () => null, getMembers = () => [], getCache = () => ({}), canManage = () => false, showMessage = () => {}, reload = async () => {};
  let editingGroupId = null;
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const selectedValues = selector => [...document.querySelectorAll(selector + ":checked")].map(el => el.value);

  async function load() {
    const cache = getCache();
    if (!canManage()) {
      cache.serviceGroups = [];
      cache.serviceGroupMembers = [];
      return;
    }
    const [groups, memberships] = await Promise.all([
      getSupabase().from("service_groups").select("*").order("name"),
      getSupabase().from("service_group_members").select("*")
    ]);
    if (groups.error) throw groups.error;
    if (memberships.error) throw memberships.error;
    cache.serviceGroups = groups.data || [];
    cache.serviceGroupMembers = memberships.data || [];
    render();
  }

  function memberCheckboxes(container, selected = [], prefix = "group-member") {
    if (!container) return;
    const members = getMembers().filter(m => !m.leave_date).slice().sort((a,b) =>
      `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`,"de")
    );
    container.innerHTML = members.length ? members.map(m => `
      <label class="service-group-member-option">
        <input type="checkbox" name="${prefix}" value="${esc(m.id)}" ${selected.includes(String(m.id)) ? "checked" : ""}>
        <span>${esc(m.first_name)} ${esc(m.last_name)}</span>
      </label>`).join("") : '<p class="muted">Keine aktiven Mitglieder vorhanden.</p>';
  }

  let lastRenderSnapshot = null;

  function render() {
    const cache = getCache();
    const groups = Array.isArray(cache.serviceGroups) ? cache.serviceGroups : [];
    lastRenderSnapshot = {
      at: new Date().toISOString(),
      canManage: Boolean(canManage()),
      groupCount: groups.length,
      activeGroupCount: groups.filter(group => group.is_active).length,
      membershipCount: Array.isArray(cache.serviceGroupMembers) ? cache.serviceGroupMembers.length : null,
      memberCount: Array.isArray(getMembers()) ? getMembers().length : null,
      listExists: Boolean($("serviceGroupList")),
      pickerExists: Boolean($("serviceGroupMemberPicker"))
    };
    if (!canManage()) return;
    memberCheckboxes($("serviceGroupMemberPicker"));
    const list = $("serviceGroupList");
    if (list) {
      list.innerHTML = (cache.serviceGroups || []).filter(g => g.is_active).map(group => {
        const ids = (cache.serviceGroupMembers || []).filter(x => x.group_id === group.id).map(x => x.member_id);
        const names = getMembers().filter(m => ids.includes(m.id)).map(m => `${m.first_name} ${m.last_name}`);
        return `
          <article class="service-group-card">
            <div class="service-group-card-head">
              <div><h3>${esc(group.name)}</h3><p class="muted">${esc(group.description || "Keine Beschreibung")}</p></div>
              <span class="service-group-count">${ids.length} Mitglieder</span>
            </div>
            <p class="service-group-names">${esc(names.join(", ") || "Noch keine Mitglieder zugeordnet.")}</p>
            <div class="row">
              <button type="button" class="secondary" data-edit-service-group="${esc(group.id)}">Bearbeiten</button>
              <button type="button" class="secondary" data-delete-service-group="${esc(group.id)}">Archivieren</button>
            </div>
          </article>`;
      }).join("") || '<p class="muted">Noch keine Dienstgruppen angelegt.</p>';
    }
    renderEventPicker();
  }

  function renderEventPicker(selection = null) {
    const scope = $("participantScope");
    if (!scope) return;
    const cache = getCache();
    const groupWrap = $("eventGroupOptions");
    const memberWrap = $("eventMemberOptions");
    if (!canManage()) {
      const field = $("eventParticipantSettings");
      if (field) field.hidden = true;
      scope.value = "all";
      return;
    }
    const selectedGroupIds = (selection?.groupIds || []).map(String);
    const field = $("eventParticipantSettings");
    if (field) field.hidden = false;
    const activeGroups = (cache.serviceGroups || []).filter(g => g.is_active || selectedGroupIds.includes(String(g.id)));
    if (groupWrap) {
      const checked = selection?.groupIds || [];
      groupWrap.innerHTML = activeGroups.map(g => {
        const count = (cache.serviceGroupMembers || []).filter(x => x.group_id === g.id).length;
        return `<label class="service-group-member-option"><input type="checkbox" name="event-group" value="${esc(g.id)}" ${checked.includes(g.id) ? "checked" : ""}><span>${esc(g.name)}${g.is_active ? "" : " (archiviert)"} <small class="muted">(${count})</small></span></label>`;
      }).join("") || '<p class="muted">Es gibt noch keine aktiven Dienstgruppen.</p>';
    }
    if (memberWrap) memberCheckboxes(memberWrap, selection?.memberIds || [], "event-member");
    if (selection?.scope) scope.value = selection.scope;
    updateEventPickerVisibility();
  }

  function updateEventPickerVisibility() {
    const scope = $("participantScope")?.value || "all";
    if ($("eventGroupPicker")) $("eventGroupPicker").hidden = scope !== "groups";
    if ($("eventMemberPicker")) $("eventMemberPicker").hidden = scope !== "selected";
  }

  function getEventSelection() {
    if (!canManage()) return { scope: "all", group_ids: [], member_ids: [] };
    const scope = $("participantScope")?.value || "all";
    return {
      scope,
      group_ids: scope === "groups" ? selectedValues('input[name="event-group"]') : [],
      member_ids: scope === "selected" ? selectedValues('input[name="event-member"]') : []
    };
  }

  function populateEventSelection(event) {
    const ids = (getCache().eventParticipants || []).filter(p => String(p.event_id) === String(event.id));
    const groupIds = (event.participant_group_ids || []).map(String);
    renderEventPicker({
      scope: event.participant_scope || "all",
      groupIds,
      memberIds: ids.map(p => String(p.member_id))
    });
  }

  function resetGroupForm() {
    editingGroupId = null;
    $("serviceGroupForm")?.reset();
    $("serviceGroupFormTitle").textContent = "Dienstgruppe erstellen";
    $("saveServiceGroupButton").textContent = "Dienstgruppe speichern";
    memberCheckboxes($("serviceGroupMemberPicker"));
  }

  async function saveGroup(event) {
    event.preventDefault();
    if (!canManage()) return;
    const name = $("serviceGroupName").value.trim();
    const description = $("serviceGroupDescription").value.trim();
    const memberIds = selectedValues('input[name="group-member"]');
    if (!name) return;
    const button = $("saveServiceGroupButton");
    button.disabled = true;
    try {
      let groupId = editingGroupId;
      if (groupId) {
        const result = await getSupabase().from("service_groups").update({name, description: description || null, updated_at: new Date().toISOString()}).eq("id", groupId);
        if (result.error) throw result.error;
      } else {
        const result = await getSupabase().from("service_groups").insert({name, description: description || null}).select("id").single();
        if (result.error) throw result.error;
        groupId = result.data.id;
      }
      const del = await getSupabase().from("service_group_members").delete().eq("group_id", groupId);
      if (del.error) throw del.error;
      if (memberIds.length) {
        const ins = await getSupabase().from("service_group_members").insert(memberIds.map(member_id => ({group_id: groupId, member_id})));
        if (ins.error) throw ins.error;
      }
      showMessage(editingGroupId ? "Dienstgruppe aktualisiert." : "Dienstgruppe erstellt.");
      resetGroupForm();
      await reload();
    } catch (error) {
      showMessage("Dienstgruppe konnte nicht gespeichert werden: " + error.message);
    } finally {
      button.disabled = false;
    }
  }

  async function bindListActions() {
    const list = $("serviceGroupList");
    if (!list) return;
    list.onclick = async event => {
      const edit = event.target.closest("[data-edit-service-group]");
      const del = event.target.closest("[data-delete-service-group]");
      const cache = getCache();
      if (edit) {
        const group = (cache.serviceGroups || []).find(g => g.id === edit.dataset.editServiceGroup);
        if (!group) return;
        editingGroupId = group.id;
        $("serviceGroupName").value = group.name;
        $("serviceGroupDescription").value = group.description || "";
        const ids = (cache.serviceGroupMembers || []).filter(x => x.group_id === group.id).map(x => String(x.member_id));
        memberCheckboxes($("serviceGroupMemberPicker"), ids);
        $("serviceGroupFormTitle").textContent = "Dienstgruppe bearbeiten";
        $("saveServiceGroupButton").textContent = "Änderungen speichern";
        $("serviceGroupForm").scrollIntoView({behavior:"smooth",block:"start"});
      }
      if (del) {
        if (!await window.JF_DIALOG.confirm("Dienstgruppe archivieren? Bereits erstellte Veranstaltungsteilnehmer bleiben unverändert.")) return;
        const result = await getSupabase().from("service_groups").update({is_active:false, updated_at:new Date().toISOString()}).eq("id", del.dataset.deleteServiceGroup);
        if (result.error) showMessage("Dienstgruppe konnte nicht archiviert werden: " + result.error.message);
        else { showMessage("Dienstgruppe archiviert."); await reload(); }
      }
    };
  }

  function bind() {
    $("serviceGroupForm")?.addEventListener("submit", saveGroup);
    $("cancelServiceGroupEdit")?.addEventListener("click", resetGroupForm);
    $("participantScope")?.addEventListener("change", updateEventPickerVisibility);
    bindListActions();
    memberCheckboxes($("serviceGroupMemberPicker"));
    renderEventPicker();
  }

  function init(options = {}) {
    getSupabase = options.getSupabase || getSupabase;
    getMembers = options.getMembers || getMembers;
    getCache = options.getCache || getCache;
    canManage = options.canManage || canManage;
    showMessage = options.showMessage || showMessage;
    reload = options.reload || reload;
  }

  window.JUVIS_SERVICE_GROUPS_UI = {
    init, load, render, bind, getEventSelection, populateEventSelection, renderEventPicker,
    getDiagnosticSnapshot: () => ({ ...lastRenderSnapshot })
  };
})();
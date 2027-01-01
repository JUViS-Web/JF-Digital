(() => {
  let getFormData = form => Object.fromEntries(new FormData(form));
  let createAward = async () => false;

  function updateMemberSelect(members = [], escapeHtml = value => String(value ?? "")) {
    const select = document.getElementById("awardMember");
    if (!select) return;
    const selectedMember = select.value;
    select.innerHTML =
      '<option value="">Mitglied auswählen …</option>' +
      members.map(member => `
        <option value="${escapeHtml(member.id)}">
          ${escapeHtml(member.first_name)} ${escapeHtml(member.last_name)}
        </option>
      `).join("");
    select.value = selectedMember;
  }

  function render(awards = [], members = [], escapeHtml = value => String(value ?? ""), makeRemoveButton = () => "") {
    const list = document.getElementById("awardList");
    if (!list) return;
    const rows = Array.isArray(awards) ? awards.filter(Boolean) : [];
    list.innerHTML = rows.map(award => {
      const member = members.find(item => String(item.id) === String(award.member_id));
      return `
        <div class="entry">
          <div class="icon">★</div>
          <div class="grow">
            <b>${escapeHtml(award.title)}</b>
            <small>
              Mitglied: ${member
                ? escapeHtml(member.first_name + " " + member.last_name)
                : "Unbekannt"}
              <br>
              Datum: ${award.awarded_on
                ? new Date(award.awarded_on + "T00:00:00").toLocaleDateString("de-DE")
                : "–"}
              ${award.notes ? "<br>Notiz: " + escapeHtml(award.notes) : ""}
            </small>
          </div>
          ${makeRemoveButton("member_awards", award.id)}
        </div>
      `;
    }).join("") || '<p class="muted">Noch keine Auszeichnungen eingetragen.</p>';
    window.JUVIS_AWARDS_RENDER_DIAGNOSTICS = {
      receivedType: Array.isArray(awards) ? "array" : typeof awards,
      receivedCount: rows.length,
      renderedCount: list.querySelectorAll(".entry").length
    };
  }

  function bindForm() {
    const form = document.getElementById("awardForm");
    if (!form) return;
    form.onsubmit = async event => {
      event.preventDefault();
      const data = getFormData(form);
      try {
        const saved = await createAward({
          member_id: data.member_id,
          title: data.title.trim(),
          awarded_on: data.awarded_on || null,
          notes: data.notes || null
        });
        if (saved) form.reset();
      } catch (error) {
        console.error("Auszeichnung konnte nicht gespeichert werden:", error);
      }
    };
  }

  function init(options = {}) {
    getFormData = options.getFormData || getFormData;
    createAward = options.createAward || createAward;
    bindForm();
  }

  window.JUVIS_AWARDS_UI = { init, updateMemberSelect, render };
})();
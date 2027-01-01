(() => {
  const $ = id => document.getElementById(id);
  let getDocuments = () => [];
  let getSupabase = () => null;
  let escapeHtml = value => String(value ?? "");
  let makeRemoveButton = () => "";
  let saveRecord = async () => false;
  let canUpload = () => false;
  let getAllowedAudiences = () => ["staff"];
  const bucketName = "jf-documents";
  let objectUrls = [];

  function openForm() {
    if (!canUpload()) return;
    const overlay = $("docFormOverlay");
    if (!overlay) return;
    overlay.classList.remove("hidden");
    overlay.setAttribute("aria-hidden", "false");
    document.body.classList.add("doc-modal-open");
    $("docTitle")?.focus();
  }

  function closeForm() {
    const overlay = $("docFormOverlay");
    if (!overlay) return;
    overlay.classList.add("hidden");
    overlay.setAttribute("aria-hidden", "true");
    document.body.classList.remove("doc-modal-open");
  }

  async function resolveDocumentUrl(doc) {
    const raw = String(doc.url || "");
    if (!raw.startsWith("storage://")) return raw;
    const path = raw.slice("storage://".length);
    const { data, error } = await getSupabase().storage.from(bucketName).createSignedUrl(path, 300);
    if (error) throw error;
    return data.signedUrl;
  }

  async function render() {
    const target = $("docList");
    if (!target) return;
    objectUrls.forEach(url => URL.revokeObjectURL(url));
    objectUrls = [];
    const docs = getDocuments();
    if (!docs.length) {
      target.innerHTML = '<p class="muted">Noch keine Dokumente oder Links vorhanden. Über „Eintrag erstellen“ kannst du den ersten Eintrag hinzufügen.</p>';
      return;
    }
    const rows = await Promise.all(docs.map(async doc => {
      let link = "";
      try {
        const url = await resolveDocumentUrl(doc);
        if (url) link = '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' +
          (String(doc.url || "").startsWith("storage://") ? "Datei öffnen ↗" : "Link öffnen ↗") + '</a>';
      } catch (error) {
        link = '<small class="muted">Datei derzeit nicht verfügbar: ' + escapeHtml(error.message) + '</small>';
      }
      return '<article class="docs-entry"><div class="docs-entry-icon">▤</div><div class="grow"><strong>' +
        escapeHtml(doc.title) + '</strong>' + (doc.description ? '<p>' + escapeHtml(doc.description) + '</p>' : '') +
        '<small class="muted">Sichtbarkeit: ' + escapeHtml(({staff:"Leitung und Betreuer",members:"Mitglieder und Jugendsprecher",guardians:"Erziehungsberechtigte",all:"Alle"})[doc.audience] || "Leitung und Betreuer") +
        '</small><div class="docs-entry-link">' + link + '</div></div>' + makeRemoveButton("documents", doc.id) + '</article>';
    }));
    target.innerHTML = rows.join("");
  }

  async function uploadFile(file) {
    if (!file) return null;
    if (file.size > 20 * 1024 * 1024) throw new Error("Die Datei ist größer als 20 MB.");
    const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "datei";
    const path = Date.now() + "-" + crypto.randomUUID() + "/" + safeName;
    const { error } = await getSupabase().storage.from(bucketName).upload(path, file, {
      cacheControl: "3600", upsert: false, contentType: file.type || "application/octet-stream"
    });
    if (error) throw new Error("Datei-Upload fehlgeschlagen. Prüfe, ob der private Supabase-Storage-Bucket „" + bucketName + "“ samt Upload-/Download-Richtlinien eingerichtet ist. " + error.message);
    return "storage://" + path;
  }

  function bindForm() {
    const form = $("docForm");
    if (!form) return;
    const audience = form.elements.audience;
    const open = $("openDocForm");
    if (open) open.hidden = !canUpload();
    const allowed = getAllowedAudiences();
    if (audience) {
      [...audience.options].forEach(option => { option.hidden = !allowed.includes(option.value); });
      if (allowed.length && !allowed.includes(audience.value)) audience.value = allowed[0];
    }
    $("openDocForm")?.addEventListener("click", openForm);
    $("closeDocForm")?.addEventListener("click", closeForm);
    $("cancelDocForm")?.addEventListener("click", closeForm);
    $("docFormOverlay")?.addEventListener("click", event => { if (event.target === $("docFormOverlay")) closeForm(); });
    document.addEventListener("keydown", event => { if (event.key === "Escape") closeForm(); });
    form.onsubmit = async event => {
      event.preventDefault();
      if (!canUpload()) return;
      const button = $("saveDocButton");
      const status = $("docFormStatus");
      const data = Object.fromEntries(new FormData(form).entries());
      if (!getAllowedAudiences().includes(data.audience)) {
        if (status) status.textContent = "Für diese Sichtbarkeit fehlt die Berechtigung.";
        return;
      }
      const file = $("docFile")?.files?.[0];
      if (file && data.url?.trim()) {
        if (status) status.textContent = "Bitte entweder eine Datei oder einen externen Link angeben.";
        return;
      }
      if (!file && !data.url?.trim()) {
        if (status) status.textContent = "Bitte eine Datei auswählen oder einen Link eintragen.";
        return;
      }
      button.disabled = true;
      if (status) status.textContent = file ? "Datei wird hochgeladen …" : "Eintrag wird gespeichert …";
      try {
        let url = (data.url || "").trim();
        if (file) url = await uploadFile(file);
        else if (url && !/^https?:\/\//i.test(url)) url = "https://" + url;
        const saved = await saveRecord("documents", {
          title: data.title.trim(), url, description: data.description || null,
          audience: data.audience || "staff"
        });
        if (saved === false) throw new Error("Der Eintrag konnte nicht gespeichert werden.");
        form.reset();
        if (audience && allowed.length) audience.value = allowed[0];
        closeForm();
        await render();
      } catch (error) {
        if (status) status.textContent = error.message || String(error);
      } finally {
        button.disabled = false;
      }
    };
  }

  function init(options = {}) {
    getDocuments = options.getDocuments || getDocuments;
    getSupabase = options.getSupabase || getSupabase;
    escapeHtml = options.escapeHtml || escapeHtml;
    makeRemoveButton = options.makeRemoveButton || makeRemoveButton;
    saveRecord = options.saveRecord || saveRecord;
    canUpload = options.canUpload || canUpload;
    getAllowedAudiences = options.getAllowedAudiences || getAllowedAudiences;
    bindForm();
  }
  window.JUVIS_DOCUMENTS_UI = { init, render };
})();
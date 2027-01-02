(() => {
  const $ = id => document.getElementById(id);

  let getMembers = () => [];
  let getClothing = () => [];
  let getSupabase = () => null;
  let getUserId = () => null;
  let canManage = () => false;
  let escapeHtml = value => String(value ?? "");
  let formObject = () => ({});
  let makeRemoveButton = () => "";
  let showMessage = () => {};
  let reload = async () => {};

  const standardItems = ["JF-Helm", "JF-Handschuhe", "JF-Winterjacke", "JF-Jacke", "JF-Hose", "JF-Sicherheitsstiefel"];

  function activeMembers() {
    return getMembers().filter(member => !member.leave_date);
  }

  function missingStandardItems(member) {
    const existing = new Set(getClothing()
      .filter(item => String(item.member_id || "") === String(member.id))
      .map(item => String(item.item || "").trim().toLowerCase()));
    return standardItems.filter(item => !existing.has(item.toLowerCase()));
  }

  function updateStandardClothingControls() {
    const button = $("createStandardClothingButton");
    const target = $("standardClothingRequests");
    const incomplete = activeMembers()
      .map(member => ({ member, missing: missingStandardItems(member) }))
      .filter(entry => entry.missing.length);
    if (button) {
      button.disabled = !canManage() || incomplete.length === 0;
      button.textContent = incomplete.length
        ? "Standardbekleidung für alle aktiven Mitglieder anlegen (" + incomplete.length + " offen)"
        : "Standardbekleidung vollständig angelegt";
      button.title = incomplete.length
        ? "Fehlende Standardbekleidung für alle aktiven Mitglieder ergänzen"
        : "Alle aktiven Mitglieder besitzen bereits die sechs Standard-Kleidungsstücke.";
    }
    if (target) {
      target.innerHTML = incomplete.map(({ member, missing }) => {
        const name = [member.first_name, member.last_name].filter(Boolean).join(" ");
        return '<div class="standard-clothing-request"><div><strong>' + escapeHtml(name) +
          '</strong><small>' + missing.length + ' Standardartikel fehlen</small></div>' +
          '<button type="button" class="secondary" data-create-standard-for="' + escapeHtml(member.id) + '"' +
          (canManage() ? "" : " disabled") + '>Standardbekleidung für ' + escapeHtml(name) + ' anlegen</button></div>';
      }).join("") || '<p class="muted">Alle aktiven Mitglieder sind vollständig mit Standardbekleidung erfasst.</p>';
      target.querySelectorAll("[data-create-standard-for]").forEach(requestButton => {
        requestButton.onclick = () => createStandardClothingForMember(requestButton.dataset.createStandardFor, requestButton);
      });
    }
  }

  function updateMemberSelect() {
    const select = $("clothingMember");
    if (!select) return;
    const selected = select.value;
    select.innerHTML =
      '<option value="">Mitglied auswählen …</option>' +
      getMembers().map(member => `
        <option value="${escapeHtml(member.id)}">
          ${escapeHtml(member.first_name)} ${escapeHtml(member.last_name)}
        </option>
      `).join("");
    select.value = selected;
    updateStandardClothingControls();
  }

  function bindMemberLockerAutofill() {
    const select = $("clothingMember");
    if (!select) return;
    select.onchange = () => {
      const locker = $("clothingForm")?.elements.locker_number;
      if (locker) locker.value = "";
    };
  }

  let lastRenderSnapshot = null;

  function renderList() {
    const source = getClothing();
    const target = $("clothingList");
    lastRenderSnapshot = {
      at: new Date().toISOString(),
      clothingIsArray: Array.isArray(source),
      clothingCount: Array.isArray(source) ? source.length : null,
      memberCount: Array.isArray(getMembers()) ? getMembers().length : null,
      targetExists: Boolean(target)
    };
    if (!target) return;
    target.innerHTML = source.map(item => {
      const member = getMembers().find(
        entry => entry.id === item.member_id
      );
      const barcode = item.qr_code
        ? `<div class="barcode-wrap">
             <strong>JUVIS – KLEIDUNG</strong>
             <svg class="clothing-barcode" data-code="${escapeHtml(item.qr_code)}"
               role="img" aria-label="Barcode für ${escapeHtml(item.item)}"></svg>
             <small>${escapeHtml(item.qr_code)}</small>
             ${item.legacy_qr_code ? `<small>Altkennung: ${escapeHtml(item.legacy_qr_code)}</small>` : ""}
           </div>`
        : "";
      return `
        <div class="entry" id="clothing-${escapeHtml(item.id)}">
          <div class="icon">♧</div>
          <div class="grow">
            <b>${escapeHtml(item.item)}</b>
            <small>
              ${member ? escapeHtml(member.first_name + " " + member.last_name) : "Nicht zugeordnet"}
              · Größe ${escapeHtml(item.size || "–")}
              · Spind ${escapeHtml(item.locker_number || "–")}
              · Status ${escapeHtml(item.status === "disposed" ? "Ausgemustert" : item.status === "available" ? "Im Bestand" : "Ausgegeben")}
              · Code ${escapeHtml(item.qr_code || "–")}
            </small>
            ${barcode}
          </div>
          <div class="clothing-actions">
            <button type="button" class="secondary" data-edit-clothing="${escapeHtml(item.id)}">Bearbeiten</button>
          </div>
        </div>
      `;
    }).join("") || '<p class="muted">Keine Bekleidung vorhanden.</p>';
    if (window.JsBarcode) {
      target.querySelectorAll("svg.clothing-barcode").forEach(svg => {
        window.JsBarcode(svg, svg.dataset.code, {
          format: "CODE128",
          displayValue: false,
          height: 42,
          margin: 2,
          width: 1.5
        });
      });
    }
    bindEditButtons();
    updateStandardClothingControls();
  }

  function bindEditButtons() {
    document.querySelectorAll("[data-edit-clothing]").forEach(button => {
      button.onclick = () => {
        const item = getClothing().find(
          entry => String(entry.id) === button.dataset.editClothing
        );
        if (!item) {
          showMessage("Bekleidungseintrag konnte nicht gefunden werden.");
          return;
        }
        window.editingClothingId = item.id;
        $("cancelClothingEdit").hidden = false;
        const form = $("clothingForm");
        form.elements.member_id.value = item.member_id || "";
        form.querySelector('[name="item"]').value = item.item || "";
        if (window.updateClothingSizes) window.updateClothingSizes(item.size || "");
        form.elements.locker_number.value = item.locker_number || "";
        form.scrollIntoView({ behavior: "smooth", block: "start" });
        showMessage("Bekleidung geladen. Änderungen sind noch nicht gespeichert.");
      };
    });
  }

  function bindForm() {
    const cancel = $("cancelClothingEdit");
    const form = $("clothingForm");
    if (cancel) cancel.onclick = () => {
      window.editingClothingId = null;
      form.reset();
      cancel.hidden = true;
      showMessage("Bearbeitung abgebrochen. Du kannst einen neuen Eintrag erstellen.");
    };

    if (form) form.onsubmit = async event => {
      event.preventDefault();
      const data = formObject(form);
      const editingId = window.editingClothingId;
      const clothingData = {
        member_id: data.member_id || null,
        item: form.elements.namedItem("item").value.trim(),
        size: data.size || null,
        locker_number: editingId ? (data.locker_number || null) : null
      };
      try {
        if (!canManage()) {
          showMessage("Du hast keine Berechtigung, Bekleidung zu speichern.");
          return;
        }
        const supabase = getSupabase();
        if (editingId) {
          const existingItem = getClothing().find(item => String(item.id) === String(editingId));
          if (existingItem && (
            String(existingItem.member_id || "") !== String(clothingData.member_id || "") ||
            String(existingItem.locker_number || "") !== String(clothingData.locker_number || "")
          )) {
            showMessage("Mitglieds- und Spindzuordnungen werden über den QR-Scanner geändert, damit der Verlauf vollständig bleibt.");
            return;
          }
          const { error } = await supabase.from("clothing")
            .update(clothingData).eq("id", editingId);
          if (error) throw error;
          window.editingClothingId = null;
          showMessage("Bekleidungseintrag erfolgreich aktualisiert.");
        } else {
          const { error } = await supabase.from("clothing").insert({
            ...clothingData,
            created_by: getUserId()
          });
          if (error) throw error;
          showMessage("Bekleidungseintrag erfolgreich angelegt.");
        }
        form.reset();
        cancel.hidden = true;
        await reload();
      } catch (error) {
        showMessage("Speichern fehlgeschlagen: " + error.message);
      }
    };
  }

  async function insertMissingStandardClothing(members, button) {
    const rows = [];
    members.forEach(member => missingStandardItems(member).forEach(item => rows.push({
      member_id: member.id, item, size: null, locker_number: null, created_by: getUserId()
    })));
    if (!rows.length) {
      showMessage("Die Standardbekleidung ist bereits vollständig angelegt.");
      updateStandardClothingControls();
      return;
    }
    if (button) button.disabled = true;
    try {
      const { error } = await getSupabase().from("clothing").insert(rows);
      if (error) throw error;
      showMessage(rows.length + " fehlende Standard-Bekleidungseinträge wurden angelegt. Vorhandene Einträge blieben unverändert.");
      await reload();
    } catch (error) {
      showMessage("Standardbekleidung konnte nicht angelegt werden: " + error.message);
    } finally {
      updateStandardClothingControls();
    }
  }

  async function createStandardClothingForAllMembers() {
    if (!canManage()) {
      showMessage("Du hast keine Berechtigung, Standardbekleidung anzulegen.");
      return;
    }
    const members = activeMembers();
    if (!members.length) {
      showMessage("Es sind keine aktiven Mitglieder vorhanden.");
      return;
    }
    await insertMissingStandardClothing(members, $("createStandardClothingButton"));
  }

  async function createStandardClothingForMember(memberId, button) {
    if (!canManage()) {
      showMessage("Du hast keine Berechtigung, Standardbekleidung anzulegen.");
      return;
    }
    const member = activeMembers().find(entry => String(entry.id) === String(memberId));
    if (!member) {
      showMessage("Das aktive Mitglied konnte nicht gefunden werden.");
      return;
    }
    await insertMissingStandardClothing([member], button);
  }

  function printOverview() {
    const allItems = getClothing();
    if (!allItems.length) {
      window.JF_DIALOG.alert("Es sind noch keine Kleidungsstücke zum Drucken vorhanden.");
      return;
    }

    // Create barcode SVGs in the app page, where JsBarcode is already loaded.
    const makeBarcode = code => {
      if (!code || typeof JsBarcode !== "function") return '<div class="no-code">Kein Barcode verfügbar</div>';
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      JsBarcode(svg, String(code), {
        format: "CODE128",
        displayValue: false,
        height: 34,
        margin: 0,
        width: 1
      });
      svg.setAttribute("class", "print-barcode");
      return svg.outerHTML;
    };

    // Eight compact clothing labels per A4 page: two columns, four rows.
    const pageSize = 8;
    const pages = [];
    for (let i = 0; i < allItems.length; i += pageSize) {
      pages.push(allItems.slice(i, i + pageSize));
    }

    const pageMarkup = pages.map((pageItems, pageIndex) => {
      const cards = pageItems.map(item => {
        const member = getMembers().find(entry => String(entry.id) === String(item.member_id));
        return '<article class="print-strip">' +
          '<div class="strip-details"><p class="strip-brand">JUVIS – KLEIDUNG</p>' +
          '<h2>' + escapeHtml(item.item || "Bekleidungsstück") + '</h2>' +
          '<p><b>Mitglied:</b> ' + (member ? escapeHtml(member.first_name + " " + member.last_name) : "Nicht zugeordnet") + '</p>' +
          '<p><b>Größe:</b> ' + escapeHtml(item.size || "–") + '</p>' +
          '<p><b>Spind:</b> ' + escapeHtml(item.locker_number || "–") + '</p>' +
          '<p class="code-text"><b>Code:</b> ' + escapeHtml(item.qr_code || "–") + '</p></div>' +
          '<div class="strip-code">' + makeBarcode(item.qr_code) + '</div></article>';
      }).join("");
      return '<section class="pdf-page"><div class="page-heading">JUVIS – BEKLEIDUNG <span>Seite ' +
        (pageIndex + 1) + ' von ' + pages.length + '</span></div><div class="label-grid">' + cards + '</div></section>';
    }).join("");

    // Build script closing tags dynamically so the browser cannot terminate
    // this generated document's inline script prematurely.
    const closeScript = "</scr" + "ipt>";
    const html = '<!doctype html><html lang="de"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>JUVIS – Bekleidungskennzeichnung</title>' +
      '<script src="https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js">' + closeScript +
      '<script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js">' + closeScript +
      '<style>*{box-sizing:border-box}html,body{margin:0;padding:0;background:#e9e9e9;color:#111;font-family:Arial,sans-serif}.toolbar{position:sticky;top:0;z-index:5;padding:12px;background:#222;color:#fff;text-align:center}.toolbar button{padding:12px 18px;margin:3px;font-size:15px;font-weight:bold;border:0;border-radius:8px}.pdf-page{width:190mm;height:277mm;padding:4mm;background:#fff;margin:12px auto;overflow:hidden}.page-heading{height:8mm;display:flex;justify-content:space-between;align-items:flex-start;font-size:10pt;font-weight:bold}.page-heading span{font-size:8pt;font-weight:normal}.label-grid{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:repeat(4,62mm);gap:3mm 4mm;align-content:start}.print-strip{height:62mm;min-width:0;padding:3mm;border:1px solid #777;border-radius:2mm;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden}.strip-brand{font-size:8pt;font-weight:bold;margin:0 0 1.5mm}.strip-details{min-width:0}.strip-details h2{font-size:10pt;line-height:1.15;margin:0 0 1.5mm;overflow-wrap:anywhere}.strip-details p{font-size:7.5pt;line-height:1.2;margin:0.8mm 0;overflow-wrap:anywhere}.code-text{font-size:6.5pt!important}.strip-code{height:14mm;min-height:14mm;display:flex;align-items:center;justify-content:center;overflow:hidden}.print-barcode{display:block;width:100%;max-width:100%;height:13mm}.no-code{font-size:8pt}.toolbar button:disabled{opacity:.6}@media print{html,body{background:#fff}.toolbar{display:none}.pdf-page{margin:0;break-after:page;page-break-after:always}}</style>' +
      '</head><body><div class="toolbar"><button id="savePdfButton" type="button">Als PDF speichern</button><button id="printButton" type="button">Drucken</button><span id="pdfStatus"></span></div>' +
      pageMarkup +
      '<script>(function(){const save=document.getElementById("savePdfButton");const status=document.getElementById("pdfStatus");save.addEventListener("click",async function(){save.disabled=true;try{if(!window.html2canvas||!window.jspdf)throw new Error("PDF-Bibliotheken konnten nicht geladen werden");const pdf=new window.jspdf.jsPDF({orientation:"portrait",unit:"mm",format:"a4",compress:true});const pages=Array.from(document.querySelectorAll(".pdf-page"));for(let i=0;i<pages.length;i++){status.textContent=" Seite "+(i+1)+" von "+pages.length+" wird erstellt …";const canvas=await window.html2canvas(pages[i],{scale:2,backgroundColor:"#ffffff",useCORS:true,logging:false});const image=canvas.toDataURL("image/jpeg",0.96);if(i>0)pdf.addPage();pdf.addImage(image,"JPEG",10,10,190,277,undefined,"FAST");}pdf.save("JUVIS-Bekleidungskennzeichnung.pdf");status.textContent=" PDF erstellt.";}catch(error){console.error(error);status.textContent=" PDF-Export nicht möglich: "+error.message;window.JF_DIALOG.alert("PDF konnte nicht erstellt werden. Bitte Internetverbindung prüfen oder Drucken verwenden.");}finally{save.disabled=false;}});document.getElementById("printButton").addEventListener("click",function(){window.print();});})();' + closeScript +
      '</body></html>';

    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Keep the preview URL alive long enough for iOS Safari to finish opening it.
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
  }

  function init(options = {}) {
    getMembers = options.getMembers || getMembers;
    getClothing = options.getClothing || getClothing;
    getSupabase = options.getSupabase || getSupabase;
    getUserId = options.getUserId || getUserId;
    canManage = options.canManage || canManage;
    escapeHtml = options.escapeHtml || escapeHtml;
    formObject = options.formObject || formObject;
    makeRemoveButton = options.makeRemoveButton || makeRemoveButton;
    showMessage = options.showMessage || showMessage;
    reload = options.reload || reload;
    bindMemberLockerAutofill();
    bindForm();
    const standardButton = $("createStandardClothingButton");
    if (standardButton) standardButton.onclick = createStandardClothingForAllMembers;
    updateStandardClothingControls();
    const printButton = $("printClothing");
    if (printButton) printButton.onclick = printOverview;
  }

  window.JUVIS_CLOTHING_UI = {
    init, updateMemberSelect, renderList,
    getDiagnosticSnapshot: () => ({ ...lastRenderSnapshot })
  };
})();
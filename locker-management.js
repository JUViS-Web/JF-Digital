(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  let getSupabase = () => null;
  let getUserId = () => null;
  let getMembers = () => [];
  let canManage = () => false;
  let escapeHtml = value => String(value ?? "");
  let showMessage = () => {};
  let lockers = [];
  let clothing = [];
  let movements = [];
  const diagnostic = { checkedAt: null, stages: {}, errors: [] };

  const actionLabels = {
    assign: "Ausgabe / Spindzuordnung",
    move: "Spindwechsel",
    return: "Rücknahme",
    dispose: "Ausmusterung"
  };

  function formatDate(value) {
    if (!value) return "–";
    return new Date(value).toLocaleString("de-DE", {
      dateStyle: "short",
      timeStyle: "short"
    });
  }

  async function load() {
    const status = $("lockerManagementStatus");
    diagnostic.checkedAt = new Date().toISOString();
    diagnostic.stages = {
      canManage: Boolean(canManage()),
      supabaseAvailable: Boolean(getSupabase()),
      memberCount: Array.isArray(getMembers()) ? getMembers().length : null
    };
    if (!canManage()) {
      diagnostic.errors = ["Keine Berechtigung: lockers.create oder lockers.update fehlt."];
      if (status) status.textContent = "Keine Berechtigung zur Spindverwaltung. Bitte Administration/Berechtigungen prüfen.";
      window.JUVIS_LOCKER_DIAGNOSTICS = { ...diagnostic };
      return;
    }
    if (status) status.textContent = "Spinde und Zuordnungen werden geladen …";
    const supabase = getSupabase();
    if (!supabase || typeof supabase.from !== "function") {
      if (status) status.textContent = "Datenbankverbindung ist noch nicht verfügbar. Bitte erneut anmelden.";
      return;
    }

    // Jede Quelle wird separat abgefangen. Ein temporärer Netzwerkfehler oder
    // fehlende Leserechte auf den Verlauf dürfen die Spindliste nicht blockieren.
    diagnostic.checkedAt = new Date().toISOString();
    diagnostic.errors = [];
    const safeQuery = async (label, build) => {
      try {
        const result = await build();
        if (result.error) return { data: [], error: label + ": " + result.error.message };
        return { data: result.data || [], error: null };
      } catch (error) {
        return { data: [], error: label + ": " + (error?.message || String(error)) };
      }
    };
    const [lockerResult, clothingResult, movementResult] = await Promise.all([
      safeQuery("Spinde", () => supabase.from("lockers").select("*").order("locker_number", { ascending: true })),
      safeQuery("Kleidungszuordnungen", () => supabase.from("clothing").select("id,item,size,member_id,locker_number,qr_code,status")),
      safeQuery("Bewegungsverlauf", () => supabase.from("clothing_movements")
        .select("id,clothing_id,clothing_item,action,previous_member_id,new_member_id,previous_locker_number,new_locker_number,performed_by,performed_by_label,notes,created_at")
        .order("created_at", { ascending: false }).limit(80))
    ]);

    const errors = [lockerResult.error, clothingResult.error, movementResult.error].filter(Boolean);
    diagnostic.stages = {
      supabaseAvailable: true,
      lockers: lockerResult.error ? "error" : "ok",
      clothing: clothingResult.error ? "error" : "ok",
      movements: movementResult.error ? "error" : "ok"
    };
    diagnostic.errors = errors;
    lockers = lockerResult.data;
    lockers.sort((a, b) => String(a.locker_number).localeCompare(String(b.locker_number), "de", { numeric: true }));
    clothing = clothingResult.data;
    movements = movementResult.data;

    try {
      render();
    } catch (error) {
      errors.push("Darstellung: " + (error?.message || String(error)));
      console.error("JF DIGITAL – Spindverwaltung Darstellung:", error);
    }

    if (status) {
      status.textContent = lockers.length + " Spinde · " + clothing.length +
        " Kleidungsstücke · " + movements.length + " Bewegungen" +
        (errors.length ? " · Teilansicht: " + errors.join(" | ") : "");
    }
    diagnostic.counts = { lockers: lockers.length, clothing: clothing.length, movements: movements.length };
    window.JUVIS_LOCKER_DIAGNOSTICS = { ...diagnostic };
  }

  function render() {
    const list = $("lockerList");
    if (!list) return;

    list.innerHTML = lockers.map(locker => {
      const assigned = clothing.filter(item =>
        item.status !== "disposed" &&
        String(item.locker_number || "") === String(locker.locker_number)
      );
      const barcode = locker.qr_code
        ? '<div class="locker-code-wrap"><svg class="locker-code-svg" data-code="' + escapeHtml(locker.qr_code) + '" role="img" aria-label="Barcode für Spind ' + escapeHtml(locker.locker_number) + '"></svg><strong>JUVIS – SPIND</strong><small>' + escapeHtml(locker.qr_code) + '</small></div>'
        : "";
      return '<article class="locker-card ' + (locker.is_active ? "" : "is-inactive") + '">' +
        '<div class="locker-card-main"><div><h3>Spind ' + escapeHtml(locker.locker_number) + '</h3>' +
        '<p class="muted">' + (locker.is_active ? "Aktiv" : "Deaktiviert") + ' · ' + assigned.length + ' Kleidungsstücke zugeordnet</p>' +
        (locker.notes ? '<p>' + escapeHtml(locker.notes) + '</p>' : "") +
        barcode + '</div><div class="locker-card-actions">' +
        '<button type="button" class="secondary" data-print-locker="' + escapeHtml(locker.id) + '">Etikett drucken</button>' +
        '<button type="button" class="secondary" data-toggle-locker="' + escapeHtml(locker.id) + '" data-active="' + String(locker.is_active) + '">' +
        (locker.is_active ? "Deaktivieren" : "Aktivieren") + '</button></div></div></article>';
    }).join("") || '<p class="muted">Noch keine Spinde angelegt. Lege den ersten Spind über das Formular an.</p>';

    if (window.JsBarcode) {
      list.querySelectorAll("svg.locker-code-svg").forEach(svg => {
        window.JsBarcode(svg, svg.dataset.code, {
          format: "CODE128",
          displayValue: false,
          height: 48,
          margin: 3,
          width: 1.5
        });
      });
    }

    list.querySelectorAll("[data-toggle-locker]").forEach(button => {
      button.onclick = () => toggleLocker(button.dataset.toggleLocker, button.dataset.active !== "true");
    });
    list.querySelectorAll("[data-print-locker]").forEach(button => {
      button.onclick = () => printLabels(lockers.filter(item => item.id === button.dataset.printLocker));
    });

    renderHistory();
  }

  function renderHistory() {
    const target = $("clothingMovementList");
    if (!target) return;
    target.innerHTML = movements.map(move => {
      const from = move.previous_locker_number ? "Spind " + escapeHtml(move.previous_locker_number) : "ohne Spind";
      const to = move.new_locker_number ? "Spind " + escapeHtml(move.new_locker_number) : "ohne Spind";
      const actor = move.performed_by_label || move.performed_by || "Unbekannt";
      return '<article class="movement-row"><div><strong>' + escapeHtml(actionLabels[move.action] || move.action) +
        ' · ' + escapeHtml(move.clothing_item) + '</strong><p class="muted">' + from + ' → ' + to +
        ' · ' + escapeHtml(actor) + '</p>' +
        (move.notes ? '<p>' + escapeHtml(move.notes) + '</p>' : '') +
        '</div><time>' + escapeHtml(formatDate(move.created_at)) + '</time></article>';
    }).join("") || '<p class="muted">Noch keine Bekleidungsbewegungen dokumentiert.</p>';
  }

  async function toggleLocker(id, nextActive) {
    if (!canManage()) return;
    const supabase = getSupabase();
    if (!supabase) return;
    const { error } = await supabase.from("lockers")
      .update({ is_active: nextActive, updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) {
      showMessage("Spindstatus konnte nicht geändert werden: " + error.message);
      return;
    }
    await load();
  }

  function bindForm() {
    const form = $("lockerForm");
    if (!form) return;
    form.onsubmit = async event => {
      event.preventDefault();
      if (!canManage()) {
        showMessage("Keine Berechtigung zur Spindverwaltung.");
        return;
      }
      const supabase = getSupabase();
      if (!supabase) {
        showMessage("Datenbankverbindung ist noch nicht verfügbar.");
        return;
      }

      const lockerNumber = form.elements.locker_number.value.trim();
      const notes = form.elements.notes.value.trim();
      if (!lockerNumber) return;

      const button = $("saveLockerButton");
      if (button) button.disabled = true;
      try {
        const { error } = await supabase.from("lockers").insert({
          locker_number: lockerNumber,
          notes: notes || null,
          created_by: getUserId()
        });
        if (error) throw error;
        form.reset();
        showMessage("Spind " + lockerNumber + " wurde angelegt. Der Spind-Code wurde automatisch erzeugt.");
        await load();
      } catch (error) {
        showMessage("Spind konnte nicht angelegt werden: " + error.message);
      } finally {
        if (button) button.disabled = false;
      }
    };
  }

  function printLabels(items) {
    if (!items.length) return;
    const pages = [];
    for (let i = 0; i < items.length; i += 6) pages.push(items.slice(i, i + 6));
    const pageMarkup = pages.map((group, pageIndex) => {
      const cards = group.map(locker =>
        '<article class="label"><strong>JUVIS – SPIND</strong><h2>Spind ' + escapeHtml(locker.locker_number) +
        '</h2><svg class="print-code" data-code="' + escapeHtml(locker.qr_code) + '"></svg><p>' +
        escapeHtml(locker.qr_code) + '</p></article>'
      ).join("");
      return '<section class="pdf-page"><div class="page-heading">JUVIS – SPIND <span>Seite ' +
        (pageIndex + 1) + ' von ' + pages.length + '</span></div><div class="label-grid">' + cards + '</div></section>';
    }).join("");

    const html = '<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>JUVIS – Spindetiketten</title>' +
      '<script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"><\/script>' +
      '<script src="https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js"><\/script>' +
      '<script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"><\/script>' +
      '<style>*{box-sizing:border-box}html,body{margin:0;padding:0;background:#eee;color:#111;font-family:Arial,sans-serif}.toolbar{position:sticky;top:0;z-index:5;padding:12px;background:#222;color:#fff;text-align:center}.toolbar button{padding:12px 20px;font-size:16px;font-weight:bold;border:0;border-radius:8px}.pdf-page{width:190mm;height:277mm;padding:5mm;background:#fff;margin:12px auto;overflow:hidden}.page-heading{height:10mm;display:flex;justify-content:space-between;align-items:flex-start;font-size:11pt;font-weight:bold}.page-heading span{font-size:8pt;font-weight:normal}.label-grid{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:repeat(3,65mm);gap:8mm;align-content:start}.label{height:65mm;border:2px solid #222;border-radius:4mm;padding:7mm;text-align:center;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden}.label strong{display:block;font-size:15pt;letter-spacing:.04em}.label h2{font-size:20pt;margin:5mm 0}.print-code{display:block;width:100%;height:22mm}.label p{font-size:12pt;font-weight:bold;margin:2mm 0}.toolbar button:disabled{opacity:.6}@media print{html,body{background:#fff}.toolbar{display:none}.pdf-page{margin:0;break-after:page;page-break-after:always}}</style>' +
      '</head><body><div class="toolbar"><button id="saveLockerPdf" type="button">Als PDF speichern</button><span id="pdfStatus"></span></div>' +
      pageMarkup +
      '<script>document.querySelectorAll("svg.print-code").forEach(svg=>JsBarcode(svg,svg.dataset.code,{format:"CODE128",displayValue:false,height:55,margin:2,width:1.6}));document.getElementById("saveLockerPdf").addEventListener("click",async()=>{const button=document.getElementById("saveLockerPdf");const status=document.getElementById("pdfStatus");button.disabled=true;try{const {jsPDF}=window.jspdf;const pdf=new jsPDF({orientation:"portrait",unit:"mm",format:"a4",compress:true});const pages=[...document.querySelectorAll(".pdf-page")];for(let i=0;i<pages.length;i++){status.textContent=" Seite "+(i+1)+" von "+pages.length+" wird erstellt …";const canvas=await html2canvas(pages[i],{scale:2,backgroundColor:"#ffffff",useCORS:true,logging:false});const image=canvas.toDataURL("image/jpeg",0.96);if(i>0)pdf.addPage();pdf.addImage(image,"JPEG",10,10,190,277,undefined,"FAST");}pdf.save("JUVIS-Spindetiketten.pdf");status.textContent=" PDF gespeichert.";}catch(error){console.error(error);if(window.opener&&window.opener.JF_DIALOG){window.opener.JF_DIALOG.alert("PDF konnte nicht erstellt werden. Bitte Internetverbindung prüfen und erneut versuchen.");}else{alert("PDF konnte nicht erstellt werden. Bitte Internetverbindung prüfen und erneut versuchen.");}}finally{button.disabled=false;}});<\/script></body></html>';

    const blob = new Blob([html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function init(options = {}) {
    getSupabase = options.getSupabase || (() => options.supabase || null);
    getUserId = options.getUserId || getUserId;
    getMembers = options.getMembers || getMembers;
    canManage = options.canManage || canManage;
    escapeHtml = options.escapeHtml || escapeHtml;
    showMessage = options.showMessage || showMessage;
    bindForm();
    const printAllButton = $("printAllLockersButton");
    if (printAllButton) printAllButton.onclick = () => printLabels(lockers.filter(locker => locker.is_active));
  }

  window.JUVIS_LOCKER_MANAGEMENT_UI = {
    init, load, render,
    getDiagnosticSnapshot: () => ({ ...diagnostic, canManage: Boolean(canManage()), counts: {
      lockers: lockers.length, clothing: clothing.length, movements: movements.length
    } })
  };
})();
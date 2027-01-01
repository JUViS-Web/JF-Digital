(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  let getClothing = () => [];
  let getMembers = () => [];
  let getSupabase = () => null;
  let canScan = () => false;
  let reload = async () => {};
  let reader = null;
  let cameraControls = null;
  let action = "lookup";
  let selectedLockerCode = null;
  let pendingClothingCode = null;
  let pendingOperation = null;
  let processing = false;
  let lastCode = "";
  let lastCodeAt = 0;
  let active = false;

  const actionText = {
    lookup: "Code prüfen",
    assign: "Kleidung zuordnen",
    move: "Spind wechseln",
    return: "Rücknahme",
    dispose: "Ausmustern"
  };

  function setStatus(message, error = false) {
    const target = $("scanResult");
    if (!target) return;
    target.classList.remove("hidden");
    target.dataset.error = String(error);
    target.innerHTML = "";
    const text = document.createElement("div");
    text.className = "scanner-result-text";
    text.textContent = message;
    target.append(text);
    const confirm = $("scannerConfirm");
    if (confirm) confirm.hidden = !pendingOperation;
  }

  function updateActionUI() {
    document.querySelectorAll("[data-scan-action]").forEach(button => {
      const selected = button.dataset.scanAction === action;
      button.setAttribute("aria-pressed", String(selected));
      button.classList.toggle("is-selected", selected);
    });
    const memberField = $("scanMemberField");
    if (memberField) memberField.hidden = action !== "assign";
    const hint = $("scannerActionHint");
    if (hint) {
      const hints = {
        lookup: "Nach dem Scan werden die gespeicherten Informationen zum Kleidungsstück oder Spind angezeigt.",
        assign: "Scanne das Kleidungsstück und den Ziel-Spind. Bei Bedarf kannst du oben ein Mitglied auswählen.",
        move: "Scanne das Kleidungsstück und anschließend den neuen Ziel-Spind. Die Reihenfolge ist flexibel.",
        return: "Scanne das Kleidungsstück. Die Rücknahme wird vor dem Speichern noch einmal angezeigt.",
        dispose: "Scanne das Kleidungsstück. Das Ausmustern muss anschließend bestätigt werden."
      };
      hint.textContent = hints[action];
    }
  }

  function resetWorkflow() {
    selectedLockerCode = null;
    pendingClothingCode = null;
    pendingOperation = null;
    lastCode = "";
    lastCodeAt = 0;
    const member = $("scanMember");
    if (member) member.value = "";
    updateActionUI();
    setStatus(action === "lookup"
      ? "Bereit. Starte die Kamera oder gib einen Code manuell ein."
      : "Aktion „" + actionText[action] + "“ ausgewählt. Bitte die erforderlichen Codes scannen.");
  }

  function setAction(nextAction) {
    if (!canScan()) {
      setStatus("Für Scan-Aktionen fehlt die Berechtigung.", true);
      return;
    }
    if (!Object.prototype.hasOwnProperty.call(actionText, nextAction)) return;
    action = nextAction;
    resetWorkflow();
  }

  function populateMembers() {
    const select = $("scanMember");
    if (!select) return;
    const selected = select.value;
    select.replaceChildren(new Option("Mitglied aus Kleidungseintrag übernehmen", ""));
    getMembers().filter(member => !member.leave_date).forEach(member => {
      const option = document.createElement("option");
      option.value = String(member.id);
      option.textContent = [member.first_name, member.last_name].filter(Boolean).join(" ");
      select.append(option);
    });
    select.value = selected;
  }

  function isLockerCode(code) { return /^JUV-S-[0-9]{6}$/i.test(code); }
  function isClothingCode(code) {
    return /^JUV-K-[0-9]{6}$/i.test(code) || /^JUV-[A-F0-9]{8}$/i.test(code);
  }

  async function findLocker(code) {
    const { data, error } = await getSupabase().from("lockers")
      .select("id,locker_number,qr_code,is_active").eq("qr_code", code).maybeSingle();
    if (error) throw error;
    return data;
  }

  function findClothing(code) {
    return getClothing().find(item =>
      String(item.qr_code || "").toUpperCase() === code ||
      String(item.legacy_qr_code || "").toUpperCase() === code
    );
  }

  function clothingSummary(item, code) {
    const member = getMembers().find(entry => String(entry.id) === String(item.member_id));
    return [
      "Kleidungsstück: " + (item.item || "–"),
      "Mitglied: " + (member ? [member.first_name, member.last_name].filter(Boolean).join(" ") : "Nicht zugeordnet"),
      "Größe: " + (item.size || "–"),
      "Spind: " + (item.locker_number || "–"),
      "Status: " + (item.status === "disposed" ? "Ausgemustert" : item.status === "available" ? "Im Bestand" : item.status === "issued" ? "Ausgegeben" : item.status || "Unbekannt"),
      "Barcode: " + (item.qr_code || code)
    ].join(" · ");
  }

  async function processLockerCode(code) {
    const locker = await findLocker(code);
    if (!locker) {
      setStatus("Zu diesem Code wurde kein Spind gefunden: " + code, true);
      return;
    }
    if (action === "lookup") {
      setStatus("Spind " + locker.locker_number + " · " + (locker.is_active ? "Aktiv" : "Deaktiviert") + " · " + code);
      return;
    }
    if (!["assign", "move"].includes(action)) {
      setStatus("Dieser Code gehört zu einem Spind. Für „" + actionText[action] + "“ wird ein Kleidungs-Barcode benötigt.", true);
      return;
    }
    if (!locker.is_active) {
      setStatus("Spind " + locker.locker_number + " ist deaktiviert und kann nicht als Ziel verwendet werden.", true);
      return;
    }
    selectedLockerCode = locker.qr_code;
    if (pendingClothingCode) {
      const clothingCode = pendingClothingCode;
      pendingClothingCode = null;
      await prepareClothingOperation(clothingCode);
    } else {
      setStatus("Ziel-Spind " + locker.locker_number + " ausgewählt. Jetzt den Barcode des Kleidungsstücks scannen.");
    }
  }

  async function prepareClothingOperation(code) {
    if (!isClothingCode(code)) {
      setStatus("Der Code ist kein gültiger JF-Kleidungsbarcode.", true);
      return;
    }
    const item = findClothing(code);
    if (!item) {
      setStatus("Barcode erkannt, aber kein Kleidungsstück dazu gefunden: " + code, true);
      return;
    }
    if (action === "lookup") {
      setStatus(clothingSummary(item, code));
      return;
    }
    if (action === "assign" || action === "move") {
      if (!selectedLockerCode) {
        pendingClothingCode = code;
        setStatus("Kleidungsstück erkannt: " + (item.item || "Kleidung") + ". Jetzt den Ziel-Spind scannen.");
        return;
      }
    }
    pendingOperation = { code, item };
    const locker = selectedLockerCode
      ? await findLocker(selectedLockerCode)
      : null;
    const memberId = action === "assign" ? ($("scanMember")?.value || item.member_id || null) : item.member_id;
    const member = getMembers().find(entry => String(entry.id) === String(memberId));
    const details = actionText[action] + ": " + (item.item || "Kleidungsstück") +
      (member ? " · " + [member.first_name, member.last_name].filter(Boolean).join(" ") : "") +
      (locker ? " · Ziel-Spind " + locker.locker_number : "") +
      ". Bitte Aktion bestätigen.";
    setStatus(details);
  }

  async function processCode(rawCode) {
    if (!canScan()) {
      setStatus("Du hast keine Berechtigung für den Barcode-Scanner.", true);
      return;
    }
    const code = String(rawCode || "").trim().toUpperCase().replace(/\s+/g, "");
    if (!code || processing || pendingOperation) return;
    const now = Date.now();
    if (code === lastCode && now - lastCodeAt < 2200) return;
    lastCode = code;
    lastCodeAt = now;
    processing = true;
    try {
      if (isLockerCode(code)) await processLockerCode(code);
      else if (isClothingCode(code)) await prepareClothingOperation(code);
      else setStatus("Barcode nicht erkannt. Erwartet wird ein JUV-K-…-Kleidungsbarcode oder JUV-S-…-Spindbarcode. Gelesen: " + code, true);
    } catch (error) {
      setStatus("Code konnte nicht verarbeitet werden: " + (error?.message || error), true);
    } finally {
      processing = false;
    }
  }

  async function confirmOperation() {
    if (!pendingOperation || !canScan()) return;
    const button = $("scannerConfirm");
    if (button) button.disabled = true;
    const operation = pendingOperation;
    try {
      const memberId = action === "assign" ? ($("scanMember")?.value || operation.item.member_id || null) : null;
      const lockerCode = ["assign", "move"].includes(action) ? selectedLockerCode : null;
      const { data, error } = await getSupabase().rpc("juvis_process_clothing_scan", {
        p_clothing_code: operation.code,
        p_action: action,
        p_locker_code: lockerCode,
        p_member_id: memberId,
        p_notes: null
      });
      if (error) throw error;
      const result = Array.isArray(data) ? data[0] : data;
      const member = getMembers().find(item => String(item.id) === String(result?.member_id));
      const memberText = member ? " · " + [member.first_name, member.last_name].filter(Boolean).join(" ") : "";
      const lockerText = result?.locker_number ? " · Spind " + result.locker_number : "";
      pendingOperation = null;
      if (button) button.hidden = true;
      setStatus("Erfolgreich gespeichert: " + (result?.item || operation.item.item || "Kleidungsstück") + memberText + lockerText);
      await reload();
      await window.JUVIS_LOCKER_MANAGEMENT_UI?.load?.();
      if (["assign", "move"].includes(action)) {
        selectedLockerCode = lockerCode;
        setStatus("Gespeichert: " + (result?.item || operation.item.item || "Kleidungsstück") + memberText + lockerText +
          ". Du kannst weitere Kleidungsstücke für denselben Ziel-Spind scannen.");
      }
    } catch (error) {
      pendingOperation = operation;
      setStatus("Speichern fehlgeschlagen: " + (error?.message || error), true);
    } finally {
      if (button) button.disabled = false;
    }
  }

  async function startCamera() {
    if (!canScan()) return setStatus("Du hast keine Berechtigung für den Scanner.", true);
    if (active) return;
    const startButton = $("startScan");
    const stopButton = $("stopScan");
    const host = $("qr-reader");
    if (!window.ZXingBrowser?.BrowserMultiFormatReader) {
      setStatus("Die neue Scan-Bibliothek konnte nicht geladen werden. Prüfe die Internetverbindung und lade die Seite neu.", true);
      return;
    }
    if (startButton) startButton.disabled = true;
    if (host) {
      host.replaceChildren();
      const video = document.createElement("video");
      video.id = "scannerVideo";
      video.setAttribute("playsinline", "");
      video.setAttribute("aut playsinline", "");
      video.muted = true;
      video.autoplay = true;
      host.append(video);
    }
    try {
      reader = new window.ZXingBrowser.BrowserMultiFormatReader();
      let deviceId;
      try {
        const devices = await window.ZXingBrowser.BrowserCodeReader.listVideoInputDevices();
        const rear = devices.find(device => /back|rear|environment|rück/i.test(device.label || ""));
        deviceId = rear?.deviceId || devices[devices.length - 1]?.deviceId;
      } catch (_) {}
      const video = $("scannerVideo");
      cameraControls = await reader.decodeFromVideoDevice(deviceId || undefined, video, (result, error) => {
        if (result) processCode(result.getText());
      });
      active = true;
      if (stopButton) stopButton.disabled = false;
      const cameraStatus = $("scannerCameraStatus");
      if (cameraStatus) cameraStatus.textContent = "Kamera aktiv · Barcode-Erkennung läuft";
      const ready = $("scannerReadyState");
      if (ready) ready.textContent = "Scanner aktiv";
      setStatus("Kamera aktiv. Halte den Barcode ruhig und vollständig in das Kamerabild.");
    } catch (error) {
      active = false;
      if (stopButton) stopButton.disabled = true;
      const cameraStatus = $("scannerCameraStatus");
      if (cameraStatus) cameraStatus.textContent = "Kamera nicht verfügbar";
      setStatus("Kamera konnte nicht gestartet werden: " + (error?.message || error) +
        ". Prüfe die Kamerafreigabe in den Browser-Einstellungen oder verwende die manuelle Codeeingabe.", true);
      if (host) host.innerHTML = '<div class="scanner-camera-placeholder"><span>!</span><strong>Kamera konnte nicht gestartet werden</strong><small>Bitte Kamerazugriff erlauben oder Code manuell eingeben.</small></div>';
    } finally {
      if (startButton) startButton.disabled = false;
    }
  }

  async function stopCamera() {
    try {
      cameraControls?.stop();
      cameraControls = null;
      reader = null;
      active = false;
      const host = $("qr-reader");
      if (host) host.innerHTML = '<div class="scanner-camera-placeholder"><span>▥</span><strong>Kamera ist ausgeschaltet</strong><small>Tippe auf „Kamera starten“, um einen Barcode zu erfassen.</small></div>';
      if ($("stopScan")) $("stopScan").disabled = true;
      if ($("scannerCameraStatus")) $("scannerCameraStatus").textContent = "Noch nicht gestartet";
      if ($("scannerReadyState")) $("scannerReadyState").textContent = "Bereit";
    } catch (error) {
      setStatus("Scanner konnte nicht gestoppt werden: " + (error?.message || error), true);
    }
  }

  function bind() {
    document.querySelectorAll("[data-scan-action]").forEach(button => button.addEventListener("click", () => setAction(button.dataset.scanAction)));
    $("startScan")?.addEventListener("click", startCamera);
    $("stopScan")?.addEventListener("click", stopCamera);
    $("lookupCode")?.addEventListener("click", () => processCode($("manualCode")?.value));
    $("manualCode")?.addEventListener("keydown", event => {
      if (event.key === "Enter") processCode(event.currentTarget.value);
    });
    $("scannerConfirm")?.addEventListener("click", confirmOperation);
    document.addEventListener("visibilitychange", () => { if (document.hidden && active) stopCamera(); });
  }

  function init(options = {}) {
    getClothing = options.getClothing || getClothing;
    getMembers = options.getMembers || getMembers;
    getSupabase = options.getSupabase || getSupabase;
    canScan = options.canScan || canScan;
    reload = options.reload || reload;
    populateMembers();
    bind();
    if (!canScan()) {
      ["scannerActionGrid", "scannerOptions", "qr-reader", "startScan", "stopScan", "manualCode", "lookupCode"].forEach(id => {
        const element = $(id);
        if (element) element.hidden = true;
      });
      setStatus("Der Barcode-Scanner ist für dieses Benutzerkonto nicht freigegeben.", true);
    } else {
      resetWorkflow();
    }
  }

  window.JUVIS_SCANNER_UI = { init, processCode, setAction, updateMembers: populateMembers, startCamera, stopCamera };
})();
(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  let getClothing = () => [];
  let getMembers = () => [];
  let getSupabase = () => null;
  let canScan = () => false;
  let showMessage = () => {};
  let reload = async () => {};
  let scanner = null;
  let action = "lookup";
  let selectedLockerCode = null;
  let pendingClothingCode = null;
  let processing = false;
  let lastCode = "";
  let lastCodeAt = 0;

  const actionText = {
    lookup: "Nur ansehen",
    assign: "Kleidung zuordnen",
    move: "Spindwechsel",
    return: "Kleidung zurücknehmen",
    dispose: "Kleidung ausmustern"
  };

  function setStatus(text, error = false) {
    const target = $("scanResult");
    if (!target) return;
    target.classList.remove("hidden");
    target.textContent = text;
    target.dataset.error = error ? "true" : "false";
  }

  function resetWorkflow() {
    selectedLockerCode = null;
    pendingClothingCode = null;
    const member = $("scanMember");
    if (member) member.value = "";
    setStatus(action === "lookup"
      ? "Bereit. Tippe auf „Scannen“ und halte den Code vor die Kamera."
      : "Aktion: " + actionText[action] + ". Bitte den passenden Code scannen.");
  }

  function setAction(nextAction) {
    if (!canScan()) {
      setStatus("Für Scan-Aktionen fehlt die Berechtigung.", true);
      return;
    }
    action = nextAction;
    lastCode = "";
    lastCodeAt = 0;
    document.querySelectorAll("[data-scan-action]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.scanAction === action));
    });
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
      option.textContent = String(member.first_name || "") + " " + String(member.last_name || "");
      select.append(option);
    });
    select.value = selected;
  }

  function isLockerCode(code) {
    return /^JUV-S-[0-9]{6}$/i.test(code);
  }

  function isClothingCode(code) {
    return /^JUV-K-[0-9]{6}$/i.test(code) || /^JUV-[A-F0-9]{8}$/i.test(code);
  }

  function showClothingDetails(code) {
    const item = getClothing().find(entry =>
      String(entry.qr_code || "").toUpperCase() === code ||
      String(entry.legacy_qr_code || "").toUpperCase() === code
    );
    if (!item) {
      setStatus("Der Code wurde erkannt, aber es gibt keinen passenden Bekleidungseintrag. Code: " + code, true);
      return;
    }
    const member = getMembers().find(entry => String(entry.id) === String(item.member_id));
    const status = item.status === "disposed" ? "Ausgemustert"
      : item.status === "available" ? "Im Bestand"
      : item.status === "issued" ? "Ausgegeben"
      : String(item.status || "Unbekannt");
    const details = [
      "Kleidungsstück: " + (item.item || "–"),
      "Mitglied: " + (member ? member.first_name + " " + member.last_name : "Nicht zugeordnet"),
      "Größe: " + (item.size || "–"),
      "Spind: " + (item.locker_number || "–"),
      "Status: " + status,
      "QR-Code: " + (item.qr_code || code)
    ];
    setStatus(details.join(" · "));
  }

  async function processLockerCode(code) {
    if (action === "lookup") {
      const supabase = getSupabase();
      const { data, error } = await supabase.from("lockers")
        .select("id,locker_number,qr_code,is_active")
        .eq("qr_code", code)
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        setStatus("Kein Spind zu diesem QR-Code gefunden: " + code, true);
        return;
      }
      setStatus("Spind " + data.locker_number + " · Status: " + (data.is_active ? "Aktiv" : "Deaktiviert") + " · Code: " + code);
      return;
    }
    if (!["assign", "move"].includes(action)) {
      setStatus("Das ist ein Spind-Code. Für die aktuelle Aktion wird ein Kleidungs-Code benötigt.", true);
      return;
    }

    const supabase = getSupabase();
    const { data, error } = await supabase.from("lockers")
      .select("id,locker_number,qr_code,is_active")
      .eq("qr_code", code)
      .maybeSingle();

    if (error) throw error;
    if (!data || !data.is_active) {
      setStatus("Spind-Code ist nicht registriert oder der Spind ist deaktiviert.", true);
      return;
    }

    selectedLockerCode = data.qr_code;
    if (pendingClothingCode) {
      const codeToProcess = pendingClothingCode;
      pendingClothingCode = null;
      await processClothingCode(codeToProcess);
      return;
    }

    setStatus("Ziel-Spind ausgewählt: " + data.locker_number + ". Jetzt Kleidungsstücke scannen. Der Spind bleibt für weitere Kleidungsstücke ausgewählt.");
  }

  async function processClothingCode(code) {
    if (!isClothingCode(code)) {
      setStatus("Unbekannter Code. Erwartet wird JUV-K-… für Kleidung oder JUV-S-… für einen Spind.", true);
      return;
    }
    if (action === "lookup") {
      showClothingDetails(code);
      return;
    }
    if (action === "assign" || action === "move") {
      if (!selectedLockerCode) {
        pendingClothingCode = code;
        setStatus("Kleidungsstück erkannt. Jetzt den Ziel-Spind scannen. Die Reihenfolge Kleidung → Spind ist möglich.");
        return;
      }
    }
    await saveScan(code);
  }

  async function saveScan(clothingCode) {
    const supabase = getSupabase();
    const memberId = action === "assign" ? ($("scanMember")?.value || null) : null;
    const lockerCode = ["assign", "move"].includes(action) ? selectedLockerCode : null;
    const { data, error } = await supabase.rpc("juvis_process_clothing_scan", {
      p_clothing_code: clothingCode,
      p_action: action,
      p_locker_code: lockerCode,
      p_member_id: memberId,
      p_notes: null
    });
    if (error) throw error;
    const result = Array.isArray(data) ? data[0] : data;
    const member = getMembers().find(item => String(item.id) === String(result?.member_id));
    const memberText = member ? " · " + member.first_name + " " + member.last_name : "";
    const lockerText = result?.locker_number ? " · Spind " + result.locker_number : "";
    setStatus("Gespeichert: " + (result?.item || "Kleidungsstück") + " · " + actionText[action] + memberText + lockerText);
    await reload();
    await window.JUVIS_LOCKER_MANAGEMENT_UI?.load?.();
  }

  async function processCode(rawCode) {
    if (!canScan()) {
      setStatus("Der Scanner ist nur für Administrator, Jugendfeuerwehrwart, Jugendsprecher und Betreuer freigegeben.", true);
      return;
    }
    const code = String(rawCode || "").trim().toUpperCase();
    if (!code) return;
    if (processing) return;
    const now = Date.now();
    if (code === lastCode && now - lastCodeAt < 1800) return;
    lastCode = code;
    lastCodeAt = now;
    processing = true;
    try {
      if (isLockerCode(code)) await processLockerCode(code);
      else await processClothingCode(code);
    } catch (error) {
      setStatus("Scan konnte nicht verarbeitet werden: " + error.message, true);
    } finally {
      processing = false;
    }
  }

  async function startCamera() {
    if (!canScan()) {
      setStatus("Keine Berechtigung für Scan-Aktionen.", true);
      return;
    }
    const startButton = $("startScan");
    if (startButton) startButton.disabled = true;
    try {
      if (!window.Html5Qrcode) throw new Error("Die Scanner-Bibliothek wurde nicht geladen. Bitte Seite neu laden.");
      if (!scanner) {
        scanner = new window.Html5Qrcode("qr-reader", {
          formatsToSupport: [
            window.Html5QrcodeSupportedFormats.CODE_128,
            window.Html5QrcodeSupportedFormats.QR_CODE
          ],
          verbose: false
        });
      }
      if (scanner.isScanning) return;

      let cameraConfig = { facingMode: "environment" };
      try {
        const cameras = await window.Html5Qrcode.getCameras();
        if (cameras && cameras.length) {
          const rearCamera = cameras.find(camera => /back|rear|environment|rück/i.test(camera.label || ""));
          cameraConfig = { deviceId: { exact: (rearCamera || cameras[cameras.length - 1]).id } };
        }
      } catch (_) {
        // Safari may hide camera labels until permission is granted; facingMode is the fallback.
      }

      await scanner.start(
        cameraConfig,
        { fps: 12, qrbox: { width: 260, height: 190 }, aspectRatio: 1.333 },
        decodedText => processCode(decodedText),
        () => {}
      );
      setStatus("Kamera aktiv. Halte den QR-Code ruhig in den markierten Bereich.");
    } catch (error) {
      setStatus("Kamera konnte nicht gestartet werden: " + (error?.message || error), true);
    } finally {
      if (startButton) startButton.disabled = false;
    }
  }

  async function stopCamera() {
    const stopButton = $("stopScan");
    if (stopButton) stopButton.disabled = true;
    try {
      if (scanner && scanner.isScanning) {
        await scanner.stop();
        setStatus("Scanner gestoppt.");
      }
    } catch (error) {
      setStatus("Scanner konnte nicht gestoppt werden: " + error.message, true);
    } finally {
      if (stopButton) stopButton.disabled = false;
    }
  }

  function bindScanner() {
    document.querySelectorAll("[data-scan-action]").forEach(button => {
      button.onclick = () => setAction(button.dataset.scanAction);
    });
    const manualButton = $("lookupCode");
    if (manualButton) manualButton.onclick = () => {
      lastCode = "";
      processCode($("manualCode")?.value);
    };
    const startButton = $("startScan");
    if (startButton) startButton.onclick = startCamera;
    const stopButton = $("stopScan");
    if (stopButton) stopButton.onclick = stopCamera;
  }

  function init(options = {}) {
    getClothing = options.getClothing || getClothing;
    getMembers = options.getMembers || getMembers;
    getSupabase = options.getSupabase || getSupabase;
    canScan = options.canScan || canScan;
    showMessage = options.showMessage || showMessage;
    reload = options.reload || reload;
    populateMembers();
    bindScanner();
    if (!canScan()) {
      document.querySelectorAll("[data-scan-action], #startScan, #stopScan, #lookupCode, #manualCode, #scanMember")
        .forEach(element => element.hidden = true);
      setStatus("Der Scanner ist nur für Administrator, Jugendfeuerwehrwart, Jugendsprecher und Betreuer freigegeben.", true);
    } else {
      setAction("lookup");
    }
  }

  window.JUVIS_SCANNER_UI = { init, lookup: processCode, processCode, setAction, updateMembers: populateMembers, startCamera, stopCamera };
})();
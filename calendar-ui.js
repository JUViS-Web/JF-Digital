(() => {
  function renderCalendar(options = {}) {
  const {
    calendarDate,
    calendarMode,
    canManage,
    getRegistrations = () => [],
    canViewRegistrations = () => false,
    canOpenServiceBook = () => false,
    removeButton,
    escapeHtml
  } = options;
  const $ = id => document.getElementById(id);
  const admin = canManage;
  const showActions = () => admin() || canOpenServiceBook();
  const esc = escapeHtml;
  const container = $("calendarView");
  if (!container) return;

  const events = [...(options.getEvents?.() || [])].sort(
    (a, b) => new Date(a.starts_at) - new Date(b.starts_at)
  );

  const date = new Date(calendarDate);
  const title = $("calendarTitle");

  const weekendKey = "juvisCalendarHideWeekends";
  const getHideWeekends = () => {
    try { return localStorage.getItem(weekendKey) === "true"; }
    catch (_) { return false; }
  };
  if (!$("calendarWeekendToggle")) {
    container.insertAdjacentHTML("beforebegin", `
      <label id="calendarWeekendToggle" style="display:flex;align-items:center;gap:9px;margin:10px 0 12px;font-size:13px;color:var(--muted,#999);">
        <input type="checkbox" id="calendarHideWeekends" style="width:18px;height:18px;margin:0;">
        Wochenenden ausblenden
      </label>`);
  }
  const weekendToggle = $("calendarHideWeekends");
  if (weekendToggle) {
    weekendToggle.checked = getHideWeekends();
    weekendToggle.onchange = () => {
      try { localStorage.setItem(weekendKey, String(weekendToggle.checked)); } catch (_) {}
      window.JUVIS_CALENDAR_REFRESH?.();
    };
  }

  const formatDate = value =>
    value.toLocaleDateString("de-DE");

  const eventBlock = event => {
  const start = new Date(event.starts_at);
  const end = event.ends_at
    ? new Date(event.ends_at)
    : new Date(start.getTime() + 2 * 60 * 60 * 1000);

  const actions = "";

  return `
    <div class="calendar-event-card${event.cancelled_at ? " is-cancelled" : ""}" data-event-card="${esc(event.id)}" role="button" tabindex="0" aria-label="Termin ${esc(event.title)} öffnen" style="position:relative;height:100%;box-sizing:border-box;margin:0;padding:2px 5px 2px 3px;background:${esc(event.color || "#c62828")};color:white;border-radius:5px;font-size:10px;line-height:11px;overflow:hidden;cursor:pointer;">
      <b style="display:block;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(event.title)}</b>
      <span style="display:block;font-size:10px;white-space:nowrap;">
        ${event.type === "birthday" ? "Geburtstag" : start.toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"}) + " – " + end.toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"})}
      </span>
      ${canViewRegistrations() && event.type !== "birthday" ? (() => { const rows = getRegistrations().filter(row => row.event_id === event.id); const registered = rows.filter(row => row.status === "registered").length; const declined = rows.filter(row => row.status === "declined").length; return `<span style="display:block;font-size:9px;white-space:nowrap;">${registered} angemeldet · ${declined} abgemeldet</span>`; })() : ""}
      ${actions}
    </div>
  `;
};

  if (calendarMode === "day") {
    title.textContent = formatDate(date);

    container.innerHTML = `
      <div style="position:relative;height:1080px;margin-left:55px;">
        ${Array.from({length:18},(_,i)=>`
          <div style="position:absolute;top:${i*60}px;left:-55px;height:60px;font-size:12px;">
            ${String(i+6).padStart(2,"0")}:00
          </div>
          <div style="position:absolute;top:${i*60}px;left:0;right:0;border-top:1px solid #ddd;"></div>
        `).join("")}
        ${events.filter(event =>
          new Date(event.starts_at).toDateString() === date.toDateString()
        ).map(event => {
          const start = new Date(event.starts_at);
          const end = event.ends_at
            ? new Date(event.ends_at)
            : new Date(start.getTime() + 2*60*60*1000);

          return `
            <div style="position:absolute;top:${(start.getHours()+start.getMinutes()/60-6)*60}px;height:${Math.max(25,(end-start)/60000)}px;left:3px;right:3px;">
              ${eventBlock(event)}
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  if (calendarMode === "week") {
    const monday = new Date(date);
    monday.setDate(date.getDate() - ((date.getDay()+6)%7));
    monday.setHours(0,0,0,0);

    const allDays = Array.from({length:7},(_,i)=>{
      const day = new Date(monday);
      day.setDate(monday.getDate()+i);
      return day;
    });
    const days = getHideWeekends() ? allDays.slice(0,5) : allDays;

    title.textContent =
      `${formatDate(monday)} – ${formatDate(days[days.length-1])}`;

    container.innerHTML = `
      <div style="display:grid;grid-template-columns:42px repeat(${days.length},minmax(0,1fr));width:100%;overflow:hidden;box-sizing:border-box;">
        <div></div>
        ${days.map(day=>`
          <div style="text-align:center;padding:6px 1px;border-bottom:1px solid #888;min-width:0;font-size:clamp(10px,2.7vw,14px);">
            <b>${day.toLocaleDateString("de-DE",{weekday:"short"})}</b><br>
            ${day.getDate()}.${day.getMonth()+1}.
          </div>
        `).join("")}
        <div>
          ${Array.from({length:18},(_,i)=>`
            <div style="height:60px;font-size:10px;white-space:nowrap;">${String(i+6).padStart(2,"0")}:00</div>
          `).join("")}
        </div>
        ${days.map(day=>`
          <div style="position:relative;height:1080px;min-width:0;overflow:hidden;border-left:1px solid #888;">
            ${Array.from({length:18},(_,i)=>`
              <div style="position:absolute;top:${i*60}px;width:100%;border-top:1px solid #ddd;"></div>
            `).join("")}
            ${events.filter(event =>
              new Date(event.starts_at).toDateString() === day.toDateString()
            ).map(event=>{
              const start = new Date(event.starts_at);
              const end = event.ends_at
                ? new Date(event.ends_at)
                : new Date(start.getTime()+2*60*60*1000);

              return `
                <div style="position:absolute;top:${(start.getHours()+start.getMinutes()/60-6)*60}px;height:${Math.max(25,(end-start)/60000)}px;left:3px;right:3px;">
                  ${eventBlock(event)}
                </div>
              `;
            }).join("")}
          </div>
        `).join("")}
      </div>
    `;
  }

  if (calendarMode === "month") {
    const year = date.getFullYear();
    const month = date.getMonth();
    const firstDay = new Date(year,month,1);
    const offset = (firstDay.getDay()+6)%7;
    const daysInMonth = new Date(year,month+1,0).getDate();

    title.textContent = date.toLocaleDateString("de-DE",{
      month:"long",year:"numeric"
    });

    container.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px;">
        ${["Mo","Di","Mi","Do","Fr","Sa","So"].map(day=>`
          <b style="text-align:center;padding:6px;">${day}</b>
        `).join("")}
        ${Array.from({length:offset},()=>"<div></div>").join("")}
        ${Array.from({length:daysInMonth},(_,i)=>{
          const day = new Date(year,month,i+1);
          const dayEvents = events.filter(event =>
            new Date(event.starts_at).toDateString() === day.toDateString()
          );

          return `
            <div style="min-height:90px;border:1px solid #ddd;border-radius:5px;padding:4px;">
              <b>${i+1}</b>
              ${dayEvents.map(event=>`
                <div style="height:25px;margin-top:3px;font-size:11px;">${eventBlock(event)}</div>
              `).join("")}
            </div>
          `;
        }).join("")}
      </div>
    `;
  }
}


  function updateCalendarModeControl(mode) {
    const group = document.querySelector(".calendar-modes");
    if (!group) return;
    let indicator = group.querySelector(".calendar-mode-indicator");
    if (!indicator) {
      indicator = document.createElement("span");
      indicator.className = "calendar-mode-indicator";
      indicator.setAttribute("aria-hidden", "true");
      group.prepend(indicator);
    }
    const buttons = [...group.querySelectorAll("[data-calendar-mode]")];
    const activeIndex = Math.max(0, buttons.findIndex(button => button.dataset.calendarMode === mode));
    group.style.setProperty("--calendar-mode-index", activeIndex);
    group.style.setProperty("--calendar-mode-offset", (activeIndex * 100) + "%");
    group.style.setProperty("--calendar-mode-gap-offset", (activeIndex * 4) + "px");
    buttons.forEach(button => {
      const active = button.dataset.calendarMode === mode;
      button.classList.toggle("is-selected", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function bindNavigation(options = {}) {
    window.JUVIS_CALENDAR_REFRESH = options.render;
    const $ = id => document.getElementById(id);

    const addButton = $("addEventButton");
    if (addButton) {
      addButton.hidden = !options.canCreate?.();
      addButton.onclick = () => {
        const form = $("eventForm");
        if (form) form.reset();
        window.editingEventId = null;
        const panel = $("eventFormPanel");
        if (panel) {
          panel.classList.remove("hidden");
          panel.querySelector("h2").textContent = "Dienst erstellen";
          form?.querySelector('[type="submit"]') && (form.querySelector('[type="submit"]').textContent = "Dienst speichern");
        }
        window.JUVIS_SERVICE_GROUPS_UI?.renderEventPicker({scope:"all",groupIds:[],memberIds:[]});
      };
    }

    const closeButton = $("closeEventForm");
    if (closeButton) {
      closeButton.onclick = () => {
        $("eventFormPanel")?.classList.add("hidden");
      };
    }

    const ensureEventDialog = () => {
      let dialog = $("calendarEventDialog");
      if (dialog) return dialog;
      document.body.insertAdjacentHTML("beforeend", `
        <dialog id="calendarEventDialog" class="juvis-dialog calendar-event-dialog">
          <div class="juvis-dialog-content">
            <div class="juvis-dialog-header">
              <div><p class="muted tiny">DIENSTPLAN · TERMINDETAILS</p><h2 id="calendarEventDialogTitle"></h2></div>
              <button type="button" class="secondary" data-close-event-dialog aria-label="Schließen">✕</button>
            </div>
            <div id="calendarEventDialogInfo" class="calendar-event-dialog-info"></div>
            <div id="calendarEventDialogActions" class="calendar-event-dialog-actions"></div>
          </div>
        </dialog>`);
      dialog = $("calendarEventDialog");
      dialog.addEventListener("click", async event => {
        if (event.target === dialog || event.target.closest("[data-close-event-dialog]")) dialog.close();
        const action = event.target.closest("[data-event-action]")?.dataset.eventAction;
        if (!action) return;
        const id = dialog.dataset.eventId;
        const service = options.getEvents?.().find(item => String(item.id) === String(id));
        if (!service) return;
        const finish = async () => {
          dialog.close();
          await options.reload?.();
        };
        if (action === "book") {
          window.currentServiceBookEventId = id;
          dialog.close();
          options.showPage?.("serviceBook");
          options.renderServiceBook?.();
        } else if (action === "edit") {
          dialog.close();
          window.JUVIS_EVENT_ACTIONS?.openEdit(id);
        } else if (action === "delete") {
          if (!await window.JF_DIALOG.confirm("Diesen Termin wirklich endgültig löschen?")) return;
          const button = event.target.closest("button");
          button.disabled = true;
          options.getSupabase?.().from("events").delete().eq("id", id).then(async ({error}) => {
            if (error) throw error;
            options.showMessage?.("Termin wurde gelöscht.");
            await finish();
          }).catch(error => {
            options.showMessage?.("Termin konnte nicht gelöscht werden: " + error.message);
            button.disabled = false;
          });
        } else if (action === "cancel" || action === "restore") {
          const cancelled = action === "cancel";
          const promptText = cancelled ? "Diesen Termin absagen? Er bleibt im Kalender sichtbar und wird durchgestrichen." : "Die Absage dieses Termins zurücknehmen?";
          if (!await window.JF_DIALOG.confirm(promptText)) return;
          const button = event.target.closest("button");
          button.disabled = true;
          options.getSupabase?.().from("events").update({
            cancelled_at: cancelled ? new Date().toISOString() : null,
            cancelled_by: cancelled ? (options.getUserId?.() || null) : null
          }).eq("id", id).then(async ({error}) => {
            if (error) throw error;
            options.showMessage?.(cancelled ? "Termin wurde abgesagt." : "Termin ist wieder aktiv.");
            await finish();
          }).catch(error => {
            options.showMessage?.("Terminstatus konnte nicht geändert werden: " + error.message);
            button.disabled = false;
          });
        }
      });
      return dialog;
    };

    const openEventDialog = id => {
      const service = options.getEvents?.().find(item => String(item.id) === String(id));
      if (!service) return;
      const dialog = ensureEventDialog();
      dialog.dataset.eventId = id;
      $("calendarEventDialogTitle").textContent = service.title || "Termin";
      const start = new Date(service.starts_at);
      const end = service.ends_at ? new Date(service.ends_at) : null;
      const dateText = start.toLocaleDateString("de-DE", {weekday:"long", day:"2-digit", month:"long", year:"numeric"});
      const timeText = start.toLocaleTimeString("de-DE", {hour:"2-digit",minute:"2-digit"}) + (end ? " – " + end.toLocaleTimeString("de-DE", {hour:"2-digit",minute:"2-digit"}) : "");
      $("calendarEventDialogInfo").innerHTML = `
        <p><strong>Datum</strong><span>${dateText}</span></p>
        <p><strong>Uhrzeit</strong><span>${timeText} Uhr</span></p>
        ${service.location ? `<p><strong>Ort</strong><span>${esc(service.location)}</span></p>` : ""}
        ${service.description ? `<p class="calendar-event-description"><strong>Beschreibung</strong><span>${esc(service.description).replace(/\n/g,"<br>")}</span></p>` : ""}
        ${service.cancelled_at ? '<p class="calendar-cancelled-label">Dieser Termin wurde abgesagt.</p>' : ""}`;
      const actions = [];
      if (service.type !== "birthday" && options.canOpenServiceBook?.()) actions.push('<button type="button" class="secondary" data-event-action="book">Dienstbuch öffnen</button>');
      if (service.type !== "birthday" && options.canEdit?.()) actions.push('<button type="button" class="secondary" data-event-action="edit">Termin bearbeiten</button>');
      if (service.type !== "birthday" && options.canDelete?.()) actions.push('<button type="button" class="danger" data-event-action="delete">Termin löschen</button>');
      if (service.type !== "birthday" && options.canCancel?.()) actions.push(service.cancelled_at
        ? '<button type="button" class="secondary" data-event-action="restore">Absage zurücknehmen</button>'
        : '<button type="button" class="danger" data-event-action="cancel">Termin absagen</button>');
      $("calendarEventDialogActions").innerHTML = actions.join("");
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    };

    const calendarContainer = $("calendarView");
    if (calendarContainer && !calendarContainer.dataset.eventDialogBound) {
      calendarContainer.dataset.eventDialogBound = "true";
      calendarContainer.addEventListener("click", event => {
        const card = event.target.closest("[data-event-card]");
        if (card) openEventDialog(card.dataset.eventCard);
      });
      calendarContainer.addEventListener("keydown", event => {
        if ((event.key === "Enter" || event.key === " ") && event.target.matches("[data-event-card]")) {
          event.preventDefault();
          openEventDialog(event.target.dataset.eventCard);
        }
      });
    }

    const changeDate = direction => {
      const date = new Date(options.getCalendarDate());
      const mode = options.getCalendarMode();

      if (mode === "day") {
        date.setDate(date.getDate() + direction);
      } else if (mode === "week") {
        date.setDate(date.getDate() + direction * 7);
      } else {
        date.setMonth(date.getMonth() + direction);
      }

      options.setCalendarDate(date);
      options.render();
    };

    $("calendarPrevious")?.addEventListener("click", () => changeDate(-1));
    $("calendarNext")?.addEventListener("click", () => changeDate(1));

    const todayButton = $("calendarToday");
    if (todayButton) {
      todayButton.onclick = () => {
        options.setCalendarDate(new Date());
        options.render();
      };
    }

    const modeButtons = [...document.querySelectorAll("[data-calendar-mode]")];
    updateCalendarModeControl(options.getCalendarMode?.() || "week");
    modeButtons.forEach(button => {
      button.onclick = () => {
        if (button.dataset.calendarMode === options.getCalendarMode?.()) return;
        options.setCalendarMode(button.dataset.calendarMode);
        updateCalendarModeControl(button.dataset.calendarMode);
        options.render();
      };
    });

    const calendarContainer = $("calendarView");
    if (calendarContainer && !calendarContainer.dataset.gesturesBound) {
      calendarContainer.dataset.gesturesBound = "true";
      let startX = 0;
      let startY = 0;
      let tracking = false;
      calendarContainer.addEventListener("touchstart", event => {
        if (event.touches.length !== 1 || event.target.closest("[data-event-card]")) {
          tracking = false;
          return;
        }
        startX = event.touches[0].clientX;
        startY = event.touches[0].clientY;
        tracking = true;
      }, {passive:true});
      calendarContainer.addEventListener("touchend", event => {
        if (!tracking || !event.changedTouches.length) return;
        tracking = false;
        const dx = event.changedTouches[0].clientX - startX;
        const dy = event.changedTouches[0].clientY - startY;
        if (Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
        changeDate(dx < 0 ? 1 : -1);
      }, {passive:true});
    }
  }

  function bindEventForm(options = {}) {
    const form = document.getElementById("eventForm");
    if (!form) return;

    form.onsubmit = async event => {
      event.preventDefault();

      const editingId = window.editingEventId;
      const allowed = editingId
        ? options.canUpdate?.()
        : options.canCreate?.();
      if (!allowed) {
        options.showMessage?.("Keine Berechtigung zum Speichern.");
        return;
      }

      const data = options.getFormData(form);
      const startsAt = new Date(data.starts_at);
      const endsAt = new Date(data.ends_at);

      if (endsAt <= startsAt) {
        window.JF_DIALOG.alert("Die Endzeit muss nach der Anfangszeit liegen.");
        return;
      }

      const eventData = {
        title: data.title,
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        location: data.location || null,
        description: data.description || null,
        color: data.color || "#c62828",
        registration_enabled: data.registration_enabled === "on"
      };

      try {
        const saved = await options.saveEvent(eventData, editingId);
        if (!saved) return;

        if (editingId) {
          window.editingEventId = null;
          options.showMessage?.("Dienst erfolgreich aktualisiert.");
        }

        form.reset();
        document.getElementById("eventFormPanel").classList.add("hidden");
        document.getElementById("eventFormPanel").querySelector("h2").textContent = "Dienst erstellen";
        form.querySelector('[type="submit"]').textContent = "Dienst speichern";
        await options.reload();
      } catch (error) {
        options.showMessage?.("Speichern fehlgeschlagen: " + error.message);
      }
    };
  }

  window.JUVIS_CALENDAR_UI = { render: renderCalendar, bindEventForm, bindNavigation };
})();
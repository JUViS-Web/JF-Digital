(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const statuses=[["eingegangen","Eingegangen"],["offen","Offen"],["in_bearbeitung","In Bearbeitung"],["rueckfrage","Rückfrage"],["geloest","Gelöst"],["geschlossen","Geschlossen"]];
  let selectedTicketId=null;
  let selectedAssignedTo=null;
  let archiveMode=false;
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const date=v=>v?new Date(v).toLocaleString("de-DE",{dateStyle:"medium",timeStyle:"short"}):"–";
  const statusLabel=v=>statuses.find(s=>s[0]===v)?.[1]||v;
  const isArchived=t=>t.status==="geschlossen"||t.status==="geloest";
  function pushFeedback(data,base){const n=data?.notification;if(n?.sent>0)return base+" Push-Mitteilung an "+n.sent+" Gerät(e) gesendet.";if(n?.reason==="no_linked_member_account")return base+" Keine Push-Zuordnung: Das Mitgliedskonto ist nicht verknüpft.";return base+" Keine aktive Push-Mitteilung zugestellt. Das Mitglied muss Push auf einem Gerät aktivieren.";}
  function setStatus(message,error=false){$("supportAdminStatusText").textContent=message;$("supportAdminStatusText").style.color=error?"#ff9da2":"#a8e3b8";}
  async function call(body){const client=window.JUVIS_SUPABASE_CLIENT;if(!client)throw new Error("JUVIS-Sitzung ist nicht verfügbar. Bitte erneut anmelden.");const {data,error}=await client.functions.invoke("support-admin",{body});if(error)throw error;if(data?.error)throw new Error(data.error);return data;}
  async function loadList(){
    setStatus(archiveMode?"Archiv wird geladen …":"Tickets werden geladen …");
    $("supportAdminList").innerHTML="";
    try{
      const filter=$("supportAdminFilter").value||null;
      const data=await call({action:"list",status:filter});
      let tickets=data.tickets||[];
      tickets=tickets.filter(t=>archiveMode?isArchived(t):!isArchived(t));
      if(!tickets.length){
        $("supportAdminList").innerHTML='<p class="muted">'+(archiveMode?"Das Archiv ist leer. Gelöste und geschlossene Tickets erscheinen hier.":"Keine offenen Tickets in diesem Filter.")+'</p>';
        setStatus(archiveMode?"Keine archivierten Tickets.":"Keine passenden Tickets.");
        return;
      }
      $("supportAdminList").innerHTML=tickets.map((t,index)=>'<button type="button" class="support-ticket-row" style="--ticket-index:'+index+'" data-ticket-id="'+esc(t.id)+'"><strong>'+esc(t.subject)+'</strong><span>'+esc(statusLabel(t.status))+' · '+esc(t.category)+'</span><small>'+esc(t.submitter_name||"Ohne Namensangabe")+' · Mitglied: '+esc(t.member_name||"Nicht zugeordnet")+' · '+esc(date(t.created_at))+'</small></button>').join("");
      setStatus(tickets.length+(archiveMode?" archivierte(s) Ticket(s).":" aktive(s) Ticket(s)."));
    }catch(e){setStatus(e.message,true);}
  }
  async function openTicket(id){selectedTicketId=id;setStatus("Ticketdetails werden geladen …");const detail=$("supportAdminDetail");detail.classList.remove("is-ready");detail.classList.add("is-changing");detail.innerHTML="";try{const data=await call({action:"detail",ticket_id:id});const t=data.ticket;if(!t)throw new Error("Ticketdetails fehlen.");selectedAssignedTo=t.assigned_to||null;const messages=(t.messages||[]).map(m=>'<article class="support-admin-message '+(m.is_internal?"internal":"")+'"><strong>'+(m.is_internal?"Interne Notiz":m.sender_type==="admin"?"Supportantwort":"Anfrage")+'</strong><p>'+esc(m.message)+'</p><small>'+esc(date(m.created_at))+'</small></article>').join("");$("supportAdminDetail").innerHTML='<div class="support-admin-detail-head"><div><h3>'+esc(t.subject)+'</h3><p>'+esc(t.submitter_name||"Ohne Namensangabe")+' · '+("Mitglied: "+esc(t.member_name||"Nicht zugeordnet")+" · "+esc(t.contact_email||"Keine E-Mail angegeben"))+'</p></div><span class="status-pill">'+esc(statusLabel(t.status))+'</span></div><p class="support-admin-description">'+esc(t.description)+'</p><div class="support-admin-meta">Kategorie: '+esc(t.category)+' · Mitglied: '+esc(t.member_name||"Nicht zugeordnet")+' · Erstellt: '+esc(date(t.created_at))+'</div><div class="support-admin-messages">'+(messages||'<p class="muted">Noch keine Nachrichten.</p>')+'</div><div class="support-admin-controls"><label for="supportAdminNewStatus">Status ändern</label><select id="supportAdminNewStatus">'+statuses.map(s=>'<option value="'+s[0]+'" '+(s[0]===t.status?"selected":"")+'>'+s[1]+'</option>').join("")+'</select><div class="support-admin-assignment"><span>Zuständig: '+(t.assigned_to?"Zugewiesen":"Nicht zugewiesen")+'</span><button type="button" id="supportAdminAssignSelf" class="secondary">Mir zuweisen</button></div><button type="button" id="supportAdminSaveStatus">Status speichern</button><label for="supportAdminReply">Antwort oder interne Notiz</label><textarea id="supportAdminReply" rows="4" maxlength="8000" placeholder="Nachricht eingeben …"></textarea><label class="support-internal-label"><input id="supportAdminInternal" type="checkbox"> Als interne Notiz speichern (nicht für Anfragende sichtbar)</label><button type="button" id="supportAdminSendReply">Nachricht speichern</button></div>';detail.classList.remove("is-changing");detail.classList.add("is-ready");setStatus("Ticket geöffnet.");$("supportAdminSaveStatus").addEventListener("click",saveStatus);$("supportAdminAssignSelf").addEventListener("click",assignSelf);$("supportAdminSendReply").addEventListener("click",sendReply);}catch(e){detail.classList.remove("is-changing");setStatus(e.message,true);}}
  async function saveStatus(){const button=$("supportAdminSaveStatus");button.disabled=true;try{const result=await call({action:"update",ticket_id:selectedTicketId,status:$("supportAdminNewStatus").value,assigned_to:selectedAssignedTo});const feedback=pushFeedback(result,"Ticketstatus gespeichert.");await loadList();await openTicket(selectedTicketId);setStatus(feedback);}catch(e){setStatus(e.message,true);}finally{button.disabled=false;}}
  async function assignSelf(){const button=$("supportAdminAssignSelf");button.disabled=true;try{const {data,error}=await window.JUVIS_SUPABASE_CLIENT.auth.getUser();if(error||!data?.user)throw new Error("Anmeldesitzung konnte nicht geprüft werden.");selectedAssignedTo=data.user.id;const result=await call({action:"update",ticket_id:selectedTicketId,status:$("supportAdminNewStatus").value,assigned_to:selectedAssignedTo});const feedback=pushFeedback(result,"Ticket wurde dir zugewiesen.");await loadList();await openTicket(selectedTicketId);setStatus(feedback);}catch(e){setStatus(e.message,true);}finally{button.disabled=false;}}
  async function sendReply(){const button=$("supportAdminSendReply");const message=$("supportAdminReply").value.trim();if(!message){setStatus("Bitte zuerst eine Nachricht eingeben.",true);return;}button.disabled=true;try{const result=await call({action:"reply",ticket_id:selectedTicketId,message,internal:$("supportAdminInternal").checked});$("supportAdminReply").value="";const feedback=pushFeedback(result,"Nachricht gespeichert.");await loadList();await openTicket(selectedTicketId);setStatus(feedback);}catch(e){setStatus(e.message,true);}finally{button.disabled=false;}}
  function init(){
    if($("supportAdminRefresh"))$("supportAdminRefresh").addEventListener("click",loadList);
    if($("supportAdminFilter"))$("supportAdminFilter").addEventListener("change",loadList);
    if($("supportAdminArchiveToggle"))$("supportAdminArchiveToggle").addEventListener("click",()=>{
      archiveMode=!archiveMode;
      $("supportAdminArchiveToggle").textContent=archiveMode?"Zurück zu aktiven Tickets":"Archiv gelöster und geschlossener Tickets";
      $("supportAdminArchiveToggle").setAttribute("aria-pressed",String(archiveMode));
      $("supportAdminFilter").disabled=archiveMode;
      $("supportAdminFilter").value="";
      $("supportAdminDetail").innerHTML='<p class="muted">Wähle ein Ticket aus.</p>';
      selectedTicketId=null;
      loadList();
    });
    if($("supportAdminList"))$("supportAdminList").addEventListener("click",e=>{const b=e.target.closest("[data-ticket-id]");if(b)openTicket(b.dataset.ticketId);});
  }
  window.JUVIS_SUPPORT_ADMIN_UI={load:loadList,init};
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
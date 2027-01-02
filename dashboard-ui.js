(() => {
"use strict";
const $=id=>document.getElementById(id);
let db=()=>null, role=()=>"", user=()=>null, cache=()=>({}), go=()=>{}, canPage=()=>false, hasPerm=()=>false;
let selected=[], loadedForUser=null, loading=false;
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const date=v=>v?new Date(v).toLocaleString("de-DE",{dateStyle:"medium",timeStyle:"short"}):"–";
const personalRoles=["member","erziehungsberechtigte","jugendsprecher","stv_jugendsprecher","sonstige_funktion"];
const catalog=[
 {id:"members",label:"Mitgliederkartei",description:"Aktive Mitglieder und Gesamtzahl",page:"members",permission:()=>hasPerm("members.view_list")},
 {id:"nextServices",label:"Nächste Dienste",description:"Die nächsten anstehenden Dienste",page:"events",permission:()=>canPage("events"),panel:true},
 {id:"clothing",label:"Bekleidung",description:"Anzahl der Bekleidungseinträge",page:"clothing",permission:()=>canPage("clothing")},
 {id:"awards",label:"Auszeichnungen",description:"Erfasste Auszeichnungen",page:"awards",permission:()=>canPage("awards")},
 {id:"documents",label:"Dokumente und Links",description:"Verfügbare Dokumente",page:"docs",permission:()=>canPage("docs")},
 {id:"serviceGroups",label:"Dienstgruppen",description:"Angelegte Dienstgruppen",page:"serviceGroups",permission:()=>canPage("serviceGroups")},
 {id:"corrections",label:"Offene Korrekturanfragen",description:"Noch nicht bearbeitete Anfragen",page:"attendance",permission:()=>hasPerm("attendance.view_all")||hasPerm("attendance.correction_approve")},
 {id:"myServices",label:"Meine Dienste",description:"Deine kommenden Dienste",page:"events",permission:()=>personalRoles.includes(role())},
 {id:"latestMessages",label:"Neueste Nachrichten",description:"Aktuelle Mitteilungen",page:"messages",permission:()=>canPage("messages"),panel:true}
];
const available=()=>catalog.filter(w=>{try{return w.permission();}catch{return false;}});
function defaults(){const ids=available().map(w=>w.id);const wanted=personalRoles.includes(role())?["myServices","nextServices","latestMessages"]:["members","nextServices","clothing","awards","documents","serviceGroups","corrections","latestMessages"];const standard=wanted.filter(id=>ids.includes(id));return standard.length?standard:ids.slice(0,3);}
function tile(label,value,page,hint=""){return '<button type="button" class="dashboard-stat" data-dashboard-page="'+esc(page)+'"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong>'+(hint?'<small>'+esc(hint)+'</small>':"")+'</button>';}
function renderStats(items){const root=$("dashboardStats");if(!root)return;root.innerHTML=items.join("");root.classList.toggle("hidden",!items.length);root.querySelectorAll("[data-dashboard-page]").forEach(b=>b.addEventListener("click",()=>go(b.dataset.dashboardPage)));}
function future(){const now=Date.now();return (cache().events||[]).filter(e=>e.starts_at&&new Date(e.starts_at).getTime()>=now&&!e.cancelled_at&&e.calendar_category!=="event").sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at)).slice(0,5);}
async function getFutureServices(){
 let rows=future();
 if(rows.length)return rows;
 try{
  const {data,error}=await db().from("events").select("id,title,starts_at,location,calendar_category,cancelled_at").eq("calendar_category","service").is("cancelled_at",null).gte("starts_at",new Date().toISOString()).order("starts_at",{ascending:true}).limit(5);
  if(error)throw error;
  return data||[];
 }catch(error){console.warn("Dashboard – nächste Dienste:",error);return rows;}
}
function upcoming(events){const root=$("upcoming");if(!root)return;root.innerHTML=events.map(e=>'<button type="button" class="entry dashboard-upcoming-entry" data-open-dashboard-calendar><span class="icon" aria-hidden="true">▣</span><span class="grow"><b>'+esc(e.title)+'</b><small>'+esc(date(e.starts_at))+(e.location?" · "+esc(e.location):"")+'</small></span><span aria-hidden="true">›</span></button>').join("")||'<p class="muted">Aktuell sind keine zukünftigen Dienste geplant.</p>';root.querySelectorAll("[data-open-dashboard-calendar]").forEach(b=>b.addEventListener("click",()=>go("events")));}
async function memberIds(){const r=role(),u=user();if(!u)return[];if(r==="erziehungsberechtigte"){const {data,error}=await db().from("guardian_member_links").select("member_id").eq("guardian_user_id",u.id);if(error)throw error;return [...new Set((data||[]).map(x=>x.member_id))];}return (cache().members||[]).filter(m=>String(m.auth_user_id)===String(u.id)&&!m.leave_date).map(m=>m.id);}
async function personalMetrics(){
 const ids=await memberIds();if(!ids.length)return [tile("Meine Dienste","–","events","Keine Mitgliedszuordnung")];
 const c=cache(),participants=(c.eventParticipants||[]).filter(x=>ids.some(id=>String(id)===String(x.member_id))),upcomingIds=new Set((c.events||[]).filter(e=>e.starts_at&&new Date(e.starts_at).getTime()>=Date.now()&&!e.cancelled_at).map(e=>String(e.id)));
 return [tile("Meine Dienste",participants.filter(x=>upcomingIds.has(String(x.event_id))).length,"events","Geplant")];
}
async function correctionCount(){
 const {data,error}=await db().from("attendance_correction_requests").select("id").eq("status","pending");
 if(error)throw error;return (data||[]).length;
}
async function latestMessages(){
 const root=$("dashboardLatestMessages");if(!root)return;
 const {data,error}=await db().from("messages").select("id,title,body,sender_name,created_at,target_roles").order("created_at",{ascending:false}).limit(50);
 if(error){root.textContent="Nachrichten konnten nicht geladen werden: "+error.message;return;}
 const target=role()==="sonstige_funktion"?"member":role();
 const latest=(data||[]).filter(x=>Array.isArray(x.target_roles)&&(x.target_roles.includes(target)||x.target_roles.includes("all"))).slice(0,3);
 root.innerHTML=latest.map(x=>'<article class="entry"><div class="grow"><b>'+esc(x.title)+'</b><small>'+esc(x.sender_name||"JF DIGITAL")+' · '+esc(date(x.created_at))+'</small><p>'+esc(x.body)+'</p></div></article>').join("")||'<p class="muted">Noch keine aktuellen Nachrichten vorhanden.</p>';
}
async function loadPreference(){
 const u=user();if(!u)return;
 if(loadedForUser===u.id)return;
 try{
  const {data,error}=await db().from("dashboard_preferences").select("widgets").eq("user_id",u.id).maybeSingle();
  if(error)throw error;
  const allowed=new Set(available().map(w=>w.id));
  selected=Array.isArray(data?.widgets)?data.widgets.filter(id=>allowed.has(id)):defaults();
 }catch(error){console.warn("Dashboard-Einstellungen konnten nicht geladen werden:",error);selected=defaults();}
 loadedForUser=u.id;
}
function renderCustomizer(){
 const root=$("dashboardWidgetOptions");if(!root)return;
 const allowed=available();
 root.innerHTML=allowed.map(w=>'<label class="dashboard-widget-option"><input type="checkbox" data-dashboard-widget="'+esc(w.id)+'" '+(selected.includes(w.id)?"checked":"")+'><span><b>'+esc(w.label)+'</b><small>'+esc(w.description)+'</small></span></label>').join("")||'<p class="muted">Für dieses Konto sind keine zusätzlichen Dashboard-Bausteine freigegeben.</p>';
}
function setPanelVisibility(){
 const next=$("dashboardUpcomingPanel"),messages=$("dashboardLatestMessagesPanel");
 if(next)next.classList.toggle("hidden",!selected.includes("nextServices"));
 if(messages)messages.classList.toggle("hidden",!selected.includes("latestMessages"));
}
async function render(){
 if(loading)return;loading=true;
 try{
  await loadPreference();
  const c=cache();
  let memberRows=Array.isArray(c.members)?c.members:[];
  if(selected.includes("members")&&!memberRows.length){
   try{const {data,error}=await db().from("members").select("id,membership_status,leave_date");if(error)throw error;memberRows=data||[];}
   catch(error){console.warn("Dashboard – Mitgliederzahl:",error);}
  }
  const active=memberRows.filter(m=>m.membership_status==="active"&&!m.leave_date).length,total=memberRows.length;
  const widgets=available().filter(w=>selected.includes(w.id));
  const stats=[];
  for(const w of widgets){
   if(w.panel)continue;
   if(w.id==="members")stats.push(tile("Mitgliederkartei",active,"members",total+" Mitglieder insgesamt"));
   if(w.id==="clothing")stats.push(tile("Bekleidung",(c.clothing||[]).length,"clothing","Einträge"));
   if(w.id==="awards")stats.push(tile("Auszeichnungen",(c.awards||[]).length,"awards","Einträge"));
   if(w.id==="documents")stats.push(tile("Dokumente und Links",(c.docs||[]).length,"docs","Verfügbare Einträge"));
   if(w.id==="serviceGroups")stats.push(tile("Dienstgruppen",(c.serviceGroups||[]).length,"serviceGroups","Angelegte Gruppen"));
   if(w.id==="corrections"){try{stats.push(tile("Offene Korrekturanfragen",await correctionCount(),"attendance","Zu prüfen"));}catch{stats.push(tile("Offene Korrekturanfragen","–","attendance","Nicht verfügbar"));}}
   if(w.id==="myServices")stats.push(...await personalMetrics());
  }
  renderStats(stats);
  if(selected.includes("nextServices"))upcoming(await getFutureServices());
  if(selected.includes("latestMessages"))await latestMessages();
  setPanelVisibility();renderCustomizer();
 }catch(error){console.error("Dashboard:",error);const root=$("dashboardStats");if(root)root.innerHTML='<p class="muted">Dashboard-Daten konnten nicht vollständig geladen werden: '+esc(error.message)+'</p>';}
 finally{loading=false;}
}
function toggleCustomizer(){
 const panel=$("dashboardCustomizer");
 if(!panel)return;
 const opening=panel.classList.contains("hidden");
 panel.classList.toggle("hidden",!opening);
 if(opening)renderCustomizer();
}
// Der Öffnen-Handler wird direkt auf Dokumentebene registriert. Dadurch bleibt
// der Button auch dann bedienbar, wenn die spätere App-Modulinitialisierung
// durch einen Fehler in einem anderen Modul unterbrochen wird.
document.addEventListener("click",event=>{
 const trigger=event.target?.closest?.("#dashboardCustomizeButton");
 if(!trigger)return;
 event.preventDefault();
 toggleCustomizer();
});
function saveWidgets(){
 const save=$("dashboardSaveWidgets"),panel=$("dashboardCustomizer"),u=user();
 if(!save)return;
 if(!u){console.warn("Dashboard-Einstellungen: kein angemeldeter Benutzer.");return;}
 const allowed=new Set(available().map(w=>w.id));const widgets=selected.filter(id=>allowed.has(id));
 save.disabled=true;
 db().from("dashboard_preferences").upsert({user_id:u.id,widgets},{onConflict:"user_id"})
  .then(({error})=>{if(error)throw error;selected=widgets;panel?.classList.add("hidden");return render();})
  .catch(error=>{console.error("Dashboard konnte nicht gespeichert werden:",error);alert("Dashboard konnte nicht gespeichert werden: "+error.message);})
  .finally(()=>{save.disabled=false;});
}
function bind(){
 // Delegierte Ereignisse funktionieren auch dann, wenn die Modulinitialisierung
 // nach dem Laden der Seite an anderer Stelle fehlschlägt.
 document.addEventListener("click",event=>{
  const target=event.target?.closest?.("button");
  if(!target)return;
  if(target.id==="dashboardCancelWidgets"){event.preventDefault();$("dashboardCustomizer")?.classList.add("hidden");}
  if(target.id==="dashboardSaveWidgets"){event.preventDefault();saveWidgets();}
  if(target.id==="dashboardResetWidgets"){event.preventDefault();selected=defaults();renderCustomizer();}
  if(target.id==="dashboardOpenEvents"){event.preventDefault();go("events");}
 });
 $("dashboardWidgetOptions")?.addEventListener("change",event=>{
  const input=event.target.closest("[data-dashboard-widget]");if(!input)return;
  const id=input.dataset.dashboardWidget;
  selected=input.checked?[...new Set([...selected,id])]:selected.filter(x=>x!==id);
 });
}
function init(o={}){db=o.getSupabase||db;role=o.getRole||role;user=o.getUser||user;cache=o.getCache||cache;go=o.showPage||go;canPage=o.canAccessPage||canPage;hasPerm=o.hasPermission||hasPerm;bind();}
window.JUVIS_DASHBOARD_UI={init,render};
})();
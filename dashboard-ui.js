(() => {
"use strict";
const $=id=>document.getElementById(id);
let db=()=>null, role=()=>"", user=()=>null, cache=()=>({}), go=()=>{};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const date=v=>v?new Date(v).toLocaleString("de-DE",{dateStyle:"medium",timeStyle:"short"}):"–";
function tile(label,value,page,hint=""){return '<button type="button" class="dashboard-stat" data-dashboard-page="'+esc(page)+'"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong>'+(hint?'<small>'+esc(hint)+'</small>':"")+'</button>';}
function stats(items){const root=$("dashboardStats");if(!root)return;root.innerHTML=items.join("");root.querySelectorAll("[data-dashboard-page]").forEach(b=>b.addEventListener("click",()=>go(b.dataset.dashboardPage)));}
function future(){const now=Date.now();return (cache().events||[]).filter(e=>e.starts_at&&new Date(e.starts_at).getTime()>=now).sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at)).slice(0,5);}
function upcoming(events){const root=$("upcoming");if(!root)return;root.innerHTML=events.map(e=>'<button type="button" class="entry dashboard-upcoming-entry" data-open-dashboard-calendar><span class="icon" aria-hidden="true">▣</span><span class="grow"><b>'+esc(e.title)+'</b><small>'+esc(date(e.starts_at))+(e.location?" · "+esc(e.location):"")+'</small></span><span aria-hidden="true">›</span></button>').join("")||'<p class="muted">Aktuell sind keine zukünftigen Dienste geplant.</p>';root.querySelectorAll("[data-open-dashboard-calendar]").forEach(b=>b.addEventListener("click",()=>go("events")));}
async function memberIds(){const r=role(),u=user();if(!u)return[];if(r==="erziehungsberechtigte"){const {data,error}=await db().from("guardian_member_links").select("member_id").eq("guardian_user_id",u.id);if(error)throw error;return [...new Set((data||[]).map(x=>x.member_id))];}return (cache().members||[]).filter(m=>String(m.auth_user_id)===String(u.id)&&!m.leave_date).map(m=>m.id);}
async function personalDashboard(){
 const ids=await memberIds();const root=$("dashboardLatestMessages");
 if(!ids.length){stats([tile("Dienste","–","events","Keine Mitgliedszuordnung"),tile("Fehlzeiten","–","absences"),tile("Dienstbucheinträge","–","events")]);if(root)root.innerHTML='<p class="muted">Deinem Konto ist derzeit kein Mitglied zugeordnet.</p>';return;}
 const c=cache(),participants=(c.eventParticipants||[]).filter(x=>ids.some(id=>String(id)===String(x.member_id))),upcomingIds=new Set((c.events||[]).filter(e=>e.starts_at&&new Date(e.starts_at).getTime()>=Date.now()).map(e=>String(e.id)));
 const [a,r,b,m]=await Promise.all([
  db().from("attendance").select("id,event_id,member_id,status").in("member_id",ids).eq("status","absent"),
  db().from("event_registrations").select("id,event_id,member_id,status").in("member_id",ids).eq("status","declined"),
  db().from("service_book_entries").select("id,event_id"),
  db().from("messages").select("id,title,body,sender_name,created_at,target_roles").order("created_at",{ascending:false}).limit(50)
 ]);
 const absence=new Set();(a.data||[]).forEach(x=>absence.add(x.member_id+":"+x.event_id));(r.data||[]).forEach(x=>absence.add(x.member_id+":"+x.event_id));
 const eventIds=new Set(participants.map(x=>String(x.event_id))),planned=participants.filter(x=>upcomingIds.has(String(x.event_id))).length,book=(b.data||[]).filter(x=>eventIds.has(String(x.event_id))).length;
 stats([tile("Dienste",planned,"events","Geplant"),tile("Fehlzeiten",a.error&&r.error?"–":absence.size,"absences","Erfasste Einträge"),tile("Dienstbucheinträge",b.error?"–":book,"events","Zu deinen Diensten")]);
 if(root){if(m.error){root.textContent="Nachrichten konnten nicht geladen werden: "+m.error.message;}else{const target=role()==="sonstige_funktion"?"member":role();const latest=(m.data||[]).filter(x=>Array.isArray(x.target_roles)&&(x.target_roles.includes(target)||x.target_roles.includes("all"))).slice(0,3);root.innerHTML=latest.map(x=>'<article class="entry"><div class="grow"><b>'+esc(x.title)+'</b><small>'+esc(x.sender_name||"JUVIS")+' · '+esc(date(x.created_at))+'</small><p>'+esc(x.body)+'</p></div></article>').join("")||'<p class="muted">Noch keine aktuellen Nachrichten vorhanden.</p>';}}
}
async function staffDashboard(){
 const r=role(),c=cache(),members=(c.members||[]).filter(m=>!m.leave_date).length;
 if(r==="admin"){
  // Dashboard-Kennzahlen sofort anzeigen. Der externe Support-Aufruf darf
  // weder die übrigen Kennzahlen noch den Dashboard-Aufbau blockieren.
  stats([tile("Mitgliederdienste",members,"members","Aktive Mitglieder"),tile("Bekleidung",(c.clothing||[]).length,"clothing","Einträge"),tile("Tickets","Laden …","supportAdmin","Support öffnen")]);
  Promise.resolve().then(async()=>{
   try{
    const client=db();
    if(!client?.functions?.invoke) throw new Error("Supabase-Funktionen sind nicht verfügbar.");
    const {data,error}=await client.functions.invoke("support-admin",{body:{action:"list",status:null}});
    if(error) throw error;
    const count=Array.isArray(data?.tickets)?data.tickets.filter(t=>!["geschlossen","geloest"].includes(t.status)).length:"Öffnen";
    stats([tile("Mitgliederdienste",members,"members","Aktive Mitglieder"),tile("Bekleidung",(c.clothing||[]).length,"clothing","Einträge"),tile("Tickets",count,"supportAdmin","Support öffnen")]);
   }catch(e){console.warn("Dashboard-Ticketanzahl:",e);}
  });
  return;
 }
 if(["jf_wart","jf_stellvertreter"].includes(r)){
  const {data,error}=await db().from("attendance_correction_requests").select("id").eq("status","pending");
  stats([tile("Mitgliederdienste",members,"members","Aktive Mitglieder"),tile("Korrekturanfragen",error?"–":(data||[]).length,"attendance","Offene Anfragen")]);
  return;
 }
 stats([tile("Mitgliederdienste",members,"members","Aktive Mitglieder")]);
}
async function render(){const events=future();upcoming(events);const personal=["member","erziehungsberechtigte","jugendsprecher","stv_jugendsprecher","sonstige_funktion"].includes(role());const panel=$("dashboardLatestMessagesPanel");if(panel)panel.classList.toggle("hidden",!personal);try{if(personal)await personalDashboard();else await staffDashboard();}catch(e){console.error("Dashboard:",e);const root=$("dashboardLatestMessages");if(root)root.textContent="Dashboard-Daten konnten nicht vollständig geladen werden: "+e.message;}}
function init(o={}){db=o.getSupabase||db;role=o.getRole||role;user=o.getUser||user;cache=o.getCache||cache;go=o.showPage||go;}
window.JUVIS_DASHBOARD_UI={init,render};
})();
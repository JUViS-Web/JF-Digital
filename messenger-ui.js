(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  let getSupabase=()=>null, getUser=()=>null, getRole=()=>"";
  let directory=[], conversations=[], groups=[], activeId=null, activeType=null, activeMeta=null, liveChannel=null;
  const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function client(){
    const instance=getSupabase?.();
    if(!instance || typeof instance.from!=="function" || typeof instance.rpc!=="function"){
      throw new Error("Die Supabase-Verbindung ist noch nicht bereit. Bitte erneut anmelden und den Chat aktualisieren.");
    }
    return instance;
  }
  const roleNames={admin:"Administrator",jf_wart:"Jugendfeuerwehrwart",jf_stellvertreter:"Stellvertreter Jugendfeuerwehrwart",betreuer:"Betreuer",jugendsprecher:"Jugendsprecher",stv_jugendsprecher:"Stellvertreter Jugendsprecher",member:"Mitglied",erziehungsberechtigte:"Erziehungsberechtigte",sonstige_funktion:"Sonstige Funktion",leader:"Betreuer"};
  const dateTime=value=>value?new Date(value).toLocaleString("de-DE",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}):"";
  function setCreateMode(mode){
    const direct=mode!=="group";
    $("messengerDirectCreatePanel")?.classList.toggle("hidden",!direct);
    $("messengerGroupCreatePanel")?.classList.toggle("hidden",direct);
    document.querySelectorAll("[data-messenger-create-mode]").forEach(button=>{
      const active=button.dataset.messengerCreateMode===(direct?"direct":"group");
      button.classList.toggle("active",active);
      button.setAttribute("aria-selected",String(active));
    });
    $("messengerCreateTitle").textContent=direct?"Neuen Einzelchat starten":"Gruppenchat erstellen";
    if(direct)setTimeout(()=>$("messengerDirectorySearch")?.focus(),80);
    else setTimeout(()=>$("messengerGroupTitle")?.focus(),80);
  }
  function openCreateDialog(mode="direct"){
    const overlay=$("messengerCreateOverlay");if(!overlay)return;
    overlay.classList.remove("hidden");overlay.setAttribute("aria-hidden","false");
    document.body.classList.add("messenger-dialog-open");setCreateMode(mode);
  }
  function closeCreateDialog(){
    const overlay=$("messengerCreateOverlay");if(!overlay)return;
    overlay.classList.add("hidden");overlay.setAttribute("aria-hidden","true");
    document.body.classList.remove("messenger-dialog-open");
  }
  function renderDirectory(){
    const host=$("messengerDirectory"); if(!host)return;
    const q=($("messengerDirectorySearch")?.value||"").trim().toLocaleLowerCase("de");
    const items=directory.filter(p=>(p.display_name+" "+(roleNames[p.role]||p.role)).toLocaleLowerCase("de").includes(q));
    host.innerHTML=items.map(p=>'<button type="button" class="messenger-person" data-chat-user="'+esc(p.user_id)+'"><span class="messenger-avatar">'+esc((p.display_name||"?").trim().charAt(0).toUpperCase())+'</span><span><b>'+esc(p.display_name)+'</b><small>'+esc(roleNames[p.role]||p.role)+'</small></span><span class="messenger-person-plus">＋</span></button>').join("")||'<p class="muted tiny">Keine passenden Nutzer gefunden.</p>';
    const picker=$("messengerGroupMembers");
    if(picker){
      const selected=new Set([...picker.querySelectorAll('input:checked')].map(x=>x.value));
      picker.innerHTML=directory.map(p=>'<label class="messenger-group-person"><input type="checkbox" value="'+esc(p.user_id)+'" '+(selected.has(p.user_id)?"checked":"")+'><span>'+esc(p.display_name)+'</span><small>'+esc(roleNames[p.role]||p.role)+'</small></label>').join("")||'<p class="muted tiny">Keine weiteren Nutzer verfügbar.</p>';
    }
  }
  function renderConversations(){
    const host=$("messengerConversationList"); if(!host)return;
    host.innerHTML=conversations.map(c=>'<button type="button" class="messenger-conversation '+(activeType==="direct"&&c.conversation_id===activeId?"active":"")+'" data-chat-id="'+esc(c.conversation_id)+'"><span class="messenger-avatar">'+esc((c.other_user_name||"?").trim().charAt(0).toUpperCase())+'</span><span class="messenger-conversation-copy"><b>'+esc(c.other_user_name)+'</b><small>'+esc(c.last_message||roleNames[c.other_user_role]||"Neue Unterhaltung")+'</small></span><span class="messenger-conversation-meta"><small>'+esc(dateTime(c.last_message_at))+'</small>'+(Number(c.unread_count)>0?'<i>'+esc(c.unread_count)+'</i>':"")+'</span></button>').join("")||'<p class="muted tiny">Noch keine Einzelchats.</p>';
    const groupHost=$("messengerGroupList");
    if(groupHost)groupHost.innerHTML=groups.map(g=>'<button type="button" class="messenger-conversation '+(activeType==="group"&&g.group_id===activeId?"active":"")+'" data-group-id="'+esc(g.group_id)+'"><span class="messenger-avatar">#</span><span class="messenger-conversation-copy"><b>'+esc(g.title)+'</b><small>'+esc(g.last_message||"Gruppenchat · "+g.member_count+" Mitglieder")+'</small></span><span class="messenger-conversation-meta"><small>'+esc(dateTime(g.last_message_at))+'</small>'+(Number(g.unread_count)>0?'<i>'+esc(g.unread_count)+'</i>':"")+'</span></button>').join("")||'<p class="muted tiny">Noch keine Gruppen.</p>';
  }
  async function loadDirectory(){
    const {data,error}=await client().rpc("chat_user_directory"); if(error)throw error;
    directory=data||[]; renderDirectory();
  }
  async function loadConversations(){
    const [direct,group]=await Promise.all([
      client().rpc("chat_list_conversations"),
      client().rpc("chat_list_groups")
    ]);
    if(direct.error)throw direct.error; if(group.error)throw group.error;
    conversations=direct.data||[]; groups=group.data||[]; renderConversations();
    if(activeId)activeMeta=(activeType==="group"?groups.find(x=>x.group_id===activeId):conversations.find(x=>x.conversation_id===activeId))||activeMeta;
  }
  async function load(){
    if(!liveChannel&&getSupabase?.())subscribeLive();
    const host=$("messengerConversationList"); if(host)host.innerHTML='<p class="muted">Chat wird geladen …</p>';
    try{
      await Promise.all([loadDirectory(),loadConversations()]);
      const params=new URLSearchParams(window.location.search);
      const chatId=params.get("chat_id");
      const chatType=params.get("chat_type")==="group"?"group":"direct";
      if(params.get("page")==="messenger"&&chatId){
        const exists=chatType==="group"
          ?groups.some(item=>item.group_id===chatId)
          :conversations.some(item=>item.conversation_id===chatId);
        if(exists){
          await openConversation(chatId,null,chatType);
          params.delete("chat_id");
          params.delete("chat_type");
          const cleanUrl=window.location.pathname+(params.toString()?"?"+params.toString():"")+window.location.hash;
          history.replaceState({}, "", cleanUrl);
        }
      }
    }catch(error){if(host)host.textContent="Chat konnte nicht geladen werden: "+error.message;}
  }
  async function loadMessages(){
    if(!activeId)return;
    const host=$("messengerMessageList");
    if(!host)return;
    const table=activeType==="group"?"chat_group_messages":"chat_messages";
    const fk=activeType==="group"?"group_id":"conversation_id";
    const {data,error}=await client().from(table).select("id,sender_id,body,created_at").eq(fk,activeId).order("created_at",{ascending:true}).limit(300);
    if(error){host.textContent="Nachrichten konnten nicht geladen werden: "+error.message;return;}
    host.innerHTML=(data||[]).map(m=>'<article class="messenger-bubble '+(m.sender_id===getUser()?.id?"mine":"theirs")+'"><p>'+esc(m.body).replace(/\n/g,"<br>")+'</p><time>'+esc(dateTime(m.created_at))+'</time></article>').join("")||'<p class="muted tiny messenger-no-messages">Noch keine Nachrichten. Schreibe die erste Nachricht.</p>';
    host.scrollTop=host.scrollHeight;
  }
  async function markRead(){
    if(!activeId)return;
    const rpc=activeType==="group"?"chat_mark_group_read":"chat_mark_read";
    const args=activeType==="group"?{p_group_id:activeId}:{p_conversation_id:activeId};
    const {error}=await client().rpc(rpc,args); if(error)console.warn("Chat-Lesestatus:",error.message);
  }
  async function loadGroupMemberControls(){
    const button=$("messengerManageGroupButton"), panel=$("messengerGroupManage");
    if(!button||!panel||activeType!=="group"){button?.classList.add("hidden");panel?.classList.add("hidden");return;}
    const {data,error}=await client().rpc("chat_get_group_members",{p_group_id:activeId});
    if(error){$("messengerGroupManageStatus").textContent="Mitglieder konnten nicht geladen werden: "+error.message;button.classList.add("hidden");return;}
    const current=new Set((data||[]).map(x=>x.user_id));
    const canManage=Boolean(data?.[0]?.can_manage);
    button.classList.toggle("hidden",!canManage);
    const host=$("messengerGroupManageMembers");
    if(host)host.innerHTML=directory.map(p=>'<label class="messenger-group-person"><input type="checkbox" value="'+esc(p.user_id)+'" '+(current.has(p.user_id)?"checked":"")+'><span>'+esc(p.display_name)+'</span><small>'+esc(roleNames[p.role]||p.role)+'</small></label>').join("")||'<p class="muted tiny">Keine weiteren Nutzer verfügbar.</p>';
    $("messengerGroupManageStatus").textContent=(data||[]).length+" Gruppenmitglieder.";
  }
  async function saveGroupMembers(){
    if(activeType!=="group")return;
    const ids=[...$("messengerGroupManageMembers").querySelectorAll("input:checked")].map(x=>x.value);
    const button=$("messengerSaveGroupMembers");button.disabled=true;
    try{
      const {error}=await client().rpc("chat_set_group_members",{p_group_id:activeId,p_member_ids:ids});
      if(error)throw error;
      $("messengerGroupManageStatus").textContent="Gruppenmitglieder wurden gespeichert.";
      await loadGroupMemberControls();await loadConversations();
    }catch(error){$("messengerGroupManageStatus").textContent="Änderung fehlgeschlagen: "+error.message;}
    finally{button.disabled=false;}
  }
  async function openConversation(id,meta,type="direct"){
    activeId=id; activeType=type;
    activeMeta=meta||(type==="group"?groups.find(x=>x.group_id===id):conversations.find(x=>x.conversation_id===id))||null;
    $("messengerEmpty")?.classList.add("hidden"); $("messengerActiveChat")?.classList.remove("hidden");
    $("messengerLayout")?.classList.add("chat-selected");
    $("messengerChatName").textContent=type==="group"?(activeMeta?.title||"Gruppenchat"):(activeMeta?.other_user_name||"Unterhaltung");
    $("messengerChatRole").textContent=type==="group"?"Gruppenchat · "+(activeMeta?.member_count||"")+" Mitglieder":(roleNames[activeMeta?.other_user_role]||"JUVIS-Nutzer");
    $("messengerManageGroupButton")?.classList.toggle("hidden",type!=="group");
    $("messengerGroupManage")?.classList.add("hidden");
    $("messengerGroupManageStatus").textContent="";
    $("messengerStatus").textContent="";
    renderConversations(); await markRead(); await loadMessages(); await loadConversations();
    if(type==="group")await loadGroupMemberControls();
  }
  async function startConversation(userId){
    closeCreateDialog();
    try{
      const {data,error}=await client().rpc("chat_start_direct_conversation",{p_other_user_id:userId}); if(error)throw error;
      await loadConversations();
      const meta=conversations.find(c=>c.conversation_id===data)||directory.find(p=>p.user_id===userId);
      await openConversation(data,meta?.other_user_name?meta:{conversation_id:data,other_user_name:meta?.display_name||"Unterhaltung",other_user_role:meta?.role||""},"direct");
    }catch(error){$("messengerStatus").textContent="Chat konnte nicht gestartet werden: "+error.message;}
  }
  async function createGroup(event){
    event.preventDefault();
    const title=$("messengerGroupTitle").value.trim();
    const memberIds=[...$("messengerGroupMembers").querySelectorAll("input:checked")].map(x=>x.value);
    const button=$("messengerCreateGroupButton"); button.disabled=true;
    try{
      const {data,error}=await client().rpc("chat_create_group",{p_title:title,p_member_ids:memberIds}); if(error)throw error;
      $("messengerGroupTitle").value=""; $("messengerGroupMembers").querySelectorAll("input").forEach(x=>x.checked=false);closeCreateDialog();
      $("messengerGroupCreateStatus").textContent="Gruppe wurde erstellt.";
      await loadConversations(); const group=groups.find(g=>g.group_id===data)||{group_id:data,title};
      await openConversation(data,group,"group");
    }catch(error){$("messengerGroupCreateStatus").textContent="Gruppe konnte nicht erstellt werden: "+error.message;}
    finally{button.disabled=false;}
  }
  async function send(event){
    event.preventDefault(); if(!activeId)return;
    const input=$("messengerMessageInput"),button=$("messengerSendButton"),body=input.value.trim(); if(!body)return;
    button.disabled=true; $("messengerStatus").textContent="Wird gesendet …";
    try{
      const row=activeType==="group"?{group_id:activeId,sender_id:getUser()?.id,body}:{conversation_id:activeId,sender_id:getUser()?.id,body};
      const {error}=await client().from(activeType==="group"?"chat_group_messages":"chat_messages").insert(row);
      if(error)throw error;
      input.value=""; $("messengerStatus").textContent=""; await loadMessages(); await loadConversations();
    }catch(error){$("messengerStatus").textContent="Nachricht konnte nicht gesendet werden: "+error.message;}
    finally{button.disabled=false;input.focus();}
  }
  function subscribeLive(){
    const supabase = client();
    if(liveChannel)supabase.removeChannel(liveChannel);
    liveChannel=supabase.channel("juvis-messenger-live")
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"chat_messages"},async payload=>{
        await loadConversations();
        if(activeType==="direct"&&payload.new?.conversation_id===activeId){if(payload.new.sender_id!==getUser()?.id)await markRead();await loadMessages();}
      })
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"chat_group_messages"},async payload=>{
        await loadConversations();
        if(activeType==="group"&&payload.new?.group_id===activeId){if(payload.new.sender_id!==getUser()?.id)await markRead();await loadMessages();}
      }).subscribe(status=>{if(status==="CHANNEL_ERROR")console.warn("JUVIS Chat-Realtime-Verbindung fehlgeschlagen.");});
  }
  function init(options={}){
    getSupabase=options.getSupabase||getSupabase; getUser=options.getUser||getUser; getRole=options.getRole||getRole;
    $("messengerDirectorySearch")?.addEventListener("input",renderDirectory);
    $("messengerNewChatButton")?.addEventListener("click",()=>openCreateDialog("direct"));
    $("messengerCreateClose")?.addEventListener("click",closeCreateDialog);
    $("messengerCreateOverlay")?.addEventListener("click",event=>{if(event.target.id==="messengerCreateOverlay")closeCreateDialog();});
    document.querySelectorAll("[data-messenger-create-mode]").forEach(button=>button.addEventListener("click",()=>setCreateMode(button.dataset.messengerCreateMode)));
    document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!$("messengerCreateOverlay")?.classList.contains("hidden"))closeCreateDialog();});
    $("messengerDirectory")?.addEventListener("click",event=>{const b=event.target.closest("[data-chat-user]");if(b)startConversation(b.dataset.chatUser);});
    $("messengerConversationList")?.addEventListener("click",event=>{const b=event.target.closest("[data-chat-id]");if(b)openConversation(b.dataset.chatId,null,"direct");});
    $("messengerGroupList")?.addEventListener("click",event=>{const b=event.target.closest("[data-group-id]");if(b)openConversation(b.dataset.groupId,null,"group");});
    $("messengerGroupForm")?.addEventListener("submit",createGroup);
    $("messengerManageGroupButton")?.addEventListener("click",()=>{$("messengerGroupManage")?.classList.toggle("hidden");});
    $("messengerSaveGroupMembers")?.addEventListener("click",saveGroupMembers);
    $("messengerSendForm")?.addEventListener("submit",send);
    $("refreshMessenger")?.addEventListener("click",load);
    $("messengerRefreshChat")?.addEventListener("click",async()=>{await loadMessages();await loadConversations();});
    $("messengerBack")?.addEventListener("click",()=>{$("messengerLayout")?.classList.remove("chat-selected");});
  }
  window.JUVIS_MESSENGER_UI={init,load};
})();

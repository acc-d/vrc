/* =====================================================================
   VRC · Mi equipo (perfil): tablón privado y gestión del team manager
   Los permisos los comprueba Supabase (equipos-tablon-gestion.sql); aquí
   solo se muestran u ocultan los botones.
   ===================================================================== */
const TEAM_BOARD_POLL_MS=15000;
let teamHub={key:'',teamId:null,messages:[],groupUrl:'',failed:false,signature:''};

function myTeam(){
  if(!currentUser)return null;
  return myDirectedTeam()||embeddedTeamsData.find(t=>(t.members||[]).some(m=>m.pilot_id&&m.pilot_id===currentUser.id))||null;
}
function isMyTeamManager(team){return !!team&&!!currentUser&&team.director?.pilot_id===currentUser.id}

function renderTeamHub(){
  const box=$('profileTeamHub'); if(!box)return;
  const team=myTeam();
  if(!team){box.innerHTML='';teamHub={key:'',teamId:null,messages:[],groupUrl:'',failed:false,signature:''};return}
  const manager=isMyTeamManager(team),key=`${currentUser.id}:${team.id}:${manager}`;
  // Solo se rehace al cambiar de equipo o de cargo: así no se pierde un mensaje a medio escribir.
  if(teamHub.key!==key||!$('teamBoardList')){
    teamHub={key,teamId:team.id,messages:[],groupUrl:'',failed:false,signature:''};
    box.innerHTML=`<div class="team-board">
        <div class="manager-head"><b>💬 Tablón del equipo</b><span id="teamGroupLink"></span></div>
        <div class="team-board-list" id="teamBoardList"><p class="empty">Cargando mensajes...</p></div>
        <div class="team-board-form"><textarea id="teamBoardInput" maxlength="1000" rows="2" aria-label="Mensaje para el equipo" placeholder="${escHtml(t('Escribe a tu equipo: entrenos, estrategia, avisos...'))}"></textarea><button class="mini-btn primary" id="teamBoardSend" onclick="sendTeamMessage()">Enviar</button></div>
        <small class="team-board-note">Solo lo ven los miembros del equipo.</small>
      </div>
      ${manager?`<details class="team-manage" id="teamManage"><summary>⚙ Gestionar equipo</summary><div id="teamManageBody"></div></details>`:''}`;
    if(manager)$('teamManage').addEventListener('toggle',e=>{if(e.target.open)renderTeamManage()});
  }else if(manager&&$('teamManage').open)renderTeamMembersAdmin(team);
  loadTeamBoard();
}

async function loadTeamBoard(){
  const teamId=teamHub.teamId; if(teamId==null)return;
  const [msgs,pins,priv]=await Promise.all([
    supabaseClient.from('team_messages').select('*').eq('team_id',teamId).eq('pinned',false).order('created_at',{ascending:false}).limit(50),
    supabaseClient.from('team_messages').select('*').eq('team_id',teamId).eq('pinned',true).order('created_at',{ascending:false}).limit(20),
    supabaseClient.from('team_private').select('group_url').eq('team_id',teamId).maybeSingle()
  ]);
  if(teamHub.teamId!==teamId)return;
  const error=msgs.error||pins.error;
  if(error)console.warn('team_messages:',error.message);
  teamHub.failed=!!error;
  if(!error)teamHub.messages=[...(pins.data||[]),...(msgs.data||[])];
  if(!priv.error)teamHub.groupUrl=priv.data?.group_url||'';
  paintTeamBoard();
}
function paintTeamBoard(){
  const list=$('teamBoardList'),link=$('teamGroupLink'); if(!list)return;
  const signature=JSON.stringify([teamHub.failed,teamHub.groupUrl,teamHub.messages.map(m=>[m.id,m.pinned])]);
  if(signature===teamHub.signature)return;
  teamHub.signature=signature;
  link.innerHTML=/^https:\/\//i.test(teamHub.groupUrl)?`<a class="mini-btn primary" href="${escHtml(teamHub.groupUrl)}" target="_blank" rel="noopener noreferrer">Abrir grupo del equipo</a>`:'';
  if(teamHub.failed){list.innerHTML='<p class="empty">El tablón no está disponible ahora mismo.</p>';return}
  const manager=isMyTeamManager(myTeam());
  list.innerHTML=teamHub.messages.map(m=>{
    const when=new Date(m.created_at).toLocaleString(uiLocale(),{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
    const mine=m.author_id===currentUser?.id,id=escHtml(m.id);
    return `<div class="team-msg${m.pinned?' pinned':''}">${avatarHtml(pilotPhoto(m.author_id,m.author_name),m.author_name,'pilot-photo sm')}
      <div class="team-msg-main"><div class="team-msg-head"><b data-i18n-skip>${escHtml(m.author_name||'Piloto')}</b><small>${escHtml(when)}</small>${m.pinned?'<span class="chip ok">📌 Fijado</span>':''}</div>
      <p data-i18n-skip>${escHtml(m.body)}</p></div>
      <span class="request-actions">${manager?`<button class="mini-btn" onclick="pinTeamMessage('${id}',${!m.pinned})">${m.pinned?'Desfijar':'Fijar'}</button>`:''}${manager||mine?`<button class="mini-btn danger" onclick="deleteTeamMessage('${id}')">Borrar</button>`:''}</span></div>`;
  }).join('')||'<p class="empty">Todavía no hay mensajes. ¡Escribe el primero!</p>';
}
async function sendTeamMessage(){
  const input=$('teamBoardInput'),btn=$('teamBoardSend'),body=input.value.trim();
  if(!body)return toast('Escribe un mensaje.');
  btn.disabled=true;
  try{await accRpc('post_team_message',{p_team_id:Number(teamHub.teamId),p_body:body});input.value='';await loadTeamBoard()}
  catch(e){toast(e.message)}
  finally{btn.disabled=false}
}
async function deleteTeamMessage(id){
  if(!confirm('¿Borrar este mensaje?'))return;
  try{await accRpc('delete_team_message',{p_message_id:id});await loadTeamBoard()}catch(e){toast(e.message)}
}
async function pinTeamMessage(id,pinned){
  try{await accRpc('pin_team_message',{p_message_id:id,p_pinned:pinned});await loadTeamBoard()}catch(e){toast(e.message)}
}
setInterval(()=>{if(teamHub.teamId!=null&&!document.hidden&&$('profile')?.classList.contains('active'))loadTeamBoard()},TEAM_BOARD_POLL_MS);

/* ---------- Gestión (solo team manager) ---------- */
function renderTeamManage(){
  const team=myDirectedTeam(),box=$('teamManageBody'); if(!team||!box)return;
  const social=label=>(team.social_links||[]).find(l=>l.label===label)?.url||'';
  box.innerHTML=`<h4>Pilotos</h4><div id="teamMembersAdmin"></div>
    <h4>Ficha del equipo</h4><div class="form-grid">
      <div class="field full"><label>Logo</label><div class="image-field" id="tmLogoField"></div></div>
      <div class="field"><label>Sede</label><input id="tmSede" maxlength="120" value="${escHtml(team.sede||'')}"></div>
      <div class="field"><label>Creación</label><input id="tmCreacion" maxlength="60" value="${escHtml(team.creacion||'')}"></div>
      <div class="field full"><label>Enlace del grupo (Discord, WhatsApp...) · solo lo ve el equipo</label><input id="tmGroup" type="url" maxlength="300" placeholder="https://" value="${escHtml(teamHub.groupUrl)}"></div>
      ${TEAM_SOCIALS.map(([label,ph])=>`<div class="field"><label>${label}</label><input type="url" data-team-social="${label}" placeholder="${ph}" value="${escHtml(social(label))}"></div>`).join('')}
    </div>
    <div class="form-actions"><button class="submit-btn" id="tmSave" onclick="saveMyTeam()">Guardar equipo</button></div>
    <p class="admin-help">Para cambiar el nombre, la licencia o el palmarés, contacta con administración.</p>`;
  renderImageField('tmLogoField','logo',team.logo||'');
  renderTeamMembersAdmin(team);
}
function renderTeamMembersAdmin(team){
  const box=$('teamMembersAdmin'); if(!box)return;
  box.innerHTML=(team.members||[]).map(m=>{
    const boss=m.pilot_id&&m.pilot_id===team.director?.pilot_id,args=`'${escHtml(m.pilot_id||'')}','${jsArg(m.name)}'`;
    return `<div class="request-row"><span class="request-who">${avatarHtml(pilotPhoto(m.pilot_id,m.name),m.name,'pilot-photo sm')}<b data-i18n-skip>${escHtml(m.name)}</b></span><span class="request-actions">${boss?'<span class="chip ok">Team manager</span>':m.pilot_id?`<button class="mini-btn" onclick="transferMyTeam(${args})">Hacer team manager</button><button class="mini-btn danger" onclick="removeTeamMember(${args})">Quitar</button>`:'<small>Sin cuenta vinculada</small>'}</span></div>`;
  }).join('')||'<p class="empty">Todavía no hay pilotos en el equipo.</p>';
}
async function saveMyTeam(){
  const team=myDirectedTeam(); if(!team)return;
  const links=[...document.querySelectorAll('#teamManageBody [data-team-social]')].map(i=>({label:i.dataset.teamSocial,url:i.value.trim()})).filter(s=>s.url);
  const bad=links.find(s=>!/^https?:\/\/\S+$/i.test(s.url));
  if(bad)return toast(`El enlace de ${bad.label} debe empezar por https://`);
  const group=val('tmGroup');
  if(group&&!/^https:\/\/\S+$/i.test(group))return toast('El enlace del grupo debe empezar por https://');
  const btn=$('tmSave');btn.disabled=true;
  try{
    const logo=await readImageField('tmLogoField','logo');
    await accRpc('update_my_team',{p_team_id:Number(team.id),p_logo:logo,p_sede:val('tmSede'),p_creacion:val('tmCreacion'),p_social:links,p_group_url:group});
    toast('Equipo actualizado.');
    await afterTeamChange();
  }catch(e){toast(e.message)}
  finally{btn.disabled=false}
}
async function removeTeamMember(pilotId,name){
  const team=myDirectedTeam(); if(!team||!confirm(`¿Quitar a ${name} del equipo?`))return;
  try{await accRpc('remove_team_member',{p_team_id:Number(team.id),p_pilot_id:pilotId});toast('Piloto quitado del equipo.');await afterTeamChange()}catch(e){toast(e.message)}
}
async function transferMyTeam(pilotId,name){
  const team=myDirectedTeam(); if(!team||!confirm(`¿Ceder el equipo a ${name}? Dejarás de ser team manager y no podrás deshacerlo tú.`))return;
  try{await accRpc('transfer_team',{p_team_id:Number(team.id),p_pilot_id:pilotId});toast('Has cedido el cargo de team manager.');await afterTeamChange()}catch(e){toast(e.message)}
}

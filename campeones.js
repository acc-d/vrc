/* =====================================================================
   VRC · Salón de campeones
   Página pública con una vitrina por campeón (foto del coche, piloto y
   coche), por temporada. Se rellena a mano en Panel admin → Campeones.
   Necesita la tabla champions (campeones.sql).
   ===================================================================== */
const CHAMPION_SEASONS=[2026,2027]; // siempre visibles, aunque estén vacías
let championsState={list:[],season:null};
let adminChampionsList=[];

async function fetchChampions(){
  const {data,error}=await supabaseClient.from('champions').select('*').order('season',{ascending:false}).order('position',{ascending:true}).order('created_at',{ascending:true});
  if(error)throw error;
  return data||[];
}

/* ---------- Página pública ---------- */
async function loadChampionsPage(){
  const box=$('championsContent'); if(!box)return;
  if(!championsState.list.length)box.innerHTML=loadingBlock('Cargando campeones...');
  try{championsState.list=await fetchChampions()}
  catch(e){console.warn('champions:',e.message);box.innerHTML=loadingBlock('No se pudieron cargar los campeones. Inténtalo de nuevo en un momento.');return}
  renderChampions();
}
function setChampionsSeason(year){championsState.season=year;renderChampions()}
function championCase(c){
  return `<article class="vitrina">
    <div class="vitrina-glass">${c.image_url?`<img src="${escHtml(c.image_url)}" alt="${escHtml(c.car)}" loading="lazy" onerror="this.remove()">`:''}<span class="vitrina-cup" aria-hidden="true">🏆</span></div>
    <div class="vitrina-plate"><span class="vitrina-cat" data-i18n-skip>${escHtml(c.category)}</span><b data-i18n-skip>${escHtml(c.pilot)}</b><small data-i18n-skip>${escHtml(c.car)}</small></div>
  </article>`;
}
function renderChampions(){
  const box=$('championsContent'); if(!box)return;
  const list=championsState.list;
  const seasons=[...new Set([...CHAMPION_SEASONS,...list.map(c=>c.season)])].sort((a,b)=>a-b);
  // Al entrar: la temporada más reciente que ya tenga campeones.
  if(!seasons.includes(championsState.season))championsState.season=list.length?Math.max(...list.map(c=>c.season)):seasons[0];
  const groups=new Map();
  list.filter(c=>c.season===championsState.season).forEach(c=>{if(!groups.has(c.championship))groups.set(c.championship,[]);groups.get(c.championship).push(c)});
  box.innerHTML=`<div class="chip-row champ-seasons">${seasons.map(y=>`<button class="filter-chip${y===championsState.season?' active':''}" aria-pressed="${y===championsState.season}" onclick="setChampionsSeason(${y})">Temporada ${y}</button>`).join('')}</div>
    ${[...groups].map(([name,items])=>`<section class="vitrina-room"><h2 data-i18n-skip>${escHtml(name)}</h2><div class="vitrina-grid">${items.map(championCase).join('')}</div></section>`).join('')
      ||'<section class="vitrina-room vitrina-empty"><span aria-hidden="true">🏆</span><h2>Vitrinas por estrenar</h2><p>Todavía no hay campeones publicados de esta temporada.</p></section>'}`;
}

/* ---------- Administración ---------- */
async function adminChampions(){
  if(!adminGuard())return;
  const body=$('adminPanelBody');
  body.innerHTML=loadingBlock('Cargando campeones...');
  try{[adminChampionsList]=await Promise.all([fetchChampions(),adminLoadBase()])}
  catch(e){
    body.innerHTML=`<div class="admin-box"><h3>🏆 Campeones</h3><div class="admin-help">No se pudo leer la tabla <b>champions</b>: ${escHtml(e.message)}<br>Ejecuta el archivo <b>campeones.sql</b> en el SQL Editor de Supabase y vuelve a entrar.</div></div>`;
    return;
  }
  const options=items=>[...new Set(items.map(x=>x.nombre).filter(Boolean))].map(n=>`<option value="${escHtml(n)}">`).join('');
  const rows=adminChampionsList.map(c=>`<div class="admin-list-item"><span><b>${escHtml(c.pilot)}</b> · ${escHtml(c.car)}<br><small>${c.season} · ${escHtml(c.championship)} · ${escHtml(c.category)}${c.image_url?'':' · <b>Sin foto</b>'}</small></span>
    <span class="quick-pilot-actions"><button class="mini-btn primary" onclick="adminEditChampion('${escHtml(c.id)}')">Editar</button><button class="mini-btn danger" onclick="adminDeleteChampion('${escHtml(c.id)}')">Borrar</button></span></div>`).join('')||'<div class="admin-list-item"><span>Todavía no has añadido campeones.</span></div>';
  body.innerHTML=`<div class="team-admin-layout">
    <div class="admin-box">
      <h3>🏆 Añadir / editar campeón</h3>
      <div class="admin-help">Una vitrina por cada categoría ganada. Al guardar se ve en la web para todo el mundo. Las sugerencias salen de lo que ya tenéis creado, pero podéis escribir cualquier texto.</div>
      <input type="hidden" id="admWinnerEditing">
      <div class="form-grid">
        <div class="field"><label>Temporada</label><input id="admWinnerSeason" type="number" min="2000" max="2100" list="admWinnerSeasons"><datalist id="admWinnerSeasons">${CHAMPION_SEASONS.map(y=>`<option value="${y}">`).join('')}</datalist></div>
        <div class="field"><label>Orden dentro del campeonato</label><input id="admWinnerPosition" type="number" min="0" max="999"></div>
        <div class="field"><label>Campeonato</label><input id="admWinnerChampionship" maxlength="120" list="admWinnerChampionships"><datalist id="admWinnerChampionships">${options(adminState.championships)}</datalist></div>
        <div class="field"><label>Categoría</label><input id="admWinnerCategory" maxlength="80" list="admWinnerCategories" placeholder="Rally2, General..."><datalist id="admWinnerCategories">${options(adminState.categories)}</datalist></div>
        <div class="field"><label>Piloto</label><input id="admWinnerPilot" maxlength="120"></div>
        <div class="field"><label>Coche</label><input id="admWinnerCar" maxlength="120" list="admWinnerCars"><datalist id="admWinnerCars">${options(adminState.cars)}</datalist></div>
        <div class="field full"><label>Foto del coche</label><div class="image-field" id="admWinnerImage"></div></div>
      </div>
      <div class="form-actions"><button class="ghost-btn" onclick="adminFillChampionForm()">Nuevo</button><button class="submit-btn" id="admWinnerSave" onclick="adminSaveChampion()">Guardar campeón</button></div>
    </div>
    <div class="admin-box"><h3>Campeones añadidos</h3><div class="admin-list">${rows}</div></div>
  </div>`;
  adminFillChampionForm();
}
function adminFillChampionForm(c={}){
  $('admWinnerEditing').value=c.id||'';
  $('admWinnerSeason').value=c.season||CHAMPION_SEASONS[0];
  $('admWinnerPosition').value=c.position??0;
  $('admWinnerChampionship').value=c.championship||'';
  $('admWinnerCategory').value=c.category||'';
  $('admWinnerPilot').value=c.pilot||'';
  $('admWinnerCar').value=c.car||'';
  renderImageField('admWinnerImage','champion',c.image_url||'');
}
function adminEditChampion(id){
  const c=adminChampionsList.find(x=>x.id===id); if(!c)return;
  adminFillChampionForm(c);
  window.scrollTo({top:0,behavior:'smooth'});
  toast('Editando campeón. Guarda para aplicar cambios.');
}
async function adminSaveChampion(){
  const editing=val('admWinnerEditing');
  const payload={season:Number(val('admWinnerSeason')),position:Number(val('admWinnerPosition')||0),championship:val('admWinnerChampionship'),category:val('admWinnerCategory'),pilot:val('admWinnerPilot'),car:val('admWinnerCar')};
  if(!Number.isInteger(payload.season)||payload.season<2000||payload.season>2100)return toast('Escribe una temporada válida (ej. 2026).');
  if(!Number.isInteger(payload.position))return toast('El orden debe ser un número entero.');
  if(!payload.championship||!payload.category||!payload.pilot||!payload.car)return toast('Rellena campeonato, categoría, piloto y coche.');
  const btn=$('admWinnerSave');btn.disabled=true;
  try{
    payload.image_url=await readImageField('admWinnerImage','champion')||null;
    const table=supabaseClient.from('champions');
    // .select().single(): si los permisos bloquean el cambio, da error en vez de callar.
    const {error}=await (editing?table.update(payload).eq('id',editing):table.insert(payload)).select().single();
    if(error)throw error;
    toast(editing?'Campeón actualizado.':'Campeón añadido.');
    await adminChampions();
  }catch(e){toast(e.message)}
  finally{btn.disabled=false}
}
async function adminDeleteChampion(id){
  const c=adminChampionsList.find(x=>x.id===id);
  if(!c||!confirm(`¿Borrar la vitrina de ${c.pilot} (${c.category} ${c.season})?`))return;
  const {error}=await supabaseClient.from('champions').delete().eq('id',id);
  if(error)return toast(error.message);
  toast('Vitrina borrada.');adminChampions();
}

(function () {
  "use strict";
const {$,api,esc,count,duration,dateTime,debounce} = window.Noventia.modules["api"];
const {fillIcons,icon} = window.Noventia.modules["icons"];
const {badge,metric,table,empty,toast,pagination,errorNotice,clearNotice} = window.Noventia.modules["ui"];
const {initOrderImport} = window.Noventia.modules["order-import"];
const {initSheet} = window.Noventia.modules["sheet"];
const {initPerformance} = window.Noventia.modules["performance"];
const {initManagement} = window.Noventia.modules["management"];
const {initUsers,initSession}=window.Noventia.modules.users;

const {initWorkSheets}=window.Noventia.modules.workSheets;
const pages={trabajos:['Hojas de trabajo por persona','Hojas de trabajo'],trabajo:['Hoja de trabajo','Hoja de trabajo'],inicio:['Resumen del almacén','Resumen'],nuevo:['Cargar pedidos','Nuevo pedido'],pedidos:['Pedidos y hojas de pickeo','Pedidos'],hoja:['Hoja de pickeo','Pedido'],inventario:['Inventario por ubicación','Inventario'],personal:['Rendimiento del personal','Personal'],equipo:['Usuarios y organigrama','Usuarios'],config:['Configuración','Configuración']};
let current='inicio',ordersPage=1,ordersRequest=0;
const ctx={users:[],loadPeople:async()=>{ctx.users=(await api('/users')).users;},refreshDashboard:async()=>{try{await loadDashboard();}catch(error){toast(error.message,true);}}};
let imports,sheet,performancePage,management,usersPage,session;
const pagePermissions={trabajos:'orders.read',trabajo:'orders.read',inicio:'dashboard.read',nuevo:'orders.create',pedidos:'orders.read',hoja:'orders.read',inventario:'inventory.read',personal:'reports.read',equipo:'team.read',config:'config.manage'};
ctx.onSessionChanged=async()=>{await session.refresh();if(ctx.session.mode==='required'){$('printSheet').innerHTML='';return;}await ctx.loadPeople();await route();};
function synced(){$('lastSync').textContent='Guardado local · '+new Date().toLocaleTimeString('es-MX',{timeZone:'America/Mexico_City',hour:'2-digit',minute:'2-digit'});}
async function loadDashboard(){
  const data=await api('/dashboard'),s=data.states,open=(s.ready||0)+(s.in_progress||0)+(s.paused||0);
  $('warehouseSide').textContent=data.warehouse;$('openBadge').textContent=count(open);
  $('dashboardMetrics').innerHTML=metric('Pedidos abiertos',count(open),'Asignados o pendientes de asignar','clipboard')+metric('Completados hoy',count(data.completed_today),'Todas las piezas preparadas','check')+metric('Pickeos en curso',count(s.in_progress||0),'El equipo está preparando','clock')+metric('Claves en inventario',count(data.inventory?.products),'Ubicaciones y cajas registradas','boxes');
  $('stockWarning').hidden=!data.inventory?.unverified;
  $('recentOrders').innerHTML=data.open_orders.length?data.open_orders.map(o=>`<div class="order-preview"><span class="order-icon">${icon('clipboard')}</span><div class="order-info"><b>${esc(o.reference)}</b><small>${esc(o.assigned_name||'Sin asignar')} · ${count(o.requested)} piezas</small></div><div class="order-progress">${badge(o.status)}<small>${count(o.picked)} de ${count(o.requested)} piezas</small><meter class="progress" min="0" max="${o.requested||1}" value="${o.picked||0}" aria-label="Avance ${esc(o.reference)}"></meter></div><a class="icon-button" href="#hoja/${o.id}" aria-label="Abrir ${esc(o.reference)}">${icon('arrow')}</a></div>`).join(''):empty('Todo listo para el siguiente pedido','Carga un pedido para generar su hoja y asignarlo a tu equipo.','<a href="#nuevo" data-permission="orders.create" class="button secondary small">Cargar primer pedido →</a>');
  ctx.applyPermissions();synced();
}
async function loadOrders(page=ordersPage){
  ordersPage=page;const serial=++ordersRequest;
  const data=await api('/orders?'+new URLSearchParams({page,status:$('ordersStatus').value,q:$('ordersSearch').value}));
  if(serial!==ordersRequest)return;
  $('orderCount').textContent=count(data.total)+' pedidos';
  $('ordersTable').innerHTML=table(['Elegir','Pedido','Responsable','Estado','Avance de piezas','Faltantes','Tiempo activo','Creado',''],data.orders.map(o=>`<td>${ctx.workSheets.selectable(o)?'<input type="checkbox" data-work-select="'+o.id+'" aria-label="Seleccionar '+esc(o.reference)+'">':'—'}</td><td class="nowrap"><strong>${esc(o.reference)}</strong>${o.attempt>1||o.replaced_by?'<small class="muted block">Intento '+o.attempt+(o.replaced_by?' · Cancelado anteriormente':'')+'</small>':''}${o.work_id?'<small class="block"><a class="text-link" href="#trabajo/'+o.work_id+'">'+esc(o.work_reference)+'</a></small>':''}</td><td>${esc(o.assigned_name||'Sin asignar')}</td><td>${badge(o.status)}</td><td class="nowrap">${count(o.picked)} / ${count(o.requested)}<meter class="progress" min="0" max="${o.requested||1}" value="${o.picked||0}" aria-label="Avance ${esc(o.reference)}"></meter></td><td class="number-cell">${count(o.shortage)}</td><td class="number-cell">${duration(o.elapsed_seconds)}</td><td class="nowrap">${dateTime(o.created_at)}</td><td><a href="#hoja/${o.id}" class="button secondary small">Abrir →</a></td>`),'No hay pedidos con estos filtros.');
  ctx.workSheets.renderSelection(data.orders);
  pagination('ordersPagination',data,p=>loadOrders(p).catch(e=>toast(e.message,true)));synced();
}
ctx.reloadOrders=()=>loadOrders(1);
async function route(){
  clearNotice();await ctx.refreshSession();if(ctx.session.mode==='required')return;const [requested,id]=location.hash.slice(1).split('/');
  let page=pages[requested]?requested:'inicio';
  if(!ctx.can(pagePermissions[page])){toast('Tu perfil no permite abrir este apartado.',true);location.hash='inicio';return;}
  if(['hoja','trabajo'].includes(page)&&!/^[a-f0-9]{32}$/.test(id||'')){location.hash='pedidos';return;}
  current=page;
  document.querySelectorAll('.page').forEach(el=>el.hidden=el.id!=='page-'+page);
  document.querySelectorAll('.nav a').forEach(a=>a.classList.toggle('active',a.dataset.page===page||(page==='hoja'&&a.dataset.page==='pedidos')||(page==='trabajo'&&a.dataset.page==='trabajos')));
  $('pageTitle').textContent=pages[page][0];$('pageCrumb').textContent=pages[page][1];
  document.title=pages[page][1]+' · Noventia Picking';
  try {
    if(page==='inicio')await loadDashboard();
    else if(page==='nuevo'){await ctx.loadPeople();await ctx.workSheets.loadComposer();imports.load();}
    else if(page==='pedidos'){await ctx.workSheets.loadComposer();await loadOrders();}
    else if(page==='trabajos')await ctx.workSheets.loadList();
    else if(page==='trabajo')await ctx.workSheets.load(id);
    else if(page==='hoja'){await ctx.loadPeople();await sheet.load(id);}
    else if(page==='inventario')await management.loadInventory();
    else if(page==='personal')await performancePage.load();
    else if(page==='equipo')await usersPage.load();
    else if(page==='config')await management.loadSettings();
    ctx.applyPermissions();synced();
  } catch(error){errorNotice(error.message);}
}
$('ordersSearch').oninput=debounce(()=>loadOrders(1).catch(e=>toast(e.message,true)));
$('ordersStatus').onchange=()=>loadOrders(1).catch(e=>toast(e.message,true));
$('refresh').onclick=()=>route();

window.addEventListener('hashchange',route);
async function init(){
  fillIcons();
  try{
    session=initSession(ctx);await session.refresh();
    $('today').textContent=new Date().toLocaleDateString('es-MX',{timeZone:'America/Mexico_City',weekday:'short',day:'numeric',month:'short',year:'numeric'});
    if(ctx.session.mode!=='required')await ctx.loadPeople();ctx.workSheets=initWorkSheets(ctx);ctx.orderLifecycle=window.Noventia.modules.orderLifecycle.initOrderLifecycle(ctx);imports=initOrderImport(ctx);sheet=initSheet(ctx);performancePage=initPerformance(ctx);management=initManagement(ctx);usersPage=initUsers(ctx);
    $('boot').hidden=true;await route();
    setInterval(async()=>{
      if(document.hidden||$('modal').open)return;
      try{await ctx.refreshSession();if(ctx.session.mode==='required')return;if(current==='trabajo')await ctx.workSheets.refresh();else if(current==='trabajos')await ctx.workSheets.loadList();else if(current==='hoja')await sheet.refresh();else if(current==='inicio')await loadDashboard();else if(current==='pedidos')await loadOrders();ctx.applyPermissions();synced();}
      catch(error){errorNotice(error.message);}
    },20000);
  }catch(error){$('boot').textContent='No se pudo cargar el sistema. '+error.message;}
}
init();

window.Noventia.modules["app"]={};
})();

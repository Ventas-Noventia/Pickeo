(function () {
  'use strict';
  const {$,api,esc,count,dateTime}=window.Noventia.modules.api;
  const {table,empty,metric,modal,toast,positionMarkup,positionSource}=window.Noventia.modules.ui;
  const {RemoteClient,RemoteError,normalizeDetail,orderQuery}=window.Noventia.modules.remoteOrders;
  const {norm}=window.Noventia.modules.util;
  function initRemoteOrders(ctx){
    let client=null,list=null,imports={},busy=false,owner=null,serial=0,pasteSelected=null,lookupController=null;
    const settingKey='noventia_pedidos_conexion_v34';
    const stateLabel=status=>({paid:'Pagado',preparing:'En preparación',processing:'En proceso',cancelled:'Cancelado',canceled:'Cancelado',delivered:'Entregado',completed:'Completado'})[status]||status||'Sin estado';
    const statusPill=status=>`<span class="pill ${['paid','preparing'].includes(status)?'completed':'neutral'}">${esc(stateLabel(status))}</span>`;
    function notice(message,error=false){$('apiNotice').textContent=message;$('apiNotice').className='notice '+(error?'error':'info');$('apiNotice').hidden=!message;}
    function connected(){return Boolean(client?.connected);}
    function settings(){return {mode:$('apiMode').value,connector:$('apiConnector').value.trim(),detail:$('apiDetailPath').value.trim()};}
    function saveSettings(){try{sessionStorage.setItem(settingKey,JSON.stringify(settings()));}catch{}}
    function buttons(){
      document.querySelectorAll('#import-api button,#apiConnectForm input,#apiOrderId,#apiLookupType,#apiMode,#apiConnector,#apiDetailPath').forEach(el=>el.disabled=busy);
      $('apiCancelLookup').hidden=!busy||!lookupController;$('apiCancelLookup').disabled=!lookupController||lookupController.signal.aborted;
      $('apiRefresh').disabled=busy;$('apiDisconnect').hidden=!connected();$('apiConnect').textContent=busy?'Procesando…':connected()?'Conectar otra cuenta':'Conectar pedidos';
      $('apiQuickSubmit').textContent=busy?'Consultando…':'Consultar pedido';
      $('apiStatus').textContent=connected()?(client.automatic?'Conexión automática lista':'Conectado hasta '+new Date(client.expiresAt).toLocaleTimeString('es-MX',{timeZone:'America/Mexico_City',hour:'2-digit',minute:'2-digit'})):'Sin conexión';$('apiStatus').className='pill '+(connected()?'completed':'neutral');
      if(list&&$('apiPrev')){$('apiPrev').disabled=busy||!connected()||list.page<=1;$('apiNext').disabled=busy||!connected()||list.page>=list.pages;}
      $('apiConnector').disabled=busy||$('apiMode').value==='direct';
    }
    async function guard(){const session=await api('/session');if(!session.permissions.includes('orders.create'))throw new Error('Tu perfil no permite importar pedidos.');return session;}
    async function ensureConnection(signal){
      if(connected())return;
      if($('apiMode').value!=='connector')throw new Error('Conecta la cuenta en Configuración de la API para consultar pedidos.');
      client?.clear();client=new RemoteClient(settings());saveSettings();
      const result=await client.connectConfigured({signal});
      if(!result.configured)throw new Error('La conexión automática de pedidos aún no está configurada. Solicita al administrador que active el servicio o usa la conexión manual en Configuración de la API.');
    }
    async function run(fn,{lookup=false}={}){if(busy)return;busy=true;const currentOwner=owner;lookupController=lookup?new AbortController():null;buttons();notice('');try{await guard();await fn(lookupController?.signal);}catch(error){if(owner===currentOwner){notice(error.message,error.code!=='CANCELLED');if(error.status===401){list=null;imports={};renderList();}}}finally{lookupController=null;busy=false;buttons();}}
    async function refreshStatuses(){if(!list)return;const snapshot=list,currentOwner=owner,result=await api('/orders/remote/status',{method:'POST',body:{ids:snapshot.orders.map(order=>order.id)}});if(list===snapshot&&owner===currentOwner)imports=result.imports;}
    async function readPage(page=1){await ensureConnection();const current=++serial,data=await client.list(page);if(current!==serial)return;list=data;await refreshStatuses();renderList();}
    function renderList(){
      $('apiPagination').hidden=!list;
      if(!list){$('apiOrders').innerHTML=empty('Consulta por ID o folio del pedido','Escribe el order_number completo o usa Ver listado de pedidos para elegirlo.');$('apiPageInfo').textContent='Puedes consultar por ID o folio completo. El listado muestra folio, cliente y estado.';return;}
      const search=norm($('apiSearch').value),status=$('apiFilter').value,visible=list.orders.filter(order=>(!search||norm(order.id+' '+order.reference+' '+order.customer_name).includes(search))&&(!status||order.order_status===status));
      $('apiPageInfo').textContent=count(list.total)+' pedidos en la API · Página '+list.page+' de '+list.pages+'. Los filtros se aplican a esta página.';
      $('apiOrders').innerHTML=table(['Pedido','Cliente','Fecha','Estado del pedido','Pago','Hoja de pickeo',''],visible.map(order=>{
        const existing=imports[order.id];return `<td><b class="code">${esc(order.reference)}</b><small class="muted block">ID ${esc(order.id)}</small></td><td>${esc(order.customer_name||'Sin nombre')}</td><td>${Number.isFinite(Date.parse(order.placed_at))?esc(dateTime(Date.parse(order.placed_at)/1000)):'—'}</td><td>${statusPill(order.order_status)}</td><td>${statusPill(order.payment_status)}</td><td>${existing?`<a href="#hoja/${existing.id}" class="text-link">Abrir hoja existente →</a>`:'<span class="muted">Sin importar</span>'}</td><td><div class="actions"><button type="button" class="button secondary small" data-api-detail="${esc(order.id)}">Ver productos</button><button type="button" class="button ghost small" data-api-json="${esc(order.id)}">Pegar JSON</button></div></td>`;
      }),'No hay pedidos con estos filtros en la página actual.');
      $('apiOrders').querySelectorAll('[data-api-detail]').forEach(button=>button.onclick=()=>run(async()=>{const selected=list.orders.find(order=>order.id===button.dataset.apiDetail);try{await ensureConnection();const result=await client.detail(selected);await review(result.normalized,'api');}catch(error){openPaste(selected);throw error;}}));
      $('apiOrders').querySelectorAll('[data-api-json]').forEach(button=>button.onclick=()=>openPaste(list.orders.find(order=>order.id===button.dataset.apiJson)));
      $('apiPagination').innerHTML=`<span>${count(list.total)} pedidos · Página ${list.page} de ${list.pages}</span><button id="apiPrev" class="button secondary small" type="button">← Anterior</button><button id="apiNext" class="button secondary small" type="button">Siguiente →</button>`;
      $('apiPrev').onclick=()=>run(()=>readPage(list.page-1));$('apiNext').onclick=()=>run(()=>readPage(list.page+1));buttons();
    }
    async function review(detail,capture,retry={}){
      const status=(await api('/orders/remote/status',{method:'POST',body:{ids:[detail.external.id]}})).imports[detail.external.id];
      if(status?.can_retry&&retry[status.id]!==status.version){ctx.orderLifecycle.askExisting(status,confirmation=>run(()=>review(detail,capture,confirmation)));return;}
      if(status&&!status.can_retry){notice('Este pedido ya tiene una hoja guardada.');if(!await ctx.workSheets.offerExisting(status.id))location.hash='hoja/'+status.id;return;}
      const preview=await api('/orders/preview',{method:'POST',body:{payload:detail.payload}}),responsible=ctx.users.find(user=>user.id===Number($('orderPerson').value))?.name||'Sin responsable · modo opcional';
      modal('Revisar pedido '+detail.reference,`${Object.keys(retry).length?'<div class="notice warning">Nuevo intento confirmado: el pickeo anterior se canceló antes de iniciar y se conserva en el historial.</div>':''}<div class="api-detail-summary"><p><b>Cliente:</b> ${esc(detail.external.customer_name||'Sin nombre')}</p><p><b>Estado:</b> ${esc(stateLabel(detail.external.order_status))} · <b>Responsable:</b> ${esc(responsible)}</p><p class="muted small-copy">${capture==='api'?'Detalle consultado por ID en la API.':'Detalle cargado desde JSON proporcionado por el operador.'}</p></div><div class="metrics compact">${metric('Solicitadas',count(preview.requested))+metric('Asignables',count(preview.allocated))+metric('Faltantes',count(preview.shortage))+metric('Ubicaciones identificadas',count(preview.known_positions??preview.positions))}</div>${table(['SKU','Producto','Ubicación','Caja','En ubicación','Disponible','Cantidad en hoja','Fuente','Asignación'],preview.lines.slice(0,200).map(line=>`<td class="code"><b>${esc(line.sku)}</b></td><td>${esc(line.description)}</td><td>${positionMarkup(line,'location')}</td><td>${positionMarkup(line,'box')}</td><td class="number-cell">${line.stock_snapshot===null?'—':count(line.stock_snapshot)}</td><td class="number-cell">${line.available_snapshot===null?'—':count(line.available_snapshot)}</td><td class="number-cell"><b>${count(line.requested)}</b></td><td>${esc(positionSource(line))}</td><td><span class="pill ${line.stock_id?'completed':'partial'}">${line.stock_id?'Asignable':'Sin asignar'}</span>${line.issue?'<small class="muted block">'+esc(line.issue)+'</small>':''}</td>`))}${preview.lines.length>200?'<p class="muted small-copy">Se muestran 200 filas; se generará la hoja completa.</p>':''}<div class="notice ${preview.shortage?'warning':'info'}">${preview.shortage?'Las posiciones de referencia son informativas; sus piezas permanecen sin asignar.':'Las posiciones se asignarán con el inventario disponible al generar.'} La vista previa todavía no reserva piezas.</div><label class="check-line"><input type="checkbox" required><span>Revisé los códigos y cantidades y deseo generar esta hoja de pickeo.</span></label>`,async()=>{
        try{
          const result=await api('/orders',{method:'POST',body:{retry_cancelled:retry,...ctx.workSheets.creationData(),reference:detail.reference,payload:detail.payload,external:{...detail.external,capture},assigned_to:Number($('orderPerson').value)||null,source:'API Noventia'}});
          $('apiPastePanel').hidden=true;$('apiDetailJson').value='';ctx.refreshDashboard();toast(result.orders[0].shortage?'Hoja guardada. Hay piezas sin asignar.':'Pedido importado. Hoja y reservas guardadas.');location.hash='hoja/'+result.orders[0].id;ctx.workSheets.afterCreate(result.orders);
        }catch(error){if(error.status===409){await refreshStatuses();renderList();}throw error;}
      },'Generar hoja de pickeo',{wide:true});
    }
    function openPaste(selected=null){pasteSelected=selected?{...selected}:null;$('apiPasteTitle').textContent=selected?'Detalle JSON de '+selected.reference:'Detalle del pedido en JSON';$('apiDetailJson').value='';$('apiPastePanel').hidden=false;$('apiPastePanel').scrollIntoView({block:'center',behavior:'smooth'});$('apiDetailJson').focus();}
    $('apiQuickForm').onsubmit=event=>{event.preventDefault();run(async signal=>{
      const query=orderQuery($('apiOrderId').value,$('apiLookupType').value),body=query.kind==='id'?{ids:[query.value]}:{references:[query.value]};
      const statuses=await api('/orders/remote/status',{method:'POST',body});if(signal.aborted)throw new RemoteError('Consulta cancelada.',499,'CANCELLED');
      const existing=query.kind==='id'?statuses.imports[query.value]:statuses.references[query.value];
      if(existing&&!existing.can_retry){if(!await ctx.workSheets.offerExisting(existing.replaced_by||existing.id))location.hash='hoja/'+existing.id;return;}
      await ensureConnection(signal);
      const result=query.kind==='id'?await client.detailById(query.value,{signal}):await client.detailByReference(query.value,{signal,onProgress:progress=>notice(progress.page?'Buscando el folio… Página '+progress.page+' de '+progress.pages+'.':'Buscando el pedido por su folio…')});
      if(signal.aborted)throw new RemoteError('Consulta cancelada.',499,'CANCELLED');notice('Pedido encontrado. Revisa los productos antes de generar la hoja.');await review(result.normalized,'api');
    },{lookup:true});};
    $('apiCancelLookup').onclick=()=>{lookupController?.abort();$('apiCancelLookup').disabled=true;};
    $('apiConnectForm').onsubmit=event=>{event.preventDefault();const username=$('apiUsername').value,password=$('apiPassword').value;$('apiPassword').value='';run(async()=>{client?.clear();client=new RemoteClient(settings());saveSettings();await client.login(username,password);await readPage(1);notice('Conexión lista. Selecciona un pedido para revisar sus productos.');});};
    $('apiDisconnect').onclick=()=>run(async()=>{await client.logout();list=null;imports={};$('apiUsername').value='';$('apiPassword').value='';renderList();notice('Sesión del servicio de pedidos cerrada.');});
    $('apiRefresh').onclick=()=>run(()=>readPage(list?.page||1));
    $('apiSearch').oninput=$('apiFilter').onchange=renderList;
    for(const id of ['apiMode','apiConnector','apiDetailPath'])$(id).onchange=()=>{client?.clear();list=null;imports={};saveSettings();renderList();buttons();};
    $('apiPasteStandalone').onclick=()=>openPaste();$('apiPasteCancel').onclick=()=>{$('apiPastePanel').hidden=true;$('apiDetailJson').value='';};
    $('apiReviewJson').onclick=()=>run(async()=>{const value=$('apiDetailJson').value;if(value.length>12000000)throw new Error('El JSON supera 12 MB.');let raw;try{raw=JSON.parse(value);}catch{throw new Error('Pega un JSON válido del detalle del pedido.');}await review(normalizeDetail(raw,pasteSelected),'json');});
    try{const saved=JSON.parse(sessionStorage.getItem(settingKey)||'null');if(saved){$('apiMode').value=saved.mode==='direct'?'direct':'connector';$('apiConnector').value=typeof saved.connector==='string'?saved.connector:'http://127.0.0.1:4174/';$('apiDetailPath').value=typeof saved.detail==='string'?saved.detail:'orders/{id}';}}catch{}
    function load(){const next=String(ctx.session?.user?.id||'optional');if(owner!==next){lookupController?.abort();client?.clear();client=null;owner=next;list=null;imports={};serial++;$('apiPassword').value='';$('apiUsername').value='';$('apiOrderId').value='';$('apiLookupType').value='auto';$('apiDetailJson').value='';$('apiPastePanel').hidden=true;renderList();}else if(list){refreshStatuses().then(renderList).catch(error=>notice(error.message,true));}buttons();}
    setInterval(()=>{if(client&&client.expiresAt>0&&!client.connected&&!busy){const automatic=client.automatic;client.clear({preserveAutomatic:automatic});list=null;imports={};renderList();notice(automatic?'La conexión se renovará al consultar el siguiente pedido.':'La sesión de pedidos venció. Conecta de nuevo para continuar.');buttons();}},10000);
    renderList();buttons();return {load};
  }
  window.Noventia.modules.remoteOrdersUI={initRemoteOrders};
})();

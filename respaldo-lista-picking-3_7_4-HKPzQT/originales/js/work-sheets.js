(function(){
  'use strict';
  const {$,api,esc,count,dateTime,duration,csvDownload,debounce}=window.Noventia.modules.api;
  const {badge,metric,table,empty,toast,modal,personOptions,pagination,statusNames}=window.Noventia.modules.ui;
  const {renderOrderPrint,csvHeaders,orderCsvRows}=window.Noventia.modules.sheetDocument;
  function initWorkSheets(ctx){
    let current=null,active=null,owner=null,pageRows=[],listPage=1,listSerial=0,busy=false,selection=new Map();
    const assignedLabel=n=>count(n)+' '+(n===1?'pedido asignado':'pedidos asignados');
    const ownerKey=()=>String(ctx.session?.user?.id||'optional');
    const storageKey=()=>'noventia_work_draft_'+ownerKey();
    const canAppend=work=>ctx.can('orders.work')&&(!ctx.session.user||ctx.can('orders.manage')||ctx.session.user.id===work.assigned_to);
    const selectable=order=>ctx.can('orders.work')&&order.status==='ready'&&!order.work_id&&(!ctx.session.user||ctx.can('orders.manage')||!order.assigned_to||order.assigned_to===ctx.session.user.id);
    function storeActive(){try{if(active)sessionStorage.setItem(storageKey(),active.id);else sessionStorage.removeItem(storageKey());}catch{}}
    function syncOwner(){if(owner===ownerKey())return;owner=ownerKey();active=null;current=null;selection.clear();try{const id=sessionStorage.getItem(storageKey());if(/^[a-f0-9]{32}$/.test(id||''))active={id};}catch{}}
    function creationData(){return active?.version?{work_id:active.id,work_version:active.version}:{};}
    function endComposition(){const id=active?.id;active=null;storeActive();renderComposer();if(id)location.hash='trabajo/'+id;}
    function renderComposer(){
      const el=$('workComposer');el.hidden=!active?.version;
      if(active?.version)el.innerHTML=`<div><span class="eyebrow">HOJA DE TRABAJO EN PREPARACIÓN</span><h2>${esc(active.assigned_name)} · ${assignedLabel(active.order_ids.length)}</h2><p>${esc(active.reference)} · El siguiente pedido se añadirá a este documento.</p><div class="work-folios">${active.orders.slice(0,10).map(o=>'<span>'+esc(o.reference)+'</span>').join('')}${active.orders.length>10?'<span>+ '+count(active.orders.length-10)+' más</span>':''}</div></div><div class="actions"><button id="workPickExisting" class="button secondary small" type="button">Elegir pedidos ya cargados</button><button id="workEndComposition" class="button primary small" type="button">Ver documento</button></div>`;
      if($('workEndComposition'))$('workEndComposition').onclick=endComposition;
      if($('workPickExisting'))$('workPickExisting').onclick=()=>location.hash='pedidos';
      const selectionBanner=$('workSelectionNotice');selectionBanner.hidden=!active?.version;
      selectionBanner.textContent=active?.version?'Los pedidos seleccionados se añadirán a '+active.reference+' · Responsable: '+active.assigned_name+'.':'';
      ctx.loadResponsible?.();
      $('assignSelectedOrders').textContent=active?.version?'Añadir selección a la hoja de trabajo':'Asignar selección a una persona';
    }
    async function loadComposer(){
      syncOwner();const requested=active?.id,requestedOwner=owner;
      if(requested){try{const work=await api('/work-sheets/'+requested);if(owner!==requestedOwner)return;active=canAppend(work)?work:null;}catch(error){active=null;toast(error.message,true);}storeActive();}
      renderComposer();return active;
    }
    async function continueWork(work){active=work;storeActive();renderComposer();location.hash='nuevo';}
    function summaryRows(work,links=false){return work.orders.map((o,i)=>{const requested=o.lines.reduce((s,l)=>s+l.requested,0),picked=o.lines.reduce((s,l)=>s+l.picked,0);return `<td>${i+1}</td><td><b>${esc(o.reference)}</b>${o.attempt>1||o.replaced_by?'<small class="block">Intento '+(o.attempt||1)+'</small>':''}${o.external?.customer_name?'<small class="muted block">'+esc(o.external.customer_name)+'</small>':''}</td><td>${links?badge(o.status):esc(statusNames[o.status])}</td><td>${count(picked)} / ${count(requested)}</td><td>${count(requested-picked)}</td><td>${duration(o.elapsed_seconds)}</td>${links?'<td><a href="#hoja/'+o.id+'" class="button secondary small">'+(o.status==='ready'?'Preparar pedido →':'Abrir pedido →')+'</a></td>':''}`;});}
    function stats(work){const t=work.totals;return metric('Pedidos asignados',count(t.total))+metric('Completados',count(t.completed))+metric('Pendientes',count(t.pending),'Por iniciar, en curso o en pausa')+metric('Con faltantes',count(t.partial),'Cerrados con piezas pendientes')+metric('Cancelados',count(t.cancelled));}
    function printWork(work){
      const t=work.totals;
      $('printSheet').innerHTML=`<section class="print-work-summary"><div class="print-heading"><div><h1>NOVENTIA · Hoja de trabajo</h1><h2>${esc(work.reference)}</h2><p>${esc(work.warehouse)} · Creada: ${esc(dateTime(work.created_at))}</p></div><div><p><b>Responsable:</b> ${esc(work.assigned_name)}</p><p><b>Avance al:</b> ${esc(dateTime(work.as_of))}</p></div></div><div class="print-work-counts"><b>${assignedLabel(t.total)}</b><span>Completados: ${t.completed}</span><span>Pendientes: ${t.pending}</span><span>Con faltantes: ${t.partial}</span><span>Cancelados: ${t.cancelled}</span></div><p class="print-note">Pendientes: pedidos por iniciar, en curso o en pausa. Los cierres con faltantes y los cancelados se indican por separado. El detalle de cada pedido comienza en una página nueva.</p><table><thead><tr>${['#','Pedido','Estado','Pickeado / solicitado','Piezas sin pickear','Tiempo activo'].map(h=>'<th>'+esc(h)+'</th>').join('')}</tr></thead><tbody>${summaryRows(work).map(row=>'<tr>'+row+'</tr>').join('')}</tbody></table><p class="print-total"><b>Piezas solicitadas:</b> ${count(t.requested)} · <b>Pickeadas:</b> ${count(t.picked)} · <b>Tiempo activo acumulado:</b> ${duration(t.seconds)}</p><p class="print-note">Este documento muestra el avance guardado al momento de generarlo. Revisa el folio antes de colocar las piezas de cada pedido en su área de preparación.</p></section>`+work.orders.map((o,i)=>renderOrderPrint(o,{work,index:i+1,total:work.orders.length})).join('');
    }
    function render(work){
      current=work;
      $('workHeader').innerHTML=`<div class="sheet-heading"><div><span class="eyebrow">HOJA DE TRABAJO · ${esc(work.warehouse)}</span><h2>${esc(work.reference)}</h2><p>Responsable: <b>${esc(work.assigned_name)}</b> · Creada: ${esc(dateTime(work.created_at))}</p></div><span class="pill ${work.totals.completed===work.totals.total?'completed':'in_progress'}">${work.totals.completed} de ${work.totals.total} completados</span></div>`;
      $('workMetrics').innerHTML=stats(work);
      $('workOrdersTable').innerHTML=table(['#','Pedido / cliente','Estado','Pickeado / solicitado','Piezas sin pickear','Tiempo activo',''],summaryRows(work,true));
      $('workAddOrders').hidden=!canAppend(work)||work.order_ids.length>=100;
      $('workAssign').hidden=!canAppend(work)||(ctx.session.user&&!ctx.can('orders.manage'))||!work.orders.every(o=>o.status==='ready'&&o.started_at===null);
      $('workDetailCards').innerHTML=work.orders.map((o,i)=>`<article class="work-order-card"><div><span class="eyebrow">PEDIDO ${i+1} DE ${work.orders.length}</span><h3>${esc(o.reference)}</h3><p>${esc(o.external?.customer_name||o.source||'Pedido interno')}</p></div><div>${badge(o.status)}<p>${count(o.lines.reduce((s,l)=>s+l.picked,0))} / ${count(o.lines.reduce((s,l)=>s+l.requested,0))} piezas</p></div><a href="#hoja/${o.id}" class="button secondary small">Abrir pedido →</a></article>`).join('');
      printWork(work);
    }
    async function load(id){syncOwner();const work=await api('/work-sheets/'+id);render(work);}
    async function loadList(page=listPage){
      syncOwner();listPage=page;const serial=++listSerial,data=await api('/work-sheets?'+new URLSearchParams({page,q:$('workSearch').value}));if(serial!==listSerial)return;
      $('workList').innerHTML=table(['Hoja de trabajo','Responsable','Asignados','Completados','Pendientes','Con faltantes','Cancelados',''],data.works.map(w=>`<td><b>${esc(w.reference)}</b><small class="muted block">${esc(dateTime(w.created_at))}</small></td><td>${esc(w.assigned_name)}</td><td>${w.totals.total}</td><td>${w.totals.completed}</td><td>${w.totals.pending}</td><td>${w.totals.partial}</td><td>${w.totals.cancelled}</td><td><a class="button secondary small" href="#trabajo/${w.id}">Abrir documento →</a></td>`),'Aún no hay hojas de trabajo. Selecciona pedidos por iniciar y asígnalos juntos.');
      pagination('workPagination',data,p=>loadList(p).catch(e=>toast(e.message,true)));
    }
    function renderSelection(rows=pageRows){
      syncOwner();pageRows=rows;for(const o of rows)if(selection.has(o.id)){if(selectable(o))selection.set(o.id,o);else selection.delete(o.id);}
      $('selectedOrdersCount').textContent=count(selection.size)+' pedidos seleccionados';$('assignSelectedOrders').disabled=!selection.size||!ctx.can('orders.work');
      $('clearSelectedOrders').disabled=!selection.size;$('selectOrdersPage').disabled=!rows.some(selectable);
      $('ordersTable').querySelectorAll('[data-work-select]').forEach(input=>{input.checked=selection.has(input.dataset.workSelect);input.onchange=()=>{const order=pageRows.find(o=>o.id===input.dataset.workSelect);if(input.checked){if(selection.size>=100){input.checked=false;toast('Selecciona hasta 100 pedidos por hoja de trabajo.',true);return;}selection.set(order.id,order);}else selection.delete(input.dataset.workSelect);renderSelection();};});
    }
    function chooseSelected(){
      const orders=[...selection.values()];if(!orders.length)return;
      const picker=ctx.session.user&&!ctx.can('orders.manage'),options=personOptions(picker?ctx.users.filter(u=>u.id===ctx.session.user.id):ctx.users,active?.assigned_to||orders[0].assigned_to||ctx.session.user?.id,'Selecciona a una persona');let saved;
      modal(active?'Añadir '+orders.length+' pedidos a '+active.reference:'Asignar '+orders.length+' pedidos en un documento',`<p>${active?'Responsable: <b>'+esc(active.assigned_name)+'</b>':'Elige quién preparará todos los pedidos de esta hoja de trabajo.'}</p>${active?'':`<div class="field"><label for="workPersonSelect">Responsable</label><select id="workPersonSelect" name="person" required>${options}</select></div>`}<ul class="work-selected-list">${orders.map(o=>'<li>'+esc(o.reference)+'</li>').join('')}</ul><label class="check-line"><input type="checkbox" name="more"><span>Quiero seguir añadiendo pedidos antes de imprimir.</span></label>`,async form=>{
        saved=await api('/work-sheets',{method:'POST',body:{order_ids:orders.map(o=>o.id),versions:Object.fromEntries(orders.map(o=>[o.id,o.version])),...(active?{id:active.id,version:active.version}:{assigned_to:Number(form.get('person'))})}});saved.more=form.has('more');selection.clear();renderSelection();
      },active?'Añadir pedidos':'Crear hoja de trabajo',{afterSuccess:()=>{toast('Hoja de trabajo guardada.');if(saved.more)continueWork(saved);else{active=null;storeActive();renderComposer();location.hash='trabajo/'+saved.id;}}});
    }
    async function promptAfterCreate(created,createdOwner){
      if(ownerKey()!==createdOwner)return;
      const orders=await Promise.all(created.map(o=>api('/orders/'+o.id)));if(ownerKey()!==createdOwner)return;
      const linked=orders[0]?.work_id;
      if(linked){const work=await api('/work-sheets/'+linked);active=work;storeActive();renderComposer();modal('¿Asignar más pedidos a '+work.assigned_name+'?',`<p>Esta hoja de trabajo tiene <b>${assignedLabel(work.order_ids.length)}</b>.</p><p>${esc(work.reference)}</p><p>El documento incluye el resumen de avance y una sección separada por pedido.</p>`,async()=>{},'Sí, añadir otro pedido',{cancelLabel:'Ver documento',onCancel:endComposition,afterSuccess:()=>continueWork(work)});return;}
      if(orders.length>100)return;
      const picker=ctx.session.user&&!ctx.can('orders.manage'),options=personOptions(picker?ctx.users.filter(u=>u.id===ctx.session.user.id):ctx.users,orders[0].assigned_to||ctx.session.user?.id,'Selecciona a una persona');let saved;
      modal('¿Quieres asignar más pedidos a una misma persona?',`<p>${orders.length===1?'El pedido <b>'+esc(orders[0].reference)+'</b> ya está guardado.':count(orders.length)+' pedidos ya están guardados.'} Puedes reunirlos con más pedidos en un solo documento.</p><div class="field"><label for="workPersonSelect">Persona que realizará el pickeo</label><select id="workPersonSelect" name="person" required>${options}</select></div>`,async form=>{saved=await api('/work-sheets',{method:'POST',body:{assigned_to:Number(form.get('person')),order_ids:orders.map(o=>o.id),versions:Object.fromEntries(orders.map(o=>[o.id,o.version]))}});},'Sí, añadir más pedidos',{cancelLabel:orders.length===1?'Solo este pedido':'Mantener separados',afterSuccess:()=>continueWork(saved)});
    }
    function afterCreate(created){const createdOwner=ownerKey();setTimeout(()=>promptAfterCreate(created,createdOwner).catch(e=>toast(e.message,true)),0);}
    async function offerExisting(id){
      if(!active?.version)return false;const order=await api('/orders/'+id);
      if(order.work_id===active.id){toast('Este pedido ya está incluido en la hoja de trabajo.');afterCreate([{id}]);return true;}
      if(order.work_id||order.status!=='ready'){toast('Este pedido ya está agrupado o iniciado. Abre su hoja para revisarlo.',true);location.hash='hoja/'+id;return true;}
      modal('Añadir pedido ya cargado',`<p>El pedido <b>${esc(order.reference)}</b> ya tiene una hoja guardada. Se añadirá a <b>${esc(active.reference)}</b>, a nombre de <b>${esc(active.assigned_name)}</b>.</p>`,async()=>{await api('/work-sheets',{method:'POST',body:{id:active.id,version:active.version,order_ids:[id],versions:{[id]:order.version}}});},'Añadir a la hoja de trabajo',{afterSuccess:()=>{location.hash='hoja/'+id;afterCreate([{id}]);}});return true;
    }
    $('assignSelectedOrders').onclick=chooseSelected;
    $('clearSelectedOrders').onclick=()=>{selection.clear();renderSelection();};
    $('selectOrdersPage').onclick=()=>{const rows=pageRows.filter(selectable),all=rows.every(o=>selection.has(o.id));for(const o of rows){if(all)selection.delete(o.id);else if(selection.size<100)selection.set(o.id,o);}renderSelection();};
    $('workSearch').oninput=debounce(()=>loadList(1).catch(e=>toast(e.message,true)));
    $('workAssign').onclick=()=>{if(!current)return;modal('Cambiar responsable de la hoja de trabajo',`<p>Se reasignarán juntos los <b>${current.orders.length} pedidos</b> del documento <b>${esc(current.reference)}</b>.</p><div class="field"><label for="workNewPerson">Persona que realizará el pickeo</label><select id="workNewPerson" name="person" required>${personOptions(ctx.users,current.assigned_to,'Selecciona a una persona')}</select></div>`,async form=>{const fresh=await api('/work-sheets/'+current.id+'/assign',{method:'POST',body:{version:current.version,assigned_to:Number(form.get('person')),versions:Object.fromEntries(current.orders.map(o=>[o.id,o.version]))}});if(active?.id===fresh.id){active=fresh;storeActive();renderComposer();}render(fresh);ctx.refreshDashboard();toast('Responsable actualizado en todos los pedidos del documento.');},'Reasignar pedidos');};
    $('workAddOrders').onclick=()=>continueWork(current);
    $('workPrint').onclick=async()=>{if(!current||busy)return;busy=true;try{await load(current.id);document.title=current.reference+' · '+current.assigned_name+' · Noventia';window.print();}catch(e){toast(e.message,true);}finally{busy=false;}};
    $('workCsv').onclick=async()=>{if(!current||busy)return;busy=true;try{await load(current.id);const w=current,t=w.totals,rows=[['HOJA DE TRABAJO',w.reference],['Responsable',w.assigned_name],['Avance al',dateTime(w.as_of)],['Asignados','Completados','Pendientes','Con faltantes','Cancelados'],[t.total,t.completed,t.pending,t.partial,t.cancelled],[],['RESUMEN POR PEDIDO'],['#','Pedido','Estado','Solicitado','Pickeado','Sin pickear','Tiempo activo'],...w.orders.map((o,i)=>[i+1,o.reference,statusNames[o.status],o.lines.reduce((s,l)=>s+l.requested,0),o.lines.reduce((s,l)=>s+l.picked,0),o.lines.reduce((s,l)=>s+l.requested-l.picked,0),duration(o.elapsed_seconds)]),[],['DETALLE DE PRODUCTOS'],['Hoja de trabajo','Pedido en documento',...csvHeaders],...w.orders.flatMap((o,i)=>orderCsvRows(o).map(row=>[w.reference,(i+1)+'/'+w.orders.length,...row]))];csvDownload(w.reference+'.csv',rows);}catch(e){toast(e.message,true);}finally{busy=false;}};
    return {load,loadList,loadComposer,creationData,afterCreate,offerExisting,selectable,renderSelection,renderComposer,get active(){return active;},refresh:async()=>{if(current&&!busy)await load(current.id);}};
  }
  window.Noventia.modules.workSheets={initWorkSheets};
})();

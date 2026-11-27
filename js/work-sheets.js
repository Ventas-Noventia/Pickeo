(function(){
  'use strict';
  const {$,api,esc,count,dateTime,duration,csvDownload,debounce}=window.Noventia.modules.api;
  const {badge,metric,table,empty,toast,modal,personOptions,pagination,statusNames}=window.Noventia.modules.ui;
  const {workRows,workProductTable,workLegend,renderWorkPrint,workCsvRows}=window.Noventia.modules.sheetDocument;
  const {canRemoveUnstarted}=window.Noventia.modules.util;
  function initWorkSheets(ctx){
    let current=null,active=null,owner=null,pageRows=[],listPage=1,listSerial=0,busy=false,removeMode=false,selection=new Map();
    const assignedLabel=n=>count(n)+' '+(n===1?'pedido asignado':'pedidos asignados');
    const ownerKey=()=>String(ctx.session?.user?.id||'optional');
    const storageKey=()=>'noventia_work_draft_'+ownerKey();
    const canAppend=work=>ctx.can('orders.work')&&(!ctx.session.user||ctx.can('orders.manage')||ctx.session.user.id===work.assigned_to);
    const canRemove=()=>Boolean(ctx.session.user&&ctx.can('orders.cancel_batch'));
    const assignable=order=>ctx.can('orders.work')&&order.status==='ready'&&!order.work_id&&(!ctx.session.user||ctx.can('orders.manage')||!order.assigned_to||order.assigned_to===ctx.session.user.id);
    const selectable=order=>{syncOwner();return removeMode?canRemove()&&canRemoveUnstarted(order):assignable(order);};
    function storeActive(){try{if(active)sessionStorage.setItem(storageKey(),active.id);else sessionStorage.removeItem(storageKey());}catch{}}
    function syncOwner(){if(removeMode&&!canRemove()){removeMode=false;selection.clear();}if(owner===ownerKey())return;owner=ownerKey();active=null;current=null;removeMode=false;selection.clear();try{const id=sessionStorage.getItem(storageKey());if(/^[a-f0-9]{32}$/.test(id||''))active={id};}catch{}}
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
    function summaryRows(work,links=false){return work.orders.map((o,i)=>{const requested=o.lines.reduce((s,l)=>s+l.requested,0),picked=o.lines.reduce((s,l)=>s+l.picked,0);return `<td>${i+1}</td><td><b>${esc(o.reference)}</b>${o.attempt>1||o.replaced_by?'<small class="block">Intento '+(o.attempt||1)+'</small>':''}${o.external?.customer_name?'<small class="muted block">'+esc(o.external.customer_name)+'</small>':''}</td><td>${links?badge(o.status):esc(statusNames[o.status])}</td><td>${count(picked)} / ${count(requested)}</td><td>${count(requested-picked)}</td><td>${['completed','partial'].includes(o.status)&&!Number.isFinite(o.started_at)?'Sin registro':duration(o.elapsed_seconds)}</td>${links?'<td><a href="#hoja/'+o.id+'" class="button secondary small">'+(o.status==='ready'?'Preparar pedido →':'Abrir pedido →')+'</a></td>':''}`;});}
    function stats(work){const t=work.totals;return metric('Pedidos asignados',count(t.total))+metric('Completados',count(t.completed))+metric('Pendientes',count(t.pending),'Por iniciar, en curso o en pausa')+metric('Con faltantes',count(t.partial),'Cerrados con piezas pendientes')+metric('Cancelados',count(t.cancelled));}
    function render(work){
      current=work;
      $('workHeader').innerHTML=`<div class="sheet-heading"><div><span class="eyebrow">HOJA DE TRABAJO · ${esc(work.warehouse)}</span><h2>${esc(work.reference)}</h2><p>Responsable: <b>${esc(work.assigned_name)}</b> · Creada: ${esc(dateTime(work.created_at))}</p></div><span class="pill ${work.totals.completed===work.totals.total?'completed':'in_progress'}">${work.totals.completed} de ${work.totals.total} completados</span></div>`;
      $('workMetrics').innerHTML=stats(work);
      $('workOrdersTable').innerHTML=table(['#','Pedido / cliente','Estado','Pickeado / solicitado','Piezas sin pickear','Tiempo activo',''],summaryRows(work,true));
      $('workAddOrders').hidden=!canAppend(work)||work.order_ids.length>=100;
      $('workAssign').hidden=!canAppend(work)||(ctx.session.user&&!ctx.can('orders.manage'))||!work.orders.every(o=>o.status==='ready'&&o.started_at===null);
      const rows=workRows(work);
      $('workProducts').innerHTML=workProductTable(rows);
      $('workProductLegend').textContent=workLegend;
      $('printSheet').innerHTML=renderWorkPrint(work,rows);
    }
    async function load(id){syncOwner();const work=await api('/work-sheets/'+id);render(work);}
    async function loadList(page=listPage){
      syncOwner();listPage=page;const serial=++listSerial,data=await api('/work-sheets?'+new URLSearchParams({page,q:$('workSearch').value}));if(serial!==listSerial)return;
      $('workList').innerHTML=table(['Hoja de trabajo','Responsable','Asignados','Completados','Pendientes','Con faltantes','Cancelados',''],data.works.map(w=>`<td><b>${esc(w.reference)}</b><small class="muted block">${esc(dateTime(w.created_at))}</small></td><td>${esc(w.assigned_name)}</td><td>${w.totals.total}</td><td>${w.totals.completed}</td><td>${w.totals.pending}</td><td>${w.totals.partial}</td><td>${w.totals.cancelled}</td><td><a class="button secondary small" href="#trabajo/${w.id}">Abrir documento →</a></td>`),'Aún no hay hojas de trabajo. Selecciona pedidos por iniciar y asígnalos juntos.');
      pagination('workPagination',data,p=>loadList(p).catch(e=>toast(e.message,true)));
    }
    function renderSelection(rows=pageRows){
      syncOwner();pageRows=rows;for(const o of rows)if(selection.has(o.id)){if(selectable(o))selection.set(o.id,o);else selection.delete(o.id);}
      $('selectedOrdersCount').textContent=count(selection.size)+(removeMode?' pickeos para eliminar':' pedidos seleccionados');
      $('removeModeNotice').hidden=!removeMode;$('workSelectionNotice').hidden=removeMode||!active?.version;
      $('toggleRemoveOrders').textContent=removeMode?'Volver a asignar':'Eliminar varios pickeos';
      $('toggleRemoveOrders').setAttribute('aria-pressed',String(removeMode));
      $('assignSelectedOrders').hidden=removeMode;$('assignSelectedOrders').disabled=removeMode||!selection.size||!ctx.can('orders.work');
      $('removeSelectedOrders').hidden=!removeMode||!canRemove();$('removeSelectedOrders').disabled=!selection.size||!canRemove();
      $('clearSelectedOrders').disabled=!selection.size;$('selectOrdersPage').disabled=!rows.some(selectable);
      $('ordersTable').querySelectorAll('[data-work-select]').forEach(input=>{input.checked=selection.has(input.dataset.workSelect);input.onchange=()=>{const order=pageRows.find(o=>o.id===input.dataset.workSelect);if(input.checked){if(selection.size>=100){input.checked=false;toast('Selecciona hasta 100 pedidos por operación.',true);return;}selection.set(order.id,order);}else selection.delete(input.dataset.workSelect);renderSelection();};});
    }
    function chooseSelected(){
      const orders=[...selection.values()];if(removeMode||!orders.length||orders.some(order=>!assignable(order)))return;
      const picker=ctx.session.user&&!ctx.can('orders.manage'),options=personOptions(picker?ctx.users.filter(u=>u.id===ctx.session.user.id):ctx.users,active?.assigned_to||orders[0].assigned_to||ctx.session.user?.id,'Selecciona a una persona');let saved;
      modal(active?'Añadir '+orders.length+' pedidos a '+active.reference:'Asignar '+orders.length+' pedidos en un documento',`<p>${active?'Responsable: <b>'+esc(active.assigned_name)+'</b>':'Elige quién preparará todos los pedidos de esta hoja de trabajo.'}</p>${active?'':`<div class="field"><label for="workPersonSelect">Responsable</label><select id="workPersonSelect" name="person" required>${options}</select></div>`}<ul class="work-selected-list">${orders.map(o=>'<li>'+esc(o.reference)+'</li>').join('')}</ul><label class="check-line"><input type="checkbox" name="more"><span>Quiero seguir añadiendo pedidos antes de imprimir.</span></label>`,async form=>{
        saved=await api('/work-sheets',{method:'POST',body:{order_ids:orders.map(o=>o.id),versions:Object.fromEntries(orders.map(o=>[o.id,o.version])),...(active?{id:active.id,version:active.version}:{assigned_to:Number(form.get('person'))})}});saved.more=form.has('more');selection.clear();renderSelection();
      },active?'Añadir pedidos':'Crear hoja de trabajo',{afterSuccess:()=>{toast('Hoja de trabajo guardada.');if(saved.more)continueWork(saved);else{active=null;storeActive();renderComposer();location.hash='trabajo/'+saved.id;}}});
    }
    async function promptAfterCreate(created,createdOwner){
      if(ownerKey()!==createdOwner)return;
      const orders=await Promise.all(created.map(o=>api('/orders/'+o.id)));if(ownerKey()!==createdOwner)return;
      const linked=orders[0]?.work_id;
      if(linked){const work=await api('/work-sheets/'+linked);active=work;storeActive();renderComposer();modal('¿Asignar más pedidos a '+work.assigned_name+'?',`<p>Esta hoja de trabajo tiene <b>${assignedLabel(work.order_ids.length)}</b>.</p><p>${esc(work.reference)}</p><p>El documento reúne todos los productos en una lista ordenada por ubicación.</p>`,async()=>{},'Sí, añadir otro pedido',{cancelLabel:'Ver documento',onCancel:endComposition,afterSuccess:()=>continueWork(work)});return;}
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
    $('toggleRemoveOrders').onclick=()=>{syncOwner();if(!canRemove())return;removeMode=!removeMode;selection.clear();ctx.reloadOrders().catch(error=>toast(error.message,true));};
    $('removeSelectedOrders').onclick=()=>{
      syncOwner();const orders=[...selection.values()];
      if(!removeMode||!canRemove()||!orders.length||orders.some(order=>!canRemoveUnstarted(order)))return;
      const label=count(orders.length)+(orders.length===1?' pickeo':' pickeos');let removed;
      modal('Eliminar '+label,`<p>Se quitarán de los pedidos abiertos y se liberarán sus reservas. Los folios quedarán como <b>Cancelados</b> en el historial.</p><ul class="work-selected-list">${orders.map(o=>`<li><b>${esc(o.reference)}</b> · ${esc(o.assigned_name||'Sin asignar')}</li>`).join('')}</ul><div class="field"><label for="batchRemoveReason">Motivo (opcional)</label><textarea id="batchRemoveReason" name="reason" maxlength="1000" rows="2"></textarea></div><label class="check-line"><input type="checkbox" name="confirm" required><span>Confirmo la eliminación de ${label}.</span></label>`,async form=>{
        removed=await api('/orders/cancel-batch',{method:'POST',body:{order_ids:orders.map(o=>o.id),versions:Object.fromEntries(orders.map(o=>[o.id,o.version])),reason:form.get('reason'),confirmed:form.has('confirm')}});
      },'Eliminar selección',{afterSuccess:()=>{
        selection.clear();removeMode=false;renderSelection();
        toast(removed.count===1?'Se eliminó 1 pickeo.':'Se eliminaron '+count(removed.count)+' pickeos.');
        ctx.reloadOrders().catch(error=>toast(error.message,true));ctx.refreshDashboard();
      }});
    };
    $('clearSelectedOrders').onclick=()=>{selection.clear();renderSelection();};
    $('selectOrdersPage').onclick=()=>{const rows=pageRows.filter(selectable),all=rows.every(o=>selection.has(o.id));for(const o of rows){if(all)selection.delete(o.id);else if(selection.size<100)selection.set(o.id,o);}renderSelection();};
    $('workSearch').oninput=debounce(()=>loadList(1).catch(e=>toast(e.message,true)));
    $('workAssign').onclick=()=>{if(!current)return;modal('Cambiar responsable de la hoja de trabajo',`<p>Se reasignarán juntos los <b>${current.orders.length} pedidos</b> del documento <b>${esc(current.reference)}</b>.</p><div class="field"><label for="workNewPerson">Persona que realizará el pickeo</label><select id="workNewPerson" name="person" required>${personOptions(ctx.users,current.assigned_to,'Selecciona a una persona')}</select></div>`,async form=>{const fresh=await api('/work-sheets/'+current.id+'/assign',{method:'POST',body:{version:current.version,assigned_to:Number(form.get('person')),versions:Object.fromEntries(current.orders.map(o=>[o.id,o.version]))}});if(active?.id===fresh.id){active=fresh;storeActive();renderComposer();}render(fresh);ctx.refreshDashboard();toast('Responsable actualizado en todos los pedidos del documento.');},'Reasignar pedidos');};
    $('workAddOrders').onclick=()=>continueWork(current);
    $('workPrint').onclick=async()=>{if(!current||busy)return;busy=true;try{await load(current.id);document.title=current.reference+' · '+current.assigned_name+' · Noventia';window.print();}catch(e){toast(e.message,true);}finally{busy=false;}};
    $('workCsv').onclick=async()=>{if(!current||busy)return;busy=true;try{await load(current.id);csvDownload(current.reference+'.csv',workCsvRows(current));}catch(e){toast(e.message,true);}finally{busy=false;}};
    return {load,loadList,loadComposer,creationData,afterCreate,offerExisting,selectable,renderSelection,renderComposer,get active(){return active;},refresh:async()=>{if(current&&!busy)await load(current.id);}};
  }
  window.Noventia.modules.workSheets={initWorkSheets};
})();

(function () {
  'use strict';
  const {$,api,esc,count,dateTime,duration,csvDownload}=window.Noventia.modules.api;
  const {badge,metric,table,toast,modal,personOptions,signaturePad,statusNames,positionMarkup,positionText,positionSource}=window.Noventia.modules.ui;
  const {icon}=window.Noventia.modules.icons;
  const {renderOrderPrint,csvHeaders,orderCsvRows}=window.Noventia.modules.sheetDocument;

  function initSheet(ctx) {
    let order=null,fetched=0,busy=false;
    const isOpen=()=>['ready','in_progress','paused'].includes(order?.status);
    const canEdit=permission=>ctx.can(permission)&&(!ctx.session.user||ctx.can('orders.manage')||!order.assigned_to||order.assigned_to===ctx.session.user.id);
    const notesDirty=()=>$('sheetNotesInput')&&$('sheetNotesInput').value!==(order?.notes||'');
    function groups() {
      const result=new Map();
      for(const line of order.lines)if(line.stock_id){if(!result.has(line.sku))result.set(line.sku,[]);if(!result.get(line.sku).includes(line.stock_id))result.get(line.sku).push(line.stock_id);}
      return result;
    }
    function split(line,group) {
      const positions=group.get(line.sku)||[];
      return line.stock_id&&positions.length>1?{index:positions.indexOf(line.stock_id)+1,total:positions.length}:null;
    }
    function lineState(line) {
      if(!line.stock_id)return '<span class="pill partial">'+(line.position_hints?.some(hint=>!hint.verified)?'Conteo pendiente':'Sin asignar')+'</span>';
      if(line.picked===line.requested)return '<span class="pill completed">Completo</span>';
      if(line.picked)return '<span class="pill in_progress">Parcial</span>';
      return '<span class="pill ready">Pendiente</span>';
    }
    function render() {
      if(!order)return;fetched=performance.now();
      const requested=order.lines.reduce((s,l)=>s+l.requested,0),picked=order.lines.reduce((s,l)=>s+l.picked,0),shortage=order.lines.filter(l=>!l.stock_id).reduce((s,l)=>s+l.requested,0),work=canEdit('orders.work'),group=groups();
      const untimed=['completed','partial'].includes(order.status)&&!Number.isFinite(order.started_at);
      $('sheetHeader').innerHTML=`<div class="sheet-heading"><div><span class="eyebrow">HOJA DE PICKEO · ${esc(order.warehouse)}</span><h2>${esc(order.reference)} ${badge(order.status)}</h2><p>Responsable: <b>${esc(order.assigned_name||'Sin responsable · modo opcional')}</b> · Creado: ${esc(dateTime(order.created_at))}</p>${order.attempt>1||order.replaced_by?`<p class="attempt-history"><b>Intento ${order.attempt||1}.</b> ${order.prior_cancellation?'El pickeo anterior se canceló el '+esc(dateTime(order.prior_cancellation.at))+'. '+esc(order.prior_cancellation.reason):'Este pickeo se canceló.'}${order.replaced_by?' <a class="text-link" href="#hoja/'+order.replaced_by+'">Abrir el nuevo pickeo →</a>':''}</p>`:''}${order.work_id?`<p><a href="#trabajo/${order.work_id}" class="text-link">← Hoja de trabajo ${esc(order.work_reference)}</a></p>`:''}${order.external?`<p class="external-source">Origen: ${esc(order.source)} · ID ${esc(order.external.id)}${order.external.customer_name?' · Cliente: '+esc(order.external.customer_name):''}</p>`:''}</div><div class="sheet-timer"><span id="liveTimer">${duration(untimed?null:order.elapsed_seconds)}</span><small>${untimed?'sin tiempo registrado':'tiempo activo · excluye pausas'}</small></div></div>`;
      const supervisorClose=isOpen()&&order.assigned_to&&ctx.session.user&&ctx.can('orders.close_paper');
      const closeFirst=supervisorClose&&order.assigned_to!==ctx.session.user.id;
      const closeButton=supervisorClose?`<button class="button ${order.status==='ready'&&!closeFirst?'secondary':'success'}" data-action="finalize">${icon('check')}Finalizar pedido</button>`:'';
      let buttons=closeFirst?closeButton:'';
      if(work){
        if(order.status==='ready'&&(!order.work_id||!ctx.session.user||order.assigned_to===ctx.session.user.id))buttons+=`<button class="button ${closeFirst?'secondary':'primary'}" data-action="start">${icon('arrow')}${ctx.session.user&&order.assigned_to!==ctx.session.user.id?'Tomar hoja e iniciar':'Iniciar pickeo'}</button>`;
        if(order.status==='in_progress')buttons+='<button class="button secondary" data-action="pause">Pausar</button>';
        if(order.status==='paused'&&(!ctx.session.user||order.assigned_to===ctx.session.user.id))buttons+='<button class="button primary" data-action="resume">Reanudar pickeo</button>';
        if(!supervisorClose&&['in_progress','paused'].includes(order.status))buttons+=`<button class="button success" data-action="finish" ${picked===requested&&!shortage?'':'disabled'}>${icon('check')}Finalizar con éxito</button><button class="button secondary" data-action="partial" ${picked<requested?'':'disabled'}>Cerrar con faltantes</button>`;
        if(!closeFirst)buttons+=closeButton;
        if(order.status==='ready'){if(!order.work_id)buttons+=`<button class="button secondary" data-action="assign">${ctx.session.user&&!ctx.can('orders.manage')?'Poner a mi nombre':'Cambiar responsable'}</button>`;buttons+='<button class="button secondary" data-action="replan">Recalcular ubicaciones</button>';} 
        if(isOpen())buttons+='<button class="button danger" data-action="cancel">'+(order.status==='ready'?'Eliminar pickeo':'Cancelar pedido')+'</button>';
        if(order.can_retry)buttons+='<button class="button primary" data-action="retry">Generar nuevamente</button>';
      }
      if(order.status==='ready'&&order.assigned_to&&!ctx.session.user)buttons+='<span class="muted small-copy">Para finalizar sin iniciar el pickeo, entra como Administrador o Jefe de almacén.</span>';
      if(work&&!supervisorClose&&order.status==='in_progress'&&picked<requested)buttons+='<span class="muted small-copy">Pulsa Enter o sal del campo para guardar la cantidad.</span>';
      $('sheetControls').innerHTML=buttons||`<span class="muted small-copy">${isOpen()?'Hoja disponible para consulta con tu perfil.':'Cerrado: '+esc(dateTime(order.finished_at))+' · La hoja se conserva para consulta y revisión.'}</span>`;
      $('sheetControls').querySelectorAll('[data-action]').forEach(button=>button.onclick=()=>actionPrompt(button.dataset.action));
      $('sheetMetrics').innerHTML=metric('Piezas solicitadas',count(requested))+metric('Piezas pickeadas',count(picked))+metric('Posiciones con reserva',count(new Set(order.lines.filter(l=>l.stock_id).map(l=>l.location+'|'+l.box)).size))+metric('Piezas sin asignar',count(shortage));
      $('sheetTable').innerHTML=`<div class="table-wrap"><table><thead><tr>${['#','Clave / reparto','Descripción','Ubicación','Caja','En ubicación¹','Disponible¹','A tomar','Pickeado','Faltan','Estado / observaciones'].map(h=>'<th scope="col">'+esc(h)+'</th>').join('')}</tr></thead><tbody>${order.lines.map((line,i)=>{
        const part=split(line,group);
        return `<tr class="${line.stock_id?'':'shortage-row'} ${part?'split-row':''}"><td>${i+1}</td><td class="code nowrap"><strong>${esc(line.sku)}</strong>${part?`<small class="split-tag">Repartido · ${part.index} de ${part.total}</small>`:''}</td><td class="product-name">${esc(line.description||'Sin descripción')}<br><small class="muted">${esc(line.category)}</small></td><td>${positionMarkup(line,'location')}</td><td class="code">${positionMarkup(line,'box')}</td><td class="number-cell">${line.stock_snapshot===null?'—':count(line.stock_snapshot)}</td><td class="number-cell">${line.available_snapshot===null?'—':count(line.available_snapshot)}</td><td class="number-cell"><strong>${count(line.requested)}</strong></td><td><input class="qty-input" type="number" inputmode="numeric" min="0" max="${line.requested}" step="1" value="${line.picked}" data-line="${line.id}" aria-label="Pickeado ${esc(line.sku)} en ${esc(line.location||'sin ubicación')}" ${work&&order.status==='in_progress'&&line.stock_id?'':'disabled'}></td><td class="number-cell ${line.picked===line.requested?'quantity-done':'quantity-wait'}">${count(line.requested-line.picked)}</td><td>${lineState(line)}${line.issue?'<div class="issue-copy">'+esc(line.issue)+'</div>':''}${line.note?'<div class="line-observation">'+esc(line.note)+'</div>':''}${canEdit('sheet.notes')?`<button class="note-button" data-note-line="${line.id}">${line.note?'Editar observación':'+ Observación'}</button>`:''}</td></tr>`;
      }).join('')}</tbody></table></div>`;
      $('sheetTable').querySelectorAll('[data-line]').forEach(input=>{
        input.onchange=()=>saveLine(input);
        input.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();input.blur();}};
      });
      $('sheetTable').querySelectorAll('[data-note-line]').forEach(button=>button.onclick=()=>lineNote(Number(button.dataset.noteLine)));
      $('sheetFootnote').textContent='¹ Existencias al generar o recalcular. “En ubicación” es el total físico de esa clave en esa ubicación y caja; “Disponible” descuenta reservas previas. “A tomar” reparte lo solicitado sin duplicarlo. “Repartido · 1 de 2” identifica una clave que se recoge en dos posiciones. Las existencias se descuentan al cerrar. Las posiciones de referencia del JSON no reservan ni confirman piezas; en esas filas la cantidad sigue pendiente de asignar.';
      $('sheetFootnote').classList.add('sheet-footnote');
      $('sheetReason').textContent=order.close_reason?'Motivo de cierre: '+order.close_reason:'';
      renderNotes();renderApproval();printMarkup();
    }
    function renderNotes() {
      const edit=canEdit('sheet.notes');
      $('sheetNotes').innerHTML=`<div class="panel-heading"><div><h2>Observaciones de la hoja</h2><p>Indicaciones, incidencias o comentarios de revisión.</p></div></div><form id="sheetNotesForm"><div class="field"><label for="sheetNotesInput">Observaciones manuales</label><textarea id="sheetNotesInput" maxlength="4000" rows="5" placeholder="Escribe aquí las observaciones del pedido…" ${edit?'':'readonly'}>${esc(order.notes)}</textarea></div>${order.approval&&edit?'<p class="notice warning">Cambiar las observaciones retira la firma anterior y requiere una nueva revisión del jefe.</p>':''}${edit?'<button class="button secondary" type="submit">Guardar observaciones</button>':''}<p class="muted small-copy notes-saved">${order.notes_updated_at?'Último guardado: '+esc(dateTime(order.notes_updated_at))+' · '+esc(order.notes_updated_by):'Se incluyen en la impresión y en la descarga CSV.'}</p></form>`;
      $('sheetNotesForm').onsubmit=async event=>{event.preventDefault();try{await mutate('/notes',{note:$('sheetNotesInput').value});toast('Observaciones guardadas.');}catch(error){toast(error.message,true);}};
    }
    function renderApproval() {
      const approval=order.approval,head=order.warehouse_head;
      $('sheetApproval').innerHTML=`<div class="panel-heading"><div><h2>Firma del jefe de almacén</h2><p>${approval?'Revisión registrada sobre esta versión de la hoja.':'Nombre definido en Usuarios y organigrama.'}</p></div>${approval?'<span class="pill completed">Firmada</span>':'<span class="pill ready">Pendiente</span>'}</div><div class="approval-signature">${approval?`<img src="${esc(approval.image)}" alt="Firma de ${esc(approval.name)}">`:'<span class="signature-placeholder">Espacio para firma</span>'}</div><b>${esc(approval?.name||head?.name||'Jefe de almacén por asignar')}</b><p class="muted small-copy">${approval?'Jefe de almacén · '+esc(dateTime(approval.at))+' · Versión '+approval.version:head?'La impresión incluye su nombre y un espacio para firma a mano.':'Crea el perfil Jefe de almacén y selecciónalo en Usuarios y organigrama.'}</p>${!approval&&['completed','partial'].includes(order.status)&&ctx.can('sheet.sign')&&ctx.session.user?.id===head?.id?'<button id="signOrder" class="button primary">Revisar y firmar hoja</button>':!approval?'<p class="muted small-copy">La firma en pantalla se habilita al cerrar el pickeo e iniciar sesión con el jefe configurado.</p>':''}`;
      if($('signOrder'))$('signOrder').onclick=signPrompt;
    }
    async function load(id){order=await api('/orders/'+id);render();}
    async function mutate(path,data={},method='POST') {
      if(busy)throw new Error('Espera a que se guarde el cambio anterior.');
      if(path!=='/notes'&&notesDirty())throw new Error('Guarda las observaciones de la hoja antes de continuar.');
      busy=true;const previous=order,draft=$('sheetNotesInput')?.value;
      document.querySelectorAll('#sheetControls button,#sheetTable input,#sheetNotes button,#sheetApproval button').forEach(el=>el.disabled=true);
      try {order=await api('/orders/'+previous.id+path,{method,body:{version:previous.version,...data}});render();ctx.refreshDashboard();return order;}
      catch(error){if(error.status===409)await load(previous.id);else render();if(draft!==undefined&&$('sheetNotesInput'))$('sheetNotesInput').value=draft;throw error;}
      finally{busy=false;}
    }
    async function saveLine(input) {
      const line=order.lines.find(l=>l.id===Number(input.dataset.line)),qty=Number(input.value);
      if(!input.value.trim()||!Number.isSafeInteger(qty)||qty<0||qty>line.requested){toast('Usa una cantidad entera entre 0 y '+line.requested+'.',true);input.value=line.picked;return;}
      try {await mutate('/lines/'+line.id,{picked:qty},'PATCH');toast('Avance guardado.');}catch(error){input.value=line.picked;toast(error.message,true);}
    }
    function lineNote(id) {
      const line=order.lines.find(l=>l.id===id);
      modal('Observación del producto',`<p><b>${esc(line.sku)}</b> · ${esc(line.location||'Sin ubicación')} · ${esc(line.box||'Sin caja')}</p><div class="field"><label for="m-lineNote">Observación manual</label><textarea id="m-lineNote" name="note" rows="4" maxlength="1000">${esc(line.note||'')}</textarea></div>${order.approval?'<p class="notice warning">Guardar cambios retira la firma anterior para que el jefe revise de nuevo.</p>':''}`,async form=>{await mutate('/notes',{line_id:id,note:form.get('note')});toast('Observación del producto guardada.');});
    }
    function signPrompt() {
      let pad;
      modal('Revisión del jefe de almacén',`<p>Firmante: <b>${esc(ctx.session.user.name)}</b> · Pedido <b>${esc(order.reference)}</b></p><p class="muted small-copy">Dibuja tu firma con el mouse o con el dedo. Se guardarán tu nombre, la fecha y esta versión de la hoja.</p><canvas id="signatureCanvas" width="720" height="180" class="signature-canvas" aria-label="Recuadro para dibujar la firma"></canvas><button id="clearSignature" class="button ghost small" type="button">Limpiar firma</button><label class="check-line"><input name="confirmed" type="checkbox" required><span>Revisé las cantidades, los faltantes y las observaciones de esta hoja y autorizo registrar mi firma.</span></label>`,async form=>{await mutate('/sign',{image:pad.image(),confirmed:form.has('confirmed')});toast('Hoja firmada por el jefe de almacén.');},'Guardar firma');
      pad=signaturePad($('signatureCanvas'),$('clearSignature'));
    }
    function finalizePrompt() {
      const snapshot=order,reserved=snapshot.lines.filter(line=>line.stock_id),requested=snapshot.lines.reduce((sum,line)=>sum+line.requested,0);
      const unreserved=snapshot.lines.filter(line=>!line.stock_id).reduce((sum,line)=>sum+line.requested,0);
      const complete=!unreserved&&reserved.every(line=>line.picked===line.requested);
      const rows=snapshot.lines.map(line=>`<td>${line.id}</td><td class="product-name"><b class="code">${esc(line.sku)}</b><br>${esc(line.description)}</td><td>${positionMarkup(line,'location')}</td><td>${positionMarkup(line,'box')}</td><td class="number-cell">${count(line.requested)}</td><td>${line.stock_id?`<input class="qty-input" type="number" inputmode="numeric" min="0" max="${line.requested}" step="1" name="pick-${line.id}" value="${snapshot.status==='ready'?'':line.picked}" aria-label="Pickeado fila ${line.id}: ${esc(line.sku)}" required>`:'<span class="muted">0 · Sin reserva</span>'}</td>`);
      const shortcut=unreserved?`<p class="notice warning">Piezas sin reserva: ${count(unreserved)}. ${snapshot.status==='ready'?'Si tienes esas piezas, actualiza el inventario y recalcula ubicaciones antes de cerrar como completado.':'Para este cierre, registra las piezas surtidas de las filas con reserva e indica el motivo de los faltantes.'}</p>`:!complete?'<div class="close-shortcut"><button id="paperFillAll" class="button secondary small" type="button">Marcar todo surtido</button><span class="muted small-copy">Úsalo si ya verificaste todas las piezas.</span></div>':'';
      modal('Finalizar pedido',`<p>Pedido <b>${esc(snapshot.reference)}</b> · Responsable: <b>${esc(snapshot.assigned_name)}</b></p><p class="muted small-copy">${complete?'El surtido completo ya está capturado. Revisa las cantidades y confirma el cierre.':'Registra lo surtido por ubicación y caja. Escribe 0 si no se surtió esa fila.'}</p>${shortcut}<div class="paper-quantities">${table(['#','Producto','Ubicación','Caja','Solicitado','Pickeado'],rows)}</div><p id="paperCloseTotal" class="small-copy" aria-live="polite"></p><div id="paperReasonField" class="field" hidden><label for="paperCloseReason">Motivo de los faltantes</label><textarea id="paperCloseReason" name="reason" rows="2" maxlength="1000"></textarea></div><label class="check-line"><input id="closeQuantitiesConfirmed" name="confirmed" type="checkbox" required><span>Verifiqué las cantidades. Al cerrar se descontarán las piezas surtidas del inventario.</span></label>`,async form=>{
        if(order.id!==snapshot.id)throw new Error('Vuelve a abrir la hoja del pedido para confirmar el cierre.');
        const closed=await mutate('/paper',{version:snapshot.version,lines:reserved.map((line,index)=>({id:line.id,picked:fields[index].valueAsNumber})),reason:reason.required?form.get('reason'):'',confirmed:form.has('confirmed')});
        toast(closed.status==='completed'?'Pedido completado. Se conservó al responsable.':'Pedido cerrado con faltantes. Se conservó al responsable.');
      },'Confirmar cierre',{wide:true});
      const fields=[...$('modalBody').querySelectorAll('.paper-quantities input')],total=$('paperCloseTotal'),reason=$('paperCloseReason'),confirmed=$('closeQuantitiesConfirmed');
      const update=()=>{
        const valid=fields.filter(input=>input.validity.valid),picked=valid.reduce((sum,input)=>sum+input.valueAsNumber,0),pending=valid.length!==fields.length;
        const partial=!pending&&picked<requested;
        $('paperReasonField').hidden=!partial;reason.required=partial;
        total.textContent=pending?`${count(valid.length)} de ${count(fields.length)} filas con reserva capturadas.`:`Pickeadas: ${count(picked)} de ${count(requested)} · ${partial?'Faltan '+count(requested-picked):'Pedido completo'}`;
        $('modalSubmit').textContent=pending?'Confirmar cierre':partial?'Cerrar con faltantes':'Finalizar como completado';
      };
      const quantitiesChanged=()=>{confirmed.checked=false;update();};
      for(const input of fields)input.oninput=quantitiesChanged;
      if($('paperFillAll'))$('paperFillAll').onclick=()=>{for(const input of fields)input.value=input.max;quantitiesChanged();};
      update();
    }
    function actionPrompt(action) {
      if(busy)return;
      if(action==='finalize'){finalizePrompt();return;}
      if(action==='retry'){ctx.orderLifecycle.retry(order);return;}
      if(action==='assign') {
        if(ctx.session.user&&!ctx.can('orders.manage')){mutate('/assign').then(()=>toast('Hoja asignada a tu sesión.')).catch(error=>toast(error.message,true));return;}
        modal('Cambiar responsable',`<div class="field"><label for="m-person">Persona que realizará el pickeo</label><select id="m-person" name="person">${personOptions(ctx.users,order.assigned_to,'Sin asignar · modo opcional')}</select></div>`,async form=>{await mutate('/assign',{assigned_to:Number(form.get('person'))||null});toast('Responsable actualizado.');},'Asignar');return;
      }
      if(['partial','cancel'].includes(action)) {
        const remove=action==='cancel'&&order.status==='ready';
        modal(action==='partial'?'Cerrar con faltantes':remove?'Eliminar pickeo sin iniciar':'Cancelar pedido',`<p class="modal-body-copy">${action==='partial'?'Se descontarán solo las piezas pickeadas y se liberarán las restantes. Esta hoja se registrará como cierre con faltantes.':remove?'Se liberarán sus reservas y se quitará de los pedidos abiertos. La cancelación se conservará en el historial y podrás generar un nuevo pickeo tras confirmarlo.':'Se liberarán las reservas. Si ya registraste piezas, cierra con faltantes o devuélvelas físicamente antes de registrar cero.'}</p><div class="field"><label for="m-reason">${remove?'Motivo u observación (opcional)':'Motivo'}</label><textarea id="m-reason" name="reason" rows="3" maxlength="1000" ${remove?'':'required'}></textarea></div>${remove?'<label class="check-line"><input type="checkbox" required><span>Confirmo eliminar este pickeo que no se ha iniciado.</span></label>':''}`,async form=>{await mutate('/'+action,{reason:form.get('reason')||(remove?'Eliminado antes de iniciar':'')});toast(remove?'Pickeo eliminado. Puedes generarlo de nuevo desde el pedido.':'Pedido cerrado y guardado.');},action==='partial'?'Confirmar cierre':remove?'Eliminar pickeo':'Confirmar cancelación');return;
      }
      if(action==='finish') {
        modal('Finalizar pedido con éxito',`<p>Confirma que las <b>${count(order.lines.reduce((sum,line)=>sum+line.picked,0))} piezas</b> del pedido <b>${esc(order.reference)}</b> están físicamente preparadas. Se registrará la salida de inventario y el tiempo final.</p><label class="check-line"><input type="checkbox" required><span>Verifiqué las piezas y las cantidades de esta hoja.</span></label>`,async()=>{await mutate('/finish');toast('Pedido completado. Su tiempo ya aparece en Rendimiento.');},'Finalizar con éxito');return;
      }
      if(action==='replan') {
        modal('Recalcular ubicaciones','<p>Se liberarán las reservas de esta hoja y se asignarán de nuevo con las existencias disponibles. Úsalo después de corregir inventario o validar su conteo.</p>',async()=>{await mutate('/replan');toast('Ubicaciones y reservas recalculadas.');},'Recalcular');return;
      }
      mutate('/'+action).then(()=>toast(action==='pause'?(ctx.session.user?.role==='picker'?'Pedido pausado. El jefe puede cerrar con las cantidades guardadas.':'Pedido pausado.'):'Pickeo en curso.')).catch(error=>toast(error.message,true));
    }
    function printMarkup(){if(order)$('printSheet').innerHTML=renderOrderPrint(order);}
    $('sheetCsv').onclick=()=>{if(!order)return;if(notesDirty()){toast('Guarda las observaciones antes de descargar.',true);return;}csvDownload(order.reference+'.csv',[csvHeaders,...orderCsvRows(order)]);};
    $('sheetPrint').onclick=async()=>{if(busy||!order)return;if(notesDirty()){toast('Guarda las observaciones antes de imprimir.',true);return;}try{await load(order.id);printMarkup();window.print();}catch(error){toast(error.message,true);}};
    setInterval(()=>{if(order?.status==='in_progress'&&$('liveTimer'))$('liveTimer').textContent=duration(order.elapsed_seconds+(performance.now()-fetched)/1000);},1000);
    return {load,refresh:async()=>{if(order&&!busy&&!notesDirty()&&!$('sheetTable').contains(document.activeElement)&&!$('sheetNotes').contains(document.activeElement))await load(order.id);},isBusy:()=>busy};
  }
  window.Noventia.modules.sheet={initSheet};
})();

(function () {
  'use strict';
  const {$,api,esc,count,dateTime,duration,csvDownload}=window.Noventia.modules.api;
  const {badge,metric,toast,modal,personOptions,signaturePad,statusNames,positionMarkup,positionText,positionSource}=window.Noventia.modules.ui;
  const {icon}=window.Noventia.modules.icons;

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
      $('sheetHeader').innerHTML=`<div class="sheet-heading"><div><span class="eyebrow">HOJA DE PICKEO · ${esc(order.warehouse)}</span><h2>${esc(order.reference)} ${badge(order.status)}</h2><p>Responsable: <b>${esc(order.assigned_name||'Sin responsable · modo opcional')}</b> · Creado: ${esc(dateTime(order.created_at))}</p>${order.external?`<p class="external-source">Origen: ${esc(order.source)} · ID ${esc(order.external.id)}${order.external.customer_name?' · Cliente: '+esc(order.external.customer_name):''}</p>`:''}</div><div class="sheet-timer"><span id="liveTimer">${duration(order.elapsed_seconds)}</span><small>tiempo activo · excluye pausas</small></div></div>`;
      let buttons='';
      if(work){
        if(order.status==='ready')buttons+=`<button class="button primary" data-action="start">${icon('arrow')}${ctx.session.user&&order.assigned_to!==ctx.session.user.id?'Tomar hoja e iniciar':'Iniciar pickeo'}</button>`;
        if(order.status==='in_progress')buttons+='<button class="button secondary" data-action="pause">Pausar</button>';
        if(order.status==='paused'&&(!ctx.session.user||order.assigned_to===ctx.session.user.id))buttons+='<button class="button primary" data-action="resume">Reanudar pickeo</button>';
        if(['in_progress','paused'].includes(order.status))buttons+=`<button class="button success" data-action="finish" ${picked===requested?'':'disabled'}>${icon('check')}Finalizar con éxito</button><button class="button secondary" data-action="partial" ${picked<requested?'':'disabled'}>Cerrar con faltantes</button>`;
        if(order.status==='ready')buttons+=`<button class="button secondary" data-action="assign">${ctx.session.user?'Poner a mi nombre':'Asignar responsable'}</button><button class="button secondary" data-action="replan">Recalcular ubicaciones</button>`;
        if(isOpen())buttons+='<button class="button danger" data-action="cancel">Cancelar pedido</button>';
      }
      $('sheetControls').innerHTML=buttons||`<span class="muted small-copy">${isOpen()?'Hoja disponible para consulta con tu perfil.':'Cerrado: '+esc(dateTime(order.finished_at))+' · La hoja se conserva para consulta y revisión.'}</span>`;
      $('sheetControls').querySelectorAll('[data-action]').forEach(button=>button.onclick=()=>actionPrompt(button.dataset.action));
      $('sheetMetrics').innerHTML=metric('Piezas solicitadas',count(requested))+metric('Piezas pickeadas',count(picked))+metric('Posiciones con reserva',count(new Set(order.lines.filter(l=>l.stock_id).map(l=>l.location+'|'+l.box)).size))+metric('Piezas sin asignar',count(shortage));
      $('sheetTable').innerHTML=`<div class="table-wrap"><table><thead><tr>${['#','Clave / reparto','Descripción','Ubicación','Caja','En ubicación¹','Disponible¹','A tomar','Pickeado','Faltan','Estado / observaciones'].map(h=>'<th scope="col">'+esc(h)+'</th>').join('')}</tr></thead><tbody>${order.lines.map((line,i)=>{
        const part=split(line,group);
        return `<tr class="${line.stock_id?'':'shortage-row'} ${part?'split-row':''}"><td>${i+1}</td><td class="code nowrap"><strong>${esc(line.sku)}</strong>${part?`<small class="split-tag">Repartido · ${part.index} de ${part.total}</small>`:''}</td><td class="product-name">${esc(line.description||'Sin descripción')}<br><small class="muted">${esc(line.category)}</small></td><td>${positionMarkup(line,'location')}</td><td class="code">${positionMarkup(line,'box')}</td><td class="number-cell">${line.stock_snapshot===null?'—':count(line.stock_snapshot)}</td><td class="number-cell">${line.available_snapshot===null?'—':count(line.available_snapshot)}</td><td class="number-cell"><strong>${count(line.requested)}</strong></td><td><input class="qty-input" type="number" inputmode="numeric" min="0" max="${line.requested}" step="1" value="${line.picked}" data-line="${line.id}" aria-label="Pickeado ${esc(line.sku)} en ${esc(line.location||'sin ubicación')}" ${work&&order.status==='in_progress'&&line.stock_id?'':'disabled'}></td><td class="number-cell ${line.picked===line.requested?'quantity-done':'quantity-wait'}">${count(line.requested-line.picked)}</td><td>${lineState(line)}${line.issue?'<div class="issue-copy">'+esc(line.issue)+'</div>':''}${line.note?'<div class="line-observation">'+esc(line.note)+'</div>':''}${canEdit('sheet.notes')?`<button class="note-button" data-note-line="${line.id}">${line.note?'Editar observación':'+ Observación'}</button>`:''}</td></tr>`;
      }).join('')}</tbody></table></div>`;
      $('sheetTable').querySelectorAll('[data-line]').forEach(input=>input.onchange=()=>saveLine(input));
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
    function actionPrompt(action) {
      if(busy)return;
      if(action==='assign') {
        if(ctx.session.user){mutate('/assign').then(()=>toast('Hoja asignada a tu sesión.')).catch(error=>toast(error.message,true));return;}
        modal('Asignar responsable (opcional)',`<div class="field"><label for="m-person">Persona que realizará el pickeo</label><select id="m-person" name="person">${personOptions(ctx.users,order.assigned_to,'Sin asignar · modo opcional')}</select></div>`,async form=>{await mutate('/assign',{assigned_to:Number(form.get('person'))||null});toast('Responsable actualizado.');},'Asignar');return;
      }
      if(['partial','cancel'].includes(action)) {
        modal(action==='partial'?'Cerrar con faltantes':'Cancelar pedido',`<p class="modal-body-copy">${action==='partial'?'Se descontarán solo las piezas pickeadas y se liberarán las restantes. Esta hoja se registrará como cierre con faltantes.':'Se liberarán las reservas. Si ya registraste piezas, cierra con faltantes o devuélvelas físicamente antes de registrar cero.'}</p><div class="field"><label for="m-reason">Motivo</label><textarea id="m-reason" name="reason" rows="3" maxlength="1000" required></textarea></div>`,async form=>{await mutate('/'+action,{reason:form.get('reason')});toast('Pedido cerrado y guardado.');},action==='partial'?'Confirmar cierre':'Confirmar cancelación');return;
      }
      if(action==='finish') {
        modal('Finalizar pedido con éxito',`<p>Confirma que las <b>${count(order.lines.reduce((sum,line)=>sum+line.picked,0))} piezas</b> del pedido <b>${esc(order.reference)}</b> están físicamente preparadas. Se registrará la salida de inventario y el tiempo final.</p><label class="check-line"><input type="checkbox" required><span>Verifiqué las piezas y las cantidades de esta hoja.</span></label>`,async()=>{await mutate('/finish');toast('Pedido completado. Su tiempo ya aparece en Rendimiento.');},'Finalizar con éxito');return;
      }
      if(action==='replan') {
        modal('Recalcular ubicaciones','<p>Se liberarán las reservas de esta hoja y se asignarán de nuevo con las existencias disponibles. Úsalo después de corregir inventario o validar su conteo.</p>',async()=>{await mutate('/replan');toast('Ubicaciones y reservas recalculadas.');},'Recalcular');return;
      }
      mutate('/'+action).then(()=>toast(action==='pause'?'Pedido pausado.':'Pickeo en curso.')).catch(error=>toast(error.message,true));
    }
    function printMarkup() {
      if(!order)return;
      const group=groups(),approval=order.approval,head=approval?.name||order.warehouse_head?.name||'Por asignar';
      $('printSheet').innerHTML=`<div class="print-heading"><div><h1>NOVENTIA · Hoja de pickeo</h1><h2>${esc(order.reference)}</h2><p>${esc(order.warehouse)} · ${esc(dateTime(order.created_at))}</p>${order.external?`<p>Origen: ${esc(order.source)} · ID ${esc(order.external.id)}${order.external.customer_name?' · Cliente: '+esc(order.external.customer_name):''}</p>`:''}</div><div><p><b>Responsable:</b> ${esc(order.assigned_name||'Sin responsable · modo opcional')}</p><p><b>Estado:</b> ${esc(statusNames[order.status])}</p><p><b>Tiempo activo:</b> ${duration(order.elapsed_seconds)}</p></div></div><table><thead><tr>${['#','Clave / reparto','Descripción','Ubicación','Caja','En ubicación¹','A tomar','Pickeado','Incidencia / observación'].map(header=>'<th>'+esc(header)+'</th>').join('')}</tr></thead><tbody>${order.lines.map((line,i)=>{const part=split(line,group);return `<tr><td>${i+1}</td><td>${esc(line.sku)}${part?`<br><b>Repartido ${part.index}/${part.total}</b>`:''}</td><td>${esc(line.description)}</td><td class="preserve-lines">${positionMarkup(line,'location')}</td><td class="preserve-lines">${positionMarkup(line,'box')}</td><td>${line.stock_snapshot===null?'—':line.stock_snapshot}</td><td><b>${line.requested}</b></td><td>${line.picked||'____'}</td><td class="preserve-lines">${esc([line.issue,line.note].filter(Boolean).join('\n'))}</td></tr>`;}).join('')}</tbody></table><p class="print-total"><b>Solicitado:</b> ${count(order.lines.reduce((sum,line)=>sum+line.requested,0))} piezas · <b>Pickeado:</b> ${count(order.lines.reduce((sum,line)=>sum+line.picked,0))} piezas · <b>Filas:</b> ${order.lines.length}</p><p class="print-note">¹ Cantidad física de la clave en esa ubicación y caja al generar la hoja. “A tomar” contiene la cantidad de la fila; si no hay reserva, sigue pendiente de asignar. Las filas “Repartido” de una clave suman su cantidad asignada. Las posiciones marcadas como referencia del inventario no tienen reserva; su cantidad sigue pendiente de asignar. Registra inicio, pausas y cierre en el sistema.</p>${order.close_reason?'<p class="print-note">Motivo de cierre: '+esc(order.close_reason)+'</p>':''}<section class="print-observations"><b>Observaciones manuales</b><div class="preserve-lines">${esc(order.notes)||'________________________________________________________________________________________________________\n________________________________________________________________________________________________________'}</div></section><div class="print-signatures"><div><div class="signature-space"></div><b>${esc(order.assigned_name||'________________________')}</b><span>Responsable del pickeo</span></div><div>${approval?`<img src="${esc(approval.image)}" alt="Firma del jefe de almacén">`:'<div class="signature-space"></div>'}<b>${esc(head)}</b><span>Firma del jefe de almacén</span><small>${approval?esc(dateTime(approval.at))+' · Versión '+approval.version:'Pendiente de firma'}</small></div><div><div class="signature-space"></div><b>________________________</b><span>Recibió / hora de entrega</span></div></div>`;
    }
    $('sheetCsv').onclick=()=>{
      if(!order)return;if(notesDirty()){toast('Guarda las observaciones antes de descargar.',true);return;}
      const group=groups();csvDownload(order.reference+'.csv',[
        ['Pedido','Responsable','Clave','Reparto','Descripción','Categoría','Departamento','Ubicación','Caja','En ubicación al generar','Disponible al generar','A tomar','Pickeado','Faltan','Incidencia','Observación producto','Observaciones hoja','Jefe de almacén','Firma registrada','Fecha firma','Estado del pedido','Origen','ID pedido API','Cliente','Fuente de ubicación'],
        ...order.lines.map(line=>{const part=split(line,group);return [order.reference,order.assigned_name||'Sin responsable',line.sku,part?part.index+'/'+part.total:'',line.description,line.category,line.department,positionText(line,'location'),positionText(line,'box'),line.stock_snapshot,line.available_snapshot,line.requested,line.picked,line.requested-line.picked,line.issue,line.note,order.notes,order.approval?.name||order.warehouse_head?.name,order.approval?'Sí':'Pendiente',dateTime(order.approval?.at),order.status,order.source,order.external?.id,order.external?.customer_name,positionSource(line)];})]);
    };
    $('sheetPrint').onclick=async()=>{if(busy||!order)return;if(notesDirty()){toast('Guarda las observaciones antes de imprimir.',true);return;}try{await load(order.id);printMarkup();window.print();}catch(error){toast(error.message,true);}};
    setInterval(()=>{if(order&&$('liveTimer'))$('liveTimer').textContent=duration(order.elapsed_seconds+(order.status==='in_progress'?(performance.now()-fetched)/1000:0));},1000);
    return {load,refresh:async()=>{if(order&&!busy&&!notesDirty()&&!$('sheetTable').contains(document.activeElement)&&!$('sheetNotes').contains(document.activeElement))await load(order.id);},isBusy:()=>busy};
  }
  window.Noventia.modules.sheet={initSheet};
})();

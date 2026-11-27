(function () {
  "use strict";
const {$,api,esc,count,dateTime,debounce,parseFile,jsonDownload} = window.Noventia.modules["api"];
const {metric,table,toast,pagination,modal,field} = window.Noventia.modules["ui"];

function initManagement(ctx) {
  let invPage=1,requestSerial=0,settingsSerial=0,settingsBusy=false;
  function settingsLock(value){settingsBusy=value;document.querySelectorAll('#settingsForm input,#settingsForm textarea,#settingsForm button,#backupDownload,#backupRestore').forEach(el=>el.disabled=value);}
  async function loadInventory(page=invPage) {
    invPage=page;const serial=++requestSerial;
    const data=await api('/inventory?'+new URLSearchParams({page,q:$('inventorySearch').value}));
    if(serial!==requestSerial)return;
    const s=data.stats;
    $('inventoryMetrics').innerHTML=metric('Claves registradas',count(s.products),'Claves normalizadas sin cambiar ceros iniciales','boxes')+metric('Posiciones',count(s.positions),'Combinación de clave + ubicación + caja','grid')+metric('Piezas físicas',count(s.units),s.unverified?'Incluye conteo pendiente de validar':'Existencias registradas','boxes')+metric('Posiciones por validar',count(s.unverified),'No se reservan hasta su validación','info');
    $('confirmStockBanner').hidden=!s.unverified;
    $('inventoryCount').textContent=count(data.total)+' resultados';
    $('inventoryTable').innerHTML=table(['Clave','Producto','Categoría','Ubicación','Caja','Existencia','Reservado','Disponible','Conteo'],data.rows.map(r=>`<td class="code nowrap"><strong>${esc(r.sku)}</strong></td><td class="product-name">${esc(r.description)}</td><td>${esc(r.category)}</td><td><span class="location-tag">${esc(r.location)}</span></td><td class="code">${esc(r.box||'—')}</td><td class="number-cell">${count(r.quantity)}</td><td class="number-cell">${count(r.reserved)}</td><td class="number-cell"><strong>${r.verified?count(r.available):'Sin validar'}</strong></td><td><span class="pill ${r.verified?'completed':'partial'}">${r.verified?'Validado':'Por validar'}</span></td>`));
    pagination('inventoryPagination',data,p=>loadInventory(p).catch(e=>toast(e.message,true)));
    const i=s.import||{};
    $('inventoryImportStats').textContent=i.rows?`Última carga: ${count(i.rows)} registros · ${count(i.exact_duplicates)} filas idénticas · ${count(i.multi_location)} claves en varias posiciones. Método: ${i.mode==='rows'?'1 pieza por fila':'sumar columna de existencia'}.${i.description_conflicts?' Hay '+count(i.description_conflicts)+' claves con descripciones distintas; se conserva la primera del archivo. Revisa esos registros en el origen.':''}`:'';
  }
  $('inventorySearch').oninput=debounce(()=>loadInventory(1).catch(e=>toast(e.message,true)));
  $('confirmStock').onclick=()=>modal('Validar el conteo del archivo original',`<p class="modal-body-copy">El JSON original no incluye una columna de cantidad. El sistema ha agrupado las filas por <b>clave, ubicación y caja</b>. Dos filas idénticas se contarían como dos piezas.</p><p class="modal-body-copy">Si esas filas son duplicados de captura, utiliza “Actualizar inventario” con una columna <b>Existencia</b> o corrige cada posición con un conteo físico.</p><label class="check-line"><input name="confirmed" type="checkbox" required><span>Verifiqué que cada fila del JSON representa una pieza física, incluidas las filas idénticas.</span></label>`,async()=>{await api('/inventory/confirm',{method:'POST',body:{confirmed:true}});await loadInventory();ctx.refreshDashboard();toast('Conteo validado. Ya puedes generar o recalcular hojas.');},'Confirmar conteo');
  $('inventoryImport').onclick=()=>modal('Actualizar todo el inventario',`<p class="modal-body-copy">Reemplaza el conteo actual completo. Las posiciones que no aparezcan quedarán en cero. No se permite mientras existan pedidos abiertos.</p><div class="field"><label for="m-inventoryFile">Archivo de inventario</label><input id="m-inventoryFile" name="file" type="file" accept=".json,.csv,.xlsx,.txt,.tsv" required></div><div class="field"><label for="m-mode">Cómo interpretar las cantidades</label><select name="mode" id="m-mode"><option value="quantity">El archivo incluye una columna Existencia / Cantidad</option><option value="rows">Cada fila representa una pieza física</option></select></div><label class="check-line"><input name="confirmed" type="checkbox" required><span>Confirmo el conteo y entiendo que reemplazará el inventario completo.</span></label>`,async f=>{
    let payload=await parseFile(f.get('file'));
    if(!Array.isArray(payload)&&Array.isArray(payload.productos))payload=payload.productos;
    await api('/inventory/import',{method:'POST',body:{rows:payload,mode:f.get('mode'),confirmed:true}});await loadInventory(1);ctx.refreshDashboard();toast('Inventario actualizado.');
  },'Reemplazar inventario');
  $('stockAdjust').onclick=()=>modal('Registrar o ajustar una posición',`<p class="modal-body-copy">Registra el <b>total físico</b> de la clave en esta ubicación y caja. No es una suma. El total debe cubrir sus reservas actuales. Después recalcula las hojas pendientes si necesitas cubrir faltantes.</p><div class="form-grid two">${field('sku','Clave','','required maxlength="100"')}${field('description','Descripción (si es nueva)','','maxlength="1500"')}${field('location','Ubicación','','required maxlength="250"')}${field('box','Código de caja','','maxlength="250"')}${field('quantity','Existencia física total','','type="number" min="0" max="1000000" step="1" required')}${field('reason','Motivo del ajuste','','required maxlength="1000"')}</div>`,async f=>{await api('/inventory/adjust',{method:'POST',body:Object.fromEntries(f)});await loadInventory();ctx.refreshDashboard();toast('Existencia guardada con su motivo.');},'Guardar conteo');
  $('backupDownload').onclick=async()=>{try{jsonDownload('Noventia_respaldo_'+new Date().toISOString().slice(0,10)+'.json',await api('/backup'));toast('Respaldo generado.');}catch(e){toast(e.message,true);}};
  $('backupRestore').onclick=()=>modal('Restaurar respaldo',`<p class="modal-body-copy">Se reemplazará el contenido de este navegador. Primero descarga una copia del estado actual. El archivo se valida antes de aplicar cambios.</p><div class="field"><label for="m-backup">Archivo de respaldo JSON</label><input id="m-backup" name="file" type="file" accept=".json" required></div><label class="check-line"><input type="checkbox" required><span>Ya descargué mi respaldo actual y deseo reemplazar los datos locales.</span></label>`,async f=>{const file=f.get('file');if(file.size>100*1024*1024)throw new Error('El respaldo supera 100 MB.');let data;try{data=JSON.parse(await file.text());}catch{throw new Error('El respaldo no es un JSON válido.');}await api('/restore',{method:'POST',body:data});toast('Respaldo restaurado.');location.hash='inicio';await ctx.onSessionChanged();},'Restaurar datos');
  const eventLabels={'inventory.seed':'Inventario inicial','inventory.confirm_row_count':'Validó conteo por fila','inventory.import':'Actualizó inventario','stock.adjust':'Ajustó existencia','person.save':'Guardó persona','order.create':'Creó pedido','order.assign':'Asignó responsable','order.start':'Inició pickeo','order.pause':'Pausó pickeo','order.resume':'Reanudó pickeo','order.finish':'Completó pedido','order.partial':'Cerró con faltantes','order.paper':'Finalizó pedido asignado','order.cancel':'Canceló pedido','order.replan':'Recalculó ubicaciones','line.pick':'Registró piezas','config.save':'Guardó configuración','user.save':'Guardó usuario y perfil','session.login':'Inició sesión','order.notes':'Guardó observaciones','order.sign':'Firmó como jefe de almacén'};
  async function loadSettings(){
    const serial=++settingsSerial;settingsLock(true);
    try {
      const [config,log]=await Promise.all([api('/config'),api('/audit')]);
      if(serial!==settingsSerial)return;
      $('warehouseName').value=config.warehouse;$('loginOptional').checked=config.login_optional;$('routePriorities').value=config.priorities.join('\n');
      $('auditTable').innerHTML=table(['Fecha','Registro','Acción','Referencia','Detalle'],log.events.map(e=>`<td class="nowrap">${dateTime(e.at)}</td><td>${esc(e.actor||'Sistema')}</td><td>${esc(eventLabels[e.event]||e.event)}</td><td class="code">${esc(e.entity)}</td><td class="audit-details">${esc(e.details==='{}'?'—':e.details)}</td>`));
    } finally {if(serial===settingsSerial)settingsLock(false);}
  }
  $('settingsForm').onsubmit=async event=>{
    event.preventDefault();if(settingsBusy)return;
    const data={warehouse:$('warehouseName').value,priorities:$('routePriorities').value,login_optional:$('loginOptional').checked};
    settingsLock(true);
    try {
      const saved=await api('/config',{method:'POST',body:data});
      $('warehouseName').value=saved.warehouse;$('routePriorities').value=saved.priorities.join('\n');$('loginOptional').checked=saved.login_optional;
      await ctx.refreshSession();ctx.refreshDashboard();toast('Configuración guardada.');
    }catch(error){toast(error.message,true);}finally{settingsLock(false);}
  };
  return {loadInventory,loadSettings};
}

window.Noventia.modules["management"]={initManagement};
})();

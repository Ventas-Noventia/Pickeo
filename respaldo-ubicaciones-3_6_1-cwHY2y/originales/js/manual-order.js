(function () {
  'use strict';
  const {$,api,esc,count,csvDownload}=window.Noventia.modules.api;
  const {table,empty,metric,toast,modal,pagination}=window.Noventia.modules.ui;
  const normalize=value=>String(value||'').trim().toUpperCase();
  const rowKey=row=>JSON.stringify([row.Clave,row.Ubicación||'',row.Caja||'']);

  function initManualOrder(ctx,onGenerate) {
    let rows=[],editing=-1,draftPage=1,previewPage=1,busy=false,adding=false,autoPosition=true,lookupLoading=false,owner=null,product=null,lookupSerial=0,lookupTimer,previewSerial=0,previewTimer,preview=null,previewLoading=false,expanded=false,lastCode='';
    const memory=new Map(),fields=['manualSku','manualQty','manualLocation','manualBox'];
    const storageKey=()=> 'noventia_manual_v32_'+owner;
    function readForm(){return Object.fromEntries(fields.map(id=>[id,$(id).value]));}
    function saveDraft() {
      if(owner===null)return;
      const draft={version:1,rows,editing,autoPosition,form:readForm(),reference:$('orderReference').value};memory.set(owner,structuredClone(draft));
      try{sessionStorage.setItem(storageKey(),JSON.stringify(draft));$('manualDraftState').textContent='Borrador guardado en esta pestaña';}
      catch{$('manualDraftState').textContent='Borrador temporal en esta pestaña';}
      syncButtons();
    }
    function storedDraft() {
      let draft=memory.get(owner);if(!draft)try{draft=JSON.parse(sessionStorage.getItem(storageKey())||'null');}catch{}
      if(!draft||draft.version!==1||!Array.isArray(draft.rows)||draft.rows.length>20000)return null;
      const valid=draft.rows.every(row=>row&&typeof row.Clave==='string'&&row.Clave.trim()&&row.Clave.length<=100&&Number.isSafeInteger(row.Cantidad)&&row.Cantidad>=1&&row.Cantidad<=1000000&&typeof row.Ubicación==='string'&&row.Ubicación.length<=250&&typeof row.Caja==='string'&&row.Caja.length<=250);
      return valid?draft:null;
    }
    function entryError(message=''){$('manualEntryError').textContent=message;$('manualEntryError').hidden=!message;}
    function syncButtons() {
      $('generateManual').disabled=busy||adding||lookupLoading||!rows.length||previewLoading||!preview;
      $('generateManual').textContent=preview?.shortage?`Generar hoja · ${count(preview.shortage)} piezas faltantes`:'Generar hoja de pickeo →';
      $('manualDraftCsv').disabled=$('clearManual').disabled=busy||adding||!rows.length;
      $('manualRows').querySelectorAll('[data-manual-edit],[data-manual-remove]').forEach(button=>button.disabled=busy||adding);
      $('manualSaveRow').disabled=busy||adding||lookupLoading;$('manualSaveRow').textContent=lookupLoading?'Consultando inventario…':editing>=0?'Guardar fila':'Añadir producto';
      const dirty=normalize($('manualSku').value)||normalize($('manualLocation').value)||normalize($('manualBox').value)||$('manualQty').value!=='1';
      $('manualCancelEdit').hidden=editing<0&&!dirty;$('manualCancelEdit').disabled=busy||adding;$('manualCancelEdit').textContent=editing>=0?'Cancelar edición':'Limpiar campos';
    }
    function resetEntry() {
      editing=-1;lastCode='';autoPosition=true;$('manualAutoPosition').checked=true;$('manualSku').value='';$('manualQty').value='1';$('manualLocation').value='';$('manualBox').value='';
      product=null;lookupLoading=false;lookupSerial++;expanded=false;renderProduct();entryError();syncButtons();
    }
    function renderRows() {
      draftPage=Math.max(1,Math.min(draftPage,Math.ceil(rows.length/30)||1));const start=(draftPage-1)*30,visible=rows.slice(start,start+30).map((row,index)=>({row,i:start+index}));
      $('manualRows').innerHTML=rows.length?table(['Clave / producto','Cantidad','Ubicación solicitada','Caja solicitada',''],visible.map(({row,i})=>`<td><strong class="code">${esc(row.Clave)}</strong>${row.Descripción?'<small class="muted block">'+esc(row.Descripción)+'</small>':''}${i===editing?'<small class="editing-tag">Editando esta fila</small>':''}</td><td class="number-cell"><b>${count(row.Cantidad)}</b></td><td>${row.Ubicación?'<span class="location-tag">'+esc(row.Ubicación)+'</span>':'<span class="muted">Reparto automático</span>'}</td><td class="code">${row.Caja?esc(row.Caja):'<span class="muted">Cualquier caja disponible</span>'}</td><td><div class="actions"><button type="button" class="button secondary small" data-manual-edit="${i}" ${busy?'disabled':''}>Editar</button><button type="button" class="icon-button" data-manual-remove="${i}" aria-label="Quitar ${esc(row.Clave)} de ${esc(row.Ubicación||'reparto automático')}" ${busy?'disabled':''}>×</button></div></td>`))+(rows.length>30?'<div id="manualDraftPagination" class="pagination"></div>':''):
        empty('Arma tu siguiente recorrido','Escribe una clave, indica las piezas y añade el producto al borrador.');
      if(rows.length>30)pagination('manualDraftPagination',{total:rows.length,page:draftPage,pages:Math.ceil(rows.length/30)},page=>{draftPage=page;renderRows();});
      $('manualRows').querySelectorAll('[data-manual-edit]').forEach(button=>button.onclick=()=>editRow(Number(button.dataset.manualEdit)));
      $('manualRows').querySelectorAll('[data-manual-remove]').forEach(button=>button.onclick=()=>{
        if(busy||adding)return;const index=Number(button.dataset.manualRemove);rows.splice(index,1);
        if(editing===index)resetEntry();else if(editing>index)editing--;
        saveDraft();renderRows();schedulePreview();
      });syncButtons();
    }
    function renderProduct() {
      $('manualProductInfo').innerHTML='';$('manualPositions').innerHTML='';$('manualLocationOptions').innerHTML='';$('manualBoxOptions').innerHTML='';
      updateInventoryFields();
      if(!product){$('manualSelectionInfo').textContent='Escribe la clave para completar descripción, ubicación, caja y existencias desde el inventario.';return;}
      if(!product.found){$('manualProductInfo').innerHTML=`<div class="notice warning"><div><b>${esc(product.sku)} · Clave sin inventario</b><p>Puedes capturar ubicación y caja. La hoja conservará el producto como faltante hasta registrar y validar su existencia.</p></div></div>`;renderSelection();return;}
      $('manualProductInfo').innerHTML=`<div><span class="eyebrow">PRODUCTO ENCONTRADO</span><strong>${esc(product.description||product.sku)}</strong><small class="muted block">${esc(product.sku)}${product.category?' · '+esc(product.category):''}</small></div><span class="pill neutral">${count(product.positions.length)} posiciones</span>`;
      const positions=expanded?product.positions:product.positions.slice(0,8);
      $('manualPositions').innerHTML=`<div class="manual-positions-label">Elige ubicación y caja del inventario <small>Disponible después de reservas actuales</small></div><div class="position-options">${positions.map(position=>{
        const index=product.positions.indexOf(position);
        return `<button class="position-option ${position.verified&&position.available?'':'position-unavailable'}" type="button" data-position="${index}" ${busy?'disabled':''}><span><b>${esc(position.location)}</b><small>${esc(position.box||'Sin caja')}</small></span><span><strong>${position.verified?count(position.available):'Sin validar'}</strong><small>${position.verified?'disponibles':'conteo pendiente'} · ${count(position.quantity)} físicas</small></span></button>`;
      }).join('')}</div>${product.positions.length>8?`<button id="manualMorePositions" type="button" class="button ghost small">${expanded?'Mostrar menos':'Ver las '+count(product.positions.length)+' posiciones'}</button>`:''}`;
      $('manualPositions').querySelectorAll('[data-position]').forEach(button=>button.onclick=()=>{
        const position=product.positions[Number(button.dataset.position)];autoPosition=false;$('manualAutoPosition').checked=false;$('manualLocation').value=position.location;$('manualBox').value=position.box;renderSelection();saveDraft();$('manualQty').focus();$('manualQty').select();
      });
      if($('manualMorePositions'))$('manualMorePositions').onclick=()=>{expanded=!expanded;renderProduct();};
      renderSelection();
    }
    function completePosition() {
      if(!autoPosition)return;
      const positions=product?.found?product.positions:[],position=positions.find(item=>item.verified&&item.available>0)||positions.find(item=>item.quantity>0)||positions[0];
      $('manualLocation').value=position?.location||'';$('manualBox').value=position?.box||'';
    }
    function updateInventoryFields() {
      const found=product?.found,location=normalize($('manualLocation').value),box=normalize($('manualBox').value);
      const positions=found?product.positions.filter(position=>autoPosition||((!location||position.location===location)&&(!box||position.box===box))):[];
      const physical=positions.reduce((sum,position)=>sum+position.quantity,0),available=positions.reduce((sum,position)=>sum+position.available,0),unverified=positions.some(position=>!position.verified&&position.quantity>0);
      $('manualDescription').value=found?product.description||'Sin descripción registrada':'';
      $('manualStock').value=found?count(physical):'';
      $('manualAvailable').value=found?(unverified?(available?count(available)+' validadas':'Por validar'):count(available)):'';
      $('manualStockLabel').textContent=autoPosition?'Existencia total':'Existencia en selección';$('manualAvailableLabel').textContent=autoPosition?'Disponible total':'Disponible en selección';
      $('manualPositionModeHelp').textContent=autoPosition?'Ubicación y caja se completan con la primera posición disponible. Si hacen falta más piezas, la hoja reparte entre las demás posiciones.':'Se recogerá solo en la ubicación / caja indicada. Activa el modo automático para que el sistema elija y reparta.';
    }
    function renderSelection() {
      const location=normalize($('manualLocation').value),box=normalize($('manualBox').value),qty=Number($('manualQty').value);
      updateInventoryFields();
      if(!product?.found){$('manualSelectionInfo').textContent='Ubicación y caja se guardan con esta fila. La cantidad solicitada no se utiliza como existencia física.';return;}
      const locations=[...new Set(product.positions.map(position=>position.location))],boxChoices=[...new Set(product.positions.filter(position=>!location||position.location===location).map(position=>position.box).filter(Boolean))];
      $('manualLocationOptions').innerHTML=locations.map(value=>`<option value="${esc(value)}"></option>`).join('');
      $('manualBoxOptions').innerHTML=boxChoices.map(value=>`<option value="${esc(value)}"></option>`).join('');
      const matches=product.positions.filter(position=>autoPosition||((!location||position.location===location)&&(!box||position.box===box))),available=matches.reduce((sum,position)=>sum+position.available,0),unverified=matches.some(position=>!position.verified&&position.quantity>0);
      const selected=!autoPosition&&Boolean(location||box);
      $('manualSelectionInfo').className='small-copy '+(!matches.length||unverified||qty>available?'manual-selection-warning':'muted');
      $('manualSelectionInfo').textContent=!matches.length?'Esta combinación de ubicación y caja no está registrada para la clave. Se conservará como faltante, sin descontar otra posición.':unverified?'Hay existencias pendientes de validar. La vista previa separa lo asignable y lo faltante.':`${selected?'Solo se recogerá en la ubicación / caja indicada.':'El sistema repartirá entre las posiciones disponibles.'} Disponibles ahora: ${count(available)} piezas.${qty>available?' Lo que no alcance se mostrará como faltante.':''} La vista previa también considera las demás filas del borrador.`;
      $('manualPositions').querySelectorAll('[data-position]').forEach(button=>{const position=product.positions[Number(button.dataset.position)];button.classList.toggle('selected',Boolean(location||box)&&(!location||position.location===location)&&(!box||position.box===box));});
    }
    async function lookup() {
      clearTimeout(lookupTimer);const sku=normalize($('manualSku').value),serial=++lookupSerial,currentOwner=owner;
      if(!sku){product=null;lookupLoading=false;renderProduct();syncButtons();return;}
      lookupLoading=true;syncButtons();
      $('manualProductInfo').innerHTML='<span class="muted small-copy">Buscando la clave en el inventario…</span>';
      try {const result=await api('/inventory/product?'+new URLSearchParams({sku}));if(serial!==lookupSerial||owner!==currentOwner||normalize($('manualSku').value)!==sku)return;product=result;completePosition();renderProduct();saveDraft();}
      catch(error){if(serial!==lookupSerial)return;product=null;renderProduct();$('manualProductInfo').innerHTML='<p class="notice error">'+esc(error.message)+'</p>';}
      finally{if(serial===lookupSerial){lookupLoading=false;syncButtons();}}
    }
    function schedulePreview() {
      clearTimeout(previewTimer);const serial=++previewSerial;preview=null;previewPage=1;previewLoading=Boolean(rows.length);
      if(!rows.length){$('manualPreview').innerHTML='';syncButtons();return;}
      $('manualPreview').innerHTML='<div class="notice info">Comprobando ubicaciones, cantidades y reservas del borrador…</div>';syncButtons();
      const payload=structuredClone(rows),currentOwner=owner;
      previewTimer=setTimeout(async()=>{
        try {
          const result=await api('/orders/preview',{method:'POST',body:{payload}});
          if(serial!==previewSerial||owner!==currentOwner)return;preview=result;previewLoading=false;renderPreview();
        }catch(error){if(serial!==previewSerial||owner!==currentOwner)return;previewLoading=false;preview=null;$('manualPreview').innerHTML=`<div class="notice error">${esc(error.message)}</div><button id="manualRetryPreview" class="button secondary small" type="button">Volver a comprobar</button>`;$('manualRetryPreview').onclick=schedulePreview;}
        finally {if(serial===previewSerial)syncButtons();}
      },160);
    }
    function renderPreview() {
      $('manualPreview').innerHTML=`<div class="manual-preview-heading"><div><span class="eyebrow">ANTES DE GENERAR</span><h3>Así quedará el recorrido</h3><p class="muted small-copy">Las posiciones indicadas se atienden primero; las filas automáticas usan el inventario restante.</p></div><button id="refreshManualPreview" class="button secondary small" type="button">Actualizar disponibilidad</button></div><div class="metrics compact">${metric('Piezas solicitadas',count(preview.requested))+metric('Con existencia validada',count(preview.allocated))+metric('Piezas faltantes',count(preview.shortage))+metric('Posiciones a visitar',count(preview.positions))}</div>${preview.shortage?'<div class="notice warning">Hay '+count(preview.shortage)+' piezas sin asignar. Puedes corregir el borrador o generar la hoja con los faltantes visibles. No se podrá finalizar como éxito hasta resolverlos.</div>':''}${table(['Clave','Ubicación','Caja','En ubicación','Disponible¹','A tomar','Estado'],preview.lines.slice((previewPage-1)*50,previewPage*50).map(line=>`<td class="code"><b>${esc(line.sku)}</b></td><td>${line.location?'<span class="location-tag">'+esc(line.location)+'</span>':'Sin ubicación'}</td><td class="code">${esc(line.box||'—')}</td><td class="number-cell">${line.stock_snapshot===null?'—':count(line.stock_snapshot)}</td><td class="number-cell">${line.available_snapshot===null?'—':count(line.available_snapshot)}</td><td class="number-cell"><b>${count(line.requested)}</b></td><td><span class="pill ${line.stock_id?'completed':'partial'}">${line.stock_id?'Asignable':'Faltante'}</span>${line.issue?'<small class="muted block">'+esc(line.issue)+'</small>':''}</td>`))}${preview.lines.length>50?'<div id="manualPreviewPagination" class="pagination"></div>':''}<p class="muted small-copy">¹ Cantidad disponible al asignar esta posición en la vista previa. Es una estimación; todavía no hay piezas reservadas para este borrador.</p>`;
      $('refreshManualPreview').onclick=schedulePreview;
      if(preview.lines.length>50)pagination('manualPreviewPagination',{total:preview.lines.length,page:previewPage,pages:Math.ceil(preview.lines.length/50)},page=>{previewPage=page;renderPreview();});
    }
    function editRow(index) {
      if(busy||adding)return;const row=rows[index];editing=index;lastCode=row.Clave;autoPosition=!row.Ubicación&&!row.Caja;$('manualAutoPosition').checked=autoPosition;
      $('manualSku').value=row.Clave;$('manualQty').value=row.Cantidad;$('manualLocation').value=row.Ubicación;$('manualBox').value=row.Caja;
      entryError();renderRows();saveDraft();lookup();$('manualSku').focus();$('manualAdd').scrollIntoView({block:'center',behavior:'smooth'});
    }
    $('manualAdd').onsubmit=async event=>{
      event.preventDefault();if(busy||adding)return;adding=true;syncButtons();
      try {
      const requestedSku=normalize($('manualSku').value),requestedOwner=owner;
      if(!product||product.sku!==requestedSku)await lookup();
      if(busy||owner!==requestedOwner||normalize($('manualSku').value)!==requestedSku)return;
      if(!product||product.sku!==requestedSku){entryError('No se pudo consultar la clave. Vuelve a intentarlo antes de añadir el producto.');return;}
      const sku=normalize($('manualSku').value),quantity=Number($('manualQty').value),location=autoPosition?'':normalize($('manualLocation').value),box=autoPosition?'':normalize($('manualBox').value);
      if(!sku||sku.length>100||!Number.isSafeInteger(quantity)||quantity<1||quantity>1000000||location.length>250||box.length>250){entryError('Revisa la clave, ubicación, caja y una cantidad entera entre 1 y 1,000,000.');return;}
      const row={Clave:sku,Cantidad:quantity,Ubicación:location,Caja:box,Descripción:product?.sku===sku?product.description||'':''},next=rows.filter((_,index)=>index!==editing),existing=next.find(item=>rowKey(item)===rowKey(row));
      if(existing&&existing.Cantidad+quantity>1000000){entryError('La cantidad acumulada de esta clave, ubicación y caja supera 1,000,000.');return;}
      if(!existing&&next.length>=20000){entryError('El borrador admite hasta 20,000 filas.');return;}
      if(existing)existing.Cantidad+=quantity;else next.splice(editing>=0?Math.min(editing,next.length):next.length,0,row);
      const wasEditing=editing>=0;rows=next;if(!wasEditing)draftPage=Math.ceil(rows.length/30);resetEntry();saveDraft();renderRows();schedulePreview();$('manualSku').focus();toast(wasEditing?'Fila actualizada.':'Producto añadido al borrador.');
      }finally{adding=false;syncButtons();}
    };
    $('manualSku').oninput=()=>{
      const code=normalize($('manualSku').value);entryError();
      if(code!==lastCode){autoPosition=true;$('manualAutoPosition').checked=true;$('manualLocation').value='';$('manualBox').value='';lastCode=code;product=null;expanded=false;lookupSerial++;renderProduct();}
      saveDraft();clearTimeout(lookupTimer);lookupTimer=setTimeout(lookup,220);
    };
    $('manualQty').oninput=()=>{entryError();renderSelection();saveDraft();};
    for(const id of ['manualLocation','manualBox'])$(id).oninput=()=>{autoPosition=false;$('manualAutoPosition').checked=false;entryError();renderSelection();saveDraft();};
    $('manualAutoPosition').onchange=()=>{autoPosition=$('manualAutoPosition').checked;if(autoPosition)completePosition();renderSelection();saveDraft();};
    $('manualSku').onkeydown=async event=>{if(event.key==='Enter'){event.preventDefault();await lookup();if(document.activeElement===$('manualSku')){$('manualQty').focus();$('manualQty').select();}}};
    for(const [from,to] of [['manualQty','manualLocation'],['manualLocation','manualBox']])$(from).onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();$(to).focus();}};
    $('manualCancelEdit').onclick=()=>{resetEntry();saveDraft();renderRows();};
    $('orderReference').addEventListener('input',saveDraft);
    $('clearManual').onclick=()=>modal('Vaciar el borrador',`<p>Se quitarán las <b>${count(rows.length)} filas</b> de esta captura. Los pedidos ya generados y el inventario se conservan.</p>`,async()=>{clear();toast('Borrador vacío.');},'Vaciar borrador');
    $('manualDraftCsv').onclick=()=>csvDownload('Captura_manual.csv',[['Clave','Cantidad','Ubicación','Caja'],...rows.map(row=>[row.Clave,row.Cantidad,row.Ubicación,row.Caja])]);
    $('generateManual').onclick=()=>{
      if(busy||adding||lookupLoading||!rows.length||!preview||previewLoading)return;
      if(editing>=0){entryError('Guarda la fila que estás editando o cancela la edición antes de generar.');$('manualAdd').scrollIntoView({block:'center'});return;}
      if(normalize($('manualSku').value)||normalize($('manualLocation').value)||normalize($('manualBox').value)||$('manualQty').value!=='1'){entryError('Hay un producto sin añadir. Pulsa Añadir producto o Limpiar campos antes de generar.');$('manualAdd').scrollIntoView({block:'center'});return;}
      onGenerate(structuredClone(rows));
    };
    function clear(){rows=[];draftPage=1;resetEntry();$('orderReference').value='';saveDraft();renderRows();schedulePreview();}
    function load() {
      const nextOwner=String(ctx.session?.user?.id||'optional');
      if(owner!==nextOwner){
        if(owner!==null)saveDraft();owner=nextOwner;rows=[];draftPage=1;resetEntry();const draft=storedDraft();
        if(draft){rows=draft.rows.map(row=>({...row,Clave:normalize(row.Clave),Ubicación:normalize(row.Ubicación),Caja:normalize(row.Caja)}));editing=Number.isInteger(draft.editing)&&draft.editing>=0&&draft.editing<rows.length?draft.editing:-1;for(const id of fields){const value=draft.form?.[id];if(typeof value==='string'&&value.length<=250)$(id).value=value;}$('orderReference').value=String(draft.reference||'').slice(0,100);lastCode=normalize($('manualSku').value);}
        else $('orderReference').value='';
        autoPosition=typeof draft?.autoPosition==='boolean'?draft.autoPosition:!normalize($('manualLocation').value)&&!normalize($('manualBox').value);$('manualAutoPosition').checked=autoPosition;
        if(editing>=0)draftPage=Math.floor(editing/30)+1;
      }
      renderRows();schedulePreview();lookup();
    }
    renderRows();renderProduct();
    return {load,clear,saveDraft,setBusy:value=>{busy=value;renderRows();syncButtons();}};
  }
  window.Noventia.modules['manual-order']={initManualOrder};
})();

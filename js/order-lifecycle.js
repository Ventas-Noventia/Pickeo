(function(){
  'use strict';
  const {$,api,esc,dateTime}=window.Noventia.modules.api;
  const {modal,toast,personOptions}=window.Noventia.modules.ui;
  function initOrderLifecycle(ctx){
    function cancellationText(rows){return `<p>${rows.length===1?'Este pedido se canceló':'Estos pedidos se cancelaron'} antes de iniciar. ¿Deseas continuar y generar un nuevo pickeo?</p><ul class="retry-history">${rows.map(o=>`<li><b>${esc(o.reference)}</b> · Intento ${o.attempt}<br>Cancelado: ${esc(dateTime(o.cancelled_at))}${o.reason?'<br>'+esc(o.reason):''}</li>`).join('')}</ul><p class="muted small-copy">Se asignarán las existencias disponibles ahora. La cancelación anterior quedará en el historial.</p>`;}
    function askExisting(row,callback){const choose=!ctx.workSheets.active&&(!ctx.session.user||ctx.can('orders.manage'));modal('Este pedido se canceló anteriormente',cancellationText([row])+(choose?`<div class="field"><label for="retryPerson">Responsable del nuevo pickeo</label><select id="retryPerson" name="person">${personOptions(ctx.users,Number($('orderPerson').value),'Sin asignar (modo opcional)')}</select></div>`:''),async form=>{if(choose)$('orderPerson').value=form.get('person');},'Sí, continuar',{cancelLabel:'No, volver',afterSuccess:()=>callback({[row.id]:row.version})});}
    async function prepare(data,{choosePerson=false}={}){
      const {conflicts}=await api('/orders/check',{method:'POST',body:data});
      const blocked=conflicts.find(o=>!o.can_retry);if(blocked)throw new Error('El pedido '+blocked.reference+(blocked.replaced_by?' ya tiene un intento más reciente.':' ya tiene una hoja que no se puede repetir.')+' Abre su hoja desde Pedidos.');
      const pending=conflicts.filter(o=>data.retry_cancelled?.[o.id]!==o.version);if(!pending.length)return data;
      const allowed=ctx.session.user&&!ctx.can('orders.manage')?ctx.users.filter(u=>u.id===ctx.session.user.id):ctx.users;
      return new Promise(resolve=>modal('Pickeo cancelado anteriormente',cancellationText(pending)+(choosePerson?`<div class="field"><label for="retryPerson">Responsable del nuevo pickeo</label><select id="retryPerson" name="person">${personOptions(allowed,data.assigned_to,'Sin asignar (modo opcional)')}</select></div>`:''),async form=>{data={...data,retry_cancelled:{...data.retry_cancelled,...Object.fromEntries(pending.map(o=>[o.id,o.version]))},...(choosePerson?{assigned_to:Number(form.get('person'))||null}:{})};},'Sí, generar nuevamente',{cancelLabel:'No, volver',onCancel:()=>resolve(null),afterSuccess:()=>resolve(data)}));
    }
    async function retry(order){
      if(order.external){ctx.pendingApiRetry={id:order.external.id,assigned_to:order.assigned_to,owner:ctx.session.user?.id||null};location.hash='nuevo';return;}
      try{const body=await prepare({reference:order.reference,payload:order.items.map(i=>({Clave:i.sku,Cantidad:i.requested,Ubicación:i.location,Caja:i.box,Descripción:i.description})),assigned_to:order.assigned_to,source:order.source,...ctx.workSheets.creationData()},{choosePerson:!ctx.workSheets.active});if(!body)return;const result=await api('/orders',{method:'POST',body});ctx.refreshDashboard();location.hash='hoja/'+result.orders[0].id;toast('Nuevo pickeo generado. La cancelación anterior se conserva.');ctx.workSheets.afterCreate(result.orders);}catch(error){toast(error.message,true);}
    }
    return {prepare,askExisting,retry};
  }
  window.Noventia.modules.orderLifecycle={initOrderLifecycle};
})();

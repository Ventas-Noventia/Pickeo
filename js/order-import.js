(function () {
  "use strict";
const {$,api,esc,parseFile} = window.Noventia.modules["api"];
const {toast,personOptions} = window.Noventia.modules["ui"];
const {initManualOrder}=window.Noventia.modules['manual-order'];
const {initRemoteOrders}=window.Noventia.modules.remoteOrdersUI;

function initOrderImport(ctx) {
  let busy=false;
  const manual=initManualOrder(ctx,payload=>run(()=>create(payload,'Captura manual')));
  const remote=initRemoteOrders(ctx);
  function message(text,error=false) {const e=$('importMessage');e.className='notice '+(error?'error':'success');e.textContent=text;e.hidden=false;}
  async function create(payload,source,reference='') {
    const body=await ctx.orderLifecycle.prepare({payload,reference:$('orderReference').value.trim()||reference||('PED-'+Date.now()),
      ...ctx.workSheets.creationData(),assigned_to:Number($('orderPerson').value)||null,source,stock_confirmed:$('directStockConfirmed').checked});
    if(!body)return;const result=await api('/orders',{method:'POST',body});
    ctx.refreshDashboard();
    if (result.orders.length===1) {
      message('Pedido generado y guardado. Las piezas disponibles ya están reservadas.');
      if(source==='Captura manual')manual.clear();$('orderText').value='';$('orderReference').value='';
      location.hash='hoja/'+result.orders[0].id;
    } else {
      message(`${result.orders.length} hojas generadas. Cada pedido tiene sus propias reservas.`);
      $('batchResults').innerHTML=result.orders.map(o=>`<div class="batch-item"><span><b>${esc(o.reference)}</b> · ${o.lines} filas${o.shortage?' · '+o.shortage+' piezas faltantes':''}</span><a class="button secondary small" href="#hoja/${o.id}">Abrir hoja →</a></div>`).join('');
    }
    ctx.workSheets.afterCreate(result.orders);
    toast(result.orders.length===1?'Hoja de pickeo generada.':result.orders.length+' hojas generadas.');
  }
  async function run(fn) {
    if(busy)return;busy=true;manual.setBusy(true);$('importBusy').hidden=false;$('importMessage').hidden=true;$('batchResults').innerHTML='';
    document.querySelectorAll('#page-nuevo button,#page-nuevo input,#page-nuevo select,#page-nuevo textarea').forEach(x=>x.disabled=true);
    try{await fn();}catch(error){message(error.message,true);toast(error.message,true);}
    finally{busy=false;$('importBusy').hidden=true;document.querySelectorAll('#page-nuevo button,#page-nuevo input,#page-nuevo select,#page-nuevo textarea').forEach(x=>x.disabled=false);manual.setBusy(false);$('orderFile').value='';loadResponsible();}
  }
  async function fileOrder(file) {if(file)await run(async()=>create(await parseFile(file),file.name,file.name.replace(/\.[^.]+$/,'')));}
  $('orderFile').onchange=e=>fileOrder(e.target.files[0]);
  $('dropzone').ondragover=e=>{e.preventDefault();$('dropzone').classList.add('dragover');};
  $('dropzone').ondragleave=()=>$('dropzone').classList.remove('dragover');
  $('dropzone').ondrop=e=>{e.preventDefault();$('dropzone').classList.remove('dragover');fileOrder(e.dataTransfer.files[0]);};
  document.querySelectorAll('[data-import-tab]').forEach(button=>button.onclick=()=>{
    document.querySelectorAll('[data-import-tab]').forEach(b=>{const selected=b===button;b.classList.toggle('active',selected);b.setAttribute('aria-selected',String(selected));});
    document.querySelectorAll('.import-content').forEach(el=>el.hidden=el.id!=='import-'+button.dataset.importTab);
    $('orderReferenceField').hidden=$('orderTemplateLink').hidden=button.dataset.importTab==='api';
    $('directStockOptions').hidden=['manual','api'].includes(button.dataset.importTab);
    if(button.dataset.importTab==='api')remote.load();
  });
  $('generateText').onclick=()=>run(async()=>{
    if(!$('orderText').value.trim())throw new Error('Pega el pedido antes de generar la hoja.');
    const file=new File([$('orderText').value],'pedido.txt',{type:'text/plain'});
    await create(await parseFile(file),'Texto pegado');
  });
  function loadResponsible(){
    const user=ctx.session?.user,work=ctx.workSheets.active;
    $('orderPerson').innerHTML=personOptions(ctx.users,work?.assigned_to||(user&&!ctx.can('orders.manage')?user.id:Number($('orderPerson').value)||user?.id),'Sin asignar (modo opcional)');
    $('orderPerson').disabled=Boolean(work||(user&&!ctx.can('orders.manage')));
    $('orderPersonHelp').textContent=work?'Se añadirá a '+work.reference+' · Responsable: '+work.assigned_name+'.':user&&ctx.can('orders.manage')?'Elige quién preparará el pedido. Puedes reasignarlo antes de iniciar.':user?'Responsable automático: '+user.name+'. Se toma de la sesión activa.':'Sin sesión: puedes elegir una persona o continuar sin asignar. No se atribuye rendimiento a una persona hasta asignarla.';
  }
  ctx.loadResponsible=loadResponsible;
  return {load:()=>{loadResponsible();manual.load();remote.load();const retry=ctx.pendingApiRetry;ctx.pendingApiRetry=null;if(retry&&retry.owner===(ctx.session.user?.id||null)){if(!ctx.workSheets.active&&(!ctx.session.user||ctx.can('orders.manage')))$('orderPerson').value=String(retry.assigned_to||'');document.querySelector('[data-import-tab=api]').click();$('apiOrderId').value=retry.id;$('apiLookupType').value='id';$('apiQuickForm').requestSubmit();}}};
}

window.Noventia.modules["order-import"]={initOrderImport};
})();

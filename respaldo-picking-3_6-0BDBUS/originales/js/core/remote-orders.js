(function (root,factory) {
  const value=factory();
  if(typeof module==='object'&&module.exports)module.exports=value;
  if(root.Noventia?.modules)root.Noventia.modules.remoteOrders=value;
})(typeof window==='undefined'?globalThis:window,function () {
  'use strict';
  const API_ROOT='https://www.noventia.com.mx/api/v1/invoicing/';
  const PROVIDER='noventia-invoicing';
  class RemoteError extends Error {constructor(message,status=400,code='REMOTE_ERROR'){super(message);this.status=status;this.code=code;}}
  const check=(condition,message,status=400,code)=>{if(!condition)throw new RemoteError(message,status,code);};
  function string(value,label,max=100,required=false){check(typeof value==='string'||value===null||value===undefined,`${label}: formato no válido.`);const result=String(value??'').trim();check(!required||result,`Falta ${label}.`);check(result.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(result),`${label}: longitud o caracteres no válidos.`);return result;}
  function remoteId(value){if(typeof value==='number')check(Number.isSafeInteger(value)&&value>=1,'El ID del pedido no es válido.');const id=String(value??'');check(/^[a-zA-Z0-9_-]{1,100}$/.test(id),'El ID del pedido no es válido.');return id;}
  function integer(value,label,min=1,max=1000000){check(typeof value==='number'||typeof value==='string',`${label}: usa una cantidad entera.`);check(/^\d+$/.test(String(value)),`${label}: usa una cantidad entera.`);const n=Number(value);check(Number.isSafeInteger(n)&&n>=min&&n<=max,`${label}: cantidad fuera de rango.`);return n;}
  function normalizeList(raw){
    check(raw&&Array.isArray(raw.data),'La API no devolvió un listado data válido.');check(raw.data.length<=1000,'La página contiene demasiados pedidos.');
    const seen=new Set(),orders=raw.data.map(order=>{
      check(order&&typeof order==='object','Hay un pedido no válido.');const id=remoteId(order.id);check(!seen.has(id),'La página repite un ID de pedido.');seen.add(id);
      return {id,reference:string(order.order_number,'folio',100,true),placed_at:string(order.placed_at,'fecha',100),order_status:string(order.order_status,'estado',80),payment_status:string(order.payment_status,'estado de pago',80),customer_name:string(order.customer?.name,'cliente',200)};
    });
    const meta=raw.meta||{},page=integer(meta.current_page??1,'Página',1),last=integer(meta.last_page??1,'Última página',1),perPage=integer(meta.per_page??Math.max(1,orders.length),'Tamaño de página',1,1000),total=integer(meta.total??orders.length,'Total',0,100000000);
    check(page<=last,'La paginación de la API no es válida.');return {orders,page,pages:last,per_page:perPage,total};
  }
  function normalizeDetail(raw,selected){
    const data=raw?.data,order=data?.order;check(order&&typeof order==='object'&&!Array.isArray(order),'El detalle debe incluir data.order.');
    const id=remoteId(order.id),reference=string(order.order_number,'folio',100,true);
    check(!selected||id===remoteId(selected.id),'El detalle corresponde a otro ID de pedido.');
    check(!selected||selected.reference===undefined||reference.toUpperCase()===String(selected.reference).trim().toUpperCase(),'El folio del detalle no coincide con el pedido seleccionado.');
    const status=string(order.order_status,'estado',80);check(!['cancelled','canceled','refunded'].includes(status.toLowerCase()),'El pedido está cancelado o reembolsado. Revisa su estado antes de importarlo.');
    check(Array.isArray(data.items)&&data.items.length>0&&data.items.length<=20000,'El detalle necesita entre 1 y 20,000 productos en data.items.');
    const payload=data.items.map((item,index)=>{
      check(item&&typeof item==='object',`Producto ${index+1}: formato no válido.`);
      check(item.is_withdrawn===undefined||item.is_withdrawn===false,`Producto ${index+1}: está marcado como retirado o su marca no es válida. Revisa el pedido antes de importarlo.`);
      const sku=string(item.sku,`SKU del producto ${index+1}`,100,true).toUpperCase(),quantity=integer(item.quantity,`Cantidad de ${sku}`),name=string(item.name,'nombre de producto',1500);
      return {Clave:sku,Cantidad:quantity,Descripción:name};
    });
    return {reference,payload,external:{provider:PROVIDER,id,order_number:reference,order_status:status,payment_status:string(data.payment?.status,'estado de pago',80),placed_at:string(order.placed_at,'fecha',100),customer_name:string(data.customer?.name,'cliente',200)}};
  }
  function authToken(raw,now=Date.now()){
    const data=raw?.data&&typeof raw.data==='object'?raw.data:raw,token=data?.access_token??data?.token??raw?.access_token??raw?.token;
    check(typeof token==='string'&&token.length>=1&&token.length<=16384&&!/\s/.test(token),'La autenticación no devolvió un token válido. Revisa el formato de access_token.',502);
    let seconds=Number(data.expires_in??raw.expires_in);if(!Number.isFinite(seconds)||seconds<=0)seconds=55*60;
    let expiresAt=now+Math.min(seconds,8*3600)*1000;const absolute=data.expires_at??raw.expires_at;if(typeof absolute==='string'&&Number.isFinite(Date.parse(absolute)))expiresAt=Math.min(expiresAt,Date.parse(absolute));
    check(expiresAt>now,'La API devolvió un token ya vencido.',401);return {token,expiresAt};
  }
  function detailPath(template,id){
    const path=String(template||'').trim().replace(/^\//,'');check(path,'Configura la ruta de detalle del pedido.');check((path.match(/\{id\}/g)||[]).length===1,'La ruta de detalle debe incluir {id} una sola vez.');
    const resolved=path.replace('{id}',encodeURIComponent(remoteId(id)));check(/^orders\/[a-zA-Z0-9_\/-]+$/.test(resolved)&&!resolved.split('/').includes('..'),'La ruta debe permanecer dentro de orders/ y no incluir parámetros.');return resolved;
  }
  function connectorBase(value){const url=new URL(value);check(url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname)&&!url.username&&!url.password&&!url.search&&!url.hash&&url.pathname==='/', 'El conector debe estar en http://127.0.0.1:4174/ o en localhost.');return url.origin;}
  function safeStatus(status){const known={400:'La solicitud no es válida.',401:'La sesión de la API venció o no es válida. Conecta de nuevo.',403:'La cuenta no tiene permiso para consultar pedidos.',404:'No se encontró el pedido o la ruta de detalle.',405:'La ruta no acepta este método.',422:'La API rechazó los datos enviados.',429:'La API recibió demasiadas solicitudes. Espera y vuelve a intentarlo.'};return known[status]||(status>=500?'El servicio de pedidos no está disponible temporalmente.':'No se pudo completar la consulta.');}
  class RemoteClient {
    #token='';#session='';#expiresAt=0;#automatic=false;#connecting=null;#revision=0;
    constructor({fetchImpl=globalThis.fetch,mode='connector',connector='http://127.0.0.1:4174/',detail='orders/{id}',now=()=>Date.now()}={}){this.fetchImpl=fetchImpl.bind(globalThis);this.mode=mode;this.connector=connectorBase(connector);this.detailTemplate=detail;this.now=now;this.controller=null;}
    get connected(){return Boolean(this.#token||this.#session)&&this.#expiresAt>this.now();}
    get expiresAt(){return this.#expiresAt;}
    get automatic(){return this.#automatic;}
    async request(path,{method='GET',body,authenticated=true,retry=true}={}){
      if(authenticated&&!this.connected&&this.#automatic)await this.connectConfigured();
      if(authenticated)check(this.connected,'Conecta tu cuenta de pedidos para continuar.',401);
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);this.controller=controller;
      const headers={Accept:'application/json'},options={method,headers,signal:controller.signal,redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'};
      if(body!==undefined){headers['Content-Type']='application/json';options.body=JSON.stringify(body);}
      let url;
      if(this.mode==='connector'){url=this.connector+'/api/remote/'+path;headers['X-NV-Client']='picking';if(authenticated)headers['X-Picking-Session']=this.#session;}
      else {check(this.mode==='direct','Modo de conexión no válido.');url=new URL(path,API_ROOT).href;if(authenticated)headers.Authorization='Bearer '+this.#token;}
      try {
        const response=await this.fetchImpl(url,options);if(!response.ok){
          let code='';try{const raw=await response.json();if(raw?.error?.code==='SESSION_INVALID')code='SESSION_INVALID';}catch{}
          const reconnect=this.#automatic&&this.mode==='connector'&&authenticated&&retry&&response.status===401&&code==='SESSION_INVALID';
          if(response.status===401)this.clear({preserveAutomatic:reconnect});
          if(reconnect){await this.connectConfigured();return this.request(path,{method,body,authenticated,retry:false});}
          throw new RemoteError(!authenticated&&[401,422].includes(response.status)?'La API rechazó el usuario o contraseña.':safeStatus(response.status),response.status,code||'REMOTE_ERROR');
        }
        const text=await response.text();check(text.length<=15000000,'La respuesta del servicio supera el tamaño permitido.',502);let data;try{data=JSON.parse(text);}catch{throw new RemoteError('El servicio no devolvió JSON válido.',502);}return data;
      }catch(error){if(error instanceof RemoteError)throw error;if(error.name==='AbortError')throw new RemoteError('La consulta tardó demasiado. Vuelve a intentarlo.',408);throw new RemoteError(this.mode==='connector'?'No se pudo contactar al conector. Inícialo con node conector/iniciar.mjs y vuelve a conectar.':'El navegador no pudo consultar la API. Usa el conector o habilita el acceso desde este origen en el servidor.',503);}
      finally{clearTimeout(timer);if(this.controller===controller)this.controller=null;}
    }
    acceptSession(result){check(typeof result.session_id==='string'&&/^[a-zA-Z0-9_-]{32,100}$/.test(result.session_id)&&Number.isFinite(result.expires_at)&&result.expires_at>this.now(),'El conector devolvió una sesión no válida.',502);this.#session=result.session_id;this.#expiresAt=result.expires_at;}
    async connectConfigured(){
      check(this.mode==='connector','La conexión automática requiere el conector local.');
      if(this.connected&&this.#automatic)return {configured:true,connected:true,expiresAt:this.expiresAt};
      if(this.#connecting)return this.#connecting;
      const revision=this.#revision;
      this.#connecting=(async()=>{
        const result=await this.request('connect',{method:'POST',body:{},authenticated:false});
        check(revision===this.#revision,'La conexión fue cancelada.',409);
        if(result.configured===false)return {configured:false,connected:false};
        check(result.configured===true,'El conector no devolvió la configuración de pedidos.',502);
        this.acceptSession(result);this.#automatic=true;return {configured:true,connected:this.connected,expiresAt:this.expiresAt};
      })();
      try{return await this.#connecting;}finally{this.#connecting=null;}
    }
    async login(username,password){
      this.clear();check(typeof username==='string'&&username.trim()&&username.length<=200&&typeof password==='string'&&password.length>0&&password.length<=1000,'Escribe usuario y contraseña de la API.');
      const revision=this.#revision;
      if(this.mode==='connector'){const result=await this.request('login',{method:'POST',body:{username:username.trim(),password},authenticated:false});check(revision===this.#revision,'La conexión fue cancelada.',409);this.acceptSession(result);}
      else {const result=await this.request('auth/token',{method:'POST',body:{username:username.trim(),password},authenticated:false}),auth=authToken(result,this.now());check(revision===this.#revision,'La conexión fue cancelada.',409);this.#token=auth.token;this.#expiresAt=auth.expiresAt;}
      return {connected:this.connected,expiresAt:this.expiresAt};
    }
    async list(page=1){page=integer(page,'Página');const raw=await this.request('orders?page='+page);return normalizeList(raw);}
    async detail(selected){const path=detailPath(this.detailTemplate,selected.id),raw=await this.request(this.mode==='connector'?'detail?path='+encodeURIComponent(path):path);return {raw,normalized:normalizeDetail(raw,selected)};}
    async detailById(id){return this.detail({id:remoteId(String(id).trim())});}
    async logout(){if(this.mode==='connector'&&this.connected){try{await this.request('logout',{method:'POST'});}finally{this.clear();}}else this.clear();}
    clear({preserveAutomatic=false}={}){this.#revision++;this.controller?.abort();this.#token='';this.#session='';this.#expiresAt=0;if(!preserveAutomatic)this.#automatic=false;}
  }
  return {API_ROOT,PROVIDER,RemoteError,normalizeList,normalizeDetail,authToken,detailPath,connectorBase,safeStatus,remoteId,RemoteClient};
});

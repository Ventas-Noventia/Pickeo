import http from 'node:http';
import {randomBytes} from 'node:crypto';
import remote from '../js/core/remote-orders.js';
import {APP_URL,VERSION,homePage} from './inicio.mjs';

const {API_ROOT,RemoteError,authToken,safeStatus,remoteReference}=remote;
const LOCAL_APP_ORIGINS=new Set(['http://127.0.0.1:5500','http://localhost:5500']);
const fail=(condition,message,status=400)=>{if(!condition)throw new RemoteError(message,status);};
async function readBody(req){
  fail(String(req.headers['content-type']||'').split(';')[0]==='application/json','Envía datos JSON.',415);
  if(Number(req.headers['content-length'])>65536){req.resume();throw new RemoteError('La solicitud supera el tamaño permitido.',413);}
  let total=0;const parts=[];for await(const part of req){total+=part.length;if(total<=65536)parts.push(part);}fail(total<=65536,'La solicitud supera el tamaño permitido.',413);
  try{const body=JSON.parse(Buffer.concat(parts).toString('utf8'));fail(body&&typeof body==='object'&&!Array.isArray(body),'La solicitud no es válida.');return body;}catch(error){if(error instanceof RemoteError)throw error;throw new RemoteError('La solicitud no contiene JSON válido.');}
}
async function readJson(response){
  const declared=Number(response.headers.get('content-length')||0);fail(declared<=15000000,'La respuesta de la API es demasiado grande.',502);
  let total=0;const chunks=[];if(response.body){for await(const chunk of response.body){total+=chunk.length;fail(total<=15000000,'La respuesta de la API es demasiado grande.',502);chunks.push(chunk);}}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new RemoteError('La API no devolvió JSON válido.',502);}
}
export function createConnector({fetchImpl=globalThis.fetch,now=()=>Date.now(),credentials=null,openApp=null,appUrl=APP_URL,installationId=null}={}){
  if(credentials&&!(typeof credentials.username==='string'&&credentials.username.trim()&&credentials.username.length<=200&&typeof credentials.password==='string'&&credentials.password.length>0&&credentials.password.length<=1000))throw new Error('La configuración privada de la API no es válida.');
  const account=credentials?{username:credentials.username.trim(),password:credentials.password}:null;
  const sessions=new Map(),openNonce=randomBytes(32).toString('hex');let loginTimes=[],configuredAuth=null,configuredPending=null,lastOpenAt=null;
  function limitLogin(){loginTimes=loginTimes.filter(at=>now()-at<60000);fail(loginTimes.length<15,'Espera un minuto antes de volver a conectar.',429);loginTimes.push(now());}
  async function upstream(path,{method='GET',body,token}={}){
    const headers={Accept:'application/json'};if(body)headers['Content-Type']='application/json';if(token)headers.Authorization='Bearer '+token;
    let response;try{response=await fetchImpl(new URL(path,API_ROOT),{method,headers,body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(20000)});}catch(error){throw new RemoteError(error.name==='TimeoutError'?'La API tardó demasiado.':'No se pudo contactar al servicio de pedidos.',error.name==='TimeoutError'?504:502);}
    if(!response.ok){await response.body?.cancel();throw new RemoteError(method==='POST'&&[401,422].includes(response.status)?'La API rechazó el usuario o contraseña configurados.':safeStatus(response.status),response.status);}
    return readJson(response);
  }
  async function configuredToken(){
    if(configuredAuth&&configuredAuth.expiresAt>now()+30000)return configuredAuth;
    if(configuredPending)return configuredPending;
    limitLogin();
    configuredPending=(async()=>{configuredAuth=authToken(await upstream('auth/token',{method:'POST',body:account}),now());return configuredAuth;})();
    try{return await configuredPending;}finally{configuredPending=null;}
  }
  const server=http.createServer(async(req,res)=>{
    let origin;
    function send(status,data){if(res.destroyed||res.writableEnded)return;res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...(origin?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{})});res.end(data===null?'':JSON.stringify(data));}
    try {
      const address=server.address(),port=address?.port,host=req.headers.host;
      fail(host===`127.0.0.1:${port}`||host===`localhost:${port}`,'Host no permitido.',403);
      const incoming=req.headers.origin;
      fail(!incoming||incoming==='null'||LOCAL_APP_ORIGINS.has(incoming)||incoming===`http://127.0.0.1:${port}`||incoming===`http://localhost:${port}`,'Origen no permitido.',403);
      origin=incoming;
      const url=new URL(req.url,`http://127.0.0.1:${port}`);
      if(['/','/index.html'].includes(url.pathname)){
        fail(['GET','HEAD'].includes(req.method),'La página de inicio requiere GET.',405);
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':`default-src 'none'; style-src 'nonce-${openNonce}'; script-src 'nonce-${openNonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,'X-Frame-Options':'DENY'});
        res.end(req.method==='HEAD'?'':homePage({nonce:openNonce,appUrl,canOpen:typeof openApp==='function'}));return;
      }
      if(url.pathname==='/favicon.ico'&&['GET','HEAD'].includes(req.method)){res.writeHead(204,{'Cache-Control':'no-store'});res.end();return;}
      fail(url.pathname.startsWith('/api/remote/'),'Ruta no disponible. Abre http://127.0.0.1:'+port+'/ para entrar al sistema.',404);
      if(req.method==='OPTIONS'){
        const method=req.headers['access-control-request-method'];fail(!method||['GET','POST'].includes(method),'Método no permitido.',405);
        const requested=String(req.headers['access-control-request-headers']||'').toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);fail(requested.every(h=>['content-type','x-nv-client','x-picking-session'].includes(h)),'Encabezado no permitido.',403);
        res.writeHead(204,{'Access-Control-Allow-Origin':origin||'null','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, X-NV-Client, X-Picking-Session','Access-Control-Allow-Private-Network':'true','Vary':'Origin','Cache-Control':'no-store'});res.end();return;
      }
      fail(req.headers['x-nv-client']==='picking','Identificador de cliente requerido.',403);
      if(url.pathname==='/api/remote/health'){
        fail(req.method==='GET'&&!url.search,'La comprobación requiere GET sin parámetros.',405);
        send(200,{service:'noventia-pedidos',version:VERSION,configured:Boolean(account),managed:Boolean(installationId),installation_id:installationId});return;
      }
      if(url.pathname==='/api/remote/open-app'){
        fail(req.method==='POST','Abrir el sistema requiere POST.',405);fail(!url.search,'Parámetros no permitidos.');
        const body=await readBody(req);fail(Object.keys(body).length===1&&body.nonce===openNonce,'Vuelve a abrir la página de inicio para continuar.',403);
        fail(typeof openApp==='function','Copia la dirección del sistema y pégala en Chrome.',503);
        fail(lastOpenAt===null||now()-lastOpenAt>=2000,'Espera dos segundos antes de volver a abrir el sistema.',429);lastOpenAt=now();
        let opened=false;try{opened=await openApp();}catch{}
        fail(opened===true,'No se pudo abrir el sistema automáticamente. Copia su dirección desde la página de inicio.',503);send(200,{opened:true});return;
      }
      for(const [key,session] of sessions)if(session.expiresAt<=now())sessions.delete(key);
      if(url.pathname==='/api/remote/connect'){
        fail(req.method==='POST','La conexión requiere POST.',405);fail(!url.search,'Parámetros no permitidos.');
        const body=await readBody(req);fail(Object.keys(body).length===0,'La conexión automática no recibe credenciales del navegador.');
        if(!account){send(200,{configured:false});return;}
        fail(sessions.size<50,'Hay demasiadas sesiones locales.',429);await configuredToken();
        const sessionId=randomBytes(32).toString('base64url'),expiresAt=now()+8*3600*1000;
        sessions.set(sessionId,{configured:true,expiresAt});send(200,{configured:true,session_id:sessionId,expires_at:expiresAt});return;
      }
      if(url.pathname==='/api/remote/login'){
        fail(req.method==='POST','La autenticación requiere POST.',405);fail(!url.search,'Parámetros no permitidos.');
        limitLogin();
        const body=await readBody(req);fail(typeof body.username==='string'&&body.username.trim()&&body.username.length<=200&&typeof body.password==='string'&&body.password.length>0&&body.password.length<=1000,'Escribe usuario y contraseña.');fail(sessions.size<50,'Hay demasiadas sesiones locales.',429);
        const result=await upstream('auth/token',{method:'POST',body:{username:body.username.trim(),password:body.password}}),auth=authToken(result,now()),sessionId=randomBytes(32).toString('base64url');
        sessions.set(sessionId,auth);send(200,{session_id:sessionId,expires_at:auth.expiresAt});return;
      }
      const sessionId=String(req.headers['x-picking-session']||''),session=sessions.get(sessionId);
      if(!session||session.expiresAt<=now())throw new RemoteError('La sesión de la API venció o no es válida.',401,'SESSION_INVALID');
      if(url.pathname==='/api/remote/logout'){fail(req.method==='POST','Método no permitido.',405);sessions.delete(sessionId);send(200,{ok:true});return;}
      fail(req.method==='GET','Solo se permiten consultas de pedidos.',405);
      let path;
      if(url.pathname==='/api/remote/orders'){
        fail([...url.searchParams.keys()].every(key=>['page','order_number'].includes(key)),'Parámetros no permitidos.');fail(url.searchParams.getAll('page').length<=1&&url.searchParams.getAll('order_number').length<=1,'No repitas parámetros.');
        const page=url.searchParams.get('page')||'1';fail(/^\d+$/.test(page)&&Number(page)>=1&&Number(page)<=1000000,'Página no válida.');
        const params=new URLSearchParams({page:String(Number(page))});if(url.searchParams.has('order_number'))params.set('order_number',remoteReference(url.searchParams.get('order_number')));path='orders?'+params;
      }else if(url.pathname==='/api/remote/detail'){
        fail([...url.searchParams.keys()].every(key=>key==='path'),'Parámetros no permitidos.');path=url.searchParams.get('path');fail(typeof path==='string'&&/^orders\/[a-zA-Z0-9_\/-]+$/.test(path)&&!path.split('/').includes('..'),'Ruta de detalle no permitida.');
      }else throw new RemoteError('Ruta no disponible.',404);
      try{
        if(session.configured){
          const auth=await configuredToken();
          try{send(200,await upstream(path,{token:auth.token}));}catch(error){
            if(error.status!==401)throw error;
            if(configuredAuth===auth)configuredAuth=null;
            const renewed=await configuredToken();send(200,await upstream(path,{token:renewed.token}));
          }
        }else send(200,await upstream(path,{token:session.token}));
      }catch(error){if(error.status===401){sessions.delete(sessionId);if(session.configured)configuredAuth=null;}throw error;}
    }catch(error){if(!res.headersSent)send(error instanceof RemoteError?error.status:500,{error:{code:error instanceof RemoteError&&error.code==='SESSION_INVALID'?'SESSION_INVALID':'CONNECTOR_ERROR',message:error instanceof RemoteError?error.message:'No se pudo completar la consulta.'}});else res.end();}
  });
  server.requestTimeout=25000;server.headersTimeout=10000;server.keepAliveTimeout=3000;
  server.on('close',()=>{sessions.clear();configuredAuth=null;if(account){account.username='';account.password='';}});return server;
}

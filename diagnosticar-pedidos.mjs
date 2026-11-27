// Noventia: diagnóstico de lectura de pedidos. Node.js 20 o posterior.
// No modifica el proyecto, pedidos ni inventario. No guarda credenciales.
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createInterface} from 'node:readline';
import {Writable} from 'node:stream';

const ROOT='https://www.noventia.com.mx/api/v1/invoicing/';
const validAccount=value=>value&&typeof value.username==='string'&&value.username.trim()&&value.username.length<=200&&typeof value.password==='string'&&value.password.length>0&&value.password.length<=1000;
function idValue(value){const id=String(value??'1').trim();if(!/^[a-zA-Z0-9_-]{1,100}$/.test(id))throw new Error('Usa el ID interno del pedido, por ejemplo: node diagnosticar-pedidos.mjs 1');return id;}
function identifier(value,secrets){
  if(typeof value!=='string'||!value||value.length>100||!/^[-A-Za-z0-9_]+$/.test(value))return undefined;
  const lower=value.toLowerCase();if(secrets.some(secret=>secret&&lower.includes(secret.toLowerCase())))return undefined;
  return value;
}
async function readJson(response){
  let total=0;const chunks=[];
  for await(const chunk of response.body||[]){total+=chunk.length;if(total>15000000)throw new Error('Respuesta demasiado grande.');chunks.push(chunk);}
  try{return {json:JSON.parse(Buffer.concat(chunks).toString('utf8')),isJson:true};}catch{return {json:null,isJson:false};}
}
export async function diagnose({credentials,id='1',fetchImpl=globalThis.fetch,emit=()=>{}}={}){
  if(!validAccount(credentials))throw new Error('Completa usuario y contraseña de la API.');
  const requested=idValue(id),secrets=[credentials.username.trim(),credentials.password];let token='';
  const report={diagnostico:'Noventia Picking · API',id_solicitado:requested};
  async function request(path,{method='GET',body}={}){
    const url=new URL(path,ROOT).href,info={metodo:method,url};
    const headers={Accept:'application/json'};if(body)headers['Content-Type']='application/json';if(token)headers.Authorization='Bearer '+token;
    try{
      const response=await fetchImpl(url,{method,headers,body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(20000)});
      info.http=response.status;const result=await readJson(response);info.respuesta_json=result.isJson;
      if(!response.ok){
        const code=identifier(result.json?.error?.code,secrets),requestId=identifier(result.json?.request_id,secrets);
        if(code)info.codigo_api=code;if(requestId)info.request_id=requestId;
      }
      return {info,ok:response.ok,data:result.json};
    }catch(error){info.error=error.name==='TimeoutError'?'Tiempo de espera agotado.':'No fue posible obtener una respuesta. Comprueba conexión, DNS y certificado HTTPS.';return {info,ok:false,data:null};}
  }
  emit('1/3 · Comprobando autenticación…');
  const auth=await request('auth/token',{method:'POST',body:{username:credentials.username.trim(),password:credentials.password}});report.autenticacion=auth.info;
  if(!auth.ok){report.resultado='Falló la autenticación. No se consultaron pedidos.';return report;}
  const authData=auth.data?.data&&typeof auth.data.data==='object'?auth.data.data:auth.data;
  const candidate=authData?.access_token??authData?.token??auth.data?.access_token??auth.data?.token;
  if(typeof candidate!=='string'||!candidate||candidate.length>16384||/\s/.test(candidate)){report.autenticacion.token_recibido=false;report.resultado='La autenticación respondió, pero no entregó un token con el formato esperado.';return report;}
  token=candidate;secrets.push(token);report.autenticacion.token_recibido=true;
  emit('2/3 · Comprobando listado de pedidos…');
  const list=await request('orders?page=1');report.listado=list.info;
  if(list.ok&&Array.isArray(list.data?.data)){
    report.listado.ids_primera_pagina=list.data.data.slice(0,50).map(order=>identifier(String(order?.id??''),secrets)).filter(Boolean);
    report.listado.id_en_primera_pagina=list.data.data.some(order=>String(order?.id)===requested);
    const meta=list.data.meta;
    for(const [source,target] of [['current_page','pagina'],['last_page','paginas'],['total','total']]){const value=Number(meta?.[source]);if(Number.isSafeInteger(value)&&value>=0)report.listado[target]=value;}
  }
  emit('3/3 · Consultando el detalle del pedido '+requested+'…');
  const detail=await request('orders/'+encodeURIComponent(requested));report.detalle=detail.info;
  if(detail.ok){
    report.detalle.incluye_order=Boolean(detail.data?.data?.order&&typeof detail.data.data.order==='object');
    report.detalle.incluye_items=Array.isArray(detail.data?.data?.items);
    if(report.detalle.incluye_order)report.detalle.id_coincide=String(detail.data.data.order.id)===requested;
    if(report.detalle.incluye_items)report.detalle.partidas=detail.data.data.items.length;
    report.resultado=report.detalle.incluye_order&&report.detalle.incluye_items&&report.detalle.id_coincide?'La API entregó el detalle del ID solicitado. Si el picking aún falla, compara su ruta de detalle y reinicia el conector.':'La API respondió, pero el JSON del detalle o el ID no coincide con el contrato esperado.';
  }else if(detail.info.http===404){
    report.resultado='La API devolvió 404 en el detalle del pedido '+requested+'. El código de la API y el request_id, si están presentes, permiten revisar el motivo con su administrador. La ausencia del ID en la primera página no demuestra que el pedido no exista.';
  }else report.resultado='La consulta del detalle no se completó. Revisa el estado HTTP y código de la API en este reporte.';
  token='';return report;
}

export async function configuredAccount({directory=process.cwd(),env=process.env}={}){
  let data;
  if(env.NOVENTIA_API_USERNAME!==undefined||env.NOVENTIA_API_PASSWORD!==undefined){data={username:env.NOVENTIA_API_USERNAME,password:env.NOVENTIA_API_PASSWORD};}
  else{
    let bytes;try{bytes=await readFile(resolve(directory,'conector','configuracion.local.json'));}catch(error){if(error.code==='ENOENT')return null;throw new Error('No se pudo leer la configuración privada.');}
    if(bytes.length>8192)throw new Error('La configuración privada supera el tamaño permitido.');
    try{data=JSON.parse(bytes.toString('utf8'));}catch{throw new Error('La configuración privada debe ser JSON válido.');}
    if(data?.username===''&&data?.password==='')return null;
  }
  if(!validAccount(data))throw new Error('La configuración privada necesita username y password completos.');
  return {username:data.username.trim(),password:data.password};
}
export function ask(prompt,{hidden=false,input=process.stdin,output=process.stdout}={}){
  if(!input.isTTY)return Promise.reject(new Error('Falta configurar la cuenta de la API. Ejecuta el diagnóstico en una ventana de Terminal para capturarla de forma interactiva.'));
  output.write(prompt);
  const silent=new Writable({write(chunk,encoding,callback){callback();}});
  const rl=createInterface({input,output:hidden?silent:output,terminal:true,historySize:0});
  return new Promise((resolve,reject)=>{
    let answered=false;
    rl.once('SIGINT',()=>rl.close());
    rl.once('close',()=>{if(!answered){if(hidden)output.write('\n');reject(new Error('Diagnóstico cancelado.'));}});
    rl.question('',value=>{answered=true;rl.close();if(hidden)output.write('\n');resolve(value);});
  });
}
async function main(){
  if(Number(process.versions.node.split('.')[0])<20)throw new Error('Se requiere Node.js 20 o posterior.');
  const id=idValue(process.argv[2]??'1');
  console.log('Diagnóstico de pedidos Noventia. No modifica pedidos ni inventario.');
  let credentials=await configuredAccount();
  if(!credentials){
    console.log('No se encontró una cuenta configurada en esta carpeta. Puedes usar la misma cuenta de la API para esta comprobación; no se guardará.');
    credentials={username:await ask('Usuario de la API: '),password:await ask('Contraseña de la API (no se muestra al escribir): ',{hidden:true})};
  }
  try{
    const report=await diagnose({credentials,id,emit:message=>console.log(message)});
    console.log('\n--- INICIO DEL REPORTE SIN CREDENCIALES ---');
    console.log(JSON.stringify(report,null,2));
    console.log('--- FIN DEL REPORTE ---');
  }finally{credentials.username='';credentials.password='';}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  main().catch(error=>{console.error(error.message);process.exitCode=1;});
}

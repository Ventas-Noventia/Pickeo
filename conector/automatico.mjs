import {readFile,writeFile,mkdir,lstat,realpath,rename,unlink,mkdtemp,chmod} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {homedir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {execFile} from 'node:child_process';
import net from 'node:net';
import {loadCredentials} from './configuracion.mjs';
import {VERSION} from './inicio.mjs';

export const LABEL='mx.com.noventia.pedidos';
const KIND='noventia-pedidos-automaticos',MARKER='<!-- Noventia pedidos automaticos -->';
const APP_URL='http://127.0.0.1:5500/index.html';
const FILES=['conector/servicio.mjs','conector/servidor.mjs','conector/configuracion.mjs','conector/inicio.mjs','js/core/remote-orders.js'];
const xml=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const run=args=>new Promise(resolve=>execFile('/bin/launchctl',args,{encoding:'utf8',timeout:10000,maxBuffer:128000,shell:false},(error,stdout,stderr)=>resolve({code:error?(error.code||1):0,stdout,stderr})));
async function exists(path){try{return await lstat(path);}catch(error){if(error.code==='ENOENT')return null;throw error;}}
async function regular(path){const info=await lstat(path);if(!info.isFile()||info.isSymbolicLink())throw new Error('Se esperaba un archivo de la instalación: '+path);}
async function atomic(path,bytes,mode=0o600){const stage=path+'.'+randomBytes(6).toString('hex')+'.tmp';await writeFile(stage,bytes,{mode,flag:'wx'});await rename(stage,path);}
async function freePort(){return new Promise((resolve,reject)=>{const server=net.createServer();server.once('error',e=>e.code==='EADDRINUSE'?resolve(false):reject(e));server.listen(4174,'127.0.0.1',()=>server.close(()=>resolve(true)));});}
export async function health(){try{const response=await fetch('http://127.0.0.1:4174/api/remote/health',{headers:{'X-NV-Client':'picking'},signal:AbortSignal.timeout(1200),redirect:'error'});if(!response.ok)return null;const data=await response.json();return data.service==='noventia-pedidos'?data:null;}catch{return null;}}
export function agentPlist({nodePath,runtime}){return '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n'+MARKER+'\n<plist version="1.0"><dict><key>Label</key><string>'+LABEL+'</string><key>ProgramArguments</key><array><string>'+xml(nodePath)+'</string><string>'+xml(join(runtime,'conector/servicio.mjs'))+'</string></array><key>WorkingDirectory</key><string>'+xml(runtime)+'</string><key>RunAtLoad</key><true/><key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>10</integer><key>ProcessType</key><string>Background</string><key>Umask</key><integer>63</integer><key>StandardOutPath</key><string>/dev/null</string><key>StandardErrorPath</key><string>/dev/null</string></dict></plist>\n';}
async function stableNode(){const actual=await realpath(process.execPath);for(const candidate of ['/opt/homebrew/bin/node','/usr/local/bin/node'])try{if(await realpath(candidate)===actual)return candidate;}catch{}return actual;}
function paths(userHome){const runtime=join(userHome,'Library/Application Support/Noventia/Pedidos');return {runtime,manifest:join(runtime,'instalacion.json'),plist:join(userHome,'Library/LaunchAgents',LABEL+'.plist')};}
async function owned(p){let meta=null,plist=null;const info=await exists(p.runtime);if(info){if(!info.isDirectory()||info.isSymbolicLink())throw new Error('La carpeta del servicio debe ser una carpeta propia.');await regular(p.manifest);try{meta=JSON.parse(await readFile(p.manifest,'utf8'));}catch{throw new Error('La instalación automática anterior no se reconoce; se conservaron sus archivos.');}if(meta.kind!==KIND||meta.label!==LABEL||!/^[a-f0-9]{32}$/.test(meta.installation_id))throw new Error('La carpeta existente pertenece a otra instalación.');}
  if(await exists(p.plist)){await regular(p.plist);plist=await readFile(p.plist,'utf8');if(!plist.includes(MARKER)||!plist.includes('<string>'+LABEL+'</string>'))throw new Error('Ya existe otro servicio con este nombre. Se conservó su configuración.');if(!meta)throw new Error('No se encontró la instalación de este servicio; se conservó su configuración.');}return {meta,plist};}
function environment({platform,uid}){if(platform!=='darwin')throw new Error('Esta activación automática está preparada para macOS.');if(!Number.isSafeInteger(uid)||uid<=0)throw new Error('Ejecuta la activación desde tu sesión de Mac, sin sudo.');if(Number(process.versions.node.split('.')[0])<20)throw new Error('Se requiere Node.js 20 o posterior.');}

export async function installAutomatic({directory=process.cwd(),userHome=homedir(),uid=process.getuid?.(),platform=process.platform,nodePath,launchctl=run,checkHealth=health,portIsFree=freePort,readyTimeoutMs=20000}={}){
  environment({platform,uid});const source=await realpath(resolve(directory)),p=paths(userHome),target='gui/'+uid+'/'+LABEL,domain='gui/'+uid;
  await regular(join(source,'index.html'));await regular(join(source,'conector/configuracion.mjs'));
  const account=await loadCredentials({file:join(source,'conector/configuracion.local.json')});if(!account)throw new Error('Falta la cuenta de la API en conector/configuracion.local.json. Completa esa configuración una sola vez antes de activar.');
  const payload=[];for(const name of FILES){await regular(join(source,name));payload.push({name,bytes:await readFile(join(source,name))});}
  const previous=await owned(p),registered=(await launchctl(['print',target])).code===0;
  if(registered&&!previous.meta)throw new Error('Existe otro servicio con el mismo nombre. No se modificó.');
  const state=await checkHealth(),available=await portIsFree();
  if(!available&&!(registered&&state?.managed&&state.installation_id===previous.meta?.installation_id))throw new Error('El puerto 4174 está ocupado por otro proceso. Esta única vez, cierra el conector anterior con Ctrl+C y vuelve a activar.');
  nodePath=nodePath||await stableNode();await regular(await realpath(nodePath));
  const privateBytes=Buffer.from(JSON.stringify(account));
  if(registered&&state?.configured&&state?.version===VERSION&&previous.meta?.node_path===nodePath&&previous.meta?.source_root===source){let same=true;for(const file of [...payload,{name:'conector/configuracion.local.json',bytes:privateBytes}])try{if(!(await readFile(join(p.runtime,file.name))).equals(file.bytes))same=false;}catch{same=false;}if(same)return {active:true,changed:false,runtime:p.runtime,appUrl:APP_URL};}
  await mkdir(dirname(p.runtime),{recursive:true,mode:0o700});await mkdir(dirname(p.plist),{recursive:true});
  const stage=await mkdtemp(join(dirname(p.runtime),'preparando-pedidos-'));await chmod(stage,0o700);
  for(const file of payload){await mkdir(dirname(join(stage,file.name)),{recursive:true,mode:0o700});await writeFile(join(stage,file.name),file.bytes,{mode:0o600,flag:'wx'});}
  await writeFile(join(stage,'conector/configuracion.local.json'),privateBytes,{mode:0o600,flag:'wx'});
  const meta={kind:KIND,label:LABEL,version:VERSION,installation_id:previous.meta?.installation_id||randomBytes(16).toString('hex'),node_path:nodePath,source_root:source,app_url:APP_URL,created_at:previous.meta?.created_at||new Date().toISOString(),updated_at:new Date().toISOString()};
  await writeFile(join(stage,'instalacion.json'),JSON.stringify(meta,null,2),{mode:0o600,flag:'wx'});
  let backup=null,swapped=false,plistChanged=false;
  try{
    if(registered&&(await launchctl(['bootout',target])).code!==0)throw new Error('No se pudo detener la versión anterior del servicio.');
    if(previous.meta){backup=await mkdtemp(join(dirname(p.runtime),'respaldo-pedidos-'));await chmod(backup,0o700);await rename(p.runtime,join(backup,'instalacion'));}
    await rename(stage,p.runtime);swapped=true;
    await atomic(p.plist,agentPlist({nodePath,runtime:p.runtime}));plistChanged=true;
    if((await launchctl(['enable',target])).code!==0||(await launchctl(['bootstrap',domain,p.plist])).code!==0)throw new Error('macOS no permitió activar el servicio de pedidos.');
    const deadline=Date.now()+readyTimeoutMs;do{const current=await checkHealth();if(current?.managed&&current.configured&&current.version===VERSION&&current.installation_id===meta.installation_id)return {active:true,changed:true,runtime:p.runtime,backup,appUrl:APP_URL};await pause(400);}while(Date.now()<deadline);
    throw new Error('El servicio no respondió después de activarlo. Revisa en Ajustes del Sistema los elementos permitidos en segundo plano.');
  }catch(error){
    let restored=true;try{if(swapped)await launchctl(['bootout',target]);if(swapped)await rename(p.runtime,stage+'.fallo');if(backup)await rename(join(backup,'instalacion'),p.runtime);if(plistChanged){if(previous.plist)await atomic(p.plist,previous.plist);else await unlink(p.plist);}if(registered&&previous.plist){await launchctl(['enable',target]);if((await launchctl(['bootstrap',domain,p.plist])).code!==0)restored=false;}}catch{restored=false;}
    throw new Error(error.message+(restored?' Se conservaron los datos y se restauró la configuración anterior.':' Conserva el respaldo del servicio en '+(backup||p.runtime)+'.'));
  }
}

export async function disableAutomatic({userHome=homedir(),uid=process.getuid?.(),platform=process.platform,launchctl=run}={}){
  environment({platform,uid});const p=paths(userHome),previous=await owned(p);if(!previous.plist)return {changed:false};const target='gui/'+uid+'/'+LABEL;
  if((await launchctl(['print',target])).code===0&&(await launchctl(['bootout',target])).code!==0)throw new Error('No se pudo detener el servicio automático.');
  if((await launchctl(['disable',target])).code!==0)throw new Error('No se pudo desactivar el arranque automático.');
  await rename(p.plist,join(p.runtime,'inicio-desactivado-'+Date.now()+'.plist'));return {changed:true,runtime:p.runtime};
}

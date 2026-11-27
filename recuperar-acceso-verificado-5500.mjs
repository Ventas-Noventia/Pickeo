/* Recuperación local de una cuenta administradora existente de Noventia Picking.
   Ejecutar dentro de la carpeta del sistema: node recuperar-acceso-verificado-5500.mjs
   No requiere paquetes npm. La contraseña nueva se introduce solo en Chrome. */
import http from 'node:http';
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {readFile,writeFile,rename,unlink,lstat,realpath} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawn} from 'node:child_process';
import {once} from 'node:events';

const APP_TAG=/<script\b(?=[^>]*\bsrc=["'](?:\.\/)?js\/app\.js["'])[^>]*>\s*<\/script>/gi;
const BLOCK=/<!-- NOVENTIA-ADMIN-RECOVERY:([A-Za-z0-9+/=]+) -->\s*<script defer src="(NV_ADMIN_RECOVERY_[a-f0-9]{32}\.js)"><\/script>\s*<!-- FIN-NOVENTIA-ADMIN-RECOVERY -->/g;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const equal=(a,b)=>typeof a==='string'&&a.length===b.length&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
async function regular(path){const info=await lstat(path);if(!info.isFile()||info.isSymbolicLink())throw new Error('Se esperaba un archivo normal dentro de la instalación: '+path);return info;}
async function atomicWrite(path,content,mode){const stage=path+'.'+randomBytes(8).toString('hex')+'.tmp';try{await writeFile(stage,content,{mode,flag:'wx'});await rename(stage,path);}catch(error){await unlink(stage).catch(()=>{});throw error;}}
function processExists(pid){if(!Number.isSafeInteger(pid)||pid<1)return false;try{process.kill(pid,0);return true;}catch(error){return error.code!=='ESRCH';}}
async function originalAddress(root,index,address){
  if(!address)return {appUrl:pathToFileURL(index).href,allowedOrigin:'null'};
  let url;try{url=new URL(address);}catch{throw new Error('Indica la dirección completa donde utilizabas el sistema.');}
  if(url.protocol!=='http:'||!['127.0.0.1','localhost'].includes(url.hostname)||url.username||url.password||url.search||url.hash||!url.pathname.endsWith('/index.html'))throw new Error('La dirección debe ser el index.html de tu servidor local, por ejemplo http://127.0.0.1:5500/index.html.');
  const probeName='NV_ADMIN_ORIGIN_'+randomBytes(16).toString('hex')+'.txt',probePath=join(root,probeName),challenge=randomBytes(32).toString('hex');
  try{
    await writeFile(probePath,challenge,{flag:'wx',mode:0o600});
    const response=await fetch(new URL(probeName,url),{headers:{'Cache-Control':'no-store'},redirect:'error',signal:AbortSignal.timeout(7000)});
    if(!response.ok||await response.text()!==challenge)throw new Error('La dirección no está sirviendo esta carpeta. Abre Live Server desde la carpeta DasboardP y vuelve a ejecutar el comando.');
  }catch(error){if(error.message.startsWith('La dirección no está'))throw error;throw new Error('No se pudo comprobar el servidor local. Mantén encendido el puerto '+(url.port||'80')+' y vuelve a ejecutar el comando.');}
  finally{await unlink(probePath).catch(()=>{});}
  return {appUrl:url.href,allowedOrigin:url.origin};
}
function decodeBlock(match){
  let meta;try{meta=JSON.parse(Buffer.from(match[1],'base64').toString('utf8'));}catch{throw new Error('El marcador de recuperación anterior no es válido. Conserva el respaldo de index.html.');}
  if(meta.kind!=='noventia-admin-recovery'||meta.version!==1||!/^[a-f0-9]{32}$/.test(meta.id||'')||match[2]!=='NV_ADMIN_RECOVERY_'+meta.id+'.js'||typeof meta.originalTag!=='string'||(meta.originalTag.match(APP_TAG)||[]).length!==1||meta.originalTag.trim()!==(meta.originalTag.match(APP_TAG)||[])[0]||hash(meta.originalTag)!==meta.tagHash)throw new Error('No se puede restaurar automáticamente el marcador anterior. Conserva el respaldo de index.html.');
  return meta;
}
async function removeRuntime(root,meta){const file=join(root,'NV_ADMIN_RECOVERY_'+meta.id+'.js');try{await regular(file);const bytes=await readFile(file,'utf8');if(!bytes.startsWith('/* Noventia admin recovery: '+meta.id+' */'))throw new Error('El archivo temporal cambió; se conservó para revisión.');await unlink(file);}catch(error){if(error.code!=='ENOENT')throw error;}}
async function clearStale(root,index,mode,source){const matches=[...source.matchAll(BLOCK)];if(!matches.length)return source;if(matches.length!==1)throw new Error('Hay más de una recuperación pendiente. Conserva los respaldos de index.html.');const meta=decodeBlock(matches[0]);if(processExists(meta.pid))throw new Error('Ya hay un recuperador abierto. Termínalo con Ctrl+C en su ventana antes de volver a ejecutar este comando.');const restored=source.replace(matches[0][0],meta.originalTag);await atomicWrite(index,restored,mode);await removeRuntime(root,meta);return restored;}

function recoveryUI(config){
  'use strict';
  const bootOriginal=()=>{const script=document.createElement('script');script.src='js/app.js';document.body.appendChild(script);};
  if(new URL(location.href).searchParams.get('recuperar_admin')!==config.id){bootOriginal();return;}
  const start=async()=>{
    for(const id of ['boot','app','accessGate']){const el=document.getElementById(id);if(el)el.hidden=true;}
    document.title='Recuperar administrador · Noventia';
    const style=document.createElement('style');style.textContent='.admin-recovery{min-height:100vh;display:grid;place-items:center;padding:24px;background:#eef4f7;color:#173344;font:15px/1.5 Arial,sans-serif}.admin-recovery>section{width:min(580px,100%);padding:32px;background:#fff;border:1px solid #dce6ec;border-radius:18px;box-shadow:0 12px 40px #17334412}.admin-recovery h1{font-size:27px;margin:10px 0 12px}.admin-recovery .brand{font-size:12px;letter-spacing:2px;font-weight:700;color:#008b98}.admin-recovery label{display:block;font-weight:600;margin:18px 0 6px}.admin-recovery input:not([type=checkbox]),.admin-recovery select{box-sizing:border-box;width:100%;border:1px solid #c4d3dc;border-radius:8px;padding:12px;background:white;color:#173344}.admin-recovery button,.admin-recovery a{display:inline-block;padding:12px 18px;border-radius:8px;border:0;font-weight:700;cursor:pointer}.admin-recovery button{background:#0f4c81;color:white;margin-top:20px}.admin-recovery button:disabled{opacity:.5;cursor:wait}.admin-recovery a{color:#0f4c81;background:#eef4f7;margin-top:14px;text-decoration:none}.admin-recovery .muted{color:#627987;font-size:13px}.admin-recovery .check{font-size:13px;display:flex;gap:8px;align-items:center;font-weight:400}.admin-recovery .message{padding:12px;margin-top:18px;border-radius:8px;background:#fff4e9;color:#8d461d;overflow-wrap:anywhere}.admin-recovery .message.success{background:#e8f6ef;color:#14634a}';document.head.appendChild(style);
    const main=document.createElement('main');main.className='admin-recovery';main.innerHTML='<section><div class="brand">NOVENTIA · RECUPERACIÓN LOCAL</div><h1>Recupera tu acceso al picking</h1><p>Selecciona tu administrador y escribe una contraseña nueva. Se comprobará el inicio de sesión antes de confirmar el acceso.</p><p id="recoverAddress" class="muted"></p><form id="recoverAdminForm"><label for="recoverAdminUser">Cuenta de administrador</label><select id="recoverAdminUser" required></select><p id="recoverUsername" class="muted"></p><label for="recoverAdminPassword">Nueva contraseña</label><input id="recoverAdminPassword" type="password" required minlength="8" maxlength="128" autocomplete="new-password"><label for="recoverAdminConfirm">Confirmar nueva contraseña</label><input id="recoverAdminConfirm" type="password" required minlength="8" maxlength="128" autocomplete="new-password"><label class="check"><input id="recoverShowPassword" type="checkbox"> Mostrar mientras escribo</label><p class="muted">Entre 8 y 128 caracteres. Los pedidos, inventario y demás cuentas se conservan.</p><button id="recoverAdminSubmit" type="submit">Cambiar contraseña y comprobar acceso</button></form><div id="recoverAdminMessage" class="message" role="status" hidden></div><a id="recoverOpenApp">Volver al sistema</a><p class="muted">Mantén abierta la Terminal durante esta recuperación.</p></section>';document.body.appendChild(main);
    const $=id=>document.getElementById(id),message=(value,success=false)=>{const e=$('recoverAdminMessage');e.textContent=value;e.className='message'+(success?' success':'');e.hidden=false;};
    const clearPasswords=()=>{$('recoverAdminPassword').value='';$('recoverAdminConfirm').value='';};
    $('recoverOpenApp').href=config.appUrl+'#inicio';
    $('recoverAddress').textContent='Dirección de tus datos: '+config.appUrl;
    $('recoverShowPassword').onchange=e=>{for(const id of ['recoverAdminPassword','recoverAdminConfirm'])$(id).type=e.target.checked?'text':'password';};
    window.addEventListener('pagehide',clearPasswords);
    const service=window.Noventia?.service,repo=service?.repo;
    if(!repo?.read||!repo?.atomic||!service?.access?.credential||!service?.access?.login||!service?.access?.current){$('recoverAdminSubmit').disabled=true;message('No se reconoció esta versión del sistema. Conserva esta carpeta y el respaldo de index.html.');return;}
    if(location.origin!==new URL(config.appUrl).origin){const correct=new URL(config.appUrl);correct.searchParams.set('recuperar_admin',config.id);$('recoverAdminSubmit').disabled=true;$('recoverOpenApp').href=correct.href;$('recoverOpenApp').textContent='Abrir recuperación en la dirección correcta';message('Esta ventana está en otra dirección. Abre la recuperación en '+config.appUrl+' para usar los mismos usuarios del picking.');return;}
    let people;try{people=(await repo.read(['meta_people'])).get('meta_people')?.users;}catch{message('No se pudieron leer los usuarios de este navegador. Abre esta dirección con el mismo perfil de Chrome donde usabas el sistema.');$('recoverAdminSubmit').disabled=true;return;}
    const admins=(Array.isArray(people)?people:[]).filter(u=>u.active&&u.role==='admin'&&u.username&&u.credential?.algorithm==='PBKDF2-SHA256'&&typeof u.auth_version==='string').sort((a,b)=>a.name.localeCompare(b.name,'es'));
    if(!admins.length){$('recoverAdminSubmit').disabled=true;$('recoverOpenApp').hidden=true;message('No se encontró una cuenta administradora en este perfil de Chrome. Dirección consultada: '+(location.protocol==='file:'?'archivo local':location.origin)+'. Usuarios encontrados: '+(Array.isArray(people)?people.length:0)+'. Usa el perfil donde utilizabas el sistema.');return;}
    for(const user of admins){const option=document.createElement('option');option.value=user.id;option.textContent=user.name+' · '+user.username;$('recoverAdminUser').appendChild(option);}
    const showUser=()=>{const user=admins.find(u=>u.id===Number($('recoverAdminUser').value));$('recoverUsername').textContent=user?'Tu usuario para iniciar sesión es: '+user.username:'';};$('recoverAdminUser').onchange=showUser;showUser();
    async function request(path,data){let response;try{response=await fetch(config.origin+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(12000)});}catch{throw new Error('El recuperador ya no responde. Conserva la Terminal abierta o ejecuta de nuevo el comando de recuperación.');}const body=await response.json();if(!response.ok)throw new Error(body.message||'No se pudo autorizar esta recuperación.');return body;}
    $('recoverAdminForm').onsubmit=async event=>{
      event.preventDefault();if($('recoverAdminSubmit').disabled)return;
      const selected=admins.find(u=>u.id===Number($('recoverAdminUser').value)),password=$('recoverAdminPassword').value,confirmation=$('recoverAdminConfirm').value;
      if(!selected){message('Selecciona una cuenta de administrador.');return;}
      if(password.length<8||password.length>128||password!==confirmation){message('Escribe una contraseña de entre 8 y 128 caracteres e introduce la misma en la confirmación.');return;}
      $('recoverAdminSubmit').disabled=true;$('recoverAdminUser').disabled=true;let operation=null,committed=false,verified=false;
      try{
        const credential=await service.access.credential(password),auth=await request('/authorize',{token:config.token,user_id:selected.id});operation=auth.operation;
        await repo.atomic(['meta_people','meta_admin_recovery_'+config.id],ctx=>{
          if(Date.now()>config.expiresAt)throw new Error('Esta recuperación venció. Ejecuta nuevamente el comando.');
          if(ctx.get('meta_admin_recovery_'+config.id))throw new Error('Esta recuperación ya se utilizó.');
          const record=ctx.get('meta_people'),user=record?.users.find(u=>u.id===selected.id);
          if(!user?.active||user.role!=='admin'||user.username!==selected.username||user.auth_version!==selected.auth_version)throw new Error('La cuenta cambió mientras estaba abierta la recuperación. Ejecuta nuevamente el comando.');
          user.credential=credential;user.auth_version=window.Noventia.modules.util.uid();ctx.set('meta_people',record);ctx.set('meta_admin_recovery_'+config.id,{id:config.id,user_id:user.id,at:ctx.now});
          const auditId=String(Math.floor(ctx.now*1000)).padStart(13,'0')+'_'+window.Noventia.modules.util.uid();ctx.set('audit_'+auditId,{id:auditId,event:'user.admin_recovery',entity:String(user.id),at:ctx.now,actor:'Recuperación local del administrador',actor_id:user.id,details:JSON.stringify({username:user.username,method:'recuperacion_local',origin:location.origin})});
        });
        committed=true;service.access.clearSession();clearPasswords();
        message('Contraseña guardada. Comprobando el inicio de sesión de '+selected.username+'…');
        await service.access.login({username:selected.username,password});
        const session=await service.access.current();
        if(session.user?.id!==selected.id||session.user?.role!=='admin'||!session.permissions.includes('team.manage'))throw new Error('El inicio no devolvió la cuenta administradora seleccionada.');
        let persisted;try{persisted=JSON.parse(sessionStorage.getItem(service.access.key)||'null');}catch{throw new Error('Chrome no permitió guardar la sesión en esta pestaña. Revisa los permisos de almacenamiento de este sitio.');}
        if(persisted?.id!==selected.id||persisted.version!==service.access.readSession()?.version)throw new Error('La sesión no quedó guardada para entrar al sistema. Revisa los permisos de almacenamiento de este sitio.');
        verified=true;
        await request('/complete',{operation,user_id:selected.id,success:true,username:selected.username});
        $('recoverAdminForm').hidden=true;message('Acceso comprobado. Tu usuario es '+selected.username+'. La sesión ya está iniciada en esta pestaña. Pulsa Entrar al picking.',true);$('recoverOpenApp').textContent='Entrar al picking';
      }catch(error){
        clearPasswords();
        if(verified){$('recoverAdminForm').hidden=true;message('Acceso comprobado para '+selected.username+'. La sesión ya está iniciada en esta pestaña. Pulsa Entrar al picking.',true);$('recoverOpenApp').textContent='Entrar al picking';}
        else{if(committed){service.access.clearSession();$('recoverAdminForm').hidden=true;message('La contraseña se guardó, pero el acceso todavía no quedó comprobado. Usuario: '+selected.username+'. Dirección: '+config.appUrl+'. Detalle: '+error.message);}else message(error.message);if(operation)await request('/complete',{operation,user_id:selected.id,success:false}).catch(()=>{});}
      }finally{if(!operation&&!committed){$('recoverAdminSubmit').disabled=false;$('recoverAdminUser').disabled=false;}}
    };
  };
  start().catch(()=>{const boot=document.getElementById('boot');if(boot){boot.hidden=false;boot.textContent='No se pudo abrir la recuperación. Vuelve a ejecutar el comando en Terminal.';}});
}

export async function startRecovery({directory=process.cwd(),appUrl:requestedUrl=null,openBrowser=true,ttlMs=15*60*1000,emit=console.log}={}){
  if(Number(process.versions.node.split('.')[0])<20)throw new Error('Se requiere Node.js 20 o posterior.');
  const root=await realpath(resolve(directory)),index=join(root,'index.html'),info=await regular(index),mode=info.mode&0o777;
  await regular(join(root,'js/core/access.js'));await regular(join(root,'js/api.js'));
  let source=await readFile(index,'utf8');source=await clearStale(root,index,mode,source);
  const tags=source.match(APP_TAG)||[];if(tags.length!==1||!/noventia/i.test(source))throw new Error('Ejecuta el recuperador dentro de la carpeta del picking, junto a index.html.');
  const {appUrl,allowedOrigin}=await originalAddress(root,index,requestedUrl);
  const id=randomBytes(16).toString('hex'),token=randomBytes(32).toString('hex'),scriptName='NV_ADMIN_RECOVERY_'+id+'.js',scriptPath=join(root,scriptName),originalTag=tags[0];
  const meta={kind:'noventia-admin-recovery',version:1,id,pid:process.pid,originalTag,tagHash:hash(originalTag)},encoded=Buffer.from(JSON.stringify(meta)).toString('base64');
  const block='<!-- NOVENTIA-ADMIN-RECOVERY:'+encoded+' -->\n<script defer src="'+scriptName+'"></script>\n<!-- FIN-NOVENTIA-ADMIN-RECOVERY -->';
  const backupFile=join(root,'RESPALDO_ADMIN_INDEX_'+Date.now()+'_'+id.slice(0,8)+'.html');
  await writeFile(backupFile,source,{flag:'wx',mode:0o600});
  let restorePromise=null,closePromise=null,authorized=null,used=false,completing=false,timer,finish;
  const done=new Promise(resolve=>finish=resolve),expiresAt=Date.now()+ttlMs;
  async function restore(){if(!restorePromise)restorePromise=(async()=>{await regular(index);const current=await readFile(index,'utf8');if(current.includes(block))await atomicWrite(index,current.replace(block,originalTag),mode);else if(!(current.match(APP_TAG)||[]).length)throw new Error('El inicio cambió. Conserva el respaldo '+backupFile);await removeRuntime(root,meta);return true;})();return restorePromise;}
  const server=http.createServer(async(req,res)=>{
    const port=server.address()?.port,origin=req.headers.origin;
    const send=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json;charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(origin===allowedOrigin?{'Access-Control-Allow-Origin':allowedOrigin,'Vary':'Origin'}:{})});res.end(JSON.stringify(body));};
    if(req.headers.host!=='127.0.0.1:'+port||origin!==allowedOrigin)return send(403,{message:'Origen no autorizado.'});
    if(req.method==='OPTIONS'){const headers=String(req.headers['access-control-request-headers']||'').toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);if(req.headers['access-control-request-method']!=='POST'||headers.some(h=>h!=='content-type'))return send(403,{message:'Solicitud no autorizada.'});res.writeHead(204,{'Access-Control-Allow-Origin':allowedOrigin,'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Private-Network':'true','Cache-Control':'no-store','Vary':'Origin'});return res.end();}
    if(req.method!=='POST'||!['/authorize','/complete'].includes(req.url))return send(404,{message:'Ruta no disponible.'});
    try{
      let body='';for await(const chunk of req){body+=chunk;if(body.length>8192)return send(413,{message:'Solicitud demasiado grande.'});}
      let data;try{data=JSON.parse(body);}catch{return send(400,{message:'Solicitud no válida.'});}
      if(req.url==='/authorize'){
        if(used||Date.now()>expiresAt)return send(409,{message:'Esta recuperación venció o ya se utilizó. Ejecuta nuevamente el comando.'});
        if(!equal(data.token,token)||!Number.isSafeInteger(data.user_id)||data.user_id<1)return send(403,{message:'Recuperación no autorizada.'});
        used=true;authorized={operation:randomBytes(32).toString('hex'),user_id:data.user_id};return send(200,{operation:authorized.operation});
      }
      if(!authorized||!equal(data.operation,authorized.operation)||data.user_id!==authorized.user_id||typeof data.success!=='boolean'||completing)return send(403,{message:'Operación no autorizada.'});
      completing=true;await restore();send(200,{ok:true,restored:true});
      if(data.success&&typeof data.username==='string'&&/^[a-z0-9._@+\-]{3,80}$/.test(data.username))emit('Cuenta administradora recuperada. Usuario: '+data.username);
      setImmediate(()=>close(data.success?'completed':'failed').catch(error=>emit(error.message)));
    }catch(error){if(!res.headersSent)send(500,{message:'No se pudo completar la recuperación. Revisa la ventana de Terminal.'});emit('No se completó la operación. Conserva el respaldo de index.html.');}
  });
  async function close(reason='cancelled'){
    if(!closePromise)closePromise=(async()=>{clearTimeout(timer);let restored=true;try{await restore();}catch(error){restored=false;emit(error.message);}await new Promise(resolve=>{const force=setTimeout(()=>server.closeAllConnections?.(),2000);force.unref?.();server.close(()=>{clearTimeout(force);resolve();});server.closeIdleConnections?.();});const result={reason,restored,backupFile};finish(result);return result;})();return closePromise;
  }
  try{
    server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port,url=new URL(appUrl);url.searchParams.set('recuperar_admin',id);
    const config={id,token,origin,appUrl,expiresAt};await writeFile(scriptPath,'/* Noventia admin recovery: '+id+' */\n('+recoveryUI.toString()+')('+JSON.stringify(config)+');\n',{flag:'wx',mode:0o600});await atomicWrite(index,source.replace(originalTag,block),mode);
    timer=setTimeout(()=>close('expired').catch(error=>emit(error.message)),ttlMs);timer.unref?.();
    emit('Recuperación de acceso de Noventia con comprobación de inicio de sesión. Vigencia: 15 minutos.');emit('Abre esta dirección en el perfil de Chrome donde usabas el sistema:');emit(url.href);emit('Selecciona tu administrador y escribe una contraseña nueva en el navegador.');emit('Al comprobar el acceso podrás pulsar Entrar al picking con la sesión iniciada.');emit('Mantén esta Terminal abierta hasta terminar. Ctrl+C para cancelar.');
    if(openBrowser&&process.platform==='darwin'){try{const child=spawn('open',['-a','Google Chrome',url.href],{stdio:'ignore'});child.on('error',()=>emit('Abre manualmente la dirección anterior en Chrome.'));child.unref();}catch{emit('Abre manualmente la dirección anterior en Chrome.');}}
    return {url:url.href,root,index,backupFile,scriptPath,server,done,stop:()=>close('cancelled')};
  }catch(error){await close('failed').catch(()=>{});throw error;}
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  let recovery;
  try{const args=process.argv.slice(2);let directory=process.cwd(),appUrl='http://127.0.0.1:5500/index.html';for(let i=0;i<args.length;i++){if(args[i]==='--url'){appUrl=args[++i];if(!appUrl)throw new Error('Falta la dirección después de --url.');}else if(args[i].startsWith('-'))throw new Error('Opción no válida. Usa --url con la dirección de tu sistema.');else directory=args[i];}recovery=await startRecovery({directory,appUrl});for(const signal of ['SIGINT','SIGTERM','SIGHUP'])process.once(signal,()=>recovery.stop().catch(error=>console.error(error.message)));const result=await recovery.done;if(!result.restored)process.exitCode=1;else if(result.reason==='completed')console.log('Recuperación terminada. Abre el sistema e inicia sesión con tu contraseña nueva.');else console.log('Recuperador cerrado. Puedes abrir el sistema o volver a ejecutar el comando.');}
  catch(error){console.error(error.message);process.exitCode=1;}
}

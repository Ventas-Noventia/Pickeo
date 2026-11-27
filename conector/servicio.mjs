// Servicio privado de pedidos. Lo inicia macOS tras la activación del administrador.
import {readFile,open,stat,rename} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createConnector} from './servidor.mjs';
import {loadCredentials} from './configuracion.mjs';

const root=dirname(dirname(fileURLToPath(import.meta.url)));
let server;
async function record(message){
  const path=join(root,'servicio.log');
  try{try{if((await stat(path)).size>1024*1024)await rename(path,path+'.anterior');}catch(error){if(error.code!=='ENOENT')throw error;}const file=await open(path,'a',0o600);try{await file.write(new Date().toISOString()+' '+message+'\n');}finally{await file.close();}}catch{}
}
try{
  if(Number(process.versions.node.split('.')[0])<20)throw new Error('Se requiere Node.js 20 o posterior.');
  const meta=JSON.parse(await readFile(join(root,'instalacion.json'),'utf8'));
  if(meta.kind!=='noventia-pedidos-automaticos'||!/^[a-f0-9]{32}$/.test(meta.installation_id)||meta.app_url!=='http://127.0.0.1:5500/index.html')throw new Error('Instalación automática no válida.');
  const credentials=await loadCredentials({env:{}});
  if(!credentials)throw new Error('Falta la cuenta de pedidos. Vuelve a ejecutar la activación desde el sistema.');
  server=createConnector({credentials,appUrl:meta.app_url,installationId:meta.installation_id});
  server.on('error',async error=>{await record(error.code==='EADDRINUSE'?'El puerto 4174 está ocupado.':'No se pudo iniciar el servicio.');process.exitCode=1;});
  server.listen(4174,'127.0.0.1',()=>{record('Servicio automático listo.');});
  let stopping=false;
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{if(stopping)return;stopping=true;const timeout=setTimeout(()=>{server.closeAllConnections();process.exit(0);},3000);timeout.unref();server.close(()=>process.exit(0));server.closeIdleConnections();});
}catch(error){await record(error instanceof SyntaxError?'La configuración del servicio no es válida.':error.message);process.exitCode=1;}

import {createConnector} from './servidor.mjs';
import {loadCredentials} from './configuracion.mjs';
import {APP_URL,VERSION,openPicking} from './inicio.mjs';
if(Number(process.versions.node.split('.')[0])<20){console.error('El conector requiere Node.js 20 o posterior.');process.exit(1);}
const noOpen=process.argv.slice(2).includes('--no-open');
let credentials;
try{credentials=await loadCredentials();}catch(error){console.error(error.message);process.exit(1);}
const server=createConnector({credentials,openApp:openPicking}),port=4174;
server.on('error',error=>{console.error(error.code==='EADDRINUSE'?'Ya hay un conector en el puerto 4174. Detén el anterior con Ctrl+C en su ventana y vuelve a iniciar este.':'No se pudo iniciar el conector local.');process.exitCode=1;});
server.listen(port,'127.0.0.1',()=>{
  console.log('Conector de pedidos Noventia listo. Versión '+VERSION+'.');
  console.log(credentials?'Conexión automática configurada. Captura el ID del pedido en la aplicación.':'Para activar la conexión automática, copia conector/configuracion.ejemplo.json a conector/configuracion.local.json, completa los dos campos y reinicia.');
  console.log('Página de inicio: http://127.0.0.1:4174/');console.log('Sistema en este equipo: '+APP_URL);
  console.log('Mantén esta ventana abierta mientras consultas pedidos. Ctrl+C para terminar.');
  if(noOpen)console.log('Continúa en la dirección y el perfil de Chrome donde ya estabas usando el sistema.');
  if(!noOpen&&process.platform==='darwin')openPicking().then(opened=>{if(!opened)console.log('Abre la página de inicio y pulsa Abrir sistema de picking, o copia la dirección del sistema en Chrome.');}).catch(()=>console.log('Abre la página de inicio para entrar al sistema.'));
});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>process.exit(0)));

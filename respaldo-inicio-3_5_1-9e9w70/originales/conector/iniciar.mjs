import {createConnector} from './servidor.mjs';
import {loadCredentials} from './configuracion.mjs';
if(Number(process.versions.node.split('.')[0])<20){console.error('El conector requiere Node.js 20 o posterior.');process.exit(1);}
let credentials;
try{credentials=await loadCredentials();}catch(error){console.error(error.message);process.exit(1);}
const server=createConnector({credentials}),port=4174;
server.on('error',error=>{console.error(error.code==='EADDRINUSE'?'El puerto 4174 ya está en uso. Si el conector está abierto, utiliza esa ventana.':'No se pudo iniciar el conector local.');process.exitCode=1;});
server.listen(port,'127.0.0.1',()=>{console.log('Conector de pedidos Noventia listo.');console.log(credentials?'Conexión automática configurada. Captura el ID del pedido en la aplicación.':'Para activar la conexión automática, copia conector/configuracion.ejemplo.json a conector/configuracion.local.json, completa los dos campos y reinicia.');console.log('Abre index.html y entra en Pedidos de la API.');console.log('Dirección local: http://127.0.0.1:4174/');console.log('Mantén esta ventana abierta mientras consultas pedidos. Ctrl+C para terminar.');});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>process.exit(0)));

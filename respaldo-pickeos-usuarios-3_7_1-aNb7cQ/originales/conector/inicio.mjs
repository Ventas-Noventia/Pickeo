import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

export const APP_URL=new URL('../index.html',import.meta.url).href;
export const VERSION='3.7.0';
const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export async function openPicking({platform=process.platform,spawnImpl=spawn}={}){
  if(platform!=='darwin')return false;
  const file=fileURLToPath(APP_URL);
  async function launch(args){return new Promise(resolve=>{
    let settled=false;const finish=value=>{if(!settled){settled=true;clearTimeout(timer);resolve(value);}};
    let child;const timer=setTimeout(()=>{child?.kill();finish(false);},10000);
    try{child=spawnImpl('open',args,{stdio:'ignore',shell:false});child.once('error',()=>finish(false));child.once('exit',code=>finish(code===0));}catch{finish(false);}
  });}
  return await launch(['-a','Google Chrome',file])||await launch([file]);
}
export function homePage({nonce,appUrl=APP_URL,canOpen=false}){
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Noventia · Abrir picking</title><style nonce="${nonce}">
  *{box-sizing:border-box}body{margin:0;padding:32px 18px;background:#f3f7f8;color:#173344;font:15px/1.55 system-ui,-apple-system,sans-serif}main{max-width:650px;margin:8vh auto;background:white;border:1px solid #dce7eb;border-radius:20px;padding:36px;box-shadow:0 8px 35px #12334408}.brand{font-size:13px;letter-spacing:3px;font-weight:800;color:#009aa6}h1{font-size:30px;line-height:1.2;margin:24px 0 12px;letter-spacing:-.8px}p{color:#607782}.badge{display:inline-block;padding:5px 10px;background:#e7f5ee;color:#147054;border-radius:20px;font-size:12px;margin:18px 0 0}button{border:0;border-radius:9px;padding:14px 18px;font:700 14px system-ui;cursor:pointer;background:#0f4c81;color:white;width:100%;margin:12px 0}button:disabled{opacity:.6;cursor:wait}button.secondary{background:#edf4f7;color:#173344}label{display:block;font-size:12px;font-weight:700;margin-top:24px}input{width:100%;padding:12px;border:1px solid #dce7eb;border-radius:8px;font:12px/1.4 ui-monospace,monospace;margin-top:6px;color:#345567}small{display:block;color:#607782;font-size:12px}#message{border-left:3px solid #009aa6;padding:10px 12px;background:#f0f8fa;overflow-wrap:anywhere}footer{font-size:11px;color:#7c919b;margin-top:26px}button:focus-visible,input:focus-visible{outline:3px solid #00b8c477;outline-offset:3px}@media(max-width:500px){main{padding:24px;margin-top:20px}h1{font-size:25px}}
  </style></head><body><main><div class="brand">NOVENTIA · PICKING</div><span class="badge">Conector encendido</span><h1>Tu sistema está listo para abrirse.</h1><p>Entra para consultar pedidos y preparar sus hojas de pickeo.</p>${canOpen?'<button id="open" type="button">Abrir sistema de picking</button>':''}<p id="message" role="status" hidden></p><label for="appUrl">Dirección del sistema en este equipo</label><input id="appUrl" readonly value="${escape(appUrl)}"><button id="copy" class="secondary" type="button">Copiar dirección</button><small>También puedes pegar esta dirección en la barra de Chrome y pulsar Enter.</small><footer>Deja abierta la ventana de Terminal mientras consultas pedidos. · Versión ${VERSION}</footer></main><script nonce="${nonce}">
  const message=document.getElementById('message'),input=document.getElementById('appUrl');
  function show(text){message.textContent=text;message.hidden=false;}
  document.getElementById('copy').onclick=async()=>{try{await navigator.clipboard.writeText(input.value);show('Dirección copiada. Pégala en la barra de Chrome y pulsa Enter.');}catch{input.focus();input.select();show('Dirección seleccionada. Cópiala y pégala en la barra de Chrome.');}};
  const button=document.getElementById('open');if(button)button.onclick=async()=>{button.disabled=true;try{const response=await fetch('/api/remote/open-app',{method:'POST',headers:{'Content-Type':'application/json','X-NV-Client':'picking'},body:JSON.stringify({nonce:'${nonce}'})});const result=await response.json();if(!response.ok||!result.opened)throw new Error('No se pudo abrir automáticamente. Copia la dirección y pégala en Chrome.');show('Se solicitó abrir el sistema. Busca la pestaña de Noventia en tu navegador.');}catch(error){show(error.message);}finally{button.disabled=false;}};
  </script></body></html>`;
}

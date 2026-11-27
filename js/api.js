(function () {
  "use strict";
const {LocalRepository} = window.Noventia.modules["storage"];
const {PickingService} = window.Noventia.modules["service"];
const {AppError} = window.Noventia.modules["util"];
const {parseFile} = window.Noventia.modules["parsing"];
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const count = value => Number(value || 0).toLocaleString('es-MX');
const dateTime = value => value ? new Date(value*1000).toLocaleString('es-MX', {timeZone:'America/Mexico_City',dateStyle:'short',timeStyle:'short'}) : '—';
const duration = seconds => {
  if (seconds === null || seconds === undefined) return '—';
  const s = Math.max(0, Math.floor(seconds));
  return (s>=3600 ? Math.floor(s/3600)+':' : '') + String(Math.floor(s%3600/60)).padStart(2,'0') + ':' + String(s%60).padStart(2,'0');
};
const repository=new LocalRepository();
const service=new PickingService(repository);
window.Noventia.service=service;
async function api(path, options={}) {
  await service.init();
  const [route,search='']=path.split('?',2),query=Object.fromEntries(new URLSearchParams(search)),method=options.method||'GET',data=options.body||{};
  if(route==='/session')return service.access.current();
  if(route==='/session/login')return service.access.login(data);
  if(route==='/session/logout')return service.access.logout();
  if(route==='/session/password')return service.access.changePassword(data);
  if(route==='/users/password-reset')return service.access.resetPassword(data);
  if(route==='/dashboard')return service.dashboard();
  if(route==='/users')return method==='GET'?service.users():service.savePerson(data);
  if(route==='/config')return service.config(method==='GET'?undefined:data);
  if(route==='/inventory'&&method==='GET')return service.inventory(query);
  if(route==='/inventory/product')return service.lookupProduct(query.sku);
  if(route==='/inventory/import')return service.importInventory(data);
  if(route==='/inventory/confirm')return service.confirmInventory(data);
  if(route==='/inventory/adjust')return service.adjustStock(data);
  if(route==='/orders')return method==='GET'?service.orders(query):service.createOrders(data);
  if(route==='/orders/cancel-batch'&&method==='POST')return service.cancelUnstartedBatch(data);
  if(route==='/orders/remote/status')return service.remoteStatus(data.ids,data.references);
  if(route==='/orders/preview')return service.previewOrder(data);
  if(route==='/orders/check')return service.checkOrders(data);
  if(route==='/work-sheets')return method==='GET'?service.workSheets(query):service.saveWorkSheet(data);
  if(/^\/work-sheets\/[a-f0-9]{32}$/.test(route))return service.workSheet(route.split('/')[2]);
  if(/^\/work-sheets\/[a-f0-9]{32}\/assign$/.test(route))return service.assignWorkSheet(route.split('/')[2],data);
  if(/^\/orders\/[a-f0-9]{32}$/.test(route))return service.order(route.split('/')[2]);
  if(/^\/orders\/[a-f0-9]{32}\/lines\/\d+$/.test(route))return service.updateLine(route.split('/')[2],Number(route.split('/')[4]),data);
  if(/^\/orders\/[a-f0-9]{32}\/notes$/.test(route))return service.saveNotes(route.split('/')[2],data);
  if(/^\/orders\/[a-f0-9]{32}\/sign$/.test(route))return service.signOrder(route.split('/')[2],data);
  if(/^\/orders\/[a-f0-9]{32}\/[a-z]+$/.test(route))return service.orderAction(route.split('/')[2],route.split('/')[3],data);
  if(route==='/performance')return service.performance(query);
  if(route==='/audit')return service.auditLog();
  if(route==='/backup')return service.backup();
  if(route==='/restore')return service.restore(data);
  throw new AppError('Operación no disponible.',404);
}
function csvDownload(name, rows) {
  const safe = v => { const s=String(v ?? ''); return /^[\s]*[=+@-]/.test(s) ? "'"+s : s; };
  const body='\ufeff'+rows.map(row=>row.map(v=>'"'+safe(v).replaceAll('"','""')+'"').join(',')).join('\r\n');
  download(name,new Blob([body],{type:'text/csv;charset=utf-8'}));
}
function download(name,blob) {
  const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name.replace(/[^\p{L}\p{N}_.-]/gu,'_');link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function jsonDownload(name,data){download(name,new Blob([JSON.stringify(data)],{type:'application/json;charset=utf-8'}));}

function debounce(fn, wait=260) { let timer; return (...args)=>{clearTimeout(timer);timer=setTimeout(()=>fn(...args),wait);}; }

window.Noventia.modules["api"]={$,esc,count,dateTime,duration,api,csvDownload,download,jsonDownload,debounce,parseFile};
})();

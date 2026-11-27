(function () {
  "use strict";
const {$,esc} = window.Noventia.modules["api"];
const {icon} = window.Noventia.modules["icons"];
const statusNames={ready:'Por iniciar',in_progress:'En curso',paused:'En pausa',completed:'Completado',partial:'Con faltantes',cancelled:'Cancelado'};
const badge = status => `<span class="pill ${esc(status)}">${esc(statusNames[status]||status)}</span>`;
function metric(label, value, note='', name='boxes') {
  return `<div class="metric"><span class="metric-label">${esc(label)}</span><span class="metric-icon">${icon(name)}</span><strong class="metric-number">${esc(value)}</strong><span class="metric-note">${esc(note)}</span></div>`;
}
function table(headers, rows, emptyText='Sin registros para mostrar.') {
  return `<div class="table-wrap"><table><thead><tr>${headers.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.map(row=>'<tr>'+row+'</tr>').join(''):`<tr><td colspan="${headers.length}"><div class="empty compact">${esc(emptyText)}</div></td></tr>`}</tbody></table></div>`;
}
function empty(title, message, cta='') {
  return `<div class="empty"><div class="empty-icon">${icon('clipboard')}</div><b>${esc(title)}</b><p>${esc(message)}</p>${cta}</div>`;
}
let toastTimer,modalCancelHandler=null;
function toast(message, error=false) {
  $('toast').textContent=message;$('toast').className='toast'+(error?' error':'');$('toast').hidden=false;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,5500);
}
function errorNotice(message) {$('globalNotice').textContent=message;$('globalNotice').hidden=false;}
function clearNotice() {$('globalNotice').hidden=true;}
function pagination(target, data, onPage) {
  const el=$(target);el.innerHTML=`<span>${data.total.toLocaleString('es-MX')} registros · Página ${data.page} de ${data.pages}</span><button class="button secondary small" data-page="${data.page-1}" ${data.page<=1?'disabled':''}>← Anterior</button><button class="button secondary small" data-page="${data.page+1}" ${data.page>=data.pages?'disabled':''}>Siguiente →</button>`;
  el.querySelectorAll('button').forEach(b=>b.onclick=()=>onPage(Number(b.dataset.page)));
}
function modal(title, body, submit, label='Guardar', options={}) {
  $('modal').classList.toggle('wide-modal',options.wide===true);
  const dlg=$('modal');$('modalTitle').textContent=title;$('modalBody').innerHTML=body;$('modalError').hidden=true;
  modalCancelHandler=options.onCancel||null;$('modalCancel').textContent=options.cancelLabel||'Cancelar';
  $('modalSubmit').textContent=label;$('modalSubmit').disabled=false;$('modalCancel').disabled=false;$('closeModal').disabled=false;
  $('modalForm').onsubmit=async event=>{
    event.preventDefault();$('modalSubmit').disabled=true;$('modalCancel').disabled=true;$('closeModal').disabled=true;$('modalError').hidden=true;
    try {await submit(new FormData(event.target));modalCancelHandler=null;clearPasswords();dlg.close();options.afterSuccess?.();}
    catch(error){$('modalError').textContent=error.message;$('modalError').hidden=false;}
    finally{$('modalSubmit').disabled=false;$('modalCancel').disabled=false;$('closeModal').disabled=false;}
  };
  if (!dlg.open) dlg.showModal();
}
function clearPasswords(){document.querySelectorAll('#modalBody input[type=password],#modalBody [data-secret]').forEach(input=>input.value='');}
function cancelModal(){const fn=modalCancelHandler;modalCancelHandler=null;clearPasswords();$('modal').close();fn?.();}
$('closeModal').onclick=$('modalCancel').onclick=cancelModal;
$('modal').addEventListener('cancel',event=>{event.preventDefault();if(!$('modalSubmit').disabled)cancelModal();});
const field = (name,label,value='',extra='') => `<div class="field"><label for="m-${esc(name)}">${esc(label)}</label><input id="m-${esc(name)}" name="${esc(name)}" value="${esc(value)}" ${extra}></div>`;
const personOptions = (users, selected=null, blank='Sin asignar') => `<option value="">${esc(blank)}</option>`+users.filter(u=>u.active&&u.role!=='viewer').map(u=>`<option value="${u.id}" ${u.id===Number(selected)?'selected':''}>${esc(u.name)}</option>`).join('');

function signaturePad(canvas,clearButton) {
  const context=canvas.getContext('2d');let drawing=false,marks=0;
  context.strokeStyle='#173344';context.lineWidth=2.5;context.lineCap='round';context.lineJoin='round';
  const point=event=>{const box=canvas.getBoundingClientRect();return [(event.clientX-box.left)*canvas.width/box.width,(event.clientY-box.top)*canvas.height/box.height];};
  canvas.onpointerdown=event=>{event.preventDefault();drawing=true;canvas.setPointerCapture(event.pointerId);context.beginPath();context.moveTo(...point(event));};
  canvas.onpointermove=event=>{if(!drawing)return;event.preventDefault();context.lineTo(...point(event));context.stroke();marks++;};
  canvas.onpointerup=canvas.onpointercancel=()=>{drawing=false;};
  clearButton.onclick=()=>{context.clearRect(0,0,canvas.width,canvas.height);marks=0;};
  return {image:()=>{if(marks<8)throw new Error('Dibuja tu firma en el recuadro antes de confirmar.');return canvas.toDataURL('image/png');}};
}

function positionText(line,field){
  const hints=line.stock_id?[]:line.position_hints||[],fallback=field==='location'?'Sin ubicación':'Sin caja';
  if(hints.length>1){const values=hints.map((hint,index)=>(index+1)+'. '+(hint[field]||fallback));if(line.position_hint_count>hints.length)values.push('… '+(line.position_hint_count-hints.length)+' posiciones más');return values.join('\n');}
  return line[field]||hints[0]?.[field]||fallback;
}
function positionSource(line){return line.stock_id||line.position_source==='inventory'?'JSON / inventario':line.location||line.box?'Captura manual':'Sin datos de ubicación';}
function positionMarkup(line,field){return '<span class="position-value">'+esc(positionText(line,field))+'</span>'+(field==='location'&&line.position_hints?.length?'<small class="position-reference">Referencia del inventario · sin reserva</small>':'');}
window.Noventia.modules["ui"]={statusNames,badge,metric,table,empty,toast,errorNotice,clearNotice,pagination,modal,field,personOptions,signaturePad,positionText,positionSource,positionMarkup};
})();

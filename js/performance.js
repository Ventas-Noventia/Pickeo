(function () {
  "use strict";
const {$,api,esc,count,dateTime,duration,csvDownload} = window.Noventia.modules["api"];
const {badge,metric,table,empty,toast} = window.Noventia.modules["ui"];

function mexicoDate() {
  const s=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  return new Date(s+'T12:00:00');
}
function iso(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function initPerformance() {
  let report=null;
  const now=mexicoDate(),before=new Date(now);before.setDate(now.getDate()-29);
  $('dateFrom').value=iso(before);$('dateTo').value=iso(now);
  async function load() {
    report=await api('/performance?'+new URLSearchParams({from:$('dateFrom').value,to:$('dateTo').value}));
    const completed=report.people.reduce((s,p)=>s+p.completed,0),timed=report.people.reduce((s,p)=>s+p.timed_completed,0),partial=report.people.reduce((s,p)=>s+p.partial,0),seconds=report.people.reduce((s,p)=>s+p.success_seconds,0),pieces=report.people.reduce((s,p)=>s+p.pieces,0);
    $('performanceMetrics').innerHTML=metric('Hojas completadas',count(completed),'Finalizadas con todas sus piezas','check')+metric('Tiempo promedio',timed?duration(seconds/timed):'—','Por hoja completada con tiempo registrado','clock')+metric('Piezas preparadas',count(pieces),'En todas las hojas cerradas','boxes')+metric('Cierres con faltantes',count(partial),'Se muestran por separado','info');
    $('performanceTable').innerHTML=table(['Persona','Completadas','Con faltantes','Éxito','Promedio / hoja','Piezas','Piezas / hora','Abiertas ahora'],report.people.map(p=>`<td><div class="person-cell"><span class="avatar">${esc(p.name.slice(0,1).toUpperCase())}</span><div><strong>${esc(p.name)}</strong><small>${p.active?'Personal activo':'Personal inactivo'}</small></div></div></td><td class="number-cell">${count(p.completed)}</td><td class="number-cell">${count(p.partial)}</td><td class="number-cell success-rate">${p.success_rate===null?'—':p.success_rate+'%'}</td><td class="number-cell">${duration(p.average_seconds)}</td><td class="number-cell">${count(p.pieces)}</td><td class="number-cell">${p.pieces_per_hour===null?'—':count(p.pieces_per_hour)}</td><td class="number-cell">${count(p.active_orders)}</td>`));
    const selected=$('performancePerson').value;
    $('performancePerson').innerHTML='<option value="">Todas las personas</option>'+report.people.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('');$('performancePerson').value=selected;
    renderDetails();drawPeople();drawDaily();
  }
  function renderDetails() {
    if(!report)return;const person=Number($('performancePerson').value);
    $('performanceDetails').innerHTML=table(['Pedido','Persona','Cierre','Resultado','Piezas / solicitadas','Tiempo activo'],report.details.filter(r=>!person||r.assigned_to===person).map(r=>`<td><a class="text-link" href="#hoja/${r.id}">${esc(r.reference)}</a></td><td>${esc(r.assigned_name)}</td><td class="nowrap">${dateTime(r.finished_at)}</td><td>${badge(r.status)}</td><td class="number-cell">${count(r.pieces)} / ${count(r.requested)}</td><td class="number-cell">${Number.isFinite(r.started_at)?duration(r.active_seconds):'Sin registro'}</td>`),'Sin cierres en este periodo para esta persona.');
  }
  function drawPeople() {
    const people=report.people.filter(p=>p.completed||p.partial).slice(0,12);
    if(!people.length){$('peopleChart').innerHTML=empty('Aún no hay hojas cerradas','Al finalizar pedidos aparecerán aquí los resultados reales.');return;}
    const max=Math.max(...people.map(p=>p.completed),1),height=people.length*39+15;
    $('peopleChart').innerHTML=`<svg viewBox="0 0 460 ${height}" role="img" aria-label="Pedidos completados por persona"><title>Pedidos completados por persona</title>${people.map((p,i)=>`<text x="0" y="${i*39+23}">${esc(p.name.length>18?p.name.slice(0,17)+'…':p.name)}</text><rect class="chart-bar" x="137" y="${i*39+9}" width="${Math.max(0,p.completed/max*280)}" height="20" rx="3"/><text class="chart-value" x="${143+p.completed/max*280}" y="${i*39+23}">${p.completed}</text>`).join('')}</svg>`;
  }
  function drawDaily() {
    if(!report.daily.length){$('dailyChart').innerHTML=empty('La actividad comienza con un cierre','Los tiempos se registran al iniciar, pausar y finalizar cada hoja.');return;}
    const daily=report.daily.slice(-14),max=Math.max(...daily.map(d=>d.completed+d.partial),1),bar=400/daily.length;
    $('dailyChart').innerHTML=`<svg viewBox="0 0 460 215" role="img" aria-label="Pedidos cerrados por día"><title>Hojas completas y con faltantes por día; últimos 14 días con actividad</title><line class="chart-grid" x1="25" y1="170" x2="450" y2="170"/>${daily.map((d,i)=>{const x=30+i*bar,w=Math.min(bar*.55,27),h=d.completed/max*130,a=d.partial/max*130;return `<rect class="chart-bar" x="${x}" y="${170-h}" width="${w}" height="${h}" rx="2"/><rect class="chart-bar-alt" x="${x}" y="${170-h-a}" width="${w}" height="${a}" rx="2"/><text class="chart-value" text-anchor="middle" x="${x+w/2}" y="${160-h-a}">${d.completed+d.partial}</text><text text-anchor="middle" x="${x+w/2}" y="190">${esc(d.date.slice(8))}/${esc(d.date.slice(5,7))}</text>`;}).join('')}</svg><div class="chart-legend"><span><i class="legend-dot"></i>Completos</span><span><i class="legend-dot amber"></i>Con faltantes</span></div><p class="muted small-copy">Últimos 14 días con cierres dentro del periodo.</p>`;
  }
  $('performancePerson').onchange=renderDetails;
  $('performanceFilters').onsubmit=e=>{e.preventDefault();load().catch(e=>toast(e.message,true));};
  $('weekFilter').onclick=()=>{const d=mexicoDate(),start=new Date(d);start.setDate(d.getDate()-((d.getDay()+6)%7));$('dateFrom').value=iso(start);$('dateTo').value=iso(d);load().catch(e=>toast(e.message,true));};
  $('monthFilter').onclick=()=>{const d=mexicoDate(),start=new Date(d.getFullYear(),d.getMonth(),1);$('dateFrom').value=iso(start);$('dateTo').value=iso(d);load().catch(e=>toast(e.message,true));};
  $('performanceCsv').onclick=()=>{
    if(!report)return;
    csvDownload('Rendimiento_'+report.from+'_'+report.to+'.csv',[
      ['Periodo desde',report.from,'Hasta',report.to],['Persona','Completadas','Con faltantes','Exito %','Promedio segundos por hoja completa','Piezas en hojas cerradas','Tiempo activo segundos hojas cerradas','Piezas por hora','Pedidos abiertos ahora'],
      ...report.people.map(p=>[p.name,p.completed,p.partial,p.success_rate,p.average_seconds,p.pieces,p.seconds,p.pieces_per_hour,p.active_orders])]);
  };
  return {load};
}

window.Noventia.modules["performance"]={initPerformance};
})();

(function(){
  'use strict';
  const {esc,count,dateTime,duration}=window.Noventia.modules.api;
  const {statusNames,positionMarkup,positionText,positionSource}=window.Noventia.modules.ui;
  const {comparePositions,isOpen}=window.Noventia.modules.util;
  function groupsFor(order){const groups=new Map();for(const line of order.lines)if(line.stock_id){if(!groups.has(line.sku))groups.set(line.sku,[]);if(!groups.get(line.sku).includes(line.stock_id))groups.get(line.sku).push(line.stock_id);}return groups;}
  function partFor(line,groups){const ids=groups.get(line.sku)||[];return line.stock_id&&ids.length>1?(ids.indexOf(line.stock_id)+1)+'/'+ids.length:'';}
  function renderOrderPrint(order){
    const groups=groupsFor(order),approval=order.approval,head=approval?.name||order.warehouse_head?.name||'Por asignar';
    const active=['completed','partial'].includes(order.status)&&!Number.isFinite(order.started_at)?'Sin registro':duration(order.elapsed_seconds);
    const attempt=order.attempt||1,history=order.prior_cancellation?`<p>Intento ${attempt} · Anterior cancelado: ${esc(dateTime(order.prior_cancellation.at))} · ${esc(order.prior_cancellation.reason)}</p>`:order.replaced_by?'<p>Intento '+attempt+' · Se generó otro pickeo posterior a esta cancelación.</p>':'';
    return `<section class="print-order" data-print-order="${esc(order.id)}"><div class="print-heading"><div><h1>NOVENTIA · Hoja de pickeo</h1><h2>${esc(order.reference)}</h2>${history}<p>${esc(order.warehouse)} · ${esc(dateTime(order.created_at))}</p>${order.external?`<p>Origen: ${esc(order.source)} · ID ${esc(order.external.id)}${order.external.customer_name?' · Cliente: '+esc(order.external.customer_name):''}</p>`:''}</div><div><p><b>Responsable:</b> ${esc(order.assigned_name||'Sin responsable · modo opcional')}</p><p><b>Estado:</b> ${esc(statusNames[order.status])}</p><p><b>Tiempo activo:</b> ${active}</p></div></div><table class="print-picking-table"><colgroup><col style="width:3%"><col style="width:13%"><col style="width:24%"><col style="width:10%"><col style="width:12%"><col style="width:8%"><col style="width:7%"><col style="width:7%"><col style="width:16%"></colgroup><thead><tr>${['#','Clave / reparto','Descripción','Ubicación','Caja','En ubicación¹','A tomar','Pickeado','Incidencia / observación'].map(h=>'<th>'+esc(h)+'</th>').join('')}</tr></thead><tbody>${order.lines.map((line,i)=>{const part=partFor(line,groups);return `<tr><td>${i+1}</td><td>${esc(line.sku)}${part?'<br><b>Repartido '+part+'</b>':''}</td><td>${esc(line.description)}</td><td class="preserve-lines">${positionMarkup(line,'location')}</td><td class="preserve-lines">${positionMarkup(line,'box')}</td><td>${line.stock_snapshot===null?'—':esc(line.stock_snapshot)}</td><td><b>${line.requested}</b></td><td>${line.picked||'____'}</td><td class="preserve-lines">${esc([line.issue,line.note].filter(Boolean).join('\n'))}</td></tr>`;}).join('')}</tbody></table><p class="print-total"><b>Solicitado:</b> ${count(order.lines.reduce((s,l)=>s+l.requested,0))} piezas · <b>Pickeado:</b> ${count(order.lines.reduce((s,l)=>s+l.picked,0))} piezas · <b>Filas:</b> ${order.lines.length}</p><p class="print-note">¹ Cantidad física de la clave en esa ubicación y caja al generar la hoja. “A tomar” contiene la cantidad de la fila; si no hay reserva, sigue pendiente de asignar. Las filas “Repartido” suman la cantidad asignada del producto. Las posiciones de referencia no tienen reserva. Si trabajas en papel, entrega las cantidades surtidas al jefe para registrar el cierre.</p>${order.close_reason?'<p class="print-note">Motivo de cierre: '+esc(order.close_reason)+'</p>':''}<section class="print-observations"><b>Observaciones del pedido ${esc(order.reference)}</b><div class="preserve-lines">${esc(order.notes)||'________________________________________________________________________________________________________\n________________________________________________________________________________________________________'}</div></section><div class="print-signatures"><div><div class="signature-space"></div><b>${esc(order.assigned_name||'________________________')}</b><span>Responsable del pickeo</span></div><div>${approval?`<img src="${esc(approval.image)}" alt="Firma del jefe de almacén">`:'<div class="signature-space"></div>'}<b>${esc(head)}</b><span>Firma del jefe de almacén</span><small>${approval?esc(dateTime(approval.at))+' · Versión '+approval.version:'Pendiente de firma'}</small></div><div><div class="signature-space"></div><b>________________________</b><span>Recibió / hora de entrega · ${esc(order.reference)}</span></div></div></section>`;
  }
  const csvHeaders=['Pedido','Responsable','Clave','Reparto','Descripción','Categoría','Departamento','Ubicación','Caja','En ubicación al generar','Disponible al generar','A tomar','Pickeado','Faltan','Incidencia','Observación producto','Observaciones hoja','Jefe de almacén','Firma registrada','Fecha firma','Estado del pedido','Origen','ID pedido API','Cliente','Fuente de ubicación','Intento','Cancelación anterior','Motivo de cierre'];
  function orderCsvRow(order,line,part){return [order.reference,order.assigned_name||'Sin responsable',line.sku,part,line.description,line.category,line.department,positionText(line,'location'),positionText(line,'box'),line.stock_snapshot,line.available_snapshot,line.requested,line.picked,line.requested-line.picked,line.issue,line.note,order.notes,order.approval?.name||order.warehouse_head?.name,order.approval?'Sí':'Pendiente',dateTime(order.approval?.at),statusNames[order.status],order.source,order.external?.id,order.external?.customer_name,positionSource(line),order.attempt||1,order.prior_cancellation?dateTime(order.prior_cancellation.at)+' · '+order.prior_cancellation.reason:'',order.close_reason||''];}
  function orderCsvRows(order){const groups=groupsFor(order);return order.lines.map(line=>orderCsvRow(order,line,partFor(line,groups)));}

  function workRows(work){
    const rows=work.orders.flatMap((order,index)=>{
      const groups=groupsFor(order);
      return order.lines.map(line=>{
        const hint=line.stock_id?null:line.position_hints?.[0];
        return {order,line,index,part:partFor(line,groups),position:{location:line.location||hint?.location||'',box:line.box||hint?.box||'',sku:line.sku},take:line.stock_id&&isOpen(order)?Math.max(0,line.requested-line.picked):null};
      });
    });
    rows.sort((a,b)=>Number(!a.position.location)-Number(!b.position.location)||comparePositions(a.position,b.position,work.priorities)||a.index-b.index||a.line.id-b.line.id);
    const seen=new Set();
    for(const row of rows){
      const {order,line}=row,first=!seen.has(order.id);seen.add(order.id);
      row.status=order.status==='cancelled'?'Cancelado · no surtir':order.status==='partial'?'Cerrado con faltantes':order.status==='completed'?'Completado':!line.stock_id?'Sin reserva':row.take===0?'Surtido':'';
      row.notes=[line.issue,line.note,first&&order.notes?'Pedido: '+order.notes:'',first?order.close_reason:''].filter(Boolean).join('\n');
    }
    return rows;
  }
  const workHeaders=['Ubicación','Caja','Clave','Producto','Folio','En caja¹','Solic.','Pick.','Por tomar','Estado / nota'];
  const workWidths=[11,8,10,19,14,6,6,6,7,13];
  const printHeaders=['Ubicación','Caja','Clave','Producto','Folio','Solic.','Pickeo'];
  const printWidths=[12,10,13,33,17,7,8];
  const quantity=value=>value==null?'—':esc(count(value));
  function workProductTable(rows,work=null){
    const headers=work?printHeaders:workHeaders,widths=work?printWidths:workWidths;
    const body=rows.map(({order,line,take,status,notes,part})=>{
      const folio=esc(order.reference),attempt=order.attempt>1||order.replaced_by?`<small class="work-row-label">Intento ${esc(order.attempt||1)}</small>`:'';
      const quantities=work?`<td class="number-cell">${quantity(line.requested)}</td><td class="print-pick-cell"><span class="print-pick-box" aria-hidden="true"></span></td>`:`<td class="number-cell">${quantity(line.stock_snapshot)}</td><td class="number-cell">${quantity(line.requested)}</td><td class="number-cell">${quantity(line.picked)}</td><td class="number-cell"><strong>${quantity(take)}</strong></td><td>${status?'<b class="work-row-label">'+esc(status)+'</b>':''}${notes?'<span class="work-row-notes">'+esc(notes)+'</span>':''}</td>`;
      return `<tr${order.status==='cancelled'?' class="work-row-cancelled"':''}><td>${positionMarkup(line,'location')}</td><td>${positionMarkup(line,'box')}</td><td><b>${esc(line.sku)}</b>${part?'<small class="work-row-label">Repartido '+esc(part)+'</small>':''}</td><td>${esc(line.description)}</td><td>${work?'<b>'+folio+'</b>':`<a class="text-link" href="#hoja/${esc(order.id)}">${folio}</a>`}${attempt}</td>${quantities}</tr>`;
    }).join('');
    return `<table class="work-product-table"><colgroup>${widths.map(width=>`<col style="width:${width}%">`).join('')}</colgroup><thead>${work?`<tr class="print-work-identity"><th colspan="${headers.length}">${esc(work.reference)} · ${esc(work.assigned_name)}</th></tr>`:''}<tr>${headers.map(name=>`<th scope="col">${esc(name)}</th>`).join('')}</tr></thead><tbody>${body||`<tr><td colspan="${headers.length}">${work?'No hay productos para imprimir.':'No hay productos en esta hoja.'}</td></tr>`}</tbody></table>`;
  }
  const workLegend='¹ Existencia en la caja al generar. «Por tomar» indica las piezas con reserva que aún faltan por recoger.';
  function renderWorkPrint(work,rows){
    const printed=rows.filter(row=>row.order.status!=='cancelled'),orders=new Set(printed.map(row=>row.order.id)).size;
    const requested=printed.reduce((sum,row)=>sum+row.line.requested,0);
    return `<section class="print-work-list"><div class="print-work-heading"><div><p class="print-work-brand">NOVENTIA · ${esc(work.warehouse)}</p><h1>Lista de picking</h1></div><div><b>Responsable: ${esc(work.assigned_name)}</b><p>Actualizada: ${esc(dateTime(work.as_of))}</p></div></div><div class="print-work-counts"><b>${count(orders)} ${orders===1?'pedido':'pedidos'}</b><span>${count(printed.length)} filas</span><span>Solicitadas: ${count(requested)}</span></div>${workProductTable(printed,work)}${printed.length?'<p class="print-note">Anota en Pickeo la cantidad que surtiste.</p>':''}</section>`;
  }
  function workCsvRows(work){
    return [['Hoja de trabajo','Pedido en documento',...csvHeaders.map(h=>h==='A tomar'?'Solicitado':h),'Por tomar'],...workRows(work).map(({order,line,index,part,take})=>[work.reference,(index+1)+'/'+work.orders.length,...orderCsvRow(order,line,part),take])];
  }
  window.Noventia.modules.sheetDocument={renderOrderPrint,csvHeaders,orderCsvRows,workRows,workProductTable,workLegend,renderWorkPrint,workCsvRows};
})();

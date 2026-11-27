(function () {
  'use strict';
  const {AppError,requireValue,text,norm,bounded,integer,uid,bucketKey,bucketKeys,positionId,referenceKey,clone,isOpen,canRemoveUnstarted,elapsed,comparePositions,dayMX}=window.Noventia.modules.util;
  const {inventoryRows,parseOrders}=window.Noventia.modules.parsing;
  const {AccessControl,validateHierarchy,validateSignature,log}=window.Noventia.modules.access;
  const {PROVIDER,remoteId,remoteReference}=window.Noventia.modules.remoteOrders;
  const remoteKey=id=>referenceKey(PROVIDER+'|'+remoteId(id)).replace(/^ref_/,'meta_remote_ref_');
  function externalOrder(raw){
    if(raw===undefined||raw===null)return null;requireValue(raw&&raw.provider===PROVIDER,'Origen externo no válido.');
    requireValue(raw.capture===undefined||['api','json'].includes(raw.capture),'Método de captura externa no válido.');
    return {provider:PROVIDER,capture:raw.capture||'api',id:remoteId(raw.id),order_number:bounded(raw.order_number,'folio externo',100,true),order_status:bounded(raw.order_status,'estado externo',80),payment_status:bounded(raw.payment_status,'estado de pago externo',80),placed_at:bounded(raw.placed_at,'fecha externa',100),customer_name:bounded(raw.customer_name,'cliente externo',200)};
  }
  const BASE_KEYS=['meta_inventory','meta_control','meta_config','meta_people'];
  const defaultControl=()=>({status_counts:{ready:0,in_progress:0,paused:0,completed:0,partial:0,cancelled:0},open_count:0,open_by_person:{},active_by_person:{},completed_by_day:{}});
  const defaultConfig=()=>({warehouse:'Almacén Noventia',priorities:[],warehouse_head_id:null});
  const peopleOf=ctx=>ctx.get('meta_people')?.users||[];
  const unstartedCancellation=o=>Boolean(o&&o.status==='cancelled'&&o.started_at===null&&o.lines.every(l=>l.picked===0));
  const canRetry=(o,actor)=>unstartedCancellation(o)&&!o.replaced_by&&actor.permissions.includes('orders.create')&&(!actor.user||actor.permissions.includes('orders.manage')||!o.assigned_to||o.assigned_to===actor.user.id);
  const orderStatus=(o,actor)=>o?{id:o.id,reference:o.reference,version:o.version,status:o.status,attempt:o.attempt||1,cancelled_at:o.finished_at,reason:o.close_reason||'',can_retry:canRetry(o,actor),replaced_by:o.replaced_by||null}:null;
  function assignment(ctx,value){return selectPerson(peopleOf(ctx),ctx.actor.user&&!ctx.actor.permissions.includes('orders.manage')?ctx.actor.user.id:value===undefined?ctx.actor.user?.id:value);}
  const workId=value=>{requireValue(typeof value==='string'&&/^[a-f0-9]{32}$/.test(value),'Hoja de trabajo no válida.');return value;};
  const workKey=id=>'meta_work_'+workId(id);
  function workTotals(orders){
    const totals={total:orders.length,completed:0,pending:0,partial:0,cancelled:0,requested:0,picked:0,remaining:0,seconds:0};
    for(const o of orders){if(o.status==='completed')totals.completed++;else if(o.status==='partial')totals.partial++;else if(o.status==='cancelled')totals.cancelled++;else totals.pending++;const s=Array.isArray(o.lines)?summary(o):o;totals.requested+=s.requested;totals.picked+=s.picked;totals.remaining+=s.requested-s.picked;totals.seconds+=elapsed(o);}
    return totals;
  }
  function workPerson(ctx,id){const person=selectPerson(peopleOf(ctx),id);requireValue(person,'Selecciona a la persona responsable de la hoja de trabajo.');if(ctx.actor.user&&!ctx.actor.permissions.includes('orders.manage'))requireValue(person.id===ctx.actor.user.id,'Solo puedes asignarte hojas de trabajo a tu propia sesión.',403);return person;}
  function attachWork(order,work){order.work_id=work.id;order.work_reference=work.reference;order.assigned_to=work.assigned_to;order.assigned_name=work.assigned_name;}
  const audit=log;
  function bucket(ctx,key){return ctx.get(key)||{products:[]};}
  function bucketsFrom(ctx,keys){return new Map(keys.map(key=>[key,bucket(ctx,key)]));}
  function bucketStats(b){let positions=0,units=0,unverified=0;for(const p of b.products){positions+=p.positions.length;for(const s of p.positions){units+=s.quantity;if(!s.verified&&s.quantity>0)unverified++;}}return {products:b.products.length,positions,units,unverified};}
  function persistBuckets(ctx,buckets,original){
    const meta=ctx.get('meta_inventory');meta.revision++;meta.bucket_versions=meta.bucket_versions||{};
    for(const [key,b] of buckets){const before=bucketStats(original.get(key)||{products:[]}),after=bucketStats(b);for(const k of ['products','positions','units','unverified'])meta.stats[k]+=after[k]-before[k];meta.bucket_versions[key]=meta.revision;ctx.set(key,b);}
    ctx.set('meta_inventory',meta);
  }
  function summary(order){return {id:order.id,reference:order.reference,assigned_to:order.assigned_to,assigned_name:order.assigned_name,status:order.status,version:order.version,attempt:order.attempt||1,...(order.replaced_by?{replaced_by:order.replaced_by}:{}),...(order.work_id?{work_id:order.work_id,work_reference:order.work_reference}:{}),
    created_at:order.created_at,updated_at:order.updated_at,started_at:order.started_at,finished_at:order.finished_at,active_seconds:order.active_seconds,active_since:order.active_since,
    requested:order.lines.reduce((s,l)=>s+l.requested,0),picked:order.lines.reduce((s,l)=>s+l.picked,0),lines:order.lines.length,
    shortage:order.lines.reduce((s,l)=>s+(order.status==='partial'?l.requested-l.picked:(!l.stock_id&&isOpen(order)?l.requested:0)),0)};}
  function writeOrder(ctx,order){ctx.set('order_'+order.id,order);ctx.set('summary_'+order.id,summary(order));}
  function transition(control,before,after,now){
    if(before){control.status_counts[before.status]--;if(isOpen(before)){control.open_count--;if(before.assigned_to)control.open_by_person[before.assigned_to]=(control.open_by_person[before.assigned_to]||0)-1;}if(before.status==='in_progress')delete control.active_by_person[before.assigned_to];}
    control.status_counts[after.status]=(control.status_counts[after.status]||0)+1;
    if(isOpen(after)){control.open_count++;if(after.assigned_to)control.open_by_person[after.assigned_to]=(control.open_by_person[after.assigned_to]||0)+1;}
    if(after.status==='in_progress'&&after.assigned_to)control.active_by_person[after.assigned_to]=after.id;
    if(after.status==='completed'&&before?.status!=='completed'){const day=dayMX(now);control.completed_by_day[day]=(control.completed_by_day[day]||0)+1;}
  }
  function selectPerson(users,id){if(!id)return null;const p=users.find(u=>u.id===Number(id)&&u.active&&u.role!=='viewer');requireValue(p,'Selecciona un responsable activo.');return p;}
  function createProduct(item){return {sku:item.sku,description:item.description||'',category:item.category||'',department:item.department||'',price:item.price||'',positions:[]};}
  function findStock(buckets,sku,id){const p=buckets.get(bucketKey(sku))?.products.find(p=>p.sku===sku),s=p?.positions.find(s=>s.id===id);requireValue(s,`No se encuentra la posición reservada de ${sku}.`,409);return s;}
  function positionHints(positions){return {position_source:positions.length?'inventory':'',position_hint_count:positions.length,position_hints:positions.slice(0,100).map(s=>({location:s.location,box:s.box,verified:s.verified}))};}
  function validatePositionHints(line){
    if(line.position_source!==undefined)requireValue(['','inventory'].includes(line.position_source),'Origen de ubicación inválido en el respaldo.');
    if(line.position_hints===undefined)return;
    requireValue(Array.isArray(line.position_hints)&&line.position_hints.length<=100,'Referencias de ubicación inválidas en el respaldo.');
    line.position_hints=line.position_hints.map(hint=>{requireValue(hint&&typeof hint.verified==='boolean','Referencia de ubicación inválida.');return {location:bounded(hint.location,'ubicación de referencia',250,true).toUpperCase(),box:bounded(hint.box,'caja de referencia',250).toUpperCase(),verified:hint.verified};});
    const total=line.position_hint_count??line.position_hints.length;integer(total,'Total de ubicaciones de referencia');requireValue(typeof total==='number'&&total>=line.position_hints.length,'Total de ubicaciones de referencia inválido.');line.position_hint_count=total;
  }
  function allocate(order,buckets,priorities,confirmed){
    const grouped=new Map();
    for(const item of order.items){
      const b=buckets.get(bucketKey(item.sku));let p=b.products.find(p=>p.sku===item.sku);
      if(item.external_stock!==null&&item.external_stock!==undefined){
        requireValue(confirmed,'El pedido incluye Existencia. Confirma primero que es un conteo físico.');requireValue(item.location,`Falta la ubicación de ${item.sku}.`);
        if(!p){p=createProduct(item);b.products.push(p);}
        const id=positionId(item.sku,item.location,item.box);
        if(!p.positions.some(s=>s.id===id))p.positions.push({id,location:item.location,box:item.box,quantity:item.external_stock,reserved:0,verified:true});
      }
      const key=positionId(item.sku,item.location,item.box);if(!grouped.has(key))grouped.set(key,{...item,requested:0});grouped.get(key).requested+=item.requested;
      requireValue(grouped.get(key).requested<=1e6,`La cantidad acumulada de ${item.sku} es demasiado alta.`);
    }
    const lines=[],specificity=item=>Number(Boolean(item.location))+Number(Boolean(item.box));
    // Atender primero las posiciones indicadas evita que una fila automática
    // consuma las únicas piezas que cubren una solicitud con ubicación exacta.
    const requests=[...grouped.values()].sort((a,b)=>specificity(b)-specificity(a));
    for(const item of requests){
      const p=buckets.get(bucketKey(item.sku)).products.find(p=>p.sku===item.sku);
      const positions=(p?.positions||[]).filter(s=>(!item.location||s.location===item.location)&&(!item.box||s.box===item.box)).sort((a,b)=>comparePositions(a,b,priorities));
      let remaining=item.requested;
      for(const s of positions){const available=s.quantity-s.reserved;if(!s.verified||available<=0||remaining<=0)continue;const take=Math.min(remaining,available);
        lines.push({stock_id:s.id,sku:item.sku,description:p.description||item.description,category:p.category||item.category,department:p.department||item.department,location:s.location,box:s.box,requested:take,picked:0,stock_snapshot:s.quantity,available_snapshot:available,position_source:'inventory',issue:''});s.reserved+=take;remaining-=take;
      }
      if(remaining)lines.push({stock_id:null,sku:item.sku,description:p?.description||item.description,category:p?.category||item.category,department:p?.department||item.department,location:item.location||(positions.length===1?positions[0].location:''),box:item.box||(positions.length===1?positions[0].box:''),requested:remaining,picked:0,stock_snapshot:null,available_snapshot:null,...positionHints(positions),
        issue:positions.some(s=>!s.verified&&s.quantity>0)?'Existencias pendientes de confirmar':!p?'Clave sin inventario; registra ubicación y existencia':(item.location||item.box)&&!positions.length?'Ubicación o caja no registrada para esta clave':'Sin existencia disponible; puede haber piezas reservadas'});
    }
    const combined=new Map();
    for(const line of lines){
      const key=JSON.stringify([line.sku,line.stock_id,line.location,line.box,line.issue]),previous=combined.get(key);
      if(previous){previous.requested+=line.requested;if(line.available_snapshot!==null)previous.available_snapshot=Math.max(previous.available_snapshot,line.available_snapshot);}
      else combined.set(key,line);
    }
    order.lines=[...combined.values()].sort((a,b)=>Number(!a.stock_id)-Number(!b.stock_id)||comparePositions(a,b,priorities)).map((line,i)=>({...line,id:i+1}));
  }
  function release(order,buckets,consume=false){for(const l of order.lines){if(!l.stock_id)continue;const s=findStock(buckets,l.sku,l.stock_id);requireValue(s.reserved>=l.requested,'La reserva cambió. Actualiza la hoja antes de continuar.',409);s.reserved-=l.requested;if(consume){requireValue(s.quantity>=l.picked,'No hay existencia suficiente para aplicar la salida.',409);s.quantity-=l.picked;}requireValue(s.quantity>=s.reserved,'La operación invadiría otras reservas.',409);}}
  function cancelOrder(order,buckets,reason,now){
    requireValue(isOpen(order),'El pedido ya está cerrado.',409);
    requireValue(!order.lines.some(line=>line.picked>0),'Ya hay piezas pickeadas. Cierra con faltantes o devuelve las piezas antes de registrar cero y cancelar.');
    release(order,buckets);
    order.cancelled_before_start=order.started_at===null;order.close_reason=reason;
    order.active_seconds=elapsed(order,now);order.active_since=null;order.status='cancelled';order.finished_at=now;
  }
  function capturePaper(order,data){
    requireValue(isOpen(order),'El pedido ya está cerrado.',409);
    requireValue(data.confirmed===true,'Confirma las cantidades surtidas antes de finalizar el pedido.');
    const reserved=order.lines.filter(line=>line.stock_id);
    requireValue(Array.isArray(data.lines)&&data.lines.length===reserved.length,'Captura una cantidad por cada fila con reserva.');
    const quantities=new Map(data.lines.map(line=>[line?.id,line?.picked]));
    for(const line of reserved){
      const raw=quantities.get(line.id);
      requireValue(typeof raw==='number'||typeof raw==='string',`Falta la cantidad de la fila ${line.id}.`);
      const picked=integer(raw,`Cantidad pickeada en la fila ${line.id}`);
      requireValue(picked<=line.requested,`La cantidad de la fila ${line.id} supera lo solicitado.`);
      line.picked=picked;
    }
  }
  function finishOrder(order,buckets,action,reason,now){
    requireValue(order.lines.length&&order.lines.every(line=>line.stock_id||line.picked===0),'La hoja contiene cantidades sin una reserva válida.',409);
    const complete=order.lines.every(line=>line.stock_id&&line.picked===line.requested);
    requireValue(action!=='finish'||complete,'Faltan piezas. Completa la hoja o cierra con faltantes.');
    requireValue(action!=='partial'||!complete,'La hoja está completa. Utiliza Finalizar con éxito.');
    order.close_reason=bounded(reason,'motivo de faltantes',1000,!complete);
    release(order,buckets,true);
    order.active_seconds=elapsed(order,now);order.active_since=null;order.status=complete?'completed':'partial';order.finished_at=now;
  }
  class PickingService {
    constructor(repository,sessionStorage){this.repo=repository;this.access=new AccessControl(repository,sessionStorage);this.initPromise=null;this.catalogCache=new Map();this.versions={};this.flatCatalog=null;this.cacheRevision=null;}
    async init(){
      if(!this.initPromise)this.initPromise=this.initialize().then(()=>this.access.init()).catch(error=>{this.initPromise=null;throw error;});return this.initPromise;
    }
    async initialize(){
      const values=await this.repo.read(['meta_inventory']);if(values.get('meta_inventory'))return;
      let rows=window.NOVENTIA_INVENTORY_SEED;
      if(!rows){requireValue(typeof document!=='undefined','No hay inventario inicial.');await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='data/inventario.js';script.onload=resolve;script.onerror=()=>reject(new AppError('No se pudo cargar data/inventario.js. Descomprime el paquete completo en una sola carpeta.'));document.head.appendChild(script);});rows=window.NOVENTIA_INVENTORY_SEED;}
      const parsed=inventoryRows(rows,'rows'),buckets=new Map(bucketKeys.map(k=>[k,{products:[]} ]));for(const p of parsed.products.values())buckets.get(bucketKey(p.sku)).products.push(p);
      await this.repo.atomic([...BASE_KEYS,...bucketKeys],ctx=>{if(ctx.get('meta_inventory'))return;const versions={};for(const [key,b] of buckets){ctx.set(key,b);versions[key]=1;}ctx.set('meta_inventory',{revision:1,bucket_versions:versions,stats:{...parsed.stats,import:parsed.stats},seed_imported:true});ctx.set('meta_control',defaultControl());ctx.set('meta_config',defaultConfig());ctx.set('meta_people',{users:[]});audit(ctx,'inventory.seed','',parsed.stats);});
      delete window.NOVENTIA_INVENTORY_SEED;
    }
    async inventory(query={}){
      await this.access.authorize('inventory.read');
      const values=await this.repo.read(['meta_inventory']),meta=values.get('meta_inventory');
      if(this.cacheRevision!==meta.revision){
        const keys=bucketKeys.filter(key=>this.versions[key]!==meta.bucket_versions[key]||!this.catalogCache.has(key)),fresh=await this.repo.read(keys);
        for(const key of keys){this.catalogCache.set(key,fresh.get(key)||{products:[]});this.versions[key]=meta.bucket_versions[key];}
        this.flatCatalog=[];for(const b of this.catalogCache.values())for(const p of b.products)for(const s of p.positions)this.flatCatalog.push({sku:p.sku,description:p.description,category:p.category,department:p.department,...s,available:s.quantity-s.reserved,search:norm([p.sku,p.description,p.category,p.department,s.location,s.box].join(' '))});
        this.flatCatalog.sort((a,b)=>comparePositions(a,b));this.cacheRevision=meta.revision;
      }
      const q=norm(query.q),rows=q?this.flatCatalog.filter(r=>r.search.includes(q)):this.flatCatalog,page=Math.max(1,Number(query.page)||1);
      return {rows:rows.slice((page-1)*50,page*50).map(({search,...row})=>row),total:rows.length,page,pages:Math.max(1,Math.ceil(rows.length/50)),stats:meta.stats};
    }
    async lookupProduct(raw){
      await this.access.authorize('inventory.read');const sku=bounded(raw,'clave',100,true).toUpperCase(),key=bucketKey(sku),values=await this.repo.read([key,'meta_config']);
      const product=values.get(key)?.products.find(p=>p.sku===sku);
      if(!product)return {found:false,sku,description:'',positions:[]};
      const positions=product.positions.map(s=>({...s,available:s.verified?s.quantity-s.reserved:0})).sort((a,b)=>comparePositions(a,b,values.get('meta_config').priorities));
      return {found:true,sku,description:product.description,category:product.category,department:product.department,positions};
    }
    async previewOrder(data){
      await this.access.authorize('orders.create');const groups=parseOrders(data.payload,'Borrador');requireValue(groups.length===1,'La vista previa manual admite un pedido por borrador.');
      const items=groups[0].items,keys=[...new Set(items.map(i=>bucketKey(i.sku)))],values=await this.repo.read([...keys,'meta_config']),buckets=new Map(keys.map(key=>[key,values.get(key)||{products:[]}]));
      const order={items};allocate(order,buckets,values.get('meta_config').priorities,false);
      const requested=order.lines.reduce((sum,line)=>sum+line.requested,0),shortage=order.lines.filter(line=>!line.stock_id).reduce((sum,line)=>sum+line.requested,0);
      const known=new Set();for(const line of order.lines){if(line.stock_id)known.add(positionId(line.sku,line.location,line.box));for(const hint of line.position_hints||[])known.add(positionId(line.sku,hint.location,hint.box));}
      return {lines:order.lines,requested,allocated:requested-shortage,shortage,products:new Set(items.map(item=>item.sku)).size,positions:new Set(order.lines.filter(line=>line.stock_id).map(line=>line.stock_id)).size,known_positions:known.size,estimated_at:Date.now()/1000};
    }
    async importInventory(data){
      requireValue(data.confirmed===true,'Confirma el significado de las cantidades.');const parsed=inventoryRows(data.rows,data.mode),buckets=new Map(bucketKeys.map(k=>[k,{products:[]} ]));
      for(const p of parsed.products.values()){for(const s of p.positions)s.verified=true;buckets.get(bucketKey(p.sku)).products.push(p);}parsed.stats.unverified=0;
      await this.access.run([...BASE_KEYS,...bucketKeys],'inventory.write',ctx=>{requireValue(!ctx.get('meta_control').open_count,'Hay pedidos abiertos. Ciérralos o cancélalos antes de reemplazar el inventario.',409);const meta=ctx.get('meta_inventory'),revision=meta.revision+1,versions={};for(const [key,b] of buckets){ctx.set(key,b);versions[key]=revision;}ctx.set('meta_inventory',{revision,bucket_versions:versions,stats:{...parsed.stats,import:parsed.stats},seed_imported:true});audit(ctx,'inventory.import','',parsed.stats);});
      return {ok:true,stats:parsed.stats};
    }
    async confirmInventory(data){requireValue(data.confirmed===true,'Confirma que cada fila representa una pieza física.');await this.access.run(['meta_inventory',...bucketKeys],'inventory.write',ctx=>{const original=bucketsFrom(ctx,bucketKeys),buckets=clone(original);for(const b of buckets.values())for(const p of b.products)for(const s of p.positions)s.verified=true;persistBuckets(ctx,buckets,original);audit(ctx,'inventory.confirm_row_count');});return {ok:true};}
    async adjustStock(data){
      const sku=bounded(data.sku,'clave',100,true).toUpperCase(),location=bounded(data.location,'ubicación',250,true).toUpperCase(),box=bounded(data.box,'caja').toUpperCase(),quantity=integer(data.quantity,'Existencia física'),reason=bounded(data.reason,'motivo',1000,true),key=bucketKey(sku);
      await this.access.run(['meta_inventory',key],'inventory.write',ctx=>{const original=bucketsFrom(ctx,[key]),buckets=clone(original),b=buckets.get(key);let p=b.products.find(p=>p.sku===sku);if(!p){p=createProduct({sku,...data,description:bounded(data.description,'descripción',1500,true)});b.products.push(p);}const id=positionId(sku,location,box);let s=p.positions.find(s=>s.id===id),before=s?.quantity||0;requireValue(quantity>=(s?.reserved||0),`Hay ${s?.reserved||0} piezas reservadas. La existencia no puede ser menor.`,409);if(s){s.quantity=quantity;s.verified=true;}else p.positions.push({id,location,box,quantity,reserved:0,verified:true});persistBuckets(ctx,buckets,original);audit(ctx,'stock.adjust',sku,{location,box,before,after:quantity,reason});});return {ok:true};
    }
    async users(){return this.access.users();}
    async savePerson(data){return this.access.saveUser(data);}
    async config(data){
      if(data){
        const warehouse=bounded(data.warehouse,'nombre del almacén',100,true),priorities=text(data.priorities).split(/\r?\n/).map(text).filter(Boolean);
        requireValue(priorities.length<=100,'Usa hasta 100 ubicaciones prioritarias.');
        await this.access.run(['meta_config'],'config.manage',ctx=>{
          const old=ctx.get('meta_config'),head=data.warehouse_head_id===undefined?old.warehouse_head_id:(Number(data.warehouse_head_id)||null);
          requireValue(!head||peopleOf(ctx).some(u=>u.id===head&&u.active&&u.role==='warehouse_manager'),'Selecciona un jefe de almacén activo.');
          const access=ctx.get('meta_access');
          if(data.login_optional!==undefined){requireValue(data.login_optional!==false||peopleOf(ctx).some(u=>u.active&&u.role==='admin'&&u.credential),'Crea un administrador con acceso antes de exigir el login.');access.login_optional=Boolean(data.login_optional);ctx.set('meta_access',access);}
          ctx.set('meta_config',{...old,warehouse,priorities,warehouse_head_id:head});audit(ctx,'config.save','',{login_optional:access.login_optional,warehouse_head_id:head});
        });
      }
      const actor=await this.access.authorize('config.read'),values=await this.repo.read(['meta_config']);return {...values.get('meta_config'),login_optional:actor.login_optional};
    }
    async remoteStatus(ids=[],references=[]){
      const actor=await this.access.authorize('orders.create');requireValue(Array.isArray(ids)&&Array.isArray(references)&&ids.length+references.length<=1000,'Consulta hasta 1,000 identificadores o folios.');
      const selected=[...new Set(ids.map(remoteId))],folios=[...new Set(references.map(remoteReference))],values=await this.repo.read([...selected.map(remoteKey),...folios.map(referenceKey)]),links=[...values.values()].filter(Boolean).map(v=>v.id),orders=await this.repo.read([...new Set(links)].map(id=>'order_'+id));
      return {imports:Object.fromEntries(selected.map(id=>[id,orderStatus(orders.get('order_'+values.get(remoteKey(id))?.id),actor)])),references:Object.fromEntries(folios.map(reference=>{const o=orders.get('order_'+values.get(referenceKey(reference))?.id);return [reference,o?.external?.provider===PROVIDER&&remoteReference(o.reference)===reference&&remoteReference(o.external.order_number)===reference?orderStatus(o,actor):null];}))};
    }
    async checkOrders(data){
      const actor=await this.access.authorize('orders.create'),groups=parseOrders(data.payload,text(data.reference)),external=externalOrder(data.external),keys=[...groups.map(g=>referenceKey(g.reference)),...(external?[remoteKey(external.id)]:[])],values=await this.repo.read(keys),ids=[...new Set([...values.values()].filter(Boolean).map(v=>v.id))],orders=await this.repo.read(ids.map(id=>'order_'+id));
      return {conflicts:ids.map(id=>orderStatus(orders.get('order_'+id),actor)).filter(Boolean)};
    }
    async createOrders(data){
      const external=externalOrder(data.external),wk=data.work_id?workKey(data.work_id):null;
      const groups=parseOrders(data.payload,text(data.reference)),keys=[...new Set(groups.flatMap(g=>g.items.map(i=>bucketKey(i.sku))))];for(const g of groups)g.id=uid();
      requireValue(!external||groups.length===1,'Importa un pedido externo por operación.');
      requireValue(!external||external.order_number.toUpperCase()===groups[0].reference.toUpperCase(),'El folio externo no coincide con la hoja.');
      const indexKeys=[...new Set([...groups.map(g=>referenceKey(g.reference)),...(external?[remoteKey(external.id)]:[])])],snapshot=await this.repo.read(indexKeys),oldIds=[...new Set([...snapshot.values()].filter(Boolean).map(v=>v.id))];
      await this.access.run([...BASE_KEYS,...keys,...indexKeys,...oldIds.map(id=>'order_'+id),...(wk?[wk]:[])],'orders.create',ctx=>{
        for(const key of indexKeys)requireValue(ctx.get(key)?.id===snapshot.get(key)?.id,'El pedido cambió en otra pestaña. Vuelve a consultarlo.',409);
        const original=bucketsFrom(ctx,keys),buckets=clone(original),control=ctx.get('meta_control'),config=ctx.get('meta_config'),work=wk?ctx.get(wk):null;
        if(wk){requireValue(work,'Hoja de trabajo no encontrada.',404);requireValue(work.version===data.work_version,'La hoja de trabajo cambió. Actualízala antes de añadir pedidos.',409);requireValue(work.order_ids.length+groups.length<=100,'Una hoja de trabajo admite hasta 100 pedidos.');}
        const person=work?workPerson(ctx,work.assigned_to):assignment(ctx,data.assigned_to),seenPrevious=new Set();
        for(const g of groups){
          const links=[ctx.get(referenceKey(g.reference)),...(external?[ctx.get(remoteKey(external.id))]:[])].filter(Boolean),ids=[...new Set(links.map(v=>v.id))];requireValue(ids.length<=1,'El ID y el folio corresponden a hojas distintas. Revisa los pedidos existentes.',409);
          const previous=ids.length?ctx.get('order_'+ids[0]):null;
          if(ids.length){requireValue(previous,'No se encuentra la hoja anterior. Revisa el respaldo local.',409);requireValue(canRetry(previous,ctx.actor),previous.replaced_by?'Este pedido ya tiene un pickeo más reciente. Abre su hoja desde Pedidos.':'Este pedido ya tiene una hoja. Solo puedes repetir un pickeo cancelado que no se haya iniciado.',409);requireValue(data.retry_cancelled?.[previous.id]===previous.version,'Este pedido se canceló antes de iniciar. Confirma si deseas generar un nuevo pickeo.',409);requireValue(Boolean(external)===Boolean(previous.external)&&(!external||external.id===previous.external.id),'Vuelve a cargar el pedido desde su mismo origen: API o captura local.',409);requireValue(!seenPrevious.has(previous.id),'No repitas el mismo pedido en la carga.',409);seenPrevious.add(previous.id);}
          const order={id:g.id,reference:g.reference,assigned_to:person?.id||null,assigned_name:person?.name||'',status:'ready',created_at:ctx.now,updated_at:ctx.now,started_at:null,finished_at:null,active_since:null,active_seconds:0,version:1,attempt:previous?(previous.attempt||1)+1:1,items:g.items,source:external?(external.capture==='json'?'API Noventia (JSON)':'API Noventia'):bounded(data.source||'Captura manual','origen',200),...(external?{external}:{}),close_reason:'',notes:'',approval:null,created_by:ctx.actor.user?.id||null,lines:[]};
          if(previous){previous.finished_at=previous.finished_at||previous.updated_at;order.replaces_order_id=previous.id;order.prior_cancellation={id:previous.id,at:previous.finished_at||previous.updated_at,reason:previous.close_reason||''};previous.replaced_by=order.id;previous.updated_at=ctx.now;previous.version++;writeOrder(ctx,previous);audit(ctx,'order.recreate',order.id,{previous_id:previous.id,attempt:order.attempt});}
          allocate(order,buckets,config.priorities,data.stock_confirmed===true);if(work)attachWork(order,work);writeOrder(ctx,order);ctx.set(referenceKey(g.reference),{id:order.id,reference:order.reference});if(external)ctx.set(remoteKey(external.id),{id:order.id,reference:order.reference});transition(control,null,order,ctx.now);g.lines=order.lines.length;g.shortage=order.lines.filter(l=>!l.stock_id).reduce((s,l)=>s+l.requested,0);audit(ctx,'order.create',order.id,{reference:order.reference,assigned_to:order.assigned_to});
        }
        if(work){work.order_ids.push(...groups.map(g=>g.id));work.version++;work.updated_at=ctx.now;ctx.set(wk,work);audit(ctx,'work.add',work.id,{orders:groups.map(g=>g.id)});}
        ctx.set('meta_control',control);persistBuckets(ctx,buckets,original);
      });return {orders:groups.map(({id,reference,lines,shortage})=>({id,reference,lines,shortage}))};
    }
    async order(id){
      const actor=await this.access.authorize('orders.read');
      const values=await this.repo.read(['order_'+id,'meta_config','meta_people']),o=values.get('order_'+id);requireValue(o,'Pedido no encontrado.',404);
      const people=values.get('meta_people').users,person=people.find(p=>p.id===o.assigned_to),config=values.get('meta_config'),head=people.find(p=>p.id===config.warehouse_head_id&&p.active&&p.role==='warehouse_manager');
      return {...o,attempt:o.attempt||1,can_retry:canRetry(o,actor),notes:o.notes||'',approval:o.approval||null,assigned_name:person?.name||o.assigned_name,warehouse:config.warehouse,warehouse_head:head?{id:head.id,name:head.name,position:head.position}:null,elapsed_seconds:elapsed(o)};
    }
    async orders(query={}){await this.access.authorize('orders.read');const result=await this.repo.summaries({page:Math.max(1,Number(query.page)||1),status:query.status||'',q:query.q||''});for(const o of result.orders)o.elapsed_seconds=elapsed(o);return result;}
    async saveWorkSheet(data){
      requireValue(Array.isArray(data.order_ids)&&data.order_ids.length>0&&data.order_ids.length<=100,'Selecciona entre 1 y 100 pedidos.');
      const ids=data.order_ids.map(workId);requireValue(new Set(ids).size===ids.length,'No repitas un pedido en la misma hoja.');
      const id=data.id?workId(data.id):uid(),key=workKey(id);
      await this.access.run([key,'meta_control',...ids.map(id=>'order_'+id)],'orders.work',ctx=>{
        let work=ctx.get(key);requireValue(!data.id||work,'Hoja de trabajo no encontrada.',404);
        if(work)requireValue(work.version===data.version,'La hoja de trabajo cambió. Actualiza la selección.',409);
        const person=workPerson(ctx,work?.assigned_to||data.assigned_to);
        if(!work)work={id,reference:'HT-'+dayMX(ctx.now).replaceAll('-','')+'-'+id.slice(0,8).toUpperCase(),assigned_to:person.id,assigned_name:person.name,order_ids:[],version:0,created_at:ctx.now,updated_at:ctx.now,created_by:ctx.actor.user?.id||null};
        requireValue(work.order_ids.length+ids.length<=100,'Una hoja de trabajo admite hasta 100 pedidos.');
        const orders=ids.map(id=>{const o=ctx.get('order_'+id);requireValue(o,'Uno de los pedidos ya no está disponible.',404);this.access.canWork(ctx,o);requireValue(o.status==='ready','Solo puedes agregar pedidos que estén por iniciar.',409);requireValue(!o.work_id,'El pedido '+o.reference+' ya pertenece a una hoja de trabajo.',409);requireValue(o.version===data.versions?.[id],'El pedido '+o.reference+' cambió. Actualiza la selección.',409);return o;});
        const control=ctx.get('meta_control');
        for(const o of orders){const before=clone(o);attachWork(o,work);o.version++;o.updated_at=ctx.now;writeOrder(ctx,o);transition(control,before,o,ctx.now);}
        work.order_ids.push(...ids);work.version++;work.updated_at=ctx.now;ctx.set(key,work);ctx.set('meta_control',control);audit(ctx,data.id?'work.add':'work.create',id,{orders:ids,assigned_to:person.id});
      });return this.workSheet(id);
    }
    async workSheet(id){
      await this.access.authorize('orders.read');const key=workKey(id),values=await this.repo.read([key,'meta_config','meta_people']),work=values.get(key);requireValue(work,'Hoja de trabajo no encontrada.',404);
      const people=values.get('meta_people').users,config=values.get('meta_config'),person=people.find(p=>p.id===work.assigned_to),head=people.find(p=>p.id===config.warehouse_head_id&&p.active&&p.role==='warehouse_manager'),rows=await this.repo.read(work.order_ids.map(id=>'order_'+id));
      const orders=work.order_ids.map(id=>{const order=rows.get('order_'+id);requireValue(order&&order.work_id===work.id&&order.assigned_to===work.assigned_to,'Hay un pedido que no coincide con la hoja de trabajo.',409);return {...order,notes:order.notes||'',approval:order.approval||null,assigned_name:person?.name||work.assigned_name,warehouse:config.warehouse,warehouse_head:head?{id:head.id,name:head.name}:null,elapsed_seconds:elapsed(order)};});
      return {...work,assigned_name:person?.name||work.assigned_name,warehouse:config.warehouse,priorities:config.priorities||[],orders,totals:workTotals(orders),as_of:Date.now()/1000};
    }
    async assignWorkSheet(id,data){
      const key=workKey(id),snapshot=(await this.repo.read([key])).get(key);requireValue(snapshot,'Hoja de trabajo no encontrada.',404);
      await this.access.run([key,'meta_control',...snapshot.order_ids.map(id=>'order_'+id)],'orders.work',ctx=>{
        const work=ctx.get(key);requireValue(work?.version===data.version&&work.version===snapshot.version,'La hoja de trabajo cambió. Actualízala antes de reasignar.',409);
        if(ctx.actor.user&&!ctx.actor.permissions.includes('orders.manage'))requireValue(work.assigned_to===ctx.actor.user.id,'Solo administración o jefatura pueden reasignar esta hoja.',403);
        const person=workPerson(ctx,data.assigned_to),orders=work.order_ids.map(id=>ctx.get('order_'+id));
        for(const o of orders){requireValue(o&&o.work_id===id&&o.assigned_to===work.assigned_to,'Un pedido no coincide con la hoja de trabajo.',409);requireValue(o.status==='ready'&&o.started_at===null,'Reasigna el documento únicamente cuando todos sus pedidos estén por iniciar.',409);requireValue(o.version===data.versions?.[o.id],'Uno de los pedidos cambió. Actualiza el documento.',409);}
        if(person.id===work.assigned_to)return;
        const control=ctx.get('meta_control'),beforePerson=work.assigned_to;work.assigned_to=person.id;work.assigned_name=person.name;work.version++;work.updated_at=ctx.now;
        for(const o of orders){const before=clone(o);attachWork(o,work);o.version++;o.updated_at=ctx.now;writeOrder(ctx,o);transition(control,before,o,ctx.now);}
        ctx.set(key,work);ctx.set('meta_control',control);audit(ctx,'work.assign',id,{before:beforePerson,after:person.id,orders:work.order_ids});
      });return this.workSheet(id);
    }
    async workSheets(query={}){
      await this.access.authorize('orders.read');const entries=await this.repo.list('meta_work_'),people=(await this.repo.read(['meta_people'])).get('meta_people').users,rows=await this.repo.read([...new Set(entries.flatMap(({value:w})=>w.order_ids))].map(id=>'summary_'+id)),q=norm(query.q),page=Math.max(1,Number(query.page)||1);
      const works=entries.map(({value:w})=>({...w,assigned_name:people.find(p=>p.id===w.assigned_to)?.name||w.assigned_name,totals:workTotals(w.order_ids.map(id=>rows.get('summary_'+id)).filter(Boolean))})).filter(w=>!q||norm([w.reference,w.assigned_name].join(' ')).includes(q)).sort((a,b)=>b.created_at-a.created_at);
      return {works:works.slice((page-1)*30,page*30),total:works.length,page,pages:Math.max(1,Math.ceil(works.length/30))};
    }
    async updateLine(id,lineId,data){
      const picked=integer(data.picked,'Cantidad pickeada');await this.access.run(['order_'+id],'orders.work',ctx=>{const o=ctx.get('order_'+id);requireValue(o,'Pedido no encontrado.',404);this.access.canWork(ctx,o);requireValue(o.version===data.version,'El pedido cambió en otra pestaña. Actualiza la hoja.',409);requireValue(o.status==='in_progress','Inicia o reanuda el pedido antes de registrar piezas.',409);const l=o.lines.find(l=>l.id===Number(lineId));requireValue(l,'Línea no encontrada.',404);requireValue(l.stock_id,'No se pueden pickear faltantes sin una posición validada.');requireValue(picked<=l.requested,'La cantidad pickeada no puede superar lo asignado.');const before=l.picked;l.picked=picked;o.version++;o.updated_at=ctx.now;writeOrder(ctx,o);audit(ctx,'line.pick',id,{line:lineId,before,after:picked});});return this.order(id);
    }
    async orderAction(id,action,data){
      const previous=(await this.repo.read(['order_'+id])).get('order_'+id);requireValue(previous,'Pedido no encontrado.',404);const keys=[...new Set(previous.items.map(i=>bucketKey(i.sku)))];
      await this.access.run(['order_'+id,...BASE_KEYS,...keys,...(previous.work_id?[workKey(previous.work_id)]:[])],action==='paper'?'orders.close_paper':'orders.work',ctx=>{
        const o=ctx.get('order_'+id),before=clone(o),control=ctx.get('meta_control'),config=ctx.get('meta_config'),original=bucketsFrom(ctx,keys),buckets=clone(original);let stockChange=false;
        this.access.canWork(ctx,o);requireValue(o.version===data.version,'El pedido cambió en otra pestaña. Actualiza la hoja.',409);requireValue(ctx.now>=o.updated_at-1,'El reloj del equipo retrocedió. Corrige la fecha y hora antes de continuar.');
        if(o.work_id&&['assign','start','resume'].includes(action)){const work=ctx.get(workKey(o.work_id));requireValue(work&&work.assigned_to===o.assigned_to,'El responsable no coincide con su hoja de trabajo.',409);if(ctx.actor.user)requireValue(ctx.actor.user.id===work.assigned_to,'Inicia esta hoja con la sesión de la persona responsable.',403);if(action==='assign')requireValue(Number(data.assigned_to||ctx.actor.user?.id)===work.assigned_to,'El responsable se conserva para todos los pedidos de la hoja de trabajo.',409);}
        if(action==='assign'){requireValue(o.status==='ready','Solo puedes reasignar antes de iniciar.',409);const person=assignment(ctx,data.assigned_to);o.assigned_to=person?.id||null;o.assigned_name=person?.name||'';}
        else if(action==='start'||action==='resume'){requireValue(o.status===(action==='start'?'ready':'paused'),'El estado del pedido cambió.',409);if(ctx.actor.user){if(action==='resume')requireValue(o.assigned_to===ctx.actor.user.id,'Reanuda con la sesión de la persona responsable.',403);else{o.assigned_to=ctx.actor.user.id;o.assigned_name=ctx.actor.user.name;}}else requireValue(ctx.actor.login_optional,'Inicia sesión para iniciar el pedido.',403);if(o.assigned_to)selectPerson(peopleOf(ctx),o.assigned_to);requireValue(!o.assigned_to||!control.active_by_person[o.assigned_to]||control.active_by_person[o.assigned_to]===id,'La persona ya tiene una hoja en curso. Páusala o finalízala primero.',409);o.status='in_progress';o.active_since=ctx.now;o.started_at=o.started_at??ctx.now;}
        else if(action==='pause'){requireValue(o.status==='in_progress','El pedido no está en curso.',409);o.active_seconds=elapsed(o,ctx.now);o.active_since=null;o.status='paused';}
        else if(action==='replan'){
          requireValue(o.status==='ready','Recalcula las ubicaciones antes de iniciar.',409);release(o,buckets);
          const temporary={...o,items:o.items.map(i=>({...i,external_stock:null}))},archived=[];allocate(temporary,buckets,config.priorities,false);
          for(const previousLine of o.lines.filter(line=>line.note)){
            const match=temporary.lines.find(line=>line.sku===previousLine.sku&&line.stock_id===previousLine.stock_id&&line.location===previousLine.location&&line.box===previousLine.box);
            if(match)match.note=bounded([match.note,previousLine.note].filter(Boolean).join('\n'),'observaciones de producto',1000);
            else archived.push(`[Ubicación anterior: ${previousLine.sku} · ${previousLine.location||'sin ubicación'} · ${previousLine.box||'sin caja'}] ${previousLine.note}`);
          }
          if(archived.length)o.notes=bounded([o.notes,...archived].filter(Boolean).join('\n'),'observaciones recuperadas al recalcular',4000);
          o.lines=temporary.lines;stockChange=true;
        }
        else if(action==='cancel'){cancelOrder(o,buckets,bounded(data.reason,'motivo de cancelación',1000,true),ctx.now);stockChange=true;}
        else if(['finish','partial','paper'].includes(action)){
          if(action==='paper'){
            requireValue(selectPerson(peopleOf(ctx),o.assigned_to),'Asigna un responsable antes de finalizar el pedido.');
            capturePaper(o,data);
          }else requireValue(['in_progress','paused'].includes(o.status),'Inicia la hoja antes de cerrarla.',409);
          finishOrder(o,buckets,action,data.reason,ctx.now);stockChange=true;
        }
        else throw new AppError('Acción no válida.',404);
        o.version++;o.updated_at=ctx.now;transition(control,before,o,ctx.now);ctx.set('meta_control',control);if(stockChange)persistBuckets(ctx,buckets,original);writeOrder(ctx,o);audit(ctx,'order.'+action,id,action==='paper'?{reason:o.close_reason,status:o.status,responsible_id:o.assigned_to,picked:o.lines.reduce((sum,line)=>sum+line.picked,0)}:{reason:data.reason||''});
      });return this.order(id);
    }
    async cancelUnstartedBatch(data){
      const permission='orders.cancel_batch';
      await this.access.authorize(permission);
      const ids=data?.order_ids;
      requireValue(Array.isArray(ids)&&ids.length>=1&&ids.length<=100&&ids.every(id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id))&&new Set(ids).size===ids.length,'Selecciona entre 1 y 100 pickeos distintos.');
      requireValue(data.confirmed===true,'Confirma la eliminación de los pickeos.');
      const versions=data.versions;
      requireValue(versions&&ids.every(id=>Number.isSafeInteger(versions[id])&&versions[id]>0),'Actualiza la selección antes de eliminar.');
      const reason=bounded(data.reason,'motivo de eliminación',1000)||'Eliminado en grupo antes de iniciar';
      const orderKeys=ids.map(id=>'order_'+id),snapshot=await this.repo.read(orderKeys);
      const planned=orderKeys.map(key=>{const order=snapshot.get(key);requireValue(order,'Uno de los pickeos seleccionados ya no existe.',404);return order;});
      const stockKeys=[...new Set(planned.flatMap(order=>order.items.map(item=>bucketKey(item.sku))))];
      return this.access.run([...orderKeys,'meta_control','meta_inventory',...stockKeys],permission,ctx=>{
        const orders=orderKeys.map((key,index)=>{
          const order=ctx.get(key);requireValue(order,'Uno de los pickeos seleccionados ya no existe.',404);
          requireValue(order.version===versions[ids[index]],'El pickeo '+order.reference+' cambió. Actualiza la selección.',409);
          requireValue(canRemoveUnstarted(order),'El pickeo '+order.reference+' ya no está por iniciar. Actualiza la selección.',409);
          requireValue(ctx.now>=order.updated_at-1,'El reloj del equipo retrocedió. Corrige la fecha y hora antes de continuar.');
          return order;
        });
        const control=ctx.get('meta_control'),original=bucketsFrom(ctx,stockKeys),buckets=clone(original);
        for(const order of orders){
          const before=clone(order);cancelOrder(order,buckets,reason,ctx.now);order.version++;order.updated_at=ctx.now;
          transition(control,before,order,ctx.now);writeOrder(ctx,order);audit(ctx,'order.cancel',order.id,{reason,batch:true});
        }
        ctx.set('meta_control',control);persistBuckets(ctx,buckets,original);
        return {count:orders.length};
      });
    }
    async saveNotes(id,data){
      const note=bounded(data.note,'observaciones',data.line_id===undefined?4000:1000);
      await this.access.run(['order_'+id],'sheet.notes',ctx=>{
        const order=ctx.get('order_'+id);requireValue(order,'Pedido no encontrado.',404);this.access.canWork(ctx,order);
        requireValue(order.version===data.version,'La hoja cambió. Actualiza antes de guardar las observaciones.',409);
        if(data.line_id!==undefined){const line=order.lines.find(l=>l.id===Number(data.line_id));requireValue(line,'Línea no encontrada.',404);if((line.note||'')===note)return;line.note=note;}else{if((order.notes||'')===note)return;order.notes=note;}
        const invalidated=Boolean(order.approval);order.approval=null;order.version++;order.updated_at=ctx.now;
        order.notes_updated_at=ctx.now;order.notes_updated_by=ctx.actor.user?.name||'Sin sesión (opcional)';
        writeOrder(ctx,order);audit(ctx,'order.notes',id,{line:data.line_id??null,signature_invalidated:invalidated});
      });return this.order(id);
    }
    async signOrder(id,data){
      const image=validateSignature(data.image);requireValue(data.confirmed===true,'Confirma la revisión de las piezas y observaciones.');
      await this.access.run(['order_'+id,'meta_config'],'sheet.sign',ctx=>{
        const order=ctx.get('order_'+id),user=ctx.actor.user,config=ctx.get('meta_config');requireValue(order,'Pedido no encontrado.',404);
        requireValue(user&&user.role==='warehouse_manager'&&user.id===config.warehouse_head_id,'Solo el jefe de almacén configurado puede firmar esta hoja.',403);
        requireValue(order.version===data.version,'La hoja cambió. Revísala de nuevo antes de firmar.',409);
        requireValue(['completed','partial'].includes(order.status),'La firma en pantalla se registra después de cerrar el pickeo.');
        requireValue(!order.approval,'La hoja ya está firmada.',409);
        order.version++;order.updated_at=ctx.now;
        order.approval={user_id:user.id,name:user.name,role:'warehouse_manager',at:ctx.now,image,version:order.version};
        writeOrder(ctx,order);audit(ctx,'order.sign',id,{signer:user.id,version:order.version});
      });return this.order(id);
    }
    async dashboard(){await this.access.authorize('dashboard.read');const values=await this.repo.read(['meta_inventory','meta_control','meta_config']),control=values.get('meta_control');return {states:control.status_counts,completed_today:control.completed_by_day[dayMX()]||0,inventory:values.get('meta_inventory').stats,warehouse:values.get('meta_config').warehouse,open_orders:(await this.orders({status:'open'})).orders.slice(0,6)};}
    async performance(query){
      await this.access.authorize('reports.read');
      const today=dayMX(),start=query.from||shiftDay(today,-29),end=query.to||today,from=dateStartMX(start),to=dateStartMX(shiftDay(end,1));requireValue(from<to&&(to-from)<=367*86400,'Selecciona un periodo de hasta 366 días.');
      const [people,closed,control]=await Promise.all([this.users(),this.repo.summaries({from,to,all:true}),this.repo.read(['meta_control'])]);
      const stats=p=>({id:p.id,name:p.name,active:p.active,completed:0,partial:0,pieces:0,seconds:0,success_seconds:0,timed_completed:0,timed_pieces:0,active_orders:control.get('meta_control').open_by_person[p.id]||0});
      const users=new Map(people.users.map(p=>[p.id,stats(p)])),daily=new Map(),details=[];
      if(closed.orders.some(r=>!r.assigned_to&&['completed','partial'].includes(r.status)))users.set(-1,stats({id:-1,name:'Sin responsable (modo opcional)',active:0}));
      for(const r of closed.orders){
        if(!['completed','partial'].includes(r.status))continue;
        const p=users.get(r.assigned_to||-1);if(!p)continue;
        p[r.status]++;p.pieces+=r.picked;
        if(Number.isFinite(r.started_at)){
          p.seconds+=r.active_seconds;p.timed_pieces+=r.picked;
          if(r.status==='completed'){p.success_seconds+=r.active_seconds;p.timed_completed++;}
        }
        const day=dayMX(r.finished_at);if(!daily.has(day))daily.set(day,{date:day,completed:0,partial:0,pieces:0});
        const d=daily.get(day);d[r.status]++;d.pieces+=r.picked;
        details.push({...r,assigned_to:r.assigned_to||-1,pieces:r.picked,assigned_name:p.name});
      }
      const list=[...users.values()];
      for(const p of list){const total=p.completed+p.partial;p.success_rate=total?Math.round(p.completed/total*1000)/10:null;p.average_seconds=p.timed_completed?p.success_seconds/p.timed_completed:null;p.pieces_per_hour=p.seconds>=1?Math.round(p.timed_pieces*36000/p.seconds)/10:null;}
      list.sort((a,b)=>b.completed-a.completed||a.name.localeCompare(b.name,'es'));details.sort((a,b)=>b.finished_at-a.finished_at);
      return {from:start,to:end,people:list,daily:[...daily.values()].sort((a,b)=>a.date.localeCompare(b.date)),details:details.slice(0,300),total_closed:details.length};
    }
    async auditLog(){await this.access.authorize('config.manage');return {events:(await this.repo.list('audit_',{reverse:true,limit:100})).map(r=>r.value)};}
    async backup(){await this.access.authorize('backup.manage');return {format:'noventia-picking-interno',version:3,created_at:new Date().toISOString(),records:await this.repo.exportAll()};}
    async restore(data){await this.access.authorize('backup.manage');validateBackup(data);await this.repo.restore(data.records);await this.access.init();this.access.clearSession();this.catalogCache.clear();this.versions={};this.flatCatalog=null;this.cacheRevision=null;return {ok:true};}
  }
  function shiftDay(day,offset){const d=new Date(day+'T12:00:00Z');requireValue(Number.isFinite(d.getTime()),'Fecha no válida.');d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10);}
  function dateStartMX(day){requireValue(/^\d{4}-\d{2}-\d{2}$/.test(day),'Fecha no válida.');const utc=Date.parse(day+'T00:00:00Z');requireValue(Number.isFinite(utc)&&new Date(utc).toISOString().slice(0,10)===day,'Fecha no válida.');const zone=new Intl.DateTimeFormat('en-US',{timeZone:'America/Mexico_City',timeZoneName:'shortOffset'}).formatToParts(new Date(utc+12*3600000)).find(p=>p.type==='timeZoneName').value;const m=zone.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);const offset=m?(m[1]==='-'?-1:1)*(Number(m[2])*3600+Number(m[3]||0)*60):0;return utc/1000-offset;}
  function validateBackup(data){
    requireValue(data?.format==='noventia-picking-interno'&&data.version===3&&Array.isArray(data.records),'Este archivo no es un respaldo de esta versión.');const records=new Map();for(const r of data.records){requireValue(r&&typeof r.key==='string'&&r.value&&typeof r.value==='object'&&/^(meta_|bucket_|order_|summary_|ref_|audit_)/.test(r.key),'El respaldo contiene registros no válidos.');requireValue(!records.has(r.key),'El respaldo tiene claves repetidas.');records.set(r.key,r.value);}
    for(const key of BASE_KEYS)requireValue(records.has(key),'El respaldo está incompleto.');
    const people=records.get('meta_people').users;requireValue(Array.isArray(people),'El respaldo no incluye usuarios válidos.');validateHierarchy(people);
    const usernames=new Set();for(const u of people){requireValue(Number.isSafeInteger(u.id)&&u.id>0,'Identificador de usuario inválido.');bounded(u.name,'nombre en respaldo',100,true);if(u.username){requireValue(!usernames.has(u.username),'Hay usuarios de acceso repetidos.');usernames.add(u.username);}if(u.credential){const c=u.credential;requireValue(u.username&&c.algorithm==='PBKDF2-SHA256'&&c.iterations===210000&&/^[A-Za-z0-9+/]{22}==$/.test(c.salt)&&/^[A-Za-z0-9+/]{43}=$/.test(c.hash)&&typeof u.auth_version==='string','Las credenciales del respaldo no son válidas.');}}
    if(records.get('meta_access')?.login_optional===false)requireValue(people.some(u=>u.active&&u.role==='admin'&&u.credential),'El respaldo requiere login pero no tiene administrador con acceso.');
    const expected=new Map();
    for(const [key,o] of records){if(!key.startsWith('order_'))continue;requireValue(o.id===key.slice(6)&&/^[a-f0-9]{32}$/.test(o.id)&&Array.isArray(o.lines)&&Array.isArray(o.items)&&Number.isInteger(o.version)&&o.version>=1,'Hay una hoja inválida en el respaldo.');
      requireValue(['ready','in_progress','paused','completed','partial','cancelled'].includes(o.status)&&Number.isFinite(o.active_seconds)&&o.active_seconds>=0,'Hay estados o tiempos inválidos en el respaldo.');bounded(o.reference,'folio en respaldo',100,true);
      requireValue(o.status==='in_progress'?Number.isFinite(o.active_since):o.active_since===null,'Hay un cronómetro inválido en el respaldo.');
      if(o.external){o.external=externalOrder(o.external);requireValue(o.external.order_number.toUpperCase()===o.reference.toUpperCase(),'El respaldo tiene un folio externo que no coincide.');}
      bounded(o.notes,'observaciones en respaldo',4000);if(o.approval){validateSignature(o.approval.image);requireValue(['completed','partial'].includes(o.status)&&Number.isFinite(o.approval.at)&&Number.isInteger(o.approval.version)&&o.approval.version===o.version,'La firma del respaldo no corresponde a la versión de la hoja.');bounded(o.approval.name,'nombre del firmante',100,true);}
      for(const l of o.lines){validatePositionHints(l);bounded(l.note,'observación de línea',1000);integer(l.requested,'Solicitado en respaldo',1);integer(l.picked,'Pickeado en respaldo');requireValue(typeof l.requested==='number'&&typeof l.picked==='number'&&l.picked<=l.requested,'Hay cantidades inválidas en el respaldo.');if(isOpen(o)&&l.stock_id)expected.set(l.stock_id,(expected.get(l.stock_id)||0)+l.requested);}}
    for(const [key,w] of records)if(key.startsWith('meta_work_')){
      requireValue(key===workKey(w.id)&&Number.isSafeInteger(w.version)&&w.version>=1,'Hoja de trabajo inválida en el respaldo.');bounded(w.reference,'folio de trabajo',100,true);bounded(w.assigned_name,'responsable de trabajo',100,true);
      requireValue(people.some(p=>p.id===w.assigned_to)&&Number.isFinite(w.created_at)&&Number.isFinite(w.updated_at)&&w.updated_at>=w.created_at,'Responsable o fechas inválidas en la hoja de trabajo.');
      requireValue(Array.isArray(w.order_ids)&&w.order_ids.length>0&&w.order_ids.length<=100&&new Set(w.order_ids).size===w.order_ids.length,'Pedidos inválidos en la hoja de trabajo.');
      for(const id of w.order_ids){workId(id);const order=records.get('order_'+id);requireValue(order&&order.work_id===w.id&&order.work_reference===w.reference&&order.assigned_to===w.assigned_to,'Un pedido no coincide con su hoja de trabajo.');}
    }
    for(const [key,o] of records)if(key.startsWith('order_')&&o.work_id!==undefined){const w=records.get(workKey(o.work_id));requireValue(w&&w.order_ids.includes(o.id),'Hay un pedido sin su hoja de trabajo.');}
    const seen=new Set(),positions=new Set();for(const key of bucketKeys){const b=records.get(key);requireValue(b&&Array.isArray(b.products),'El respaldo no incluye todos los bloques del inventario.');for(const p of b.products){requireValue(typeof p.sku==='string'&&bucketKey(p.sku)===key&&Array.isArray(p.positions)&&!seen.has(p.sku),'Hay claves de inventario inválidas.');seen.add(p.sku);for(const s of p.positions){integer(s.quantity,'Existencia en respaldo');integer(s.reserved,'Reserva en respaldo');requireValue(typeof s.quantity==='number'&&typeof s.reserved==='number'&&typeof s.verified==='boolean'&&!positions.has(s.id),'Hay posiciones inválidas en el respaldo.');positions.add(s.id);requireValue(s.id===positionId(p.sku,s.location,s.box)&&s.reserved<=s.quantity&&s.reserved===(expected.get(s.id)||0),'Las reservas del respaldo no coinciden con las hojas abiertas.');expected.delete(s.id);}}}requireValue(!expected.size,'El respaldo tiene reservas sin inventario.');
    const meta=records.get('meta_inventory'),actual={products:0,positions:0,units:0,unverified:0};for(const key of bucketKeys){const stats=bucketStats(records.get(key));for(const k of Object.keys(actual))actual[k]+=stats[k];}meta.stats={...meta.stats,...actual};meta.revision=(Number(meta.revision)||0)+1;meta.bucket_versions=Object.fromEntries(bucketKeys.map(k=>[k,meta.revision]));
    const orderRows=[...records].filter(([key])=>key.startsWith('order_')).map(([,o])=>o),roots=new Map();
    for(const o of orderRows){
      requireValue(Number.isSafeInteger(o.attempt??1)&&(o.attempt??1)>=1,'Número de intento inválido en el respaldo.');
      if(o.replaces_order_id){const parent=records.get('order_'+o.replaces_order_id);requireValue(parent&&parent.replaced_by===o.id&&unstartedCancellation(parent),'La cancelación anterior no coincide con el nuevo intento.');requireValue((o.attempt??1)===(parent.attempt||1)+1,'La secuencia de intentos no es válida.');requireValue(Boolean(o.external)===Boolean(parent.external)&&(o.external?o.external.id===parent.external.id:referenceKey(o.reference)===referenceKey(parent.reference)),'Los intentos pertenecen a pedidos distintos.');requireValue(o.prior_cancellation?.id===parent.id&&o.prior_cancellation.at===(parent.finished_at||parent.updated_at)&&o.prior_cancellation.reason===(parent.close_reason||''),'El historial de cancelación está incompleto.');}
      else requireValue((o.attempt??1)===1&&!o.prior_cancellation,'Falta el intento anterior del pedido.');
      if(o.replaced_by){const next=records.get('order_'+o.replaced_by);requireValue(next?.replaces_order_id===o.id,'El nuevo intento no coincide con la cancelación.');}
      const visited=new Set();let current=o;while(current.replaces_order_id){requireValue(!visited.has(current.id),'Hay un ciclo entre intentos de pickeo.');visited.add(current.id);current=records.get('order_'+current.replaces_order_id);requireValue(current,'No se encuentra un intento anterior.');}roots.set(o.id,current.id);
    }
    for(const key of [...records.keys()])if(key.startsWith('summary_')||key.startsWith('meta_remote_ref_')||key.startsWith('ref_'))records.delete(key);
    const rebuilt=defaultControl(),byReference=new Map(),byRemote=new Map();
    for(const o of orderRows){
      if(o.status==='in_progress'&&o.assigned_to)requireValue(!rebuilt.active_by_person[o.assigned_to],'Una persona tiene más de una hoja en curso.');
      transition(rebuilt,null,o,o.finished_at||o.created_at);records.set('summary_'+o.id,summary(o));
      const rk=referenceKey(o.reference),same=byReference.get(rk);requireValue(!same||roots.get(same.id)===roots.get(o.id),'Hay folios duplicados sin relación de cancelación.');if(!same||(o.attempt||1)>(same.attempt||1))byReference.set(rk,o);
      if(o.external&&!o.replaced_by){const ek=remoteKey(o.external.id);requireValue(!byRemote.has(ek),'Un pedido externo tiene más de un pickeo vigente.');byRemote.set(ek,o);}
    }
    for(const [key,o] of [...byReference,...byRemote])records.set(key,{id:o.id,reference:o.reference});records.set('meta_control',rebuilt);data.records=[...records].map(([key,value])=>({key,value}));
  }
  window.Noventia.modules.service={PickingService,summary,defaultControl,defaultConfig,dateStartMX,shiftDay,validateBackup,workTotals};
})();

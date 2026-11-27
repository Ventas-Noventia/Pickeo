(function () {
  'use strict';
  const {AppError,requireValue,text,norm,key,bounded,integer,fields,value,positionId}=window.Noventia.modules.util;
  function product(raw){const f=fields(raw);return {
    sku:bounded(value(f,['Clave','SKU','Código','Codigo producto','clave1']),'clave',100,true).toUpperCase(),
    description:bounded(value(f,['Descripción','Producto','Nombre']),'descripción',1500),
    category:bounded(value(f,['Categoría']),'categoría'),department:bounded(value(f,['Departamento']),'departamento'),
    price:bounded(value(f,['Precio','Precio1']),'precio',100),location:bounded(value(f,['Ubicación','Location']),'ubicación').toUpperCase(),
    box:bounded(value(f,['Código de caja','Caja','Box']),'caja').toUpperCase(),
    quantity_raw:value(f,['Existencia','Existencias','Stock','Disponible','Cantidad','Quantity'],null)
  };}
  function inventoryRows(rows,mode){
    requireValue(['rows','quantity'].includes(mode),'Selecciona cómo interpretar la cantidad.');
    requireValue(Array.isArray(rows)&&rows.length>0&&rows.length<=200000,'Incluye de 1 a 200,000 registros.');
    const products=new Map(),signatures=new Set(),descriptions=new Map();let duplicates=0,positions=0,units=0;
    rows.forEach((raw,index)=>{
      try{
        const p=product(raw);requireValue(p.location,'Falta ubicación.');const qty=mode==='rows'?1:integer(p.quantity_raw,'Existencia');
        const signature=JSON.stringify(Object.entries(raw).sort(([a],[b])=>a.localeCompare(b)));if(signatures.has(signature))duplicates++;signatures.add(signature);
        if(!products.has(p.sku))products.set(p.sku,{sku:p.sku,description:p.description,category:p.category,department:p.department,price:p.price,positions:[]});
        if(!descriptions.has(p.sku))descriptions.set(p.sku,new Set());descriptions.get(p.sku).add(norm(p.description));
        const item=products.get(p.sku),id=positionId(p.sku,p.location,p.box);let pos=item.positions.find(x=>x.id===id);
        if(!pos){pos={id,location:p.location,box:p.box,quantity:0,reserved:0,verified:false};item.positions.push(pos);positions++;}
        pos.quantity+=qty;requireValue(pos.quantity<=1e6,`Existencia acumulada demasiado alta: ${p.sku}.`);units+=qty;
      }catch(error){throw new AppError(`Inventario, fila ${index+1}: ${error.message}`);}
    });
    return {products,stats:{rows:rows.length,products:products.size,positions,units,unverified:positions,exact_duplicates:duplicates,
      multi_location:[...products.values()].filter(p=>p.positions.length>1).length,description_conflicts:[...descriptions.values()].filter(v=>v.size>1).length,mode}};
  }
  function parseOrders(payload,defaultRef=''){
    if(payload&&!Array.isArray(payload)&&typeof payload==='object'&&(payload.pedidos||payload.orders))payload=payload.pedidos||payload.orders;
    if(payload&&!Array.isArray(payload)&&typeof payload==='object')payload=[payload];
    requireValue(Array.isArray(payload)&&payload.length>0&&payload.length<=20000,'Incluye de 1 a 20,000 líneas.');
    const flat=[];
    for(const row of payload){const f=fields(row),nested=value(f,['productos','items','lines'],null);
      if(nested!==null){requireValue(Array.isArray(nested)&&nested.length>0,'La lista de productos está vacía.');const ref=value(f,['pedido','folio','order','reference','id'],defaultRef);for(const item of nested){fields(item);flat.push({...item,Pedido:ref});}}
      else flat.push(row);
    }
    requireValue(flat.length<=20000,'El lote supera 20,000 líneas.');const groups=new Map();
    flat.forEach((raw,index)=>{try{
      const f=fields(raw),ref=bounded(value(f,['pedido','folio','order','reference'],defaultRef),'folio del pedido',100,true),p=product(raw);
      p.requested=integer(value(f,['Cantidad','Solicitado','Qty','Quantity','Piezas'],null),'Cantidad solicitada',1);
      const stock=value(f,['Existencia','Existencias','Stock','Disponible'],null);p.external_stock=stock===null?null:integer(stock,'Existencia');delete p.quantity_raw;
      const canonical=ref.toUpperCase();if(!groups.has(canonical))groups.set(canonical,{reference:ref,items:[]});groups.get(canonical).items.push(p);
    }catch(error){throw new AppError(`Pedido, fila ${index+1}: ${error.message}`);}});
    requireValue(groups.size<=100,'Importa un máximo de 100 pedidos por lote.');return [...groups.values()];
  }
  function parseDelimited(content){
    content=String(content).replace(/^\ufeff/,'');requireValue(content.trim(),'El archivo está vacío.');
    const first=content.split(/\r?\n/)[0];const counts=new Map([',',';','\t'].map(s=>[s,0]));let quoted=false;
    for(let i=0;i<first.length;i++){if(first[i]==='"'){if(first[i+1]==='"')i++;else quoted=!quoted;}else if(!quoted&&counts.has(first[i]))counts.set(first[i],counts.get(first[i])+1);}
    const sep=[...counts].sort((a,b)=>b[1]-a[1])[0][0];const matrix=[];let row=[],cell='',inside=false,closed=false;
    const endCell=()=>{row.push(cell);cell='';closed=false;};const endRow=()=>{endCell();if(row.some(v=>text(v)))matrix.push(row);row=[];};
    for(let i=0;i<content.length;i++){
      const c=content[i];
      if(inside){if(c==='"'){if(content[i+1]==='"'){cell+='"';i++;}else{inside=false;closed=true;}}else cell+=c;continue;}
      if(c==='"'){requireValue(!cell,'Hay comillas sin escapar dentro de una celda CSV.');inside=true;}
      else if(c===sep)endCell();
      else if(c==='\n'||c==='\r'){if(c==='\r'&&content[i+1]==='\n')i++;endRow();}
      else{requireValue(!closed||/\s/.test(c),'Hay texto después del cierre de comillas.');if(!closed)cell+=c;}
    }
    requireValue(!inside,'El CSV tiene comillas sin cerrar.');if(cell||row.length)endRow();
    requireValue(matrix.length>1&&matrix[0].length>=2,'Incluye encabezados Clave y Cantidad, con comas o tabuladores.');
    const headers=matrix.shift().map(text);requireValue(new Set(headers.map(key)).size===headers.length,'Hay encabezados duplicados.');
    return matrix.map((cells,i)=>{requireValue(cells.length<=headers.length,`Hay columnas de más en la fila ${i+2}.`);return Object.fromEntries(headers.map((h,j)=>[h,cells[j]??'']));});
  }
  function xml(raw){requireValue(!/<!DOCTYPE|<!ENTITY/.test(raw),'XML no permitido en el Excel.');const doc=new DOMParser().parseFromString(raw,'application/xml');requireValue(!doc.querySelector('parsererror'),'No se pudo leer el XML del Excel.');return doc;}
  async function unzip(buffer){
    const data=new Uint8Array(buffer),view=new DataView(buffer);let end=-1;
    for(let i=data.length-22;i>=Math.max(0,data.length-65557);i--)if(view.getUint32(i,true)===0x06054b50){end=i;break;}
    requireValue(end>=0,'El XLSX no contiene un ZIP válido.');const files=view.getUint16(end+10,true);requireValue(files<=2000,'El Excel contiene demasiados archivos internos.');
    let pos=view.getUint32(end+16,true),total=0;const result=new Map(),decoder=new TextDecoder();
    for(let i=0;i<files;i++){
      requireValue(view.getUint32(pos,true)===0x02014b50,'Directorio ZIP no válido.');const flags=view.getUint16(pos+8,true),method=view.getUint16(pos+10,true),size=view.getUint32(pos+20,true),plain=view.getUint32(pos+24,true),nameLen=view.getUint16(pos+28,true),extra=view.getUint16(pos+30,true),comment=view.getUint16(pos+32,true),offset=view.getUint32(pos+42,true);
      total+=plain;requireValue(total<=60000000&&!(flags&1),'Excel demasiado grande o protegido con contraseña.');const name=decoder.decode(data.subarray(pos+46,pos+46+nameLen));pos+=46+nameLen+extra+comment;
      if(!name.endsWith('.xml')&&!name.endsWith('.rels'))continue;
      requireValue(view.getUint32(offset,true)===0x04034b50,'Entrada ZIP no válida.');const begin=offset+30+view.getUint16(offset+26,true)+view.getUint16(offset+28,true),bytes=data.slice(begin,begin+size);let inflated;
      if(method===0)inflated=bytes;else{requireValue(method===8,'Compresión de Excel no compatible.');let stream;try{stream=new DecompressionStream('deflate-raw');}catch{throw new AppError('Este navegador no puede descomprimir XLSX. Usa Chrome actualizado o guarda el pedido como CSV.');}inflated=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());}
      requireValue(inflated.length===plain,'El archivo Excel está incompleto.');result.set(name,decoder.decode(inflated));
    }
    return result;
  }
  async function parseXlsx(buffer){
    try{
      const files=await unzip(buffer),load=name=>{requireValue(files.has(name),`No se encuentra ${name} dentro del Excel.`);return xml(files.get(name));};
      const book=load('xl/workbook.xml'),sheet=book.getElementsByTagNameNS('*','sheet')[0];requireValue(sheet,'El libro no tiene hojas.');const rid=sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||sheet.getAttribute('r:id');
      const rel=[...load('xl/_rels/workbook.xml.rels').getElementsByTagNameNS('*','Relationship')].find(r=>r.getAttribute('Id')===rid);requireValue(rel,'No se encuentra la primera hoja.');let path=rel.getAttribute('Target');path=path.startsWith('/')?path.slice(1):'xl/'+path;
      const strings=files.has('xl/sharedStrings.xml')?[...load('xl/sharedStrings.xml').getElementsByTagNameNS('*','si')].map(n=>[...n.getElementsByTagNameNS('*','t')].map(t=>t.textContent).join('')):[];
      const formats=new Map(),styles=[];if(files.has('xl/styles.xml')){const s=load('xl/styles.xml');for(const f of s.getElementsByTagNameNS('*','numFmt'))formats.set(f.getAttribute('numFmtId'),f.getAttribute('formatCode'));const xfs=s.getElementsByTagNameNS('*','cellXfs')[0];if(xfs)for(const f of xfs.children)styles.push(formats.get(f.getAttribute('numFmtId'))||'');}
      const matrix=[];for(const row of load(path).getElementsByTagNameNS('*','row')){
        const cells=new Map();for(const c of row.getElementsByTagNameNS('*','c')){let index=0;for(const ch of c.getAttribute('r').replace(/[0-9]/g,''))index=index*26+ch.charCodeAt(0)-64;requireValue(index<=100,'El Excel supera 100 columnas.');
          const kind=c.getAttribute('t');let raw=c.getElementsByTagNameNS('*','v')[0]?.textContent||'';
          if(kind==='s')raw=strings[Number(raw)];else if(kind==='inlineStr')raw=[...c.getElementsByTagNameNS('*','t')].map(t=>t.textContent).join('');else if(kind==='e')throw new AppError('El Excel contiene celdas con errores.');
          else{requireValue(!c.getElementsByTagNameNS('*','f').length||raw!=='','Guarda las fórmulas con sus valores calculados o exporta CSV.');const format=styles[Number(c.getAttribute('s')||0)]||'';if(/^0{2,}$/.test(format)&&/^\d+$/.test(raw))raw=raw.padStart(format.length,'0');}
          cells.set(index-1,raw??'');
        }if([...cells.values()].some(v=>text(v)))matrix.push(cells);
      }
      requireValue(matrix.length>=2,'El Excel necesita encabezados y productos.');const headers=matrix.shift();requireValue(new Set([...headers.values()].map(key)).size===headers.size,'Hay encabezados repetidos.');return matrix.map(cells=>Object.fromEntries([...headers].map(([i,h])=>[h,cells.get(i)||''])));
    }catch(error){if(error instanceof AppError)throw error;throw new AppError('No se pudo leer el XLSX. Usa un Excel válido o CSV UTF-8.');}
  }
  async function parseFile(file){
    requireValue(file&&file.size<=12*1024*1024,'El archivo supera 12 MB o no se seleccionó.');const ext=file.name.toLowerCase().split('.').pop();requireValue(['xlsx','csv','json','txt','tsv'].includes(ext),'Formatos permitidos: XLSX, CSV, JSON, TXT y TSV.');
    const buffer=await file.arrayBuffer();if(ext==='xlsx')return parseXlsx(buffer);let source;try{source=new TextDecoder('utf-8',{fatal:true}).decode(buffer);}catch{source=new TextDecoder('windows-1252').decode(buffer);}source=source.replace(/^\ufeff/,'');
    if(ext==='json'||/^[\s]*[\[{]/.test(source)){try{return JSON.parse(source);}catch{throw new AppError('El JSON no es válido.');}}
    return parseDelimited(source);
  }
  window.Noventia.modules.parsing={product,inventoryRows,parseOrders,parseDelimited,parseFile,parseXlsx};
})();

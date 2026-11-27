(function () {
  'use strict';
  window.Noventia = window.Noventia || {modules:{}};
  const modules=window.Noventia.modules;
  class AppError extends Error { constructor(message,status=400){super(message);this.status=status;} }
  function requireValue(condition,message,status=400){if(!condition)throw new AppError(message,status);}
  const text=value=>String(value??'').trim();
  const norm=value=>text(value).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const key=value=>norm(value).replace(/[^a-z0-9]/g,'');
  function bounded(raw,label,max=250,required=false){const value=text(raw);requireValue(!required||value,`Falta ${label}.`);requireValue(value.length<=max&&!value.includes('\0'),`${label}: máximo ${max} caracteres.`);return value;}
  function integer(raw,label='Cantidad',min=0){const s=text(raw);requireValue(typeof raw!=='boolean'&&/^\+?\d+(?:\.0+)?$/.test(s),`${label}: usa un número entero, sin decimales ni separadores.`);const n=Number(s);requireValue(Number.isSafeInteger(n)&&n>=min&&n<=1e6,`${label}: usa un entero entre ${min} y 1,000,000.`);return n;}
  function fields(row){requireValue(row&&typeof row==='object'&&!Array.isArray(row),'Cada fila debe contener columnas.');return new Map(Object.entries(row).map(([k,v])=>[key(k),v]));}
  function value(row,names,fallback=''){for(const name of names){const v=row.get(key(name));if(v!==null&&v!==undefined&&text(v)!=='')return v;}return fallback;}
  function uid(){if(crypto.randomUUID)return crypto.randomUUID().replaceAll('-','');return Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');}
  function bucketKey(sku){let h=2166136261;for(const c of sku){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}return 'bucket_'+String((h>>>0)%128).padStart(3,'0');}
  const bucketKeys=Array.from({length:128},(_,i)=>'bucket_'+String(i).padStart(3,'0'));
  const positionId=(sku,location,box)=>JSON.stringify([sku,location,box]);
  function referenceKey(ref){const bytes=new TextEncoder().encode(text(ref).toUpperCase());return 'ref_'+btoa(Array.from(bytes,b=>String.fromCharCode(b)).join('')).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');}
  const clone=value=>structuredClone(value);
  const openStatuses=['ready','in_progress','paused'];
  const isOpen=order=>openStatuses.includes(order.status);
  const canRemoveUnstarted=order=>order?.status==='ready'&&order.started_at===null&&(Array.isArray(order.lines)?order.lines.every(line=>line.picked===0):order.picked===0);
  function elapsed(order,now=Date.now()/1000){return Math.max(0,order.active_seconds+(order.active_since!==null?Math.max(0,now-order.active_since):0));}
  const collator=new Intl.Collator('es',{numeric:true,sensitivity:'base'});
  function comparePositions(a,b,priorities=[]){
    const rank=loc=>{const n=norm(loc);if(n.includes('clasificacion'))return -1;const i=priorities.findIndex(p=>norm(p)===n);return i<0?priorities.length:i;};
    return rank(a.location)-rank(b.location)||collator.compare(a.location,b.location)||collator.compare(a.box,b.box)||collator.compare(a.sku||'',b.sku||'');
  }
  function dayMX(epoch=Date.now()/1000){return new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(epoch*1000));}
  modules.util={AppError,requireValue,text,norm,key,bounded,integer,fields,value,uid,bucketKey,bucketKeys,positionId,referenceKey,clone,openStatuses,isOpen,canRemoveUnstarted,elapsed,comparePositions,dayMX};
})();

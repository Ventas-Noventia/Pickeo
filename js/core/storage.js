(function () {
  'use strict';
  const {AppError,clone,uid}=window.Noventia.modules.util;
  const prefixRange=prefix=>IDBKeyRange.bound(prefix,prefix+'\uffff');
  class LocalRepository {
    constructor(name='noventia_picking_interno_v3'){this.name=name;this.dbPromise=null;this.channel=typeof BroadcastChannel==='function'?new BroadcastChannel(name):null;}
    async open(){
      if(!this.dbPromise)this.dbPromise=new Promise((resolve,reject)=>{
        if(!window.indexedDB){reject(new AppError('Este navegador no permite guardar datos. Usa Chrome o Edge sin modo privado.'));return;}
        const request=indexedDB.open(this.name,1);request.onerror=()=>reject(new AppError('No se pudo abrir el almacenamiento local. Revisa los permisos del navegador.'));
        request.onupgradeneeded=()=>{const db=request.result,store=db.createObjectStore('records',{keyPath:'key'});store.createIndex('kind','kind');store.createIndex('summary_status',['kind','status','created']);store.createIndex('summary_created',['kind','created']);store.createIndex('summary_finished',['kind','finished']);};
        request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>db.close();resolve(db);};
      });return this.dbPromise;
    }
    record(key,value){return {key,value,kind:key.startsWith('summary_')?'summary':key.split('_')[0],status:value?.status||'',created:value?.created_at||0,finished:value?.finished_at||0};}
    async read(keys){const db=await this.open();return new Promise((resolve,reject)=>{const tx=db.transaction('records','readonly'),store=tx.objectStore('records'),result=new Map();for(const key of new Set(keys)){const req=store.get(key);req.onsuccess=()=>result.set(key,req.result?.value??null);}tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(new AppError('No se pudieron leer los datos locales.'));});}
    async atomic(keys,mutate){
      const db=await this.open();return new Promise((resolve,reject)=>{
        const tx=db.transaction('records','readwrite'),store=tx.objectStore('records'),values=new Map(),writes=new Map();let result,failure;const all=[...new Set(keys)];
        const run=()=>{try{const ctx={now:Date.now()/1000,get:key=>clone(values.get(key)??null),set:(key,v)=>{values.set(key,clone(v));writes.set(key,v);store.put(this.record(key,v));},remove:key=>{values.delete(key);writes.set(key,null);store.delete(key);}};result=mutate(ctx);if(result&&typeof result.then==='function')throw new Error('La operación local debe ser síncrona dentro de la transacción.');}catch(error){failure=error;tx.abort();}};
        let pending=all.length;if(!pending)run();for(const key of all){const req=store.get(key);req.onsuccess=()=>{values.set(key,req.result?.value??null);if(!--pending)run();};}
        tx.oncomplete=()=>{this.channel?.postMessage({keys:[...writes.keys()]});resolve(result);};tx.onabort=()=>reject(failure||new AppError(tx.error?.name==='QuotaExceededError'?'No queda espacio de almacenamiento. Descarga un respaldo y libera espacio.':'No se guardó la operación. Ningún cambio parcial se aplicó.'));
      });
    }
    async list(prefix,{limit=Infinity,reverse=false}={}){
      const db=await this.open();return new Promise((resolve,reject)=>{const tx=db.transaction('records','readonly'),store=tx.objectStore('records'),result=[];const req=store.openCursor(prefixRange(prefix),reverse?'prev':'next');req.onsuccess=()=>{const c=req.result;if(c&&result.length<limit){result.push({key:c.key,value:c.value.value});c.continue();}};tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(new AppError('No se pudieron leer los registros.'));});
    }
    async summaries({status='',q='',page=1,from=null,to=null,all=false}={}){
      const db=await this.open();return new Promise((resolve,reject)=>{
        const tx=db.transaction('records','readonly'),store=tx.objectStore('records');let index,range;
        if(from!==null){index=store.index('summary_finished');range=IDBKeyRange.bound(['summary',from],['summary',to],false,true);}
        else if(status&&status!=='open'){index=store.index('summary_status');range=IDBKeyRange.bound(['summary',status,0],['summary',status,Number.MAX_VALUE]);}
        else{index=store.index('summary_created');range=IDBKeyRange.bound(['summary',0],['summary',Number.MAX_VALUE]);}
        const result=[];let total=0;const wanted=String(q).trim().toUpperCase(),offset=(page-1)*30,req=index.openCursor(range,'prev');
        req.onsuccess=()=>{const cursor=req.result;if(!cursor)return;const o=cursor.value.value;
          if((status!=='open'||['ready','in_progress','paused'].includes(o.status))&&(!wanted||o.reference.toUpperCase().includes(wanted))){if(all||(total>=offset&&result.length<30))result.push(o);total++;}cursor.continue();};
        tx.oncomplete=()=>resolve({orders:result,total,page,pages:Math.max(1,Math.ceil(total/30))});tx.onabort=()=>reject(new AppError('No se pudo consultar el historial.'));
      });
    }
    async exportAll(){return (await this.list('')).map(({key,value})=>({key,value}));}
    async restore(records){const db=await this.open();return new Promise((resolve,reject)=>{const tx=db.transaction('records','readwrite'),store=tx.objectStore('records');store.clear();for(const r of records)store.put(this.record(r.key,r.value));tx.oncomplete=()=>{this.channel?.postMessage({restore:true});resolve();};tx.onabort=()=>reject(new AppError('No se pudo restaurar el respaldo; se conservó la base anterior.'));});}
  }
  window.Noventia.modules.storage={LocalRepository};
})();

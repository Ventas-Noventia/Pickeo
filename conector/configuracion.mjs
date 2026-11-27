import {readFile} from 'node:fs/promises';

// Este archivo se lee solo al iniciar el conector. Nunca se sirve al navegador.
export async function loadCredentials({env=process.env,file=new URL('./configuracion.local.json',import.meta.url)}={}){
  let data;
  if(env.NOVENTIA_API_USERNAME!==undefined||env.NOVENTIA_API_PASSWORD!==undefined){
    data={username:env.NOVENTIA_API_USERNAME,password:env.NOVENTIA_API_PASSWORD};
  }else{
    let bytes;
    try{bytes=await readFile(file);}catch(error){if(error.code==='ENOENT')return null;throw new Error('No se pudo leer conector/configuracion.local.json.');}
    if(bytes.length>8192)throw new Error('La configuración de la API supera el tamaño permitido.');
    try{data=JSON.parse(bytes.toString('utf8'));}catch{throw new Error('conector/configuracion.local.json debe contener JSON válido.');}
  }
  if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('La configuración de la API debe contener username y password.');
  if(data.username===''&&data.password==='')return null;
  if(typeof data.username!=='string'||!data.username.trim()||data.username.length>200||typeof data.password!=='string'||!data.password||data.password.length>1000)throw new Error('Completa username y password en la configuración privada de la API.');
  return Object.freeze({username:data.username.trim(),password:data.password});
}

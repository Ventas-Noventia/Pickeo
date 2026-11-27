import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadCredentials} from '../conector/configuracion.mjs';
async function setup(t){const dir=await mkdtemp(join(tmpdir(),'noventia-config-'));t.after(()=>rm(dir,{recursive:true,force:true}));return join(dir,'configuracion.local.json');}
test('La falta de un archivo privado mantiene disponible la operación manual',async t=>{const file=await setup(t);assert.equal(await loadCredentials({env:{},file}),null);});
test('Lee una configuración privada válida y conserva espacios de la contraseña',async t=>{const file=await setup(t);await writeFile(file,JSON.stringify({username:' servicio ',password:' clave con espacios '}));assert.deepEqual(await loadCredentials({env:{},file}),{username:'servicio',password:' clave con espacios '});});
test('La plantilla vacía queda pendiente de configurar',async t=>{const file=await setup(t);await writeFile(file,'{"username":"","password":""}');assert.equal(await loadCredentials({env:{},file}),null);});
test('Las variables de entorno completas tienen prioridad sobre el archivo',async t=>{const file=await setup(t);await writeFile(file,'JSON inválido');assert.deepEqual(await loadCredentials({env:{NOVENTIA_API_USERNAME:'servicio',NOVENTIA_API_PASSWORD:'clave'},file}),{username:'servicio',password:'clave'});});
test('Una configuración incompleta no mezcla credenciales con otro origen',async t=>{const file=await setup(t);await writeFile(file,'{"username":"uno","password":"DOS"}');await assert.rejects(()=>loadCredentials({env:{NOVENTIA_API_USERNAME:'otro'},file}),/Completa/);});
test('Los errores de JSON y tamaño no incluyen el contenido privado',async t=>{const file=await setup(t);await writeFile(file,'{"password":"SECRETO",');await assert.rejects(()=>loadCredentials({env:{},file}),error=>error.message.includes('JSON válido')&&!error.message.includes('SECRETO'));await writeFile(file,'SECRETO'.repeat(2000));await assert.rejects(()=>loadCredentials({env:{},file}),error=>!error.message.includes('SECRETO'));});

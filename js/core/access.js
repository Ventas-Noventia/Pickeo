(function () {
  'use strict';
  const {requireValue,bounded,text,norm,uid}=window.Noventia.modules.util;
  const ROLES={
    admin:{name:'Administrador',description:'Usuarios, perfiles, configuración y toda la operación.'},
    warehouse_manager:{name:'Jefe de almacén',description:'Supervisa pedidos, inventario y rendimiento; firma las hojas.'},
    picker:{name:'Picker',description:'Genera y prepara sus hojas, registra cantidades y observaciones.'},
    viewer:{name:'Consulta',description:'Consulta pedidos, inventario, organigrama y reportes.'}
  };
  const READ=['dashboard.read','orders.read','inventory.read','team.read','config.read'];
  const PERMISSIONS={
    admin:[...READ,'orders.create','orders.work','orders.manage','orders.cancel_batch','orders.close_paper','inventory.write','reports.read','team.manage','config.manage','backup.manage','sheet.notes'],
    warehouse_manager:[...READ,'orders.create','orders.work','orders.manage','orders.cancel_batch','orders.close_paper','inventory.write','reports.read','sheet.notes','sheet.sign'],
    picker:[...READ,'orders.create','orders.work','sheet.notes'],
    viewer:[...READ,'reports.read']
  };
  const GUEST=[...READ,'orders.create','orders.work','sheet.notes'];
  const SETUP=PERMISSIONS.admin.filter(permission=>!['orders.cancel_batch','orders.close_paper'].includes(permission));
  const defaultAccess=()=>({login_optional:true,version:1});
  const adminReady=u=>u.active&&u.role==='admin'&&u.username&&u.credential;
  const publicUser=u=>({id:u.id,name:u.name,position:u.position||'',active:u.active?1:0,role:u.role||'picker',manager_id:u.manager_id||null,username:u.username||'',login_enabled:Boolean(u.username&&u.credential)});
  function log(ctx,event,entity='',details={}) {
    const id=String(Math.floor(ctx.now*1000)).padStart(13,'0')+'_'+uid();
    ctx.set('audit_'+id,{id,event,entity:String(entity),details:JSON.stringify(details),at:ctx.now,actor:ctx.actor?.user?.name||'Sin sesión (opcional)',actor_id:ctx.actor?.user?.id||null});
  }
  function validateHierarchy(users) {
    const byId=new Map(users.map(u=>[u.id,u]));
    requireValue(byId.size===users.length,'Hay identificadores de usuario repetidos.');
    for(const user of users) {
      requireValue(ROLES[user.role||'picker'],'El perfil del usuario no es válido.');
      const visited=new Set([user.id]);let parent=user.manager_id;
      while(parent) {requireValue(byId.has(parent),'El superior seleccionado no existe.');requireValue(!visited.has(parent),'La relación de superiores forma un ciclo en el organigrama.');visited.add(parent);parent=byId.get(parent).manager_id;}
    }
  }
  function validateSignature(image) {
    requireValue(typeof image==='string'&&image.length<=180000&&/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(image),'La firma debe ser una imagen PNG válida de hasta 135 KB.');
    let bytes;try {bytes=Uint8Array.from(atob(image.split(',')[1]),c=>c.charCodeAt(0));}catch {requireValue(false,'La firma no es válida.');}
    requireValue(bytes.length>100&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v),'La firma no es un PNG válido.');
    const view=new DataView(bytes.buffer),width=view.getUint32(16),height=view.getUint32(20);
    requireValue(width>=100&&width<=1600&&height>=40&&height<=600,'El tamaño de la firma no es válido.');
    return image;
  }
  function sessionMemory() {
    let value=null;
    return {getItem:()=>value,setItem:(_,next)=>{value=next;},removeItem:()=>{value=null;}};
  }
  class AccessControl {
    constructor(repo,storage) {
      this.repo=repo;this.key='noventia_picking_session_v31';
      try {this.storage=storage||window.sessionStorage;this.storage.getItem(this.key);}catch {this.storage=sessionMemory();}
      if(!this.storage)this.storage=sessionMemory();
    }
    readSession(){try{return JSON.parse(this.storage.getItem(this.key)||'null');}catch{return null;}}
    clearSession(){this.storage.removeItem(this.key);}
    async init() {
      await this.repo.atomic(['meta_access','meta_people'],ctx=>{
        if(!ctx.get('meta_access'))ctx.set('meta_access',defaultAccess());
        const people=ctx.get('meta_people')||{users:[]};let changed=false;
        for(const u of people.users){if(!u.role){u.role='picker';changed=true;}if(u.manager_id===undefined){u.manager_id=null;changed=true;}}
        if(changed)ctx.set('meta_people',people);
      });
    }
    state(users,access) {
      const session=this.readSession(),found=users.find(u=>u.id===session?.id&&u.active&&u.credential&&u.auth_version===session.version);
      const setup=!users.some(adminReady),optional=access?.login_optional!==false;
      const user=found?publicUser(found):null;
      const permissions=user?PERMISSIONS[user.role]:(optional||setup?(setup?SETUP:GUEST):[]);
      return {user,mode:user?'session':setup?'setup':optional?'optional':'required',setup_required:setup,login_optional:optional,permissions,roles:ROLES};
    }
    actor(ctx) {return this.state(ctx.get('meta_people')?.users||[],ctx.get('meta_access'));}
    async current() {const values=await this.repo.read(['meta_people','meta_access']);return this.state(values.get('meta_people')?.users||[],values.get('meta_access'));}
    assert(actor,permission) {requireValue(actor.permissions.includes(permission),actor.mode==='required'?'Inicia sesión para continuar.':'Tu perfil no permite esta acción. Inicia sesión con un perfil autorizado.',403);}
    async authorize(permission){const actor=await this.current();this.assert(actor,permission);return actor;}
    async run(keys,permission,fn) {
      return this.repo.atomic([...keys,'meta_people','meta_access'],ctx=>{ctx.actor=this.actor(ctx);this.assert(ctx.actor,permission);return fn(ctx);});
    }
    async users() {await this.authorize('team.read');return {users:((await this.repo.read(['meta_people'])).get('meta_people')?.users||[]).map(publicUser),roles:ROLES};}
    async credential(password,salt) {
      requireValue(crypto.subtle,'Este navegador no permite crear credenciales locales. Abre la carpeta completa con Chrome.');
      requireValue(typeof password==='string'&&password.length>=8&&password.length<=128,'La contraseña debe tener entre 8 y 128 caracteres.');
      const saltBytes=salt?Uint8Array.from(atob(salt),c=>c.charCodeAt(0)):crypto.getRandomValues(new Uint8Array(16));
      const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
      const hash=await crypto.subtle.deriveBits({name:'PBKDF2',salt:saltBytes,iterations:210000,hash:'SHA-256'},key,256);
      return {algorithm:'PBKDF2-SHA256',iterations:210000,salt:btoa(String.fromCharCode(...saltBytes)),hash:btoa(String.fromCharCode(...new Uint8Array(hash)))};
    }
    async login(data) {
      const username=text(data.username).toLowerCase(),users=(await this.repo.read(['meta_people'])).get('meta_people')?.users||[],user=users.find(u=>u.username===username&&u.active&&u.credential);
      requireValue(user&&typeof data.password==='string'&&data.password.length>=8&&data.password.length<=128,'Usuario o contraseña incorrectos.');
      const check=await this.credential(data.password,user.credential.salt);
      requireValue(check.hash===user.credential.hash,'Usuario o contraseña incorrectos.');
      await this.repo.atomic(['meta_people'],ctx=>{const fresh=ctx.get('meta_people').users.find(u=>u.id===user.id);requireValue(fresh?.active&&fresh.auth_version===user.auth_version,'La cuenta cambió. Intenta iniciar sesión de nuevo.',409);ctx.actor={user:publicUser(fresh)};log(ctx,'session.login',fresh.id);});
      this.storage.setItem(this.key,JSON.stringify({id:user.id,version:user.auth_version}));return this.current();
    }
    async logout(){this.clearSession();return this.current();}
    async resetPassword(data){
      await this.authorize('team.manage');const id=Number(data.id);requireValue(Number.isSafeInteger(id)&&id>0,'Usuario no válido.');requireValue(typeof data.password==='string'&&data.password===data.confirmation,'Las contraseñas nuevas no coinciden.');
      const previous=(await this.repo.read(['meta_people'])).get('meta_people')?.users.find(u=>u.id===id);requireValue(previous?.active&&previous.username&&previous.credential,'El usuario necesita acceso habilitado y estar activo.',409);
      const credential=await this.credential(data.password);
      await this.run([],'team.manage',ctx=>{const people=ctx.get('meta_people'),user=people.users.find(u=>u.id===id);requireValue(user?.active&&user.credential&&user.auth_version===previous.auth_version,'La cuenta cambió. Actualiza la lista e intenta de nuevo.',409);user.credential=credential;user.auth_version=uid();ctx.set('meta_people',people);log(ctx,'user.password_reset',id,{username:user.username});});
      const resetSelf=this.readSession()?.id===id;if(resetSelf)this.clearSession();return {ok:true,reset_self:resetSelf};
    }
    async changePassword(data){
      const actor=await this.current();requireValue(actor.user,'Inicia sesión para cambiar tu contraseña.',403);requireValue(typeof data.password==='string'&&data.password===data.confirmation,'Las contraseñas nuevas no coinciden.');
      const previous=(await this.repo.read(['meta_people'])).get('meta_people')?.users.find(u=>u.id===actor.user.id);requireValue(previous?.active&&previous.credential&&previous.auth_version===this.readSession()?.version,'La sesión cambió. Vuelve a iniciar sesión.',403);const check=await this.credential(data.current_password,previous.credential.salt);requireValue(check.hash===previous.credential.hash,'La contraseña actual no es correcta.',403);
      const credential=await this.credential(data.password),version=uid();
      await this.run([],'config.read',ctx=>{requireValue(ctx.actor.user?.id===actor.user.id,'La sesión cambió. Vuelve a iniciar sesión.',403);const people=ctx.get('meta_people'),user=people.users.find(u=>u.id===actor.user.id);requireValue(user?.active&&user.auth_version===previous.auth_version,'La cuenta cambió. Vuelve a iniciar sesión.',409);user.credential=credential;user.auth_version=version;ctx.set('meta_people',people);log(ctx,'user.password_change',user.id);});
      const session=this.readSession();if(session?.id===actor.user.id&&session.version===previous.auth_version)this.storage.setItem(this.key,JSON.stringify({id:actor.user.id,version}));return {ok:true};
    }
    async saveUser(data) {
      await this.authorize('team.manage');
      const name=bounded(data.name,'nombre',100,true),position=bounded(data.position,'puesto',100),role=data.role||'picker';
      requireValue(ROLES[role],'Selecciona un perfil válido.');
      const id=data.id?Number(data.id):Date.now()*1000+crypto.getRandomValues(new Uint16Array(1))[0]%1000;
      requireValue(Number.isSafeInteger(id)&&id>0,'Usuario no válido.');
      const credential=data.password?await this.credential(data.password):null;
      await this.run(['meta_control','meta_config'],'team.manage',ctx=>{
        const list=ctx.get('meta_people').users,old=list.find(u=>u.id===id);
        requireValue(!data.id||old,'No se encuentra ese usuario.',404);
        const active=data.id?(data.active===undefined?Boolean(old.active):Boolean(data.active)):true;
        const loginEnabled=data.login_enabled===undefined?Boolean(old?.credential):Boolean(data.login_enabled);
        const username=loginEnabled?bounded(data.username??old?.username,'usuario de acceso',80,true).toLowerCase():'';
        if(loginEnabled){requireValue(/^[a-z0-9._@+\-]{3,80}$/.test(username),'El usuario debe tener entre 3 y 80 letras sin acentos, números o . _ @ + -.');requireValue(credential||old?.credential,'Escribe una contraseña para habilitar el acceso.');requireValue(!list.some(u=>u.id!==id&&u.username===username),'Ese usuario de acceso ya existe.');}
        requireValue(active||!ctx.get('meta_control')?.open_by_person[id],'Reasigna o cierra sus pedidos antes de desactivar al usuario.',409);
        requireValue(active||!list.some(u=>u.active&&u.manager_id===id),'Reasigna sus subordinados antes de desactivar al usuario.',409);
        const manager_id=data.manager_id?Number(data.manager_id):null;
        requireValue(!manager_id||list.some(u=>u.id===manager_id&&u.active),'Selecciona un superior activo.');
        const user={id,name,position,role,active:active?1:0,manager_id,username,credential:loginEnabled?(credential||old?.credential):null,auth_version:credential||!loginEnabled||username!==old?.username?uid():(old?.auth_version||uid())};
        const next=old?list.map(u=>u.id===id?user:u):[...list,user];
        validateHierarchy(next);
        if(list.some(adminReady))requireValue(next.some(adminReady),'Debe quedar al menos un administrador activo con acceso habilitado.');
        if(role==='admin'&&active)requireValue(loginEnabled,'El administrador necesita usuario y contraseña para administrar los perfiles.');
        ctx.set('meta_people',{users:next});
        const config=ctx.get('meta_config');
        if(config){if(config.warehouse_head_id===id&&(!active||role!=='warehouse_manager'))config.warehouse_head_id=null;if(!config.warehouse_head_id&&active&&role==='warehouse_manager')config.warehouse_head_id=id;ctx.set('meta_config',config);}
        log(ctx,'user.save',id,{name,position,role,manager_id,active,login_enabled:loginEnabled});
      });return {ok:true,id};
    }
    canWork(ctx,order) {
      const actor=ctx.actor;
      if(actor.user&&!actor.permissions.includes('orders.manage'))requireValue(!order.assigned_to||order.assigned_to===actor.user.id,'Esta hoja pertenece a otra persona.',403);
    }
  }
  window.Noventia.modules.access={AccessControl,ROLES,PERMISSIONS,defaultAccess,publicUser,validateHierarchy,validateSignature,log};
})();

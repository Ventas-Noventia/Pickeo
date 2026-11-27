(function () {
  'use strict';
  const {$,api,esc,count}=window.Noventia.modules.api;
  const {modal,field,toast,metric,table,empty}=window.Noventia.modules.ui;
  const {ROLES}=window.Noventia.modules.access;
  function passwordFields(){return `${field('newPassword','Nueva contraseña','','type="password" data-secret required minlength="8" maxlength="128" autocomplete="new-password"')}${field('confirmPassword','Confirmar nueva contraseña','','type="password" data-secret required minlength="8" maxlength="128" autocomplete="new-password"')}<label class="check-line"><input id="showNewPasswords" type="checkbox"><span>Mostrar contraseñas mientras escribes</span></label><p class="muted small-copy">Usa entre 8 y 128 caracteres.</p>`;}
  function passwordVisibility(){if($('showNewPasswords'))$('showNewPasswords').onchange=event=>document.querySelectorAll('#modalBody [data-secret]').forEach(input=>input.type=event.target.checked?'text':'password');}

  function initSession(ctx) {
    ctx.can=permission=>Boolean(ctx.session?.permissions.includes(permission));
    ctx.applyPermissions=(root=document)=>root.querySelectorAll('[data-permission]').forEach(el=>{el.hidden=!ctx.can(el.dataset.permission);});
    async function refresh() {
      ctx.session=await api('/session');const {user,mode,setup_required}=ctx.session;
      document.body.dataset.role=user?.role||mode;
      $('profileName').textContent=user?.name||'Operación sin sesión';
      $('profileInitial').textContent=user?.name.slice(0,1).toUpperCase()||'N';
      $('profileRole').textContent=user?ROLES[user.role].name:'Acceso opcional';
      $('sessionMode').textContent=user?'Sesión':'Opcional';
      $('sessionButton').textContent=user?'Cambiar sesión':'Iniciar sesión';
      $('logoutButton').hidden=!user;
      $('myPasswordButton').hidden=!user;
      $('app').hidden=mode==='required';$('accessGate').hidden=mode!=='required';
      $('sessionNotice').className='notice '+(setup_required?'warning':'info');
      $('sessionNotice').innerHTML=setup_required?'Configura el primer administrador en <a class="text-link" href="#equipo">Usuarios y organigrama →</a>. Mientras tanto puedes seguir operando sin sesión.':user?`Sesión: <b>${esc(user.name)}</b> · ${esc(ROLES[user.role].name)}. ${ctx.can('orders.manage')?'Puedes elegir al responsable de cada pedido.':'Las hojas nuevas quedan a tu nombre.'}`:'Modo opcional: puedes generar hojas sin iniciar sesión. El responsable manual queda pendiente de verificar; entra con tu usuario para asignarlo automáticamente.';
      ctx.applyPermissions();return ctx.session;
    }
    function login() {
      modal('Iniciar sesión',`${field('username','Usuario','','required maxlength="80" autocomplete="username" autocapitalize="none"')}${field('password','Contraseña','','type="password" required maxlength="128" autocomplete="current-password"')}<button id="forgotLocalPassword" type="button" class="button ghost small">Olvidé mi contraseña</button><p class="muted small-copy">Utiliza una cuenta habilitada en Usuarios y organigrama de este navegador.</p>`,async form=>{
        await api('/session/login',{method:'POST',body:{username:form.get('username'),password:form.get('password')}});
        await ctx.onSessionChanged();toast(ctx.can('orders.manage')?'Sesión iniciada. Ya puedes elegir responsables.':'Sesión iniciada. El responsable se toma de tu usuario.');
      },'Entrar');
      $('forgotLocalPassword').onclick=()=>modal('Recuperar acceso',`<p>Pide a un administrador que abra <b>Usuarios y organigrama</b>, localice tu usuario y pulse <b>Restablecer contraseña</b>.</p><p>El administrador podrá asignarte una contraseña nueva para volver a entrar.</p><p class="muted small-copy">Esta recuperación corresponde a las cuentas de este navegador. El envío de enlaces por correo se incorporará al conectar la base de usuarios.</p>`,async()=>{},'Volver a iniciar sesión',{afterSuccess:login});
    }
    $('myPasswordButton').onclick=()=>{
      modal('Cambiar mi contraseña',`<p>Usuario: <b>${esc(ctx.session.user?.username)}</b></p>${field('currentPassword','Contraseña actual','','type="password" data-secret required minlength="8" maxlength="128" autocomplete="current-password"')}${passwordFields()}`,async form=>{await api('/session/password',{method:'POST',body:{current_password:form.get('currentPassword'),password:form.get('newPassword'),confirmation:form.get('confirmPassword')}});await ctx.onSessionChanged();toast('Tu contraseña se actualizó. Las otras sesiones deberán entrar de nuevo.');},'Cambiar contraseña');passwordVisibility();
    };
    $('sessionButton').onclick=$('gateLogin').onclick=login;
    $('logoutButton').onclick=async()=>{try{await api('/session/logout',{method:'POST'});location.hash='inicio';await ctx.onSessionChanged();toast('Sesión cerrada.');}catch(error){toast(error.message,true);}};
    ctx.refreshSession=refresh;
    return {refresh,login};
  }

  function initUsers(ctx) {
    let config=null;
    function roleOptions(role){return Object.entries(ROLES).map(([key,value])=>`<option value="${key}" ${key===role?'selected':''}>${esc(value.name)}</option>`).join('');}
    async function load() {
      const [people,settings]=await Promise.all([api('/users'),api('/config')]);ctx.users=people.users;config=settings;
      const active=ctx.users.filter(u=>u.active),heads=active.filter(u=>u.role==='warehouse_manager');
      $('teamMetrics').innerHTML=metric('Personas activas',count(active.length),'Usuarios disponibles en el equipo','users')+metric('Accesos habilitados',count(active.filter(u=>u.login_enabled).length),'Usuario y contraseña configurados','check')+metric('Jefes de almacén',count(heads.length),'Perfil autorizado para revisar y firmar','clipboard')+metric('Relaciones de equipo',count(active.filter(u=>u.manager_id).length),'Personas con superior asignado','grid');
      $('warehouseHead').innerHTML='<option value="">Sin jefe asignado</option>'+heads.map(u=>`<option value="${u.id}" ${u.id===config.warehouse_head_id?'selected':''}>${esc(u.name)}</option>`).join('');
      $('teamTable').innerHTML=table(['Persona / puesto','Perfil','Reporta a','Acceso','Estado',''],ctx.users.map(u=>{
        const parent=ctx.users.find(p=>p.id===u.manager_id);
        return `<td><div class="person-cell"><span class="avatar">${esc(u.name.slice(0,1).toUpperCase())}</span><div><strong>${esc(u.name)}</strong><small>${esc(u.position||ROLES[u.role].name)}</small></div></div></td><td><span class="role-tag role-${u.role}">${esc(ROLES[u.role].name)}</span></td><td>${esc(parent?.name||'Sin superior')}</td><td>${u.login_enabled?`<b class="code">${esc(u.username)}</b><small class="muted block">Acceso habilitado</small>`:'Sin acceso · registro operativo'}</td><td><span class="pill ${u.active?'completed':'cancelled'}">${u.active?'Activo':'Inactivo'}</span></td><td>${ctx.can('team.manage')?`<div class="actions"><button class="button secondary small" data-edit-user="${u.id}">Editar</button>${u.active&&u.login_enabled?`<button class="button ghost small" data-reset-password="${u.id}">Restablecer contraseña</button>`:''}</div>`:''}</td>`;
      }),'Agrega al primer administrador y después a tu equipo.');
      $('teamTable').querySelectorAll('[data-edit-user]').forEach(button=>button.onclick=()=>edit(ctx.users.find(u=>u.id===Number(button.dataset.editUser))));
      $('teamTable').querySelectorAll('[data-reset-password]').forEach(button=>button.onclick=()=>resetPassword(ctx.users.find(u=>u.id===Number(button.dataset.resetPassword))));
      const byId=new Map(ctx.users.map(u=>[u.id,u])),children=new Map();
      for(const u of ctx.users){const parent=byId.has(u.manager_id)?u.manager_id:null;if(!children.has(parent))children.set(parent,[]);children.get(parent).push(u);}
      const render=(u,path=new Set())=>{
        if(path.has(u.id))return '';const next=new Set([...path,u.id]);
        return `<li><div class="org-person ${u.active?'':'org-inactive'}"><span class="avatar">${esc(u.name.slice(0,1).toUpperCase())}</span><div><b>${esc(u.name)}</b><span>${esc(u.position||ROLES[u.role].name)}</span><small class="role-${u.role}">${esc(ROLES[u.role].name)}${u.id===config.warehouse_head_id?' · Firma de almacén':''}${u.active?'':' · Inactivo'}</small></div></div>${children.has(u.id)?'<ul>'+children.get(u.id).map(child=>render(child,next)).join('')+'</ul>':''}</li>`;
      };
      $('orgChart').innerHTML=ctx.users.length?'<ul class="org-roots">'+(children.get(null)||[]).map(u=>render(u)).join('')+'</ul>':empty('Tu organigrama empieza aquí','Agrega personas y selecciona a quién reportan.');
      $('rolesGuide').innerHTML=Object.entries(ROLES).map(([key,role])=>`<article class="role-card"><span class="role-tag role-${key}">${esc(role.name)}</span><p>${esc(role.description)}</p></article>`).join('');
      ctx.applyPermissions();
    }
    function edit(user=null) {
      const firstAdmin=!ctx.users.some(u=>u.active&&u.role==='admin'&&u.login_enabled),role=user?.role||(firstAdmin?'admin':'picker');
      const managers=ctx.users.filter(u=>u.active&&u.id!==user?.id);
      modal(user?'Editar usuario':'Nuevo usuario',`<div class="form-grid two">${field('name','Nombre completo',user?.name||'','required maxlength="100"')}${field('position','Puesto',user?.position||'','maxlength="100"')}<div class="field"><label for="m-role">Perfil de acceso</label><select id="m-role" name="role">${roleOptions(role)}</select></div><div class="field"><label for="m-manager_id">Reporta a</label><select id="m-manager_id" name="manager_id"><option value="">Sin superior / dirección</option>${managers.map(u=>`<option value="${u.id}" ${u.id===user?.manager_id?'selected':''}>${esc(u.name)} · ${esc(ROLES[u.role].name)}</option>`).join('')}</select></div></div><div id="userRoleHelp" class="notice info"></div><label class="check-line"><input id="m-login_enabled" type="checkbox" ${user?.login_enabled||role==='admin'?'checked':''}><span>Habilitar inicio de sesión para este usuario</span></label><div id="userCredentials" class="form-grid two">${field('username','Usuario de acceso',user?.username||'','maxlength="80" autocomplete="off" autocapitalize="none"')}${field('password',user?.login_enabled?'Nueva contraseña (opcional)':'Contraseña','','type="password" minlength="8" maxlength="128" autocomplete="new-password"')}<p class="muted small-copy">Mínimo 8 caracteres. Deja la nueva contraseña vacía para conservar la actual.</p></div>${user?`<label class="check-line"><input name="active" type="checkbox" ${user.active?'checked':''}><span>Usuario activo</span></label>`:''}`,async form=>{
        const data={name:form.get('name'),position:form.get('position'),role:form.get('role'),manager_id:form.get('manager_id'),login_enabled:$('m-login_enabled').checked,username:form.get('username'),password:form.get('password')};
        if(user){data.id=user.id;data.active=form.has('active');}
        await api('/users',{method:'POST',body:data});await ctx.refreshSession();if(ctx.session.mode!=='required')await load();toast(firstAdmin?'Administrador creado. Inicia sesión para seguir administrando.':'Usuario guardado.');
      },'Guardar usuario');
      const toggle=()=>{
        const selected=$('m-role').value,enabled=$('m-login_enabled');
        if(selected==='admin')enabled.checked=true;
        enabled.disabled=selected==='admin';$('userCredentials').hidden=!enabled.checked;
        $('m-username').required=enabled.checked;$('m-password').required=enabled.checked&&!user?.login_enabled;
        $('userRoleHelp').textContent=selected==='warehouse_manager'?'Este perfil puede ser el jefe que aparece en las hojas. Para firmar en pantalla necesita acceso habilitado e iniciar sesión.':ROLES[selected].description;
      };
      $('m-role').onchange=$('m-login_enabled').onchange=toggle;toggle();
    }
    function resetPassword(user){
      modal('Restablecer contraseña',`<p>Persona: <b>${esc(user.name)}</b><br>Usuario de acceso: <b>${esc(user.username)}</b></p><p>La contraseña anterior dejará de funcionar y sus sesiones anteriores deberán iniciar de nuevo.</p>${passwordFields()}`,async form=>{const result=await api('/users/password-reset',{method:'POST',body:{id:user.id,password:form.get('newPassword'),confirmation:form.get('confirmPassword')}});await ctx.onSessionChanged();if(ctx.session.mode!=='required')await load();toast(result.reset_self?'Contraseña restablecida. Vuelve a iniciar sesión con la nueva.':'Contraseña restablecida para '+user.name+'.');},'Restablecer contraseña');passwordVisibility();
    }
    $('newUser').onclick=()=>edit();
    $('saveWarehouseHead').onclick=async()=>{
      try {await api('/config',{method:'POST',body:{warehouse:config.warehouse,priorities:config.priorities.join('\n'),warehouse_head_id:Number($('warehouseHead').value)||null}});await load();toast('Jefe de almacén actualizado para las hojas sin firma.');}catch(error){toast(error.message,true);}
    };
    return {load};
  }
  window.Noventia.modules.users={initUsers,initSession};
})();

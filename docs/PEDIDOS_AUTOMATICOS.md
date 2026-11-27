# Pedidos automáticos en Mac · 3.7.3

La consulta por ID o folio ya cargaba la cuenta de la API automáticamente, pero el proceso del conector dependía de una Terminal abierta. Esta versión añade la activación de un servicio del usuario para que macOS lo inicie al entrar a su sesión y lo reinicie si termina.

## Activación única

1. Conserva funcionando Live Server en el puerto 5500. Cierra el recuperador de administrador si sigue abierto. Si hay un conector manual abierto, detenlo con Ctrl+C esta única vez.
2. Coloca `activar-pedidos-automaticos.mjs` junto a `index.html`.
3. Ejecuta desde la carpeta del picking:

```bash
node activar-pedidos-automaticos.mjs
```

La activación actualiza los archivos públicos, conserva la configuración privada original y verifica que el servicio responda. Al mostrar **Pedidos automáticos activos**, puedes cerrar esa Terminal. No pide las credenciales de la API al personal. La configuración privada existente debe contener la cuenta de la API.

Continúa en `http://127.0.0.1:5500/index.html`, con el mismo perfil de Chrome. Recarga la página después de actualizar. Captura el ID o folio en **Cargar pedidos → Pedidos de la API**: el sistema se conecta, obtiene el detalle y prepara la revisión. La generación de hojas mantiene su confirmación y la consulta del inventario cargado.

Live Server sigue siendo el servidor de la página. Esta activación automatiza el conector del puerto 4174 y conserva la dirección del puerto 5500 para usar tus mismos usuarios y datos. La Mac debe estar encendida, con tu sesión iniciada y conexión a Internet para consultar pedidos reales.

## Instalación privada

Se copian solo los módulos del conector y su cuenta técnica a `~/Library/Application Support/Noventia/Pedidos`. El servicio utiliza esa copia y no necesita leer Documentos en segundo plano. La carpeta tiene permisos de usuario y el archivo privado es accesible solo para su propietario. Las credenciales no van en el navegador, argumentos del proceso, configuración de arranque, registros ni respaldos operativos del picking.

El servicio del usuario se registra en `~/Library/LaunchAgents/mx.com.noventia.pedidos.plist`, con inicio de sesión y reinicio automático. No usa permisos de administrador ni modifica servicios de otras aplicaciones. Si otro proceso ocupa 4174, la activación lo indica y lo conserva. Si falla la instalación, intenta restablecer la versión del servicio anterior.

El cliente reintenta las caídas de red breves de manera limitada y recupera su sesión después de reiniciarse el conector. Un rechazo de credenciales de la API se muestra para que administración lo corrija. El servicio no consulta pedidos mientras está inactivo: consume la API al capturar o listar pedidos.

Al cambiar las credenciales, la carpeta del sistema o la instalación de Node.js, vuelve a ejecutar la activación. Esto actualiza la copia privada. Repetirla sin cambios sobre un servicio activo no lo reinicia.

## Desactivar

```bash
node activar-pedidos-automaticos.mjs --desactivar
```

Desactiva el arranque y detiene este servicio. Conserva los datos del picking y la configuración privada para poder reactivarlo después.

Si macOS bloquea la ejecución en segundo plano, la activación mostrará el error. Revisa los elementos en segundo plano en Ajustes del Sistema y vuelve a ejecutar la activación.

## Comprobaciones y fuentes

Las pruebas de registro, reinicio de configuración, desactivación y reversión simulan las órdenes de `launchctl`; el entorno de desarrollo no ejecuta macOS. La activación comprueba la respuesta real del servicio en el equipo donde se ejecuta. Las pruebas del navegador usan pedidos y cuentas simuladas.

Mecanismo de macOS: [Administrar scripts con launchd, Apple](https://support.apple.com/guide/terminal/apdc6c1077b-5d5d-4d35-9c19-60f2397b2369/mac) y [Crear agentes y servicios, Apple Developer](https://developer.apple.com/library/archive/documentation/MacOSX/Conceptual/BPSystemStartup/Chapters/CreatingLaunchdJobs.html).

Validación de esta entrega: 241 pruebas automáticas aprobadas, 5 del actualizador y 6 comprobaciones en Chrome. El proceso Node instalado se ejecutó de verdad en segundo plano, con una API simulada; el registro de macOS y su reinicio se simularon para esta prueba.

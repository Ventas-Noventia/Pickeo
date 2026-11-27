# Noventia Picking 3.7.7 · Finalizar pedidos asignados

Si ya usas el conector automático, aplica solo los cambios del sistema con `node activar-pedidos-automaticos.mjs --solo-actualizar` y recarga tu página. Este modo no registra ni reinicia el servicio de macOS.

**Pedidos automáticos en Mac:** ejecuta `node activar-pedidos-automaticos.mjs` una sola vez desde esta carpeta. El servicio privado arranca al iniciar tu sesión de macOS y vuelve a iniciarse si se cierra. Continúa usando tu dirección del puerto 5500 y perfil de Chrome. Consulta [docs/PEDIDOS_AUTOMATICOS.md](docs/PEDIDOS_AUTOMATICOS.md).

**Conexión desde Live Server:** el conector acepta las consultas desde `http://127.0.0.1:5500` y `http://localhost:5500`. Si ya trabajas en esa dirección, conserva el mismo perfil y enciende el conector con `node conector/iniciar.mjs --no-open`. Después vuelve a tu pestaña y consulta el pedido. Consulta [docs/CONEXION_5500.md](docs/CONEXION_5500.md).

**Pickeos cancelados y usuarios:** elimina un pickeo sin iniciar y vuelve a generarlo tras confirmar su cancelación anterior. Administración y jefatura pueden elegir responsables y reasignar documentos por iniciar. Administración puede restablecer contraseñas; cada persona dispone de **Mi contraseña**. Consulta [docs/PICKEOS_Y_ACCESOS.md](docs/PICKEOS_Y_ACCESOS.md).

**Cerrar pedidos asignados:** con sesión de jefatura o administración, abre el folio y pulsa **Finalizar pedido**. Funciona aunque la persona asignada no tenga cuenta y el pedido esté por iniciar. Si verificaste todas las piezas y todas tienen reserva, pulsa **Marcar todo surtido**. Si faltan piezas, captura por ubicación y caja e indica el motivo. Las cantidades ya guardadas aparecen al abrir el cierre. Consulta [docs/PICKEOS_Y_ACCESOS.md](docs/PICKEOS_Y_ACCESOS.md).

**Varios pedidos en un documento:** en Pedidos selecciona las hojas por iniciar y pulsa **Asignar selección a una persona**. El apartado **Hojas de trabajo** muestra asignados, completados, pendientes, cierres con faltantes y cancelados. Al generar pedidos también puedes seguir agregando a la misma persona. La impresión reúne los productos en una tabla ordenada por ubicación, con un cuadro vacío en Pickeo para anotar las piezas surtidas. El CSV conserva el detalle del sistema. Si necesitas varias páginas, el PDF continúa la misma lista. Consulta [docs/HOJAS_TRABAJO.md](docs/HOJAS_TRABAJO.md).

**Eliminar varios pickeos:** desde Pedidos, los perfiles Administrador (super admin) y Jefe de almacén (jefe de inventario) pueden seleccionar y eliminar varios pickeos por iniciar. Se liberan sus reservas y se conserva el historial. Consulta [docs/PICKEOS_Y_ACCESOS.md](docs/PICKEOS_Y_ACCESOS.md).

La revisión del pedido, la hoja, la impresión y el CSV muestran las posiciones del inventario cargado, incluso como referencias sin reserva cuando el conteo está pendiente. Consulta [docs/UBICACIONES_JSON.md](docs/UBICACIONES_JSON.md) para ver la prioridad del JSON y qué información falta para conectar el respaldo remoto.

**Actualización de inicio 3.5.1:** al ejecutar `node conector/iniciar.mjs` en Mac se abre el sistema en Chrome. La dirección http://127.0.0.1:4174/ muestra una página con **Abrir sistema de picking**, conservando el mismo index.html local y sus datos. Consulta [docs/INICIO_3_5_1.md](docs/INICIO_3_5_1.md).

**Abre `index.html` directamente con Google Chrome.** Descomprime primero la carpeta completa y conserva juntos sus archivos. También puedes publicarla como archivos estáticos cuando lo necesites.

La operación local se utiliza abriendo index.html y funciona sin conexión. Incluye usuarios y perfiles locales con inicio de sesión opcional. Para consultar la API de pedidos se incluye un conector JavaScript opcional, que requiere Node.js 20 o posterior. La conexión a una base compartida queda para la siguiente etapa.

## Primer uso

1. Abre `index.html` con Chrome. El acceso sin sesión está permitido inicialmente.
2. En **Inventario**, confirma cómo se cuentan las existencias del JSON original. Si una fila corresponde a una pieza física, utiliza **Validar conteo por fila**. Si hay duplicados de captura, carga un inventario con columna **Existencia**.
3. En **Usuarios y organigrama**, crea al primer **Administrador** con usuario y contraseña propios. No hay credenciales predeterminadas. Inicia sesión con esa cuenta para seguir administrando.
4. Agrega al **Jefe de almacén**, a los **Pickers** y a las personas de **Consulta**. Define su superior en **Reporta a**. Habilita el acceso a quienes necesiten iniciar sesión.
5. El primer jefe queda seleccionado para las hojas automáticamente. Si hay varios, el administrador elige al correspondiente en **Jefe que aparece en las hojas**.
6. En **Cargar pedidos**, sube un archivo, pega columnas o captura claves. Administración y jefatura pueden elegir al responsable; con una sesión de picker se toma su usuario. Sin sesión puedes elegirlo manualmente o continuar sin responsable.
7. En la hoja puedes escribir **observaciones generales** o pulsar **+ Observación** en cada producto. Guarda los cambios antes de imprimir o continuar.
8. Registra inicio, pausas, piezas y cierre. Al cerrar el pickeo, el jefe configurado puede iniciar sesión, abrir la hoja y usar **Revisar y firmar hoja**.

Al actualizar desde la edición anterior, conserva la ruta de la carpeta para reutilizar los datos locales o restaura un respaldo JSON desde Configuración. El inventario, las personas y los pedidos previos se conservan; las personas sin acceso pueden habilitarse al editarlas.

El archivo inicial se utiliza solo al crear el almacenamiento por primera vez. Abrir de nuevo la página conserva los ajustes, pedidos, reservas, personal y tiempos; no repone las existencias desde el JSON original.

## Lo que incluye

- Inventario agrupado por clave, ubicación y caja, con búsqueda y páginas de 50 posiciones.
- Claves sin distinción de mayúsculas y espacios exteriores, conservando ceros iniciales.
- Hojas con una fila por posición y columnas **En ubicación**, **Disponible** y **A tomar**.
- Reparto automático entre ubicaciones, sin sustituirlas por “REVISAR”.
- Reservas que impiden asignar las mismas piezas a dos hojas abiertas dentro de este almacenamiento local.
- Pedidos desde la API de Noventia: captura del ID o folio, conexión automática, renovación de token, listado paginado y generación de hoja.
- Prevención de importaciones duplicadas por ID externo y folio, con vínculo a la hoja existente.
- Pedidos desde XLSX, CSV, JSON, TXT, TSV, texto pegado o captura manual; varios folios por archivo.
- Captura manual con consulta automática y llenado de descripción, ubicación, caja y existencias desde inventario.
- Edición del borrador, selección de posiciones y vista previa de ruta y faltantes.
- Borrador manual por usuario en esta pestaña, recuperación al recargar y descarga de captura CSV.
- Historial de hojas completas, avances guardados, impresión A4 horizontal y descarga CSV.
- Usuarios locales, cuatro perfiles, organigrama por superiores y acceso opcional.
- Responsable automático según la sesión, tiempo activo por hoja y reporte con gráficas y CSV.
- Observaciones generales y por producto, firma del jefe de almacén en pantalla y espacio para firma a mano.
- Respaldo completo y restauración desde archivos JSON.
- HTML, CSS y JavaScript separados, sin pasos de compilación.

## Qué significan las cantidades

Si una clave tiene 2 piezas en A1-1 / CAJA-1 y 1 pieza en B2-1 / CAJA-2, y se solicitan 3, se generan dos filas:

| Ubicación | Caja | En ubicación | Disponible | A tomar |
|---|---|---:|---:|---:|
| A1-1 | CAJA-1 | 2 | 2 | 2 |
| B2-1 | CAJA-2 | 1 | 1 | 1 |

**En ubicación** es la existencia de esa clave en esa ubicación y caja. **Disponible** descuenta las reservas anteriores. Son valores guardados al generar o recalcular la hoja. **A tomar** contiene lo asignado a ese pedido y suma exactamente la solicitud, incluyendo las filas de faltantes. Cuando una clave utiliza varias posiciones se marca **Repartido · 1 de 2**, **Repartido · 2 de 2**, etc. La marca se refiere a las posiciones utilizadas en esa hoja. Si una sola ubicación cubre la solicitud, se genera únicamente la fila necesaria.

Si no hay cantidad suficiente o la clave no existe, el producto permanece visible como faltante. Una hoja con faltantes no se puede finalizar como éxito.

Las existencias físicas se descuentan una sola vez al cerrar la hoja, por las piezas realmente pickeadas. Las hojas por iniciar, en curso y en pausa mantienen sus reservas. El cierre parcial libera lo que no se tomó. Cancelar exige que no haya piezas registradas y requiere un motivo.

Las ubicaciones se ordenan primero por clasificación, luego por las prioridades de Configuración y finalmente en orden natural: A1, A2, A10. Se ordenan etiquetas; no se calculan distancias físicas sobre un mapa.

## El JSON que compartiste

El archivo tiene **35,944 registros**, **26,981 claves normalizadas** y **29,109 posiciones de clave, ubicación y caja**. Hay **6,824 filas exactamente iguales** y **1,663 claves en varias posiciones**.

El JSON no incluye Cantidad / Existencia. Por eso el conteo inicial de una pieza por registro queda pendiente de confirmar. Las filas iguales pueden ser piezas distintas o duplicados de captura; el sistema no puede decidirlo a partir del archivo.

También se detectaron **36 claves con descripciones distintas**. El sistema informa ese conteo y conserva la primera descripción, sin eliminar cantidades. Revisa esos casos en el origen.

Si una hoja se generó antes de validar existencias, ábrela y utiliza **Recalcular ubicaciones** después de validar o ajustar. Esta acción está disponible antes de iniciar el pickeo.

**Ajustar existencia** registra el total físico de una posición, no una suma. Exige un motivo y no permite dejar menos piezas que las reservadas. Reemplazar todo el inventario exige cerrar o cancelar primero los pedidos abiertos.

## Pedidos desde la API de Noventia

### Configuración del administrador: una sola vez

1. Dentro de `conector`, duplica `configuracion.ejemplo.json` y llama a la copia **configuracion.local.json**. Conserva el archivo original de ejemplo vacío.
2. Abre la copia con un editor de texto plano y completa `username` y `password` con la cuenta de la API, conservando el formato JSON. No son las cuentas del personal de picking.
3. Ejecuta **INICIAR_PEDIDOS_MAC.command** para activar el servicio una sola vez. Requiere Node.js 20 o posterior. También puedes ejecutar `node activar-pedidos-automaticos.mjs` desde la raíz de esta carpeta.

La configuración privada contiene estos dos campos:

```json
{
  "username": "TU_USUARIO_DE_API",
  "password": "TU_CONTRASENA_DE_API"
}
```

No publiques ni compartas `configuracion.local.json`. El conector no sirve ese archivo por HTTP. Si publicas los archivos estáticos en otro servidor, excluye toda la carpeta `conector` de los archivos públicos y configura la cuenta en un servicio privado. Las credenciales no se incluyen en el HTML, JS del navegador, almacenamiento de la operación ni respaldos. El ZIP de entrega solo contiene la plantilla vacía.

En un servidor administrado también se admiten `NOVENTIA_API_USERNAME` y `NOVENTIA_API_PASSWORD` como variables de entorno; si se utiliza este método se deben configurar ambas. Tienen prioridad sobre el archivo privado. No hay paquetes npm ni Python que instalar.

### Uso diario del personal

Después de activar el servicio automático una vez, abre tu sistema en la misma dirección y perfil de Chrome. Entra en **Cargar pedidos → Pedidos de la API**, captura el **ID o folio completo** y pulsa Enter. El sistema carga su conexión, consulta productos y cantidades, busca las posiciones en inventario y prepara la revisión. El operador confirma **Generar hoja de pickeo**.

El servicio de pedidos arranca al iniciar la sesión del usuario de Mac y se reinicia si se cierra. Puedes cerrar la Terminal de activación. La página del puerto 5500 sigue utilizando Live Server. Consulta [docs/PEDIDOS_AUTOMATICOS.md](docs/PEDIDOS_AUTOMATICOS.md) para activar, actualizar o desactivar el servicio.

La ejecución manual con `node conector/iniciar.mjs` permanece como alternativa de administración; en ese caso la ventana debe mantenerse abierta.

Puedes usar el ID interno del ecommerce o el `order_number` completo, por ejemplo `ORD-20261027-4PGXB`. En **Automático**, las entradas numéricas se interpretan como ID. Para un folio que solo contiene números, elige **Folio (order_number)** en **Buscar por**. La búsqueda verifica el folio exacto y consulta su detalle por ID antes de reservar. Consulta [docs/PEDIDOS_POR_FOLIO.md](docs/PEDIDOS_POR_FOLIO.md) para ver el recorrido paginado, los límites y la actualización.

Con el servicio automático activo, no necesitas una Terminal para consultar pedidos. Si Chrome pide permiso para acceder a la red local, permite esa conexión al conector de tu equipo. La operación, el inventario y las hojas continúan almacenados en el mismo navegador y perfil.

El conector conserva el token únicamente en memoria y lo renueva al vencer o tras un rechazo 401, con un solo reintento de lectura. La sesión del operador dura hasta ocho horas y se recupera automáticamente al consultar si venció o se reinició el conector. Un error persistente se muestra al operador y requiere revisar la cuenta o los permisos. Para cambiar la cuenta privada, modifica la configuración y reinicia el conector.

La conexión manual sigue disponible dentro de **Configuración de la API · Administración** para esta pestaña o para usar el modo directo. En ese caso la contraseña se borra del formulario al conectar; el vencimiento exige reconectar manualmente. El modo directo requiere que la API permita el origen del navegador.

El botón **Cargar detalle JSON** permite revisar una respuesta de `data.order` + `data.items` copiada de la API. Desde un pedido listado también puedes usar **Pegar JSON**; en ese caso se exige que ID y folio coincidan. Las hojas distinguen **API Noventia** de **API Noventia (JSON)**.

Las partidas se obtienen de `sku`, `quantity` y `name`. El inventario local determina existencias, ubicaciones y cajas. Los importes y la información fiscal del JSON no intervienen en la asignación de piezas. Una partida sin SKU, cantidad inválida, lista vacía, pedido cancelado / reembolsado o partida marcada `is_withdrawn: true` exige revisar el detalle antes de importar.

La ruta de detalle queda configurada como `orders/{id}`. Puedes revisarla en **Configuración de la API · Administración**. Su confirmación con una cuenta válida del servicio real queda pendiente; las pruebas de importación se realizaron con un proveedor simulado.

Consulta [docs/API_PEDIDOS.md](docs/API_PEDIDOS.md) para ver el contrato, las pruebas y los límites de esta integración.

## Formatos de pedidos

### Con claves y cantidades

```csv
Pedido,Clave,Cantidad
PED-001,20052026518,1
PED-001,20052026515,2
```

Solo son obligatorias Clave y Cantidad. Si el archivo no trae Pedido, puedes escribirlo en el formulario; de lo contrario se utiliza el nombre del archivo. Reconoce también SKU, Código, Qty, Quantity, Piezas, Solicitado y Folio. Los encabezados pueden llevar acentos y variar en mayúsculas.

El inventario ya está guardado y se consulta automáticamente. No necesitas volver a subir un catálogo con cada pedido. Una columna Pedido con diferentes folios genera hojas separadas. Un folio repetido o una fila inválida rechaza todo el lote sin dejar pedidos creados a medias.

### Con ubicación y existencia, sin catálogo previo

```csv
Pedido,Clave,Descripción,Cantidad,Ubicación,Código de caja,Existencia
PED-002,NUEVA-001,Producto nuevo,2,A1-1,CAJA-1,4
```

Marca la confirmación de conteo físico antes de cargarlo. El sistema registra las posiciones nuevas y genera la hoja. La existencia debe representar el total físico de la posición, no lo solicitado. Un pedido nunca sobrescribe el conteo de posiciones que ya están administradas; utiliza Ajustar existencia para corregirlas.

### JSON por lote

```json
{
  "pedidos": [
    {"pedido": "PED-001", "productos": [{"Clave": "20052026518", "Cantidad": 1}]},
    {"pedido": "PED-002", "productos": [{"Clave": "20052026515", "Cantidad": 2}]}
  ]
}
```

Se aceptan archivos de hasta 12 MB, 20,000 líneas de pedido y 100 folios por lote. CSV y texto pueden usar comas, punto y coma o tabuladores; se respetan comillas y saltos dentro de descripciones. XLSX utiliza la primera hoja, valores guardados y formatos simples de ceros iniciales. No ejecuta macros ni fórmulas. Guarda las claves como texto en Excel para evitar que se pierdan dígitos. En un navegador que no admita descompresión XLSX, guarda el pedido como CSV.

Los ejemplos con PRUEBA o DEMO son archivos de muestra. No están cargados como pedidos reales al abrir el sistema.

## Captura manual con ubicación y caja

En **Cargar pedidos → Captura manual** puedes escribir:

| Campo | Cómo se utiliza |
|---|---|
| Clave | Código escrito o escaneado; conserva ceros iniciales |
| Cantidad a solicitar | Piezas que necesitas, sin modificar la existencia física |
| Ubicación | Opcional; limita la recogida a esa ubicación |
| Código de caja | Opcional; limita la recogida a esa caja |

Al escribir o escanear la clave se consulta automáticamente el inventario. Se llenan **Descripción del inventario, Ubicación, Código de caja, Existencia total y Disponible total**. Descripción y existencias son de consulta. La cantidad solicitada se conserva: el sistema no sustituye lo que pides por todo el stock.

**Elegir ubicación y caja automáticamente** está activo al comenzar una captura. Los campos muestran la primera posición disponible según el orden del almacén, omitiendo posiciones totalmente reservadas si hay otra con disponibilidad. Si las piezas se necesitan en varias posiciones, el pedido conserva el reparto automático; la vista previa muestra la ruta completa. Mostrar una primera ubicación sugerida no limita todas las piezas a ella.

Si cambias la ubicación o caja, o seleccionas una tarjeta, se desactiva el modo automático y se respeta tu selección. Los contadores cambian a **Existencia en selección** y **Disponible en selección**. Puedes activar de nuevo el modo automático para recuperar el llenado desde inventario. Las existencias pendientes de confirmar se muestran como **Por validar** y no se asignan como stock disponible.

La consulta descarta respuestas de códigos anteriores cuando escaneas rápidamente y conserva una ubicación o caja que ya hayas cambiado a mano. Añadir producto espera a que termine la consulta antes de guardar la fila. Si la clave no existe se limpian los datos del producto anterior y puedes capturar una posición manual, que quedará visible como faltante.

Si solicitas 3 piezas y eliges recoger 2 en A1-1 / CAJA-1 y 1 en B2-1 / CAJA-2, captura dos filas con la misma clave y sus cantidades. **La misma clave en posiciones distintas permanece separada en el borrador.** Añadir de nuevo la misma clave, ubicación y caja suma cantidades. Editar una fila hacia una combinación que ya existe también las suma.

El modo automático permite repartir entre ubicaciones. Dejar ambos campos vacíos también permite el reparto automático. Puedes indicar solo ubicación para usar sus cajas disponibles, o solo caja para limitar la búsqueda a ella. Una posición indicada expresamente se respeta: si pides 3 allí y solo hay 2, la hoja asigna 2 y conserva la pieza restante como faltante de esa posición.

El borrador permite **editar, quitar filas, vaciar y descargar la captura CSV**. El recuadro **Así quedará el recorrido** comprueba todas las filas juntas, muestra posiciones, cantidades físicas, cantidades disponibles, piezas a tomar y faltantes. Las solicitudes con ubicación / caja se atienden antes de las automáticas. Si varias solicitudes utilizan la misma posición de una clave, la hoja agrupa esa recogida en una fila.

**La vista previa no reserva piezas.** Al generar se vuelven a comprobar y reservar las existencias en una transacción. Utiliza **Actualizar disponibilidad** si otro pedido pudo consumir existencias mientras capturabas. Una clave o posición desconocida conserva su ubicación y caja como faltante; escribir una cantidad solicitada no crea inventario.

El borrador se conserva al navegar y recargar esta pestaña y se separa por usuario de sesión, con un borrador distinto para operación sin sesión. Al generar exitosamente se limpia ese borrador. Cerrar la pestaña termina ese almacenamiento temporal; descarga la captura CSV si necesitas conservarla. El respaldo operativo contiene las hojas ya generadas. Si hay una fila en edición o un producto escrito sin añadir, se solicita guardarlo o limpiar campos antes de generar.

Para lector de códigos: **Enter en Clave** consulta el producto y pasa a Cantidad; **Enter en Cantidad** pasa a Ubicación; **Enter en Ubicación** pasa a Caja; **Enter en Caja** añade la fila. También puedes pulsar **Añadir producto** directamente. Después de añadir, el foco vuelve a Clave.

Los borradores grandes muestran 30 filas por página y la vista previa muestra 50 posiciones por página; la generación considera el borrador completo.

## Cómo se mide el rendimiento

El responsable se elige de la lista de personal, sin iniciar sesión. El tiempo se mide con la fecha y hora del equipo:

- Generar una hoja reserva piezas, pero no inicia el cronómetro.
- Iniciar / Reanudar comienza un intervalo de tiempo activo.
- Pausar detiene ese intervalo y conserva las reservas.
- Finalizar o cerrar con faltantes guarda el tiempo final y la salida de piezas.

Cada persona puede tener varias hojas asignadas o en pausa, pero solo una en curso. Recargar o cerrar la página no pausa automáticamente una hoja: utiliza **Pausar** cuando se detenga el trabajo. Una hoja cerrada desde papel sin iniciar en el sistema queda **Sin tiempo registrado**.

El panel usa la fecha de cierre y la zona Ciudad de México. Cuenta como éxito solo la hoja completa. El promedio usa las hojas completas con tiempo registrado. Piezas/hora usa las piezas y el tiempo activo de los cierres con cronómetro, incluidos los parciales. Los cierres sin tiempo registrado sí cuentan para el total de pedidos y piezas. Pedidos abiertos ahora corresponde al estado actual, aunque el periodo de consulta sea anterior.

Los reportes admiten hasta 366 días. Las cifras agregadas incluyen el periodo completo, el detalle presenta los últimos 300 cierres y las gráficas muestran hasta 12 personas con actividad y los últimos 14 días con actividad. La bitácora identifica a quien inicia sesión y realiza cada cambio. Sin sesión, la captura se identifica como “Sin sesión (opcional)”. Los cierres sin responsable aparecen agrupados como **Sin responsable (modo opcional)**, sin atribuirlos a una persona.

## Perfiles, organigrama y sesión

| Perfil | Funciones |
|---|---|
| Administrador | Usuarios, organigrama, configuración, respaldos, inventario, pedidos y reportes |
| Jefe de almacén | Pedidos, supervisión, inventario, reportes y firma; firma únicamente el jefe seleccionado para las hojas |
| Picker | Genera hojas a su nombre, prepara las propias y las que toma sin asignar, registra observaciones |
| Consulta | Lectura de pedidos, inventario, organigrama y reportes |

**Reporta a** establece la relación del organigrama. El perfil determina los permisos; tener subordinados no cambia el perfil. El sistema rechaza ciclos y que alguien sea su propio superior. Se desactiva a las personas conservando su historial, después de reasignar sus pedidos abiertos y subordinados activos.

Con sesión, el responsable se toma de la cuenta al crear o tomar una hoja antes de iniciar. No se puede elegir a otra persona en el selector de carga. Una hoja pausada se reanuda con la cuenta responsable. La supervisión puede corregir avances y dejar observaciones, conservando al responsable original y registrando quién hizo el cambio.

**Permitir operación sin iniciar sesión** está activo inicialmente. En ese modo hay operación temporal de pedidos y observaciones. Al existir un administrador con acceso, la gestión de usuarios, configuración e inventario requiere un perfil autorizado. Configuración permite exigir el login cuando lo decidas; antes debe existir un administrador activo con usuario y contraseña. El sistema impide desactivar o quitar el acceso al último administrador.

Las contraseñas se guardan con PBKDF2-SHA256, sal aleatoria y 210,000 iteraciones; no se guardan en texto claro ni se devuelven en el listado. Cambiar una contraseña invalida sus sesiones anteriores. La sesión es por pestaña y se conserva al recargar. Restaurar un respaldo cierra la sesión actual. Los respaldos incluyen las credenciales derivadas: conserva esos archivos con el mismo cuidado que los datos operativos.

## Observaciones y firma del jefe de almacén

- Observaciones generales: hasta 4,000 caracteres por hoja.
- Observaciones por producto y posición: hasta 1,000 caracteres por fila.
- Ambos campos se guardan como texto y se incluyen en impresión y CSV, junto con las incidencias automáticas.
- Si recalculas la hoja, las observaciones se conservan en sus posiciones. Las de posiciones que dejan de utilizarse pasan a las observaciones generales, indicando su ubicación anterior.

Al generar una hoja aparecen el nombre del jefe seleccionado y un espacio para firmar a mano. Si todavía no está configurado, aparece **Por asignar** y puedes continuar la operación.

La firma en pantalla requiere cerrar la hoja con éxito o con faltantes, iniciar sesión con el **Jefe de almacén seleccionado**, dibujar su firma y confirmar la revisión. Quedan guardados nombre, identificador, fecha, imagen y versión de la hoja como constancia interna. El administrador no firma en nombre del jefe. El CSV registra firmante, estado y fecha; la imagen aparece en la pantalla y la impresión.

Una modificación real de observaciones después de firmar retira la firma y exige una nueva revisión. Guardar el mismo texto conserva la firma. El cambio queda registrado en la bitácora. Si posteriormente cambia el jefe del almacén, las hojas firmadas conservan el nombre y firma de quien las revisó.

## Dónde se guardan los datos

Se utiliza **IndexedDB**, el almacenamiento local del navegador. Mantén la misma carpeta y utiliza el mismo navegador y perfil para continuar tu operación. Las pestañas del mismo almacenamiento comparten datos y reservas. Las computadoras, perfiles y navegadores distintos tienen datos independientes; la sincronización se conectará en otra etapa.

Si borras los datos del navegador, cambias de perfil o utilizas navegación privada, puedes perder ese almacenamiento. Descarga el respaldo desde Configuración al terminar la jornada. Para mover la operación a otro equipo, descarga el JSON y utiliza **Restaurar respaldo** allí. Esta es una transferencia manual, no una sincronización entre inventarios simultáneos.

La restauración valida las cantidades y sus reservas antes de sustituir los datos. También reconstruye los resúmenes del historial y las estadísticas. Descarga una copia del estado actual antes de restaurar otro archivo.

Los usuarios y contraseñas pertenecen al almacenamiento de este navegador. Esta edición es una herramienta local; la autenticación central y la sincronización entre equipos se incorporarán al conectar la base de usuarios. Los permisos locales no constituyen una barrera de seguridad frente a alguien con acceso al navegador y sus herramientas de desarrollo.

## Archivos principales

| Archivo o carpeta | Contenido |
|---|---|
| `index.html` | Pantallas y entrada directa al sistema |
| `css/styles.css` | Estilos de escritorio y móvil |
| `css/print.css` | Hoja de impresión A4 horizontal |
| `js/app.js` | Navegación y dashboard |
| `js/order-import.js` | Carga de pedidos |
| `js/core/remote-orders.js` | Cliente de API y validación de listado / detalle |
| `js/remote-orders-ui.js` | Conexión, paginación y revisión de pedidos de la API |
| `conector/` | Conector JavaScript de consultas, sin dependencias npm |
| `js/manual-order.js` | Captura guiada, posiciones, borrador por usuario y vista previa |
| `js/sheet.js` | Hoja, avance, tiempos e impresión |
| `js/performance.js` | Reportes y gráficas |
| `js/management.js` | Inventario, configuración y respaldos |
| `js/users.js` | Sesión, usuarios, perfiles y organigrama |
| `js/core/access.js` | Credenciales locales, permisos y validación de superiores |
| `js/core/parsing.js` | Lectura y validación de JSON, CSV y Excel |
| `js/core/storage.js` | Almacenamiento IndexedDB e índices |
| `js/core/service.js` | Reglas internas y transacciones |
| `js/api.js` | Puente de funciones locales para la interfaz; no hace llamadas HTTP |
| `data/inventario.json` | JSON original, sin modificar |
| `data/inventario.js` | Copia inicial cargable al abrir un archivo local; se usa solo la primera vez |
| `ejemplos/` | Archivos de muestra |
| `tests/` | Pruebas de desarrollo, opcionales para usar la aplicación |

La interfaz utiliza scripts JavaScript clásicos separados. No requiere módulos del navegador, descargas de librerías ni un proceso de compilación. Las pruebas de desarrollo no son necesarias para abrirla.

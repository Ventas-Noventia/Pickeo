# Integración de pedidos Noventia · 3.5

Actualizada el 31 de octubre de 2026 con cuenta técnica configurada una vez y consulta directa por ID, conservando captura manual, autollenado, usuarios, observaciones, firmas, reservas y reportes.

## Contrato utilizado

| Operación | Método y ruta |
|---|---|
| Autenticar | `POST https://www.noventia.com.mx/api/v1/invoicing/auth/token` |
| Listar pedidos | `GET https://www.noventia.com.mx/api/v1/invoicing/orders?page=1` |
| Consultar detalle | `GET https://www.noventia.com.mx/api/v1/invoicing/orders/{id}` |

La autenticación envía JSON con `username` y `password`. Se admite el token como `access_token` o `token`, en raíz o dentro de `data`. Se usan `expires_in` o `expires_at` cuando están presentes; si falta una duración válida, se asumen 55 minutos. Las consultas envían `Authorization: Bearer …` desde el conector. En modo automático se renueva sin pedir credenciales al operador; en modo manual exige reconectar.

Se conserva la paginación `meta.current_page`, `meta.per_page`, `meta.total`, `meta.last_page`. El cliente construye las páginas dentro del dominio fijo; no sigue URLs arbitrarias recibidas en `links`.

La plantilla `orders/{id}` es configurable en las opciones de conexión. Se utilizó para el detalle por ID proporcionado. Su funcionamiento autenticado en el servidor real queda sujeto a la prueba con la cuenta del usuario.

## Correspondencia del detalle

| Campo de la API | Uso en picking |
|---|---|
| `data.order.id` | Identificador externo persistente para evitar duplicados |
| `data.order.order_number` | Folio de la hoja |
| `data.order.order_status` | Estado de origen conservado como referencia |
| `data.order.placed_at` | Fecha de origen |
| `data.customer.name` | Nombre del cliente como referencia en hoja e impresión |
| `data.items[].sku` | Clave para consultar el inventario; conserva ceros iniciales |
| `data.items[].name` | Nombre de referencia si no se encuentra la clave |
| `data.items[].quantity` | Piezas solicitadas |
| `data.payment.status` | Estado de pago de origen |

El SKU nunca se sustituye por `product_listing_id` ni `order_item_id`. Las cantidades no se obtienen de importes, subtotales, existencia o precio. El detalle debe incluir partidas válidas y coincidir con el ID solicitado. Al seleccionar desde el listado o pegar un JSON sobre un pedido seleccionado, también se exige que coincida el folio. En la consulta directa por ID, el folio se obtiene del detalle sin descargar antes el listado.

Una partida `is_withdrawn: true` impide la importación hasta revisar el pedido: esta versión no decide automáticamente qué significa esa retirada ni descarta piezas silenciosamente. Se admite un cambio de estado entre el listado y el detalle mientras ID y folio coincidan, porque el pedido pudo avanzar mientras se consultaba.

## Conector local

El conector se implementa con módulos incluidos en Node.js, sin Python ni paquetes npm. Escucha únicamente en `127.0.0.1:4174`. La aplicación puede seguir abierta como archivo `index.html`, conservando el almacenamiento de esa ruta.

Para Mac se incluye `INICIAR_PEDIDOS_MAC.command`. Alternativa desde la raíz del proyecto:

```sh
node conector/iniciar.mjs
```

El conector admite autenticación y consultas GET del listado / detalle. Su destino queda restringido a la API de Noventia. Valida Host, Origin, sesión local, métodos, tamaño de cuerpo, rutas, plazo de respuesta y encabezados de preflight. No sirve archivos del equipo ni expone una ruta de proxy a URLs arbitrarias. No registra cuerpos, credenciales ni tokens en la consola.

### Cuenta técnica y conexión automática

El administrador copia `conector/configuracion.ejemplo.json` a `conector/configuracion.local.json` y completa `username` / `password`. Alternativa: variables de entorno `NOVENTIA_API_USERNAME` / `NOVENTIA_API_PASSWORD`, siempre ambas. Se leen solo al iniciar. Una configuración inválida detiene el inicio con un error que no contiene sus valores. Si falta el archivo o está vacío, se conserva la conexión manual.

`POST /api/remote/connect` recibe únicamente `{}`. Si hay cuenta configurada, obtiene o reutiliza el token y devuelve una sesión local aleatoria por hasta ocho horas. No entrega usuario, contraseña ni Bearer al navegador. Las consultas posteriores identifican esta sesión con `X-Picking-Session`. El operador solo captura el ID y confirma los productos antes de reservar.

El token de la cuenta técnica se comparte entre las sesiones de ese conector y se renueva bajo demanda al acercarse el vencimiento. Las autenticaciones simultáneas se agrupan en una sola solicitud. Ante un 401 de una consulta se invalida el token rechazado y se intenta una nueva autenticación y lectura una sola vez. Un 403, 404 u otro error no dispara esa renovación. Se mantiene el límite de 15 autenticaciones por minuto y 50 sesiones locales. Las sesiones manuales conservan su funcionamiento anterior.

El navegador recupera una sesión automática al vencer o si el conector se reinició. Esta recuperación también tiene un solo reintento y solo se aplica a una sesión local inválida; no vuelve a autenticar por un 401 persistente del proveedor.

El archivo privado no se incluye en el ZIP, no se sirve por el conector y se excluye de git. No publiques la carpeta `conector` como archivos estáticos ni compartas la copia con credenciales. En un despliegue compartido se requiere un servicio privado con acceso de usuarios; el conector incluido continúa limitado al equipo local.

El navegador conserva únicamente la sesión local en memoria. En modo directo, el token está en memoria del navegador. Ninguna credencial ni token se guarda en IndexedDB, sessionStorage, localStorage ni en el respaldo operativo. Los ajustes guardados por pestaña incluyen solo modo, dirección local y plantilla del detalle. La cuenta técnica no otorga por sí misma permisos de administración de usuarios dentro del picking.

## Prevención de duplicados y persistencia

Crear una hoja de API escribe el índice de ID externo, la referencia, la hoja y las reservas dentro de la misma transacción IndexedDB. Si ya existe el ID o el folio, rechaza la segunda importación sin descontar ni reservar piezas adicionales. La prevención también cubre dos pestañas y un folio externo modificado. Una hoja cancelada conserva su vínculo externo para evitar repetir el pedido automáticamente.

Al restaurar un respaldo, el índice externo se reconstruye desde las hojas. Un respaldo con dos hojas para el mismo ID se rechaza antes de reemplazar la base. La metadata externa usa una lista de campos permitidos y elimina posibles campos extra de credenciales.

El responsable se toma de la sesión de pickeo. En modo opcional se utiliza la asignación manual permitida por la aplicación. La cuenta técnica de la API no reemplaza al responsable.

Cada hoja conserva el detalle revisado en el momento de importarla. Los cambios posteriores del pedido en el ecommerce requieren una nueva revisión de la operación.

Las acciones de pickeo registran reservas, salidas, tiempos y firmas en el almacén local. Esta integración consulta el ecommerce y no envía cambios de estado o facturación al servidor. La sincronización del inventario entre computadoras continúa siendo una etapa independiente.

## Validación y límites

Se comprobaron directamente sin credenciales: autenticación que acepta POST y exige usuario / contraseña; listado que acepta GET y exige token. Las pruebas de preflight desde origen de archivo no recibieron autorización para acceso directo, de ahí el conector opcional.

Se aprobaron 137 pruebas de lógica / HTTP: 75 reglas existentes, 10 reglas de persistencia externa, 25 pruebas del cliente y contrato, 21 del conector y 6 de configuración privada. Incluyen concurrencia, rollback, expiración, renovación automática, reintentos acotados, omisión de credenciales, CORS, restricciones de rutas y lectura por ID sin descargar un listado.

Se ejecutó además un recorrido en Chromium usando un proveedor simulado con la estructura del JSON proporcionado: contraseña incorrecta, conexión, paginación, búsqueda, detalle por ID, revisión, reparto 2 + 1, responsable de sesión, impresión PDF, detección de repetidos, pegado JSON, cantidad e ID inválidos, sesión vencida, móvil y autollenado manual.

La autenticación y descarga de pedidos reales requieren configurar una cuenta válida en el conector o utilizar la alternativa manual. No se recibió ni se utilizó una contraseña real durante esta implementación; la validación autenticada corresponde al proveedor simulado. No hay cuentas, pedidos ni sesiones de prueba precargadas en el estado inicial del paquete.

# Validación de Noventia Picking 3.4

Actualización del 31 de octubre de 2026: pedidos desde la API de Noventia, con autenticación temporal, listado paginado, consulta por ID, revisión de partidas e importación sin duplicados.

## Pruebas de reglas y HTTP

**114 pruebas aprobadas**:

- 75 reglas existentes: inventario por posición, reservas, faltantes, salida única, versiones, tiempos, roles, organigrama, firma, observaciones, importación, autollenado y respaldos.
- 10 reglas de origen externo: ID y folio, concurrencia, rechazo de repetidos, omisión de credenciales, método API / JSON, responsable de sesión, cancelación y reconstrucción del índice al restaurar.
- 17 pruebas de contrato y cliente: paginación, campos del detalle, SKU, cantidades, partidas retiradas, identidad del pedido, token, vencimiento, rutas, errores y encabezados.
- 12 pruebas del conector HTTP: sesión, Bearer, CORS, origen, rutas permitidas, métodos de consulta, vencimiento, desconexión, respuestas y errores sin credenciales.

Comando opcional de desarrollo:

```sh
node --test tests/*.test.cjs tests/*.test.mjs
```

## Recorrido de navegador

Se probó Chromium con la aplicación abierta por `file://` y un conector HTTP local real. El proveedor externo se simuló con la estructura del JSON compartido. No se utilizaron credenciales reales ni se descargaron pedidos reales.

Se comprobaron: contraseña incorrecta, conexión, preflight desde archivo local, paginación, búsqueda en página, nombre de cliente escapado, consulta de detalle por ID, revisión de partidas, asignación de 2 + 1 piezas entre ubicaciones, responsable de la sesión de pickeo, trazabilidad de ID externo y cliente, impresión PDF, credenciales ausentes del respaldo, detección de pedido repetido, detalle pegado como JSON, rechazo de cantidad e ID inválidos, vencimiento de sesión, móvil a 390 px y autollenado manual después de usar la API.

La impresión del ejemplo ocupa una página A4 horizontal. Se inspeccionó la interfaz de escritorio y móvil sin desbordamiento horizontal de la página.

## Datos y persistencia

Las escrituras usan transacciones IndexedDB. La importación guarda hoja, referencia, índice externo y reservas como una sola operación. Las hojas comprueban su versión al modificarse. El inventario conserva los 128 bloques por clave y los listados paginados.

El inventario original se conserva sin modificar. No hay usuarios, firmas, pedidos, tokens ni sesiones de prueba precargados en el estado inicial del paquete. Las pruebas contienen únicamente datos de ejemplo.

El inventario, las hojas y los usuarios continúan siendo locales al navegador. El conector solo transporta las consultas de la API; no crea una base compartida entre computadoras. La apertura de la operación local sigue siendo index.html. Para consultar la API mediante el conector se requiere Node.js 20 o posterior; no requiere Python ni paquetes npm.

## Alcance de la comprobación real

Las comprobaciones sin credenciales del servicio real confirmaron POST y validación de username / password en autenticación, y GET con token requerido en el listado. La autenticación y lectura de pedidos reales se validarán al introducir una cuenta válida en la pantalla de conexión.

Los campos, seguridad del conector y límites de la integración se describen en [API_PEDIDOS.md](API_PEDIDOS.md).

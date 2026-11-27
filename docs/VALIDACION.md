# Validación de Noventia Picking 3.5

Actualización del 31 de octubre de 2026: configuración privada de la cuenta técnica, consulta por ID sin capturar credenciales, renovación automática, listado paginado, revisión de partidas e importación sin duplicados.

## Pruebas de reglas y HTTP

**137 pruebas aprobadas**:

- 75 reglas existentes: inventario por posición, reservas, faltantes, salida única, versiones, tiempos, roles, organigrama, firma, observaciones, importación, autollenado y respaldos.
- 10 reglas de origen externo: ID y folio, concurrencia, rechazo de repetidos, omisión de credenciales, método API / JSON, responsable de sesión, cancelación y reconstrucción del índice al restaurar.
- 25 pruebas de contrato y cliente: paginación, campos del detalle, SKU, cantidades, identidad, token, conexión automática, consulta directa sin listado, recuperación de sesión local, reintentos acotados y cancelación de respuestas tardías.
- 21 pruebas del conector HTTP: sesión, Bearer, CORS, origen, rutas, métodos, vencimiento, renovación automática, autenticaciones simultáneas, 401 persistente, archivos privados y errores sin credenciales.
- 6 pruebas de configuración privada: archivo ausente, lectura válida, plantilla vacía, variables de entorno, datos incompletos y errores sin mostrar valores privados.

Comando opcional de desarrollo:

```sh
node --test tests/*.test.cjs tests/*.test.mjs
```

## Recorrido de navegador

Se probó Chromium con la aplicación abierta por `file://` y un conector HTTP local real. El proveedor externo se simuló con la estructura del JSON compartido. No se utilizaron credenciales reales ni se descargaron pedidos reales.

Se comprobó el recorrido anterior: contraseña incorrecta, conexión manual, preflight desde archivo local, paginación, búsqueda en página, cliente escapado, detalle por ID, revisión, reparto 2 + 1, responsable, impresión PDF, respaldo sin credenciales, repetidos, detalle JSON, cantidad e ID inválidos, vencimiento, móvil y autollenado manual.

Se añadió un recorrido de la conexión automática, con permisos predeterminados de Chromium: el personal captura solo el ID, no se descarga antes un listado, la cuenta permanece en el conector, la hoja toma al responsable de sesión y reparte existencias 2 + 1. Incluye repetidos sin otra consulta ni reserva, token vencido, renovación tras 401, 404 sin reautenticar, ID incorrecto, listado conservado, 401 persistente acotado y pantalla a 390 px. Se comprobó que cuenta, contraseña y Bearer no aparecen en las solicitudes del navegador, almacenamiento local ni respaldo.

La impresión del ejemplo ocupa una página A4 horizontal. Se inspeccionó la interfaz de escritorio y móvil sin desbordamiento horizontal de la página.

## Datos y persistencia

Las escrituras usan transacciones IndexedDB. La importación guarda hoja, referencia, índice externo y reservas como una sola operación. Las hojas comprueban su versión al modificarse. El inventario conserva los 128 bloques por clave y los listados paginados.

El inventario original se conserva sin modificar. No hay usuarios, firmas, pedidos, tokens ni sesiones de prueba precargados en el estado inicial del paquete. Las pruebas contienen únicamente datos de ejemplo.

El inventario, las hojas y los usuarios continúan siendo locales al navegador. El conector solo transporta las consultas de la API; no crea una base compartida entre computadoras. La apertura de la operación local sigue siendo index.html. Para consultar la API mediante el conector se requiere Node.js 20 o posterior; no requiere Python ni paquetes npm.

## Alcance de la comprobación real

Las comprobaciones sin credenciales del servicio real confirmaron POST y validación de username / password en autenticación, y GET con token requerido en el listado. La autenticación y lectura de pedidos reales se validarán al configurar una cuenta válida en el conector o en la conexión manual.

Los campos, seguridad del conector y límites de la integración se describen en [API_PEDIDOS.md](API_PEDIDOS.md).

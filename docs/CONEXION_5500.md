# Pedidos desde Live Server · 3.7.2

El conector de pedidos aceptaba el archivo local y su propia página del puerto 4174, pero rechazaba las solicitudes del sistema abierto en el puerto 5500. Chrome bloqueaba esa respuesta y mostraba «No se pudo contactar al conector».

Esta versión permite exactamente `http://127.0.0.1:5500` y `http://localhost:5500`, además de los orígenes que ya admitía. Las consultas siguen pasando por el conector en `http://127.0.0.1:4174/`. La autenticación y los permisos de las rutas se conservan.

## Actualizar la instalación existente

1. Detén el conector anterior con Ctrl+C. Si el recuperador de administrador sigue abierto, termínalo también con Ctrl+C.
2. Conserva funcionando Live Server en el puerto 5500.
3. Copia `actualizar-conexion-5500-3-7-2.mjs` junto a `index.html` y ejecuta:

```bash
cd "/Users/papu/Documents/Noventia/SistemaPickeo/DasboardP"
node actualizar-conexion-5500-3-7-2.mjs
node conector/iniciar.mjs --no-open
```

4. Vuelve a `http://127.0.0.1:5500/index.html` en el mismo perfil de Chrome. Recarga la página, abre **Cargar pedidos → Pedidos de la API** y consulta el ID o folio completo.
5. Mantén abiertas la Terminal del conector y la de tu servidor local mientras consultas pedidos.

`--no-open` enciende el conector y permite continuar en la pestaña existente. El inicio habitual sin esta opción conserva la apertura del archivo local en Mac.

La actualización respalda los archivos anteriores en `respaldo-conexion-5500-3_7_2-…`. No modifica `conector/configuracion.local.json` ni `data/inventario.json`; no escribe en la base del navegador. Repetirla sobre los mismos archivos no genera otro respaldo.

Usa la misma dirección completa y perfil de Chrome de antes. `localhost` y `127.0.0.1` tienen almacenamientos separados, al igual que los distintos puertos y la apertura como archivo.

## Si persiste el mensaje

Comprueba que la Terminal indique **Versión 3.7.2** y que se mantenga abierta. En **Configuración de la API**, utiliza modo **Conector**, dirección `http://127.0.0.1:4174/` y ruta `orders/{id}`. Si Chrome pide permiso para acceder a la red local al realizar la consulta, permite el acceso desde el sistema al conector de tu equipo.

La cuenta de la API se conserva en la configuración privada del conector. Los usuarios del picking tienen sus propias contraseñas locales. El inicio de sesión del picking no enciende el conector.

## Validación de esta corrección

- 228 pruebas automáticas de reglas, acceso, API y conector aprobadas, incluidas las nuevas comprobaciones de origen 5500 y rechazo de orígenes ajenos.
- 5 pruebas del actualizador: respaldo, conservación de archivos privados, segunda ejecución sin cambios, rechazo de enlaces externos y bloqueo durante una recuperación de administrador.
- Prueba en Chrome con la aplicación en 5500 y el conector en 4174: reproduce el error anterior, actualiza, conserva datos y sesión, consulta por ID y folio y genera hojas con ubicación y caja del JSON. También verifica que una segunda consulta abra la hoja existente sin otra reserva y que `--no-open` permita arrancar y cerrar el servicio.

Estas verificaciones utilizan cuentas y pedidos simulados. La consulta a pedidos reales depende de la configuración privada que ya existe en el equipo.

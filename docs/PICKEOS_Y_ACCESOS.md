# Pickeos, responsables y contraseñas · 3.7.7

## Cerrar un pedido de un picker sin cuenta

1. Inicia sesión como **Jefe de almacén** (jefe de inventario) o **Administrador**. Abre el folio desde **Pedidos** o **Hojas de trabajo**.
2. Pulsa **Finalizar pedido**. Está disponible en pedidos asignados **Por iniciar**, **En curso** y **En pausa**, aunque el responsable no tenga acceso al sistema. Las cantidades que ya se guardaron aparecen en el formulario.
3. Si verificaste el surtido completo y todas las piezas tienen reserva, pulsa **Marcar todo surtido**. Si faltan piezas, captura lo que se surtió de cada ubicación y caja, escribe `0` donde no se surtió e indica el motivo. Si hay piezas sin reserva y el pedido sigue por iniciar, puedes corregir el inventario y **Recalcular ubicaciones** antes de cerrar.
4. Marca la confirmación y pulsa **Finalizar como completado** o **Cerrar con faltantes**, según las cantidades capturadas.

Se descuentan las piezas surtidas y se liberan las reservas restantes. El pedido se conserva a nombre del picker asignado; la bitácora registra quién hizo el cierre. Una hoja cerrada sin iniciar el cronómetro suma a los totales del responsable y figura sin tiempo registrado en Rendimiento.

## Capturar y cerrar con una cuenta de picker

1. Desde **Usuarios y organigrama**, el administrador edita a la persona, selecciona el perfil **Picker** y marca **Habilitar inicio de sesión para este usuario**. Guarda su usuario y contraseña. Las cuentas y hojas se guardan en el mismo navegador y perfil; los equipos no comparten los pedidos de forma automática.
2. El picker inicia sesión, abre su folio, pulsa **Iniciar pickeo** y captura la cantidad surtida por fila en **Pickeado**. La cantidad se guarda al pulsar Enter o salir del campo.
3. Si lo cierra el picker, pulsa **Finalizar con éxito** cuando todas las cantidades estén guardadas o **Cerrar con faltantes**. Si lo cierra el jefe, el picker pulsa **Pausar** después de guardar las cantidades. El jefe abre el mismo folio, pulsa **Finalizar pedido** y revisa las cantidades guardadas antes de confirmar.

Después del cierre, el jefe de almacén configurado puede pulsar **Revisar y firmar hoja**. La firma se registra sobre la versión cerrada.

## Eliminar un pickeo que no se inició

En la hoja **Por iniciar**, pulsa **Eliminar pickeo** y confirma la casilla. Puedes escribir un motivo; si lo dejas vacío, se guarda **Eliminado antes de iniciar**.

La hoja deja de aparecer entre los pedidos abiertos y se liberan sus reservas. El historial conserva su estado **Cancelado**, fecha, motivo y observaciones. No se descuenta inventario físico al eliminar un pickeo sin iniciar.

Para levantarlo otra vez:

1. Si es un pedido de API, consulta nuevamente su ID o folio. También puedes abrir el cancelado y pulsar **Generar nuevamente**.
2. El sistema indica que se canceló antes de iniciar y pregunta si deseas continuar. Administración puede elegir al responsable del nuevo pickeo.
3. Si confirmas, se genera un nuevo intento con el mismo pedido y las existencias disponibles en ese momento. Para la API se vuelve a consultar el detalle actual; para una captura local se reutilizan los productos y cantidades de la hoja cancelada.
4. Si no confirmas, no se crea ni se reserva nada nuevo.

Los intentos se identifican como **Intento 1**, **Intento 2**, etc. El cancelado conserva un enlace al nuevo pickeo, y el nuevo indica la cancelación anterior. La impresión y el CSV incluyen esta referencia. Buscar nuevamente el pedido por ID o folio lleva al intento más reciente.

Un pickeo que ya se inició, completó o cerró con faltantes no se puede repetir por este mecanismo. Así se evita registrar dos veces una salida de inventario o atribuir el trabajo a otra persona. En las hojas de trabajo se conserva el historial de los pedidos asignados; un nuevo intento puede asignarse como una nueva hoja o añadirse al documento en preparación.

## Eliminar varios pickeos

1. Inicia sesión como **Administrador** (super admin) o **Jefe de almacén** (jefe de inventario).
2. Abre **Pedidos → Eliminar varios pickeos**. Marca los que quieras quitar o usa **Seleccionar página**.
3. Pulsa **Eliminar selección**. Revisa los folios, escribe un motivo si lo necesitas y confirma.

Puedes seleccionar hasta 100 pickeos **Por iniciar**, incluidos los asignados a hojas de trabajo. Si alguno inició o cambió desde que se seleccionó, la operación se rechaza completa y se puede actualizar la lista antes de volver a seleccionar. Los pickeos en curso, pausados o cerrados se conservan.

La eliminación los mueve a **Cancelados**, libera sus reservas sin descontar existencias y registra a la persona que confirmó la acción. Los folios conservan notas e historial, y pueden generarse nuevamente mediante el flujo de reintentos. Esta opción requiere sesión de un perfil autorizado; no está disponible en el modo sin sesión.

## Elegir y cambiar al responsable

Administración y jefatura pueden elegir a una persona activa al cargar el pedido. En una hoja individual **Por iniciar**, pulsa **Cambiar responsable** para reasignarla. Un picker con sesión conserva la asignación a su propio usuario.

Para reasignar una hoja de trabajo completa, abre **Hojas de trabajo**, entra al documento y pulsa **Cambiar responsable**. Todos sus pedidos deben estar **Por iniciar**. El cambio se guarda para todo el documento en una operación y conserva las reservas, las cantidades y las observaciones. Si alguno ya comenzó o cambió en otra pestaña, la operación se rechaza y pide actualizar la vista.

El documento y los pedidos muestran al nuevo responsable. Las operaciones se registran en la bitácora; la persona que administra la asignación se distingue de quien realizará el pickeo.

## Restablecer la contraseña de una persona

1. Inicia sesión con un perfil de **Administrador**.
2. Abre **Usuarios y organigrama**.
3. En la fila de la persona, pulsa **Restablecer contraseña**. Se muestra para cuentas activas con acceso habilitado.
4. Escribe y confirma una contraseña nueva de entre 8 y 128 caracteres.

La contraseña anterior deja de funcionar. Las sesiones anteriores pierden su identificación de usuario y deberán iniciar nuevamente; el modo temporal sin sesión conserva sus permisos opcionales. El nombre, perfil, superior y pedidos de la persona se conservan. Si restableces la contraseña de tu propia cuenta administrativa por esta opción, debes entrar de nuevo con la nueva.

No se muestran contraseñas anteriores. Las contraseñas se guardan con PBKDF2-SHA256 y una sal nueva; no se incluyen en texto en respaldos, respuestas o bitácora.

## Cambiar tu propia contraseña

Con sesión activa, pulsa **Mi contraseña** en la barra superior. Escribe tu contraseña actual, la nueva y su confirmación. Tu sesión actual continúa; las otras sesiones de esa cuenta deberán entrar con la nueva contraseña.

**Olvidé mi contraseña**, en el inicio de sesión, explica cómo solicitar el restablecimiento a administración. Esta versión utiliza cuentas locales del navegador; la recuperación mediante correo se incorporará al conectar la base de usuarios. Las contraseñas de usuarios son independientes de la cuenta técnica de la API de pedidos.

## Actualizar

Reemplaza `activar-pedidos-automaticos.mjs` junto a `index.html` y ejecuta:

```bash
cd "/Users/papu/Documents/Noventia/SistemaPickeo/DasboardP"
node activar-pedidos-automaticos.mjs --solo-actualizar
```

Recarga tu pestaña del sistema. Se conservan el inventario, las cuentas y las hojas guardadas. Este modo no requiere reiniciar el conector.

# Hojas de trabajo por persona · 3.7.7

Reúne los productos de varios pedidos en una sola lista por persona, ordenada por ubicación, caja y clave. Cada pedido conserva sus productos, ubicaciones, cajas, cantidades, reservas, observaciones, tiempo activo y firma del jefe de almacén.

## Asignar pedidos que ya están cargados

1. Abre **Pedidos** y selecciona las casillas de los pedidos **Por iniciar** que aún no estén agrupados. La selección se conserva al cambiar de página; puedes usar **Seleccionar página** para marcar los de la página actual. Se admiten hasta 100 por documento.
2. Pulsa **Asignar selección a una persona** y elige al responsable activo.
3. Si vas a añadir otros, marca **Quiero seguir añadiendo pedidos antes de imprimir**. Pulsa **Crear hoja de trabajo**.
4. Desde **Hojas de trabajo** abre el documento para consultar el avance, preparar cada pedido y descargarlo.

## Seguir agregando mientras consultas pedidos

Al generar un pedido desde API, captura manual, texto o archivo se pregunta **¿Quieres asignar más pedidos a una misma persona?**. Al responder **Sí**, elige a la persona y el pedido guardado inicia una hoja de trabajo. Los siguientes pedidos se incorporan al mismo documento; una franja muestra el folio, la persona y el total.

Después de cada carga se pregunta si deseas añadir otro. Pulsa **Ver documento** cuando termines. Puedes volver a **Agregar pedidos** posteriormente. Si el pedido de API ya está cargado, se utiliza la hoja existente: se pide confirmar su incorporación cuando todavía esté por iniciar, o se avisa que ya está incluido. No se vuelve a importar ni a reservar.

Para incorporar pedidos que ya existían, usa **Elegir pedidos ya cargados** desde la franja o selecciona sus casillas en **Pedidos**. Si hay una hoja en preparación, la selección se añadirá a esa hoja, con su misma persona responsable.

## Avance de la persona

- **Asignados:** todos los pedidos incluidos en el documento.
- **Completados:** cerrados con todas sus piezas pickeadas.
- **Pendientes:** por iniciar, en curso o en pausa.
- **Con faltantes:** cerrados sin completar las piezas; no cuentan como éxito.
- **Cancelados:** conservados para consulta; no cuentan como completados.

Estos cuatro estados de avance suman el total asignado. El apartado **Avance por pedido** conserva estados, piezas pickeadas/solicitadas, piezas sin pickear y tiempos. El folio de cada fila abre su pedido. Las piezas sin pickear de los cancelados se conservan como dato histórico, no como una nueva reserva.

Abre cada folio para registrar y cerrar su pickeo. Jefatura o administración puede usar **Finalizar pedido** aunque el responsable trabaje en papel. Si verificó todas las piezas y tienen reserva, **Marcar todo surtido** llena las cantidades por ubicación y caja antes de la confirmación. Un picker con cuenta puede iniciar, capturar y cerrar o pausar para que el jefe cierre con las cantidades guardadas. Se mantiene un solo pedido en curso por persona. El avance se actualiza al volver al documento. Consulta [Pickeos y accesos](PICKEOS_Y_ACCESOS.md).

## Imprimir o descargar la lista

**Imprimir lista / PDF** empieza directamente con los productos de la hoja en una tabla. Muestra ubicación, caja, clave, producto, folio y cantidad solicitada. En **Pickeo** cada fila tiene un cuadro vacío para escribir la cantidad surtida a mano. Si caben en una página, esa es toda la impresión; una lista más larga continúa con la misma tabla y repite la cabecera.

El recorrido respeta las ubicaciones prioritarias de Configuración. Los productos sin ubicación quedan al final. Cada fila conserva su folio y su cantidad, incluso cuando la misma clave y caja aparecen en otros pedidos. Los pickeos cancelados quedan en el historial de la hoja y se omiten en la impresión. La pantalla conserva las cantidades, estados y notas.

Elige **Guardar como PDF** en el diálogo de impresión para guardar el documento. Las firmas de almacén se pueden consultar al abrir el folio correspondiente.

**Descargar CSV** exporta una tabla con los mismos productos en el mismo orden, más los datos de avance y observaciones de cada fila.

## Responsables y datos

Administración y jefatura pueden asignar la selección a una persona activa. Un picker con sesión solo puede asignársela a sí mismo. En el modo temporal sin sesión se permite elegir a la persona. El responsable se conserva para todo el documento; los pedidos agrupados no se reasignan individualmente. Desde 3.7.1, administración y jefatura pueden cambiarlo para todo el documento si sus pedidos todavía están por iniciar. Para iniciar el pickeo con sesión, debe entrar la persona asignada.

Agrupar pedidos existentes no vuelve a reservar ni descuenta existencias. Añadir un pedido nuevo guarda su pertenencia al documento junto con sus reservas en una operación. Los cambios de versión evitan que dos pestañas asignen o creen datos parcialmente. Una hoja de trabajo puede incluir pedidos con ubicaciones pendientes, conforme a las reglas de inventario existentes.

Las hojas de trabajo se incluyen en el respaldo local. Los respaldos anteriores sin agrupaciones siguen siendo compatibles. El actualizador conserva la configuración privada de la API, el inventario original y los datos del navegador.

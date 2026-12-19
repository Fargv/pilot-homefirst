# Lunchfy · Validación de compras y planificación del 19 de diciembre

Base de esta ronda en dev, 72d2642. Se han usado datos de prueba aislados en MongoDB y el frontend compilado en Chromium. No se han incluido fotos ni credenciales en el repositorio.

## Qué se ha comprobado

| Incidencias | Resultado y alcance |
| --- | --- |
| #47, #48 | Desmarcar el último artículo conserva el gasto confirmado de 14,11 €. Dos cierres simultáneos solo registran una compra. Consultar una semana futura conserva el borrador actual. Dos clientes pueden abrir una lista heredada, obtener el mismo identificador y editarla. |
| #49 | Se conserva la cantidad manual al reconstruir la compra. Escalado de 600 g para cuatro personas a 900 g para seis y 300 g para dos. Un fallo de escritura provocado en MongoDB deja el menú guardado y la lista marcada para reconstruir. Dos reintentos no duplican productos. |
| #52 | Se elimina la segunda consulta a la última compra abierta. Se agrupan las consultas independientes. La lista se reinicia al cambiar de usuario u hogar. No se ha medido el rendimiento en red móvil real. |
| #53 | Chromium con service worker e IndexedDB. Siete productos, uno marcado sin red, recarga, reconexión, un único PUT y seis pendientes tras recargar. Comprobada la caducidad adelantando el reloj del navegador. API con otro usuario u hogar devuelve 403, conflicto con compra en curso devuelve 409 y repetir una operación aplicada conserva el resultado. |
| #8 | En Chromium con sesiones locales, el administrador DIOD entra desde Administración en Arquitectura y recarga correctamente. Un propietario sin DIOD recibe la denegación. Falta repetir con sesión de Clerk en DEV. |
| #9 | La prueba de consistencia confirma 105 Bites con las definiciones predeterminadas y 100 con 80 activos más la bienvenida. No se cambiaron saldos. |
| #54, #56 | Se revisó el flujo de ticket en Chromium. El resto de los criterios de publicación sigue abierto. |

## Cómo repetir la prueba del ticket

1. En un hogar con presupuesto habilitado, marcar un producto de siete y pulsar «Terminar compra».
2. En móvil, elegir «Hacer foto del ticket». Encuadrar el nombre y el total, cerrar con Escape y volver a abrir. Si falta cámara, elegir una foto. En ordenador usar «Subir foto del ticket».
3. Comprobar el progreso, el resumen y los campos editables. Pulsar «Volver a la lista» y recargar. La compra sigue abierta. «Cerrar sin importe» permite terminar sin registrar un total.
4. Guardar la compra con importe y recargar. Comprobar seis productos pendientes y el gasto en Comprado. La petición de cierre solo contiene storeId y amount. Crear un supermercado nuevo requiere su propia petición.

Se leyó Aldi por 43,08 € y Mercadona por 14,11 € desde archivo. También se reprodujo la foto de Mercadona como fuente de vídeo de Chromium para comprobar la captura, el recorte, el OCR y el guardado. No se usó una cámara física. No hubo desbordamiento horizontal en el resumen a 320, 390, 768 y 1280 px.

## Verificaciones y límites

Lint y build correctos. Pasaron 46 pruebas del frontend, 182 del backend y 10 de integración con MongoDB local. La auditoría de dependencias de ejecución de raíz, frontend y backend no informó de vulnerabilidades conocidas.

Antes de publicar quedan las comprobaciones en dispositivos físicos, Web Push con la PWA cerrada, flujos reales de Clerk y Stripe de prueba, revisión de alérgenos y recetas antiguas y los datos legales pendientes del titular. Este informe no certifica el resto del backlog ni autoriza un despliegue en producción.

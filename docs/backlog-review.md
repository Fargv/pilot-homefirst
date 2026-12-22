# Lunchfy · Revisión del 18 de diciembre de 2026

Rama `feature/lunchfy-backlog` sobre `dev` en 467095e. Revisión de las 24 incidencias abiertas. La evidencia es local, con un hogar de prueba y una réplica temporal de MongoDB 7. El informe no certifica producción ni cambia el estado de GitHub.

## P0 · Datos y permisos

- #50. Se comprueba la firma y el usuario de los tokens antiguos. Se rechazan perfiles sin acceso. El calendario conserva su permiso de propietario. La edición compartida sigue permitida a administración y propietario según los controles actuales. Pendientes de confirmar la política definitiva, revocación y retirada del acceso antiguo con Clerk.
- #51. Ajustes administrativos de Bites con operación idempotente, historial y saldo en una transacción. Prueba de carrera, reenvío, techo y retirada. Requiere réplica y transacciones en el entorno de destino. Quedan la conciliación histórica y la validación externa de Stripe y sus webhooks.
- #28. Los 13 packs locales contienen 172 platos con raciones, 124 con tiempo estimado positivo y 1.014 de 1.173 líneas con cantidad numérica y unidad. Ninguna ficha tiene el campo de personalización verificado. El comando de revisión genera 172 propuestas derivadas, sin escribir en la base ni en los packs. Faltan evidencias sobre ingredientes, derivados, dietas, alérgenos, equipos, conservación y recalentado. Una restricción estricta sin evidencia excluye la propuesta. Evitar palabras solo expresa gustos.

## P1 · Tareas familiares

- #26 y #27. El recorrido cubre perfil, hogar, catálogo, comensales, menú, turnos y lista. Las pruebas HTTP de integración cubren permisos y persistencia de los cambios principales. Siguen abiertos los controles externos descritos aquí.
- #29 y #30. Ajustes individuales y compartidos de gustos, palabras, utensilios y tiempo. El generador usa comensales, disponibilidad, favoritos y filtros. Las menciones de equipos dependen del texto disponible. Falta perfilar invitados sin cuenta, integrar preferencias de sobras y validar el calendario completo en DEV.
- #31. Se conserva el borrador y el alta por fases de dev. Añadido resumen con vuelta al perfil. Pendientes la experiencia de una pregunta por pantalla, generación inicial completa desde el alta y pruebas con invitaciones reales de Clerk.
- #32. Se ordenan candidatos, se evita repetir, se explican motivos y se distribuyen turnos. No hay optimización global de coste, desperdicio o aprovechamiento.
- #33 y #49. Las raciones de sobras de la misma semana aumentan el plato principal de origen sin multiplicar la guarnición. Protección si se intenta borrar el origen. Probados los cambios de comensales, reserva y cancelación. Se mantienen los rendimientos al instalar recetas. Falta enlazar inventario entre semanas y revisar packs ya instalados sin raciones. No se ha migrado ningún hogar.
- #34. Vencimientos persistentes y trabajador de avisos con revisiones, cancelación y reclamación atómica. Dos procesos no reclaman el mismo aviso. Falta probar reinicios reales de Render, entrega con VAPID, múltiples dispositivos y PWA cerrada. La entrega puede perderse si el proceso se interrumpe tras reclamar el aviso. Validar índices de vencimiento y caducidad antes de activar el servicio.
- #48. Contador atómico y actualizaciones visuales en orden. Prueba de 12 incrementos y aislamiento del hogar. El número de apariciones y la cantidad física son conceptos distintos. Queda probar edición simultánea con reconstrucción de una lista grande.
- #52 y #53. Caché por usuario y hogar, cargas en paralelo, cancelación, tiempo de espera y un reintento de lectura de sesión. Copia local voluntaria sin credenciales que permite marcar productos sin red. Se limita la lectura a 24 horas desde la copia y se depura al actualizar. No es un borrado físico programado. Una persona con acceso al navegador puede ver la copia. Falta comprobar conflictos entre dispositivos, expiración real, actualizaciones de PWA y rendimiento con redes móviles lentas. Editar cantidades o confirmar gastos requiere conexión.

## P2 y P3 · Interfaz y evolución

- #47 y #45. Selector de comidas y cenas con iconos, fondo uniforme, flechas de teclado, controles de compra compactos y origen desplegable. Comprobados el visor de receta y las filas con datos. Repetir el editor completo con nombres largos y teclado virtual en dispositivos físicos.
- #54 y #55. Se conserva el trabajo de dev en gestos, confirmación y favoritos. Se ajustan las transiciones, los selectores y la reducción de movimiento. No se activa la inclinación descartada. Quedan el catálogo de patrones, pruebas con lector de pantalla y mediciones de latencia. Las propuestas sin valoración siguen pendientes.
- #35. Interfaz para ofertas, coste consumido, paquetes, sobrante y gasto registrado. Sin proveedor comercial conectado ni precios inventados.
- #40. Trabajo transversal de planificación, compra, cocina, errores y diseño. Sigue siendo una iniciativa abierta hasta superar las pruebas externas.
- #6, #8 y #9. Correcciones anteriores documentadas en release-audit.md. Se mantienen las pruebas de índices y objetivos de Bites. Falta repetir con la sesión DIOD real, comprobar las cifras de DEV y renovar la auditoría de dependencias antes de publicar.

## Verificación y puesta en marcha

- Desde la raíz, `npm run lint`. En frontend, `npm test` con 39 pruebas y `npm run build`. En backend, `npm test` con 177 pruebas. Todas pasaron.
- En backend, `NODE_ENV=test TEST_MONGO_PORT=27183 node --test integration/*.mjs` con réplica local de pruebas, configuración de test y secreto efímero. Cuatro comprobaciones correctas, incluida la subprueba de avisos. Nunca apuntar las pruebas a las bases de los hogares.
- En backend, `node scripts/audit-personalization-coverage.mjs --review` reproduce la propuesta de fichas del ZIP.
- Chromium con frontend compilado y API local. Portada a 360, 390, 768 y 1366 px, vídeo y Escape. Menú y compra a 360, 390, 430, 768 y 1280 px. Búsqueda, programación de pollo, receta, lista, marca sin red, recarga y vuelta al servidor. En una repetición falló la recuperación de sesión. Tras corregirla se interrumpió deliberadamente la primera lectura de sesión y se verificó la sincronización automática. La interrupción forzada genera un error de red esperado en la consola.
- Antes de publicar, probar en DEV con el backend compatible, verificar permisos, índices y transacciones, luego Clerk, Stripe y Web Push. Después completar catálogo, pruebas en dispositivo y rendimiento. No se han publicado estos cambios.

# HomeFirst · Auditoría de entrega del 17 de diciembre de 2026

Base dev b6da2fb. Se conserva la marca Lunchfy de las pantallas actuales. Candidato para QA integrada en DEV. La publicación continúa pendiente.

## Alcance e inventario priorizado

Revisión de README, PRODUCT, DESIGN, REDESIGN_PLAN, AUTH_MIGRATION_PLAN, documentación de ambos niveles, scripts, árboles de código, rutas, estilos, pruebas y 15 incidencias abiertas. La cobertura de navegador se indica por separado. El inventario distingue comprobaciones locales de servicios externos.

| Prioridad | Área y hallazgo | Resultado y cobertura |
|---|---|---|
| P0 | JWT antiguo podía conservar permisos. El login clásico recalculaba DIOD por correo. | El servidor usa los permisos y el hogar vigentes. El login respeta el rol almacenado. Se probó acceso permitido y denegado. Antes del despliegue hay que comprobar que los administradores legítimos tengan el rol guardado. |
| P0 | Se podía aceptar un cambio sin plan. Dos respuestas podían competir. | Validación de hogar, participantes y asignaciones, transacción de plan, decisión y auditoría. Sin plan se devuelve 409. Prueba de carrera sobre HTTP. Se requiere MongoDB con transacciones, como Atlas o un replica set local. El contrato por fecha cubre comidas. Los intercambios separados para cenas siguen pendientes. |
| P0 | Compra optimista, estado de otro hogar y productos con el mismo ingrediente | Caché acotada al contexto, escrituras en cola, identificación opcional por itemId compatible con clientes previos. Se comprobó persistencia al recargar. Falta simular ediciones simultáneas desde dos dispositivos y cortes prolongados. |
| P0 | STAB-002, índice redundante y dependencias con avisos | Eliminada la declaración duplicada sin migrar índices de usuarios. Actualización de paquetes y locks. Se retiró nodemailer sin referencias. npm audit pasó de 18 avisos en frontend y 11 en backend a cero en las tres carpetas al comprobarlo. |
| P1 | Semana vacía, enlace de semana que retenía la fecha, navegación durante peticiones | Elección manual o sugerencia según plan, URL sincronizada y protección ante respuestas antiguas. Fechas locales y tests de calendario. Se oculta el borrado en semanas vacías. |
| P1 | Cambios sin recorrido visible | Menú de usuario, selección de turnos, bandeja, estado vacío y reintento. Dos sesiones completaron la aceptación. |
| P1 | Compra en carga permanente y errores de sesión transitorios | Reintento, cancelación de consultas obsoletas, errores de red y respuesta inválida diferenciados. Conservación de sesión ante fallos transitorios. La integración externa de Clerk queda pendiente. |
| P1 | BUG-002 y BUG-003 | Arquitectura abrió como DIOD local y denegó al miembro. No se reprodujo el incidente original con Clerk. Los Bites computan objetivos activos y recompensas concedidas por separado. Ningún ajuste de saldos históricos. |
| P1 | Onboarding, recetas y cocina | El alta inicial del plato de pollo incluye pasos y temporizadores. Se respetaron recetas existentes. Falta recorrer la experiencia visual completa con alta externa. |
| P2 | SHOP-UX-001, desbordamientos y teclado | Filas coherentes en ingredientes vinculados y libres, raciones y tiempos etiquetados, foco y Escape en diálogos compartidos. Verificación de anchos indicada abajo. |
| P2 | Catálogo, platos, tema y compra | Recuperación de búsqueda vacía, comprobación antes de eliminar platos, cantidades y origen desglosado, tema antes de pintar, textos en español. |
| P2 | PWA, rendimiento y metadatos | Fuente local, zoom habilitado, manifest y destinos internos de push, importación única de animaciones. Sin mediciones de Core Web Vitals ni certificación SEO, WCAG AA o de instalación en iOS. |
| P2 | Mantenimiento | Retirados un bloque desactivado del planificador con una referencia inexistente y lógica de categoría sin uso. ESLint comprueba referencias, claves duplicadas y código inalcanzable. La hoja de estilos global y las páginas de administración y ajustes siguen siendo extensas. |

## Evidencia reproducible

Con Node 24.24.0, instalar con npm ci en raíz, frontend y backend. Ejecutar por separado desde la raíz.

```sh
npm run lint
npm --prefix frontend test
npm --prefix frontend run build
npm --prefix backend test
npm audit
npm --prefix frontend audit
npm --prefix backend audit
```

Resultado local de 36 pruebas frontend y 170 backend, todas correctas. El descubrimiento del backend se limita a las pruebas de src para evitar ejecutar scripts operativos. La prueba adicional de integración pasó con MongoDB 7.0.14 en un replica set temporal de un nodo. Para repetirla, usar una instancia local desechable ya inicializada, un JWT_SECRET de prueba efímero y NODE_ENV=test. En backend ejecutar `node --test integration/swaps.mjs` con TEST_MONGO_PORT apuntando al puerto local. La prueba crea y elimina exclusivamente su propia base aleatoria. Incluye 401, 403, 404, 409, solicitudes simultáneas y persistencia de decisión y plan.

### Recorridos de navegador

Chromium automatizado con zona Europe/Madrid, servidor Vite y API locales, datos de prueba aislados en MongoDB y sesiones firmadas por la aplicación. No se sustituyeron respuestas HTTP. Los recorridos son verificaciones de esta ejecución, fuera de la suite npm.

1. Crear un plato, añadir un ingrediente largo, 450 g y Comprar. Medir el modal a 320, 375, 390, 768 y 1280 px. No hubo desbordamiento horizontal en contenedores medidos. Escape devolvió el foco a Nuevo plato.
2. Recargar, programar el plato y comprobar 450 g en la lista. Añadir tomate y zanahoria, marcar ambos y recargar la pestaña Comprado.
3. Enviar una solicitud a 320 px y aceptarla en la cuenta destinataria a 768 px. Recargar la primera cuenta. Abrir Arquitectura con y sin rol global.
4. Abrir la semana del 21 de diciembre a 390 px, navegar al 28, crear manualmente y recargar. Volver al 21 y generar el menú Pro.

## Pendientes por impacto

1. **Antes de producción.** Ejecutar en DEV login, logout, recuperación y cambio de hogar con Clerk, especialmente DIOD. Probar Basic, Pro, vencimiento, webhook y reintento con Stripe de pruebas. No se disponía de esas credenciales en el entorno aislado. Verificar Node compatible, réplica Mongo y migraciones históricas en una copia. Evitar ejecutar scripts administrativos incompletos de creación de DIOD o migración de hogares.
2. **Datos y planificación.** DATA-001 detectó 172 platos de 13 packs sin metadatos de personalización válidos. La auditoría de ingredientes con los platos iniciales incluyó 177 platos y 302 coincidencias para revisión manual. Validar editorialmente antes de recomendar por alergias. Continuar PREF-001, PLAN-001 y PLAN-002 sobre datos revisados. La generación semanal existente no garantiza restricciones médicas.
3. **Cocina y continuidad.** Completar COOK-001 con entrega push programada y prueba de PWA cerrada en dispositivo, permisos y claves VAPID de DEV. Probar recordatorios, invitaciones por correo, onboarding visual ONB-001 y retos semanales completos. Quedan LEFT-001 para sobras y SHOP-001 para proveedores de precios.
4. **Calidad transversal.** Revisar pantallas restantes de perfil, ajustes, suscripción, administración y bienvenida en Safari y Android. Validar lector de pantalla, contraste y objetivos táctiles de 44 px en todas las variantes. Incorporar los recorridos de navegador a CI, revisar estados offline, respuestas 500 y medir rendimiento con un hogar grande.

No se desplegó, modificó producción, ejecutó una migración externa ni escribió ningún archivo de entorno. Los criterios globales de lanzamiento siguen abiertos.

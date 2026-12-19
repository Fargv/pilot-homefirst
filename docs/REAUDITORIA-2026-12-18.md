# Lunchfy · Revisión del 18 de diciembre de 2026

Base de revisión en GitHub para dev, 912dc89. Pruebas locales sobre datos aislados. Producción y configuración de Clerk sin cambios.

## Actualización del 19 de diciembre de 2026

El lector de tickets se usa únicamente al terminar una compra. Rellena el supermercado y el total, que se pueden corregir antes de guardar. La lista se marca a mano. Se ha retirado el cotejo de artículos y la lectura de fecha para el formulario. La fecha del QR solo se valida internamente. El cierre envía únicamente storeId y amount. Se conserva la compatibilidad con los registros anteriores.

En la prueba de Chromium con MongoDB local había un artículo marcado de siete. Tras escanear Aldi y Mercadona y guardar Mercadona por 14,11 €, los seis restantes seguían pendientes al recargar. Comprobados anchos de 320, 390, 768 y 1280 píxeles. La versión actual supera 45 pruebas de frontend, 181 de backend y cuatro de integración.

El resto del informe describe la versión del 18 de diciembre. Las asociaciones de productos, el alta en despensa, la fecha del ticket y adjuntar la foto han quedado fuera del alcance del lector.

## Qué se ha comprobado

| Prioridad | Área y archivos principales | Cambio y evidencia |
| --- | --- | --- |
| P0 | routes/auth.js, weekPlanService.js, shoppingService.js, recipeScaling.js, ingredientQuantities.js | La primera semana se generaba antes de guardar al propietario. Ahora se guarda primero. Se preservan exclusiones explícitas. Pruebas de cantidades para 1, 2 y 4 personas y de actualización del menú y la compra en MongoDB. |
| P1 | WeekPage.jsx, WeekDayTabs.jsx | Fin de semana accesible, edición de fechas pasadas explícita y explicación de las cenas. Se conservó la acción de fin de semana existente. Ruta abierta en Chromium. |
| P1 | LegalPage.jsx, LandingPage.jsx y las dos copias de los documentos legales | Plan gratuito e importación variable. No se encontró el rango fijo de platos que indicaba la auditoría. Faltan datos del titular para publicar. |
| P1 | CatalogPage.jsx, catalogDisplay.js | Diferencia entre pago directo y recarga. Comprobación automática del cálculo con lotes activos y del filtrado de afirmaciones de salud. Sin compras reales. |
| P1 | routes/household.js, routes/weeks.js, DishesPage.jsx, MenuChoices.jsx | Favoritos compartidos y restricciones personales. Pruebas con dos miembros y rechazo de un ámbito incorrecto. Se excluyen opciones sin verificación cuando hay restricciones estrictas. |
| P2 | appThemes.js, guidedTourSteps.js, SettingsPage.jsx, alternatives.js | Traducción de los temas y ajustes de la guía. Prueba de deduplicación. Existen tres motivos de cambio en el código revisado. |
| P1 | ClerkAuthPage.jsx, ClerkOnboardingPage.jsx, age.js | Ya había validación temprana de invitaciones. Se aclaran fallos y se recuperan respuestas en la pestaña. Los documentos indicaban 16 años. Se prueba el día exacto en Madrid. En el año límite se solicita la fecha, solo se persiste el año. Se permite sumar personas sin cuenta la primera semana. |
| P2 | HoldConfirm.jsx, QuickActions.jsx, motion.js, Delayed.jsx | Confirmación mantenida de 900 ms con alternativa visible, posición del menú, retardos y accesos rápidos. Algunos controles ya existían. Queda una revisión manual de todos los gestos con tecnología asistiva. |
| P1 | ShoppingPage.jsx, ReceiptReader.jsx, receipt.js, receiptParser.js, PurchaseSession.js | Compra sin interrumpir, lectura local y revisión previa. Los resúmenes guardan la fecha opcional, el identificador de emisor y las asociaciones confirmadas. Se reutilizan las últimas 30 compras del hogar. La foto, la URL y el texto íntegro no se envían. |

## Verificación

- npm run lint en la raíz y npm run build en frontend. npm test en frontend y backend, con 44 y 181 pruebas superadas.
- Cuatro pruebas de integración mediante node --test integration/*.mjs en backend con MongoDB local aislado y réplica temporal. Incluyen permisos, favoritos, compra compartida, rechazo de fecha imposible y segundo cierre de una misma compra.
- Chromium local con API y base reales, cuenta de prueba Pro y sesión local. Se marcaron 15 productos sin avisos emergentes, se deshizo una marca, se recargó con siete comprados y se comprobó que «Ahora no» no reabría el formulario tras recargar. Se abrieron también Planificación, Mi Cocina y Configuración.
- En la compilación local con el primer ticket de Mercadona se propusieron los siete artículos presentes en una lista de quince preparada para la prueba. Se verificaron los siete tras guardar y recargar, con el importe y la fecha. Sin desbordamiento de página en la revisión a 320, 390, 768 y 1280 píxeles.

## Lectura local de las siete fotos

Tiempos de una pasada de Chromium en el entorno de desarrollo, desde la decodificación hasta la extracción del texto, sin incluir la revisión ni el guardado. Se usaron estas mismas fotos para ajustar las reglas.

| Foto | Importe reconocido | Fecha propuesta | Segundos |
| --- | ---: | --- | ---: |
| Mercadona | 14,11 € | 28/05/2025 | 2,46 |
| Carrefour Francia | 149,00 € | Sin fecha | 6,93 |
| Lidl | 30,51 € | Sin fecha | 7,28 |
| Aldi | 43,08 € | Sin fecha | 8,65 |
| Mercadona con poco contraste | 3,79 € | 13/07/2016 | 2,88 |
| Alcampo | 14,41 € | Sin fecha | 1,92 |
| Alcampo con devolución | 8,99 € | Sin fecha | 3,55 |

En Aldi el primer intento erró un céntimo. Una segunda lectura ante decimales cortados permitió contrastar efectivo y cambio. En tickets sin fecha reconocible el campo queda editable. La fecha del ticket no mueve la compra fuera de la semana de planificación seleccionada.

## Pendientes antes de publicar

1. TODO del titular. Completar nombre legal, NIF y domicilio. Confirmar tarifas y política comercial. Sin testimonios ni cifras inventados.
2. Verificar el alta completa con invitación y cuenta nuevas en Clerk Development, la recuperación, el borrado y los cobros de prueba. No se han modificado los controles de acceso.
3. Validar en un móvil real, con tickets nuevos y listas anteriores a la prueba. Falta un QR fiscal real. Las pruebas del analizador de URL no acreditan el escaneo óptico. No se garantiza el 80 % de productos ni el tiempo en móviles.
4. El lector compara con la lista pendiente. Quedan la búsqueda en toda Mi Cocina, el alta directa en despensa y el adjunto opcional. Se conservan los permisos existentes de presupuesto. Los artículos se guardan secuencialmente y un corte puede dejar una compra parcial abierta.
5. Revisar recetas heredadas sin raciones o con cantidades ambiguas en texto libre y completar información verificada de alérgenos. Los invitados iniciales se aplican a las comidas de la primera semana. Los efectos de movimiento de menor prioridad y la revisión WCAG integral quedan abiertos.

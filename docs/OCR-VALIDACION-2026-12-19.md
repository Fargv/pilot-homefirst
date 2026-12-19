# Validación del lector de tickets — 19/12/2026

El lector procesa fotos mediante Tesseract local. Se contrastan lecturas en escala de grises, resolución original y contraste adaptativo; se conserva únicamente supermercado e importe confirmados en el cierre de compra. Las estadísticas de calibración se almacenan en localStorage (contadores acotados por método y cadena conocida), sin datos de tickets ni identificadores. No se envían a backend ni se sincronizan entre dispositivos. Se pueden borrar desde el lector.

Prueba de imagen real: 13 fotografías facilitadas para QA, con el modelo español incluido en la aplicación, usando Tesseract nativo en local y las tres variantes de preprocesado equivalentes, seguido del analizador y la selección de resultados de la app. Es una comprobación offline (no una prueba de cámara física ni del motor WASM en Safari).
- 11/13 importes exactos.
- Eroski (63,89 €) y Aldi (20,52 €): sin importe reconocido, se solicita revisión manual. No se propone una cifra inventada.
- No se añaden fotografías, documentos originales o transcripciones completas al repositorio.

Las pruebas automatizadas cubren formatos nuevos, errores de OCR, pagos parciales, descuentos, revisión de importes contradictorios, aprendizaje y eliminación de estadísticas locales.

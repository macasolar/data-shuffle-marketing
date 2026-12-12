# presence-task v1

Escrito el 2026-12-12. Para el botón "Hazlo con IA" en las tareas de la guía
que no tienen campos de texto que redactar (las que sí los tienen usan
`presence-fields`). Recibe la misma entrada que `presence-fields` v2 (el portal
la arma con `draftInput`); `campos` suele ir vacío.

Devuelve `resumen`, `pasos` (personalizados, con dónde hacer clic), `textos`
(titulo y texto listos para pegar: una descripción, un mensaje para pedir
reseñas, un saludo de WhatsApp) y `faltan` (datos que el dueño debe dar).
El paso de salida se llama `write`, igual que en `presence-fields`.
Mismas reglas de datos: nada inventado, huecos marcados con `[FALTA: ...]`.

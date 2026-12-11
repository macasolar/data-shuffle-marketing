# presence-fields v2

Escrito el 2026-12-10. Igual que v1, más:

- Cada campo llega con su `id` (`- id: nombre (indicación)`) y el modelo
  devuelve ese `id` en `campo`, para que el portal guarde cada texto en su
  campo con un clic.
- Recibe lo ya guardado: `valores` (esta tarea) y `datos` (las demás tareas
  de la guía), para que el nombre, la dirección y el teléfono salgan iguales
  en todos los perfiles.
- Ya no supone Panamá: idioma, variante, país, moneda y formato de teléfono
  salen del contexto del negocio.

# presence-plan v1

Escrito el 2026-12-11. Primera versión.

- Entrada armada por la plataforma, no por la persona: el portal manda el
  perfil del asistente y el catálogo de tareas que aplican según sus reglas
  (ya sin las que el perfil descarta), y la API agrega el texto del sitio
  (`dsm_site_pages`) y de los documentos subidos (`dsm_checklist_files.text`).
- El modelo elige tareas del catálogo por `id`, en dos a cuatro etapas, con un
  motivo corto por tarea que se muestra al cliente. El portal ignora un `id`
  que no esté en el catálogo.
- Las tareas ya hechas no entran en el plan: se cuentan en el avance.
- Sin hechos de la base de conocimiento: el plan habla del negocio del
  cliente, no de Data-Shuffle, y sus fuentes son las de la entrada y
  `businessContext`.

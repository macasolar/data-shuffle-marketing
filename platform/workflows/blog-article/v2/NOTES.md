# blog-article v2

Escrito el 2026-12-06, a pedido de José: el formulario de v1 pedía los 17
campos del brief y la idea es dar solo contexto y, si acaso, unos enlaces.

## Qué cambia frente a v1

- **La entrada son dos campos**: `contexto` (texto libre, obligatorio) y
  `fuentes` (enlaces, opcional). El modelo saca del contexto la pregunta, la
  intención, el pilar, el caso, el lector, la opinión y la idea de imagen;
  lo que falte va a `questionsForReviewer`, no a un formulario.
- **Paso nuevo `refs` (`url-fetch`)**: lee hasta 5 enlaces de `fuentes` por
  safe-fetch y pasa su texto (recortado a 8000 caracteres) al escritor y al
  revisor. Un enlace que falla no detiene el trabajo.
- **Un enlace puede ser fuente o ejemplo.** Fuente: lo que dice se afirma con
  su enlace. Ejemplo: guía la forma, nada se copia como hecho ni se enlaza.
  El revisor lo vigila; el check de enlaces solo sabe que la URL está en
  `fuentes`.
- **Caso real y permiso para nombrar** se leen del contexto ("a un cliente
  de...", "tenemos permiso escrito para nombrarlo"). Si no queda claro que el
  proyecto pasó de verdad, se trata como ilustrativo y se pregunta.
- La consulta a la base de conocimiento usa el contexto entero.

## Qué mirar al compararla con v1

- Si el modelo deduce bien pilar e intención sin que se los den.
- Si confunde un ejemplo de estilo con una fuente.
- Si un contexto corto da un artículo con caso inventado (no debe: sin
  proyecto real es "Ejemplo ilustrativo" sin cifras).

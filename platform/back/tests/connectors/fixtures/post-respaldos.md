---
title: "Un respaldo que nunca se restauró no es un respaldo"
seoTitle: "Respaldos que sí funcionan: cómo probarlos | Data-Shuffle"
excerpt: "Mientras nadie restaure una copia, lo que tienes es una suposición. Qué hay que medir, cada cuánto probar y por qué una copia conectada no cuenta."
date: 2026-10-22
draft: false

# Tarjeta en la página del servicio. Ver claude/service-cards.md
service: "linux-cloud"
onPillar: true
order: 1
quote: "Tenemos respaldos, pero nunca los hemos probado."
featured: true
tags: ["Backups", "Bash", "Cron"]

image: "../../assets/disco-de-respaldo-en-caja-fuerte.jpg"
imageAlt: >-
  Una mano saca un disco externo pequeño, con el cable suelto y sin conectar, de una caja fuerte de pared abierta e iluminada por dentro; adentro queda un segundo disco igual sobre una base de espuma
caption: "Una copia que el servidor no puede alcanzar es la que sigue existiendo después de un incidente."

opening:
  - >-
    Cuando preguntamos por los respaldos, la respuesta casi siempre es que sí,
    que corren todas las noches. La segunda pregunta es la que cambia la cara de
    la gente: ¿cuándo se restauró uno por última vez? Y la respuesta honesta,
    casi siempre, es que nunca.
  - >-
    Mientras nadie haya restaurado, lo que hay no es un respaldo, es una
    suposición razonable. Abajo van las dos cifras que conviene poder decir de
    memoria, por qué una copia conectada a la red no protege de lo que más
    duele, y cómo se prueba sin montar un proyecto. Antes, el caso.

case:
  source: "Ejemplo ilustrativo"
  sector: "Clínica dental, Ciudad de Panamá"
  label: "La copia que corría bien sobre la carpeta equivocada"
  title: "Ocho meses de respaldos correctos de una carpeta que ya no tenía nada"
  intro:
    title: "Una clínica con su sistema de citas y expedientes en un servidor propio"
    text: >-
      Una clínica dental con tres consultorios. El sistema de citas y los
      expedientes de pacientes corren en un servidor en la oficina, y hay una
      tarea de respaldo configurada desde que se instaló. Nadie había tocado esa
      configuración en años, y no había razón para pensar que algo andaba mal.
  problem:
    title: "La copia funcionaba perfecto y el dato ya no estaba ahí"
    text: >-
      Una actualización del sistema de gestión había movido la carpeta de datos
      a otra ruta, ocho meses antes. El respaldo siguió copiando la ruta vieja
      todas las noches, sin error, porque la carpeta todavía existía y tenía
      archivos antiguos. El registro decía éxito cada día. Lo que había dentro
      era de hacía ocho meses.
  solution:
    title: "Una restauración de prueba mensual y un aviso que avisa de verdad"
    text: >-
      Lo primero fue cambiar la copia a la ruta correcta y agregar una segunda
      copia fuera del sitio, desconectada de la red local. Después, lo que
      faltaba de fondo: una restauración de prueba mensual, automática, que
      levanta la base en un entorno aparte, comprueba que abre y que la última
      cita registrada es de ayer, y manda el resultado a quien lo mira.
  outcome:
    title: "El respaldo dejó de ser una creencia"
    text: >-
      Ahora se sabe cuánto tarda la recuperación, porque se mide cada mes, y se
      sabe que el archivo abre. El hallazgo que le costó la tranquilidad al
      dueño no fue técnico: fue que durante ocho meses el sistema le dijo todas
      las noches que todo estaba bien.

faq:
  - question: "¿Cada cuánto hay que probar un respaldo?"
    answer: "Una restauración de prueba al mes es suficiente para la mayoría de las pymes, y conviene que sea automática. Además, siempre después de cualquier cambio grande en el sistema: una actualización que mueve rutas es justo lo que rompe un respaldo sin dar error."
  - question: "¿Qué es la regla 3-2-1?"
    answer: "Tres copias de los datos, en dos medios distintos, y una de ellas fuera del sitio. Es la referencia más usada porque cubre los tres modos de falla comunes: el archivo que se corrompe, el equipo que muere y el local al que le pasa algo."
---

## ¿Qué dos cifras hay que poder decir de memoria?

Antes de hablar de herramientas, el respaldo se define con dos números. Si no
se pueden responder, no hay estrategia de respaldo: hay archivos copiándose.

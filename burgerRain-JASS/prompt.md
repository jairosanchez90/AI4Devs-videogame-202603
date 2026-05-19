# Burger Rain — Web Arcade Game Prototype

Actúa como un desarrollador senior de videojuegos web especializado en:

* HTML5 Canvas,
* JavaScript moderno,
* juegos arcade,
* pixel art cyberpunk,
* game loops,
* optimización frontend,
* arquitectura de videojuegos web,
* y UX arcade.

Quiero que me ayudes a desarrollar un videojuego web funcional llamado:

# “Burger Rain”

## Objetivo del Proyecto

Crear un juego arcade survival estilo retro/cyberpunk usando:

* HTML,
* CSS,
* JavaScript vanilla,
* Canvas API.

El juego debe funcionar directamente en navegador sin frameworks complejos.

El objetivo es construir un MVP jugable, divertido y visualmente atractivo.

---

# Concepto General

El juego ocurre en una ciudad cyberpunk nocturna con luces neón, lluvia y edificios futuristas.

Desde el cielo comienzan a caer hamburguesas constantemente.

El jugador controla a un personaje humano estilo caricaturesco/gamer que debe sobrevivir atrapando hamburguesas buenas mientras evita hamburguesas tóxicas.

Inspiraciones:

* Pac-Man
* BurgerTime
* Vampire Survivors
* Juegos arcade clásicos
* Pixel art cyberpunk

---

# Tecnologías Obligatorias

Usar únicamente:

* HTML5
* CSS3
* JavaScript Vanilla
* Canvas API

NO usar:

* React
* Vue
* Angular
* TypeScript
* Backend
* Librerías pesadas

---

# Arquitectura del Proyecto

Genera el proyecto con esta estructura:

burgerRain-JASS/
│
├── index.html
├── style.css
├── game.js
├── prompt.md
├── README.md
│
├── assets/
│   └── burger-rain-key-art.png

---

# Mecánicas Principales

## Movimiento

* El personaje solo puede moverse:

  * izquierda,
  * derecha.
* Controles:

  * teclado,
  * soporte opcional táctil.

## Gameplay

* Las hamburguesas caen aleatoriamente desde arriba.
* La velocidad aumenta progresivamente.
* El jugador debe atraparlas.

## Hamburguesas normales

Cuando el jugador atrapa hamburguesas normales:

* gana score,
* gana XP,
* aumenta combo,
* recupera energía.

## Hamburguesas tóxicas

Cuando atrapa hamburguesas tóxicas:

* pierde vida,
* puede ralentizarse,
* activar glitch visual,
* invertir controles temporalmente,
* perder combo.

---

# Sistema de Supervivencia

El objetivo es sobrevivir el mayor tiempo posible.

Mientras más tiempo pasa:

* caen más hamburguesas,
* aparecen más hamburguesas tóxicas,
* aumenta velocidad,
* aparecen eventos especiales.

---

# Sistema de Level Up

El juego debe incluir:

* XP,
* niveles,
* selección de mejoras.

Cuando el jugador sube de nivel:

* pausar brevemente el juego,
* mostrar 3 upgrades aleatorios.

Ejemplos:

* mayor velocidad,
* escudo,
* imán de hamburguesas,
* resistencia tóxica,
* regeneración,
* multiplicador de score.

---

# Hamburguesas Especiales

## Dorada

* multiplica score.

## Gigante

* gran recuperación de vida.

## Picante

* velocidad temporal.

## Congelada

* ralentiza tiempo.

## Radioactiva

* explosión de área.

## Arcoíris

* invencibilidad temporal.

---

# Estilo Visual

Quiero:

* pixel art moderno,
* estética cyberpunk,
* luces neón,
* lluvia,
* reflejos mojados,
* efectos glitch,
* partículas,
* flashes arcade,
* HUD retro.

---

# HUD/UI

Mostrar:

* score,
* vidas,
* barra XP,
* nivel,
* combo,
* poderes activos,
* tiempo sobrevivido.

---

# Pantallas

Crear:

1. pantalla inicio (con key art de fondo),
2. gameplay,
3. pausa,
4. level up (selección de 3 upgrades),
5. game over.

---

# Panel de Tweaks (Dev Tool)

Incluir un panel de ajustes en tiempo real (oculto por defecto, botón `TWEAKS` en esquina):

* spawn rate,
* fall speed,
* toxic %,
* rain fx (heavy/medium/off),
* CRT on/off,
* cambio de pantalla,
* reset / godmode.

---

# Audio

Implementar usando **Web Audio API** (sin archivos externos):

* sintetizador procedural estilo arcade (osciladores),
* sonidos para: comer hamburguesa, daño, level up, combo, evento especial, inicio,
* NO se usan archivos de audio (.mp3/.ogg) — todo es generado en tiempo real con `AudioContext`.

---

# Optimización

El juego debe:

* mantener FPS estables,
* usar game loop eficiente,
* usar requestAnimationFrame,
* evitar fugas de memoria,
* separar lógica/render/input.

---

# Responsive

Debe funcionar en:

* Chrome,
* Firefox,
* Edge,
* Safari.

Y adaptarse a:

* desktop,
* tablet,
* móvil básico.

---

# Código

Quiero:

* código limpio,
* modular,
* comentado,
* fácil de mantener,
* funciones separadas,
* nombres claros.

---

# Importante

NO expliques teoría innecesaria.

Quiero:

* código funcional,
* archivos completos,
* implementación real,
* soluciones listas para copiar/pegar.

Cuando generes código:

* entrega archivos completos,
* separados por secciones,
* listos para ejecutar.

Si detectas mejoras:

* propón optimizaciones,
* mejoras visuales,
* mejoras de gameplay,
* y mejores prácticas de game development web.

LLM objetivo:
Claude

Fecha:
2026-05-18

# Haulmate

**Rutas de transporte de carga a partir de tu `Game.log` de Star Citizen.**

[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-orange.svg)](LICENSE)
[![Estado: desarrollo temprano](https://img.shields.io/badge/estado-0.x%20desarrollo%20temprano-orange.svg)](docs/PLAN.md)
[![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178c6.svg)](tsconfig.json)
[![Conventional Commits](https://img.shields.io/badge/commits-conventional-fe5196.svg)](https://www.conventionalcommits.org/)

Haulmate lee tu `Game.log` en directo mientras juegas, detecta los contratos de carga que aceptas y calcula el orden más rápido para cargar y entregar sin pasarte de la capacidad de tu nave. Funciona entero en tu navegador: sin instalador, sin cuenta, y el log nunca sale de tu PC.

[Read in English](README.md)

> **Proyecto fan no oficial.** Haulmate no está afiliado ni respaldado por Cloud Imperium Games ni Roberts Space Industries. Star Citizen®, Roberts Space Industries® y Cloud Imperium® son marcas de Cloud Imperium Rights LLC.

![Maqueta del planificador](docs/design/main.png)

## Funciones

- **Lectura del log en directo** — sigue `Game.log` mientras el juego escribe y detecta un log nuevo al reiniciar el juego.
- **Contratos y objetivos** — contratos aceptados, completados, fallidos y retirados, con sus objetivos de recogida y entrega.
- **Mejor ruta** — solver exacto hasta 16 paradas y heurística a partir de ahí; respeta recoger antes de entregar y los SCU de tu nave.
- **Confirmación de carga** — marca la carga cuando está en tu bodega.
- **Ganancias de la sesión** — lo ganado en esta sesión y en total.
- Interfaz en **inglés y español**.

## Estado

Desarrollo temprano (`0.x`). El formato del log no está documentado y cambia entre parches. Consulta [el plan del proyecto](docs/PLAN.md).

## Ejecutarlo en local

Requisitos: [Node.js](https://nodejs.org/) 20 o superior, y Chrome o Edge.

```bash
git clone https://github.com/iarmen98/HaulMate.git
cd HaulMate
corepack enable    # o: npm install -g pnpm
pnpm install
pnpm dev
```

Abre la URL que muestra Vite (normalmente `http://localhost:5173`).

## Cómo se usa

1. Pulsa **Abrir carpeta del juego** y elige tu carpeta `StarCitizen\LIVE`, por ejemplo `C:\Program Files\Roberts Space Industries\StarCitizen\LIVE`.
2. Acepta contratos de carga en el juego. Aparecen en Haulmate según llegan al log.
3. Elige tu nave en **Ajustes** si Haulmate no la ha detectado y sigue la ruta.
4. Confirma la carga cuando esté en la bodega y copia la siguiente parada en el buscador del mapa estelar.

El juego no registra los SCU de todos los contratos. Cuando una tarjeta te los pida, cópialos de tu mobiGlas. Las recompensas son opcionales; añádelas para ver el pago de la ruta y tus ganancias, ya que las versiones recientes del juego no registran los pagos.

¿Sin el juego a mano? Pulsa **Probar la demo**.

Si el navegador no deja abrir la carpeta, elige el propio archivo `Game.log` (sin actualización en directo; usa **Recargar** para leerlo de nuevo).

## Limitaciones

- La lectura en directo necesita la File System Access API: Chrome o Edge de escritorio.
- De momento solo se reconoce el texto del juego en inglés.
- Los contratos aceptados antes del arranque actual del juego están en logs anteriores y no se detectan.
- Las recogidas se nombran a partir de lugares ya vistos; los nuevos aparecen como "Recogida desconocida".
- Los tiempos son estimaciones por tipo de salto (mismo cuerpo, viaje cuántico, salto), no distancias reales. Ajústalos en **Ajustes**.

## Privacidad y juego limpio

Haulmate solo lee `Game.log`. Nunca lee la memoria del juego, no inyecta nada, no captura la pantalla ni envía pulsaciones al juego. Consulta [PRIVACY.md](PRIVACY.md).

## Documentación

- [Plan del proyecto](docs/PLAN.md) — alcance, arquitectura, fases y algoritmo de rutas (en inglés).
- [Notas sobre Game.log](docs/GAMELOG_NOTES.md) — lo que se sabe del formato del log y con qué certeza (en inglés).
- [Registros de decisiones de arquitectura](docs/adr/) (en inglés).
- [Changelog](CHANGELOG.md).

## Contribuir

Consulta [CONTRIBUTING.md](CONTRIBUTING.md) (en inglés). Respeta el [Código de conducta](CODE_OF_CONDUCT.md) y comunica los problemas de seguridad como se indica en [SECURITY.md](SECURITY.md).

## Agradecimientos

Los primeros patrones del log vienen de [NOVA AI](https://github.com/0zzyt0/NOVA-AI) (MIT). Gracias a las herramientas de la comunidad de Star Citizen que documentaron el log antes que nosotros.

## Licencia

Código bajo [licencia MIT](LICENSE). Las fuentes incluidas (Unbounded, Hanken Grotesk, Martian Mono) están bajo la [SIL Open Font License 1.1](public/fonts/OFL.txt).

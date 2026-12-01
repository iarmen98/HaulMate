# Haulmate

**Rutas de transporte de carga a partir de tu `Game.log` de Star Citizen.**

[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-orange.svg)](LICENSE)
[![Estado: desarrollo temprano](https://img.shields.io/badge/estado-0.x%20desarrollo%20temprano-orange.svg)](docs/PLAN.md)
[![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178c6.svg)](tsconfig.json)
[![Conventional Commits](https://img.shields.io/badge/commits-conventional-fe5196.svg)](https://www.conventionalcommits.org/)

Haulmate lee tu `Game.log` en directo mientras juegas, detecta los contratos de carga que aceptas y calcula el orden más rápido para cargar y entregar sin pasarte de la capacidad de tu nave. Es una app de escritorio para Windows que funciona junto al juego: sin cuenta, y el log nunca sale de tu PC.

[Read in English](README.md)

> **Proyecto fan no oficial.** Haulmate no está afiliado ni respaldado por Cloud Imperium Games ni Roberts Space Industries. Star Citizen®, Roberts Space Industries® y Cloud Imperium® son marcas de Cloud Imperium Rights LLC.

![Maqueta del planificador](docs/design/main.png)

## Funciones

- **Lectura del log en directo** — sigue `Game.log` mientras el juego escribe y detecta un log nuevo al reiniciar el juego.
- **Sesiones a prueba de crashes** — tras un crash o un reinicio, recupera de `logbackups` los contratos de las partidas anteriores de la misma sesión de juego.
- **Contratos y objetivos** — contratos aceptados, completados, fallidos y retirados, con sus objetivos de recogida y entrega.
- **Mejor ruta** — solver exacto hasta 16 paradas y heurística a partir de ahí; respeta recoger antes de entregar y los SCU de tu nave.
- **Confirmación de carga** — marca la carga cuando está en tu bodega.
- **Ganancias de la sesión** — lo ganado en esta sesión y en total.
- Interfaz en **inglés y español**.

## Estado

Desarrollo temprano (`0.x`). El formato del log no está documentado y cambia entre parches. Consulta [el plan del proyecto](docs/PLAN.md).

## Instalar

Descarga `Haulmate-Setup-<versión>.exe` de [Releases](https://github.com/iarmen98/HaulMate/releases) y ejecútalo. Aún no está firmado, así que Windows SmartScreen mostrará un aviso: elige **Más información → Ejecutar de todas formas**. La firma con SignPath Foundation está prevista (ver [ADR 3](docs/adr/0003-desktop-app-with-electron.md)).

## Compilar desde el código

Requisitos: [Node.js](https://nodejs.org/) 20 o superior y pnpm (`corepack enable` o `npm install -g pnpm`).

```bash
git clone https://github.com/iarmen98/HaulMate.git
cd HaulMate
pnpm install
pnpm desktop     # compila y abre la app de escritorio
pnpm package     # genera el instalador en release/
pnpm dev         # versión web en Chrome o Edge, para desarrollo
```

## Cómo se usa

1. Abre Haulmate. Encuentra `StarCitizen\LIVE` en cualquier unidad por sí sola; si no, pulsa **Abrir carpeta del juego** y elígela, por ejemplo `C:\Program Files\Roberts Space Industries\StarCitizen\LIVE`.
2. Acepta contratos de carga en el juego. Aparecen en Haulmate según llegan al log.
3. Elige tu nave en **Ajustes** si Haulmate no la ha detectado y sigue la ruta.
4. Confirma la carga cuando esté en la bodega y copia la siguiente parada en el buscador del mapa estelar.

El juego no registra los SCU de todos los contratos. Cuando una tarjeta te los pida, cópialos de tu mobiGlas. Las recompensas son opcionales; añádelas para ver el pago de la ruta y tus ganancias, ya que las versiones recientes del juego no registran los pagos.

En la versión web, **Probar la demo** carga una sesión de ejemplo y **Abrir archivo Game.log** lee un log una vez cuando el navegador no puede abrir la carpeta.

## Overlay en el juego

La app de escritorio vive entera en un overlay sobre el juego. Tiene dos vistas:

- **Vista pequeña**, abajo a la izquierda: siguiente parada, carga que subir o entregar, las paradas siguientes y tus ganancias. Los clics pasan al juego salvo sobre el propio panel.
- **Vista grande**: el planificador completo, centrado sobre el juego. Sirve para meter SCU y recompensas, cambiar ajustes o conectar la carpeta del juego.

El botón de flecha en la esquina de cada vista cambia de una a otra.

- **Mayús+F8** muestra u oculta Haulmate.
- **Ctrl+F8** cambia entre la vista pequeña y la grande (**Esc** también cierra la grande).
- **F8** confirma como cargada la carga de la siguiente parada.
- Abrir Haulmate otra vez mientras está en marcha muestra la vista grande. **Salir de Haulmate** está en la vista grande.
- **F9** marca el momento en que arranca el motor cuántico. El juego no lo registra, así que en los tres primeros saltos de cada nave Haulmate te pide esta marca y aprende lo rápida que es de verdad, aunque lleve otro motor. El tiempo total de la ruta aparece tras el primer salto cronometrado.
- Pon Star Citizen en modo **Ventana sin bordes**; la pantalla completa exclusiva tapa cualquier otra ventana.

## Limitaciones

- De momento solo Windows. La versión web necesita Chrome o Edge para la lectura en directo.
- De momento solo se reconoce el texto del juego en inglés.
- No se detectan los contratos de una sesión de juego anterior (más de 30 minutos entre partidas).
- El log no refleja del todo las recogidas ni la carga física: el juego informa del progreso del contrato, no de lo que hay en tu bodega, así que la carga la confirmas tú.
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

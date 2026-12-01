# 4. Overlay-only desktop app

- Status: accepted
- Date: 2026-12-01
- Amends: [ADR 3](0003-desktop-app-with-electron.md)

## Context

ADR 3 shipped a main window next to the game and an optional overlay on top. While hauling, the player has to leave the game to enter SCU or rewards in the main window, and on a single monitor that means Alt+Tab every few minutes.

## Decision

- The desktop app has one window: the overlay. There is no separate main window.
- The overlay has a small view (next stop, cargo and earnings, bottom left) and a large view (the full planner, centred). An arrow button in each view and a global hotkey switch between them; Esc closes the large view.
- The small view lets mouse clicks pass through to the game except over the panel, and never takes keyboard focus. The large view takes focus so the player can type; going back to the small view gives it up.
- One renderer runs the planner for both views, so switching views never re-reads the log.
- If no game folder is found at start, the overlay opens in the large view so the player can pick it. Starting Haulmate again while it runs brings up the large view.
- The web build keeps its single-page planner for development and for people who prefer it.

## Consequences

- No Alt+Tab while hauling; everything is reachable from inside the game in borderless window mode.
- When the large view closes, Windows decides which window gets focus back; usually the game, but the player may need to click it once.
- The large view covers the game, so it is meant for docked time and quantum travel, not flying.
- Global hotkeys only listen; they never send input to the game.

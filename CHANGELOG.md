# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). Versions stay at `0.y.z` until 1.0.

## [Unreleased]

### Added

- Overlay-only desktop app: a small view in game and a large view with the full planner, switched with an arrow button or Ctrl+F8; Esc closes the large view.
- Per-ship quantum speed: mark the jump start with F9 or a button for the first three jumps of each ship, and route times use that ship's measured speed; the total route time waits for the first timed jump.
- Automatic progress: cargo counts as loaded when you use the freight elevator at a pickup and leave, and the selected quantum target is marked on the route.
- Route times from real quantum travel: 1,200 trips in Game.log files rebuild distances between 28 places in Pyro and Stanton.
- In-game overlay: transparent, click-through, always-on-top panel with the next stop and earnings; Shift+F8 toggles it and F8 confirms the cargo at the next stop.
- Windows desktop app (Electron) with an installer and uninstaller. It finds the game folder on any drive and follows `Game.log` from disk; builds are unsigned for now.
- Live `Game.log` reading from the game folder (Chrome and Edge), with a one-click reconnect on later visits, and a one-off file mode for other browsers.
- Parser for contracts, objective markers, deliveries, payouts, location, ship and quantum destinations, checked against anonymised real sessions.
- Hauling state rebuilt from log events: active and completed contracts, current ship and location, session earnings.
- Pickup and drop-off names from objective marker positions, with 37 known places in Pyro and Stanton.
- Route planner: exact solver up to 16 stops, heuristic above, cargo capacity, usable-capacity margin and automatic batches for contracts larger than the hold.
- Desktop planner: active contracts, earnings, optimal route, cargo chart, next stop with cargo confirmation and copy-to-starmap.
- SCU and reward entry for contracts where the log does not carry them.
- SIL Open Font License text for the bundled fonts, shipped in `public/fonts/OFL.txt`.
- English interface, with Spanish available in the settings.
- Demo mode with a sample session.
- Contracts accepted before a game restart in the same play session: `logbackups` files are read before `Game.log` when each one ended at most 30 minutes before the next run started (up to 4), on connect and whenever the game restarts.
- Every event keeps its evidence (source file, original line, record id); records read twice are dropped.
- Pickup progress from `ObjectiveUpserted`, shown as a hint to confirm loading without marking cargo as on board.
- `MissionEnded` push messages and unknown `EndMission` completion types are recorded instead of ignored.

### Changed

- Payouts use the notification's `MissionId` when present; otherwise they are matched by timing, flagged as `sequence` when several contracts were waiting, and never paid twice.
- A replayed `Contract Accepted` no longer reopens a contract that already ended.

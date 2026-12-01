# Game.log notes

What is known about the Star Citizen `Game.log` for Haulmate. Patterns marked **confirmed** were checked against real logs from builds 11135423 (Feb 2026) to 13220821 (Nov 2026), about 140 sessions. The fixtures in `tests/fixtures/` are anonymised excerpts of two of them. The first hypotheses came from [NOVA AI](https://github.com/0zzyt0/NOVA-AI) (MIT, `core/gamelog.py`).

## File and lifecycle

- Location: `<install>\StarCitizen\LIVE\Game.log` (also `PTU`, `TECH-PREVIEW`). Previous logs go to `LIVE\logbackups\` as `Game Build(<build>) <date> (<time>).log`. **Confirmed.**
- The game starts a new `Game.log` on each launch. Haulmate detects this when the file shrinks or its first 256 bytes change.
- The game writes while you read: the last line can be half-written. Haulmate buffers until a newline.
- Contracts accepted in a previous game session live in the backups, not the current log. Haulmate only reads the backups of the current play session: walking back from the current `Game.log`, a backup counts when it was last written at most 30 minutes before the next run's first timestamp (a crash or relaunch), up to 4 files.

## Records

**Confirmed:** every physical line starts with a timestamp `<YYYY-MM-DDTHH:MM:SS.fffZ>`, including the continuation lines of a multi-line record. A record starts when the timestamp is followed by ` [Level]` or ` <Tag>`. Anything else after the timestamp is a continuation:

```text
<2026-07-14T16:22:44.620Z> [Notice] <SHUDEvent_OnNotification> Added notification "You have joined channel 'Argo RAFT : Player1'.
<2026-07-14T16:22:44.620Z> : " [28] to queue. New queue size: 1, MissionId: [00000000-…], ObjectiveId: [] [Team_CoreGameplayFeatures][Missions][Comms]
<2026-07-14T16:22:44.620Z>    "You have joined channel 'Argo RAFT : Player1'.
```

The third line is a dump of the notification queue, repeated many times. It is not a new record and must not be parsed as one.

## Notifications

```text
Added notification "<text>" [<id>] to queue. New queue size: <n>, MissionId: [<uuid>], ObjectiveId: [<id>]
```

**Confirmed:** `MissionId` and `ObjectiveId` are on the same record, which ties notifications to contracts. Non-mission notifications use the all-zero UUID.

| Text                                                                    | Event                | Status                                                         |
| ----------------------------------------------------------------------- | -------------------- | -------------------------------------------------------------- |
| `Contract Accepted:  <title>: ` (two spaces)                            | `ContractAccepted`   | confirmed                                                      |
| `Contract Complete: <title>: `                                          | `ContractCompleted`  | confirmed                                                      |
| `Contract Failed: <title>: `                                            | `ContractFailed`     | not seen for hauling                                           |
| `Contract Withdrawn: <title>: `                                         | `ContractAbandoned`  | not seen for hauling                                           |
| `New Objective: Deliver <done>/<total> SCU of <commodity> to <place>: ` | `ObjectiveAdded`     | confirmed, but see below                                       |
| `Objective Complete: Deliver 3/3 SCU of Carbon to Everus Harbor`        | `ObjectiveCompleted` | confirmed in older builds                                      |
| `Awarded <n> aUEC: `                                                    | `PayoutReceived`     | confirmed until build 11218823; **not logged in newer builds** |
| `You have joined channel '<ship> : <owner>'.`                           | `ShipBoarded`        | confirmed                                                      |
| `You have left the channel '<ship> : <owner>'.`                         | `ShipLeft`           | confirmed                                                      |

### Objective notifications are incomplete

**Confirmed:** `New Objective: Deliver …` is only logged for some contracts, apparently the one being tracked in the HUD. Across all sessions, only 76 of 181 completed hauling contracts had one. Pickups are never logged as text, and partial counters (`3/6`) are not logged either.

So the SCU amount of a contract is often not in the log. Haulmate shows it when the log has it and asks the player otherwise.

## Mission records

These come with every contract and are the reliable source.

| Pattern                                                                                                                                                                     | Event                                                        | Status    |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | --------- |
| `<CLocalMissionPhaseMarker::CreateMarker> … missionId [<uuid>], generator name [<gen>], contract [<name>], … objectiveId [pickup_<uuid>_<n>] … position [x: …, y: …, z: …]` | `ObjectiveMarkerCreated`                                     | confirmed |
| `<ObjectiveUpserted> … mission_id <uuid> - objective_id dropoff_… - state MISSION_OBJECTIVE_STATE_COMPLETED`                                                                | `ObjectiveCompleted`                                         | confirmed |
| `<EndMission> Ending mission for player. MissionId[<uuid>] … CompletionType[Complete\|Fail\|Abandon\|Deactivate]`                                                           | `ContractCompleted` / `ContractFailed` / `ContractAbandoned` | confirmed |
| `<EndMission> … CompletionType[<other>]`                                                                                                                                    | `ContractEndUnclassified`                                    | not seen  |
| `<ObjectiveUpserted> … objective_id pickup_… - state MISSION_OBJECTIVE_STATE_INPROGRESS`                                                                                    | `ObjectiveProgressed`                                        | confirmed |
| `<ObjectiveUpserted> … objective_id pickup_… - state MISSION_OBJECTIVE_STATE_COMPLETED`                                                                                     | `ObjectiveCompleted`                                         | confirmed |
| `<MissionEnded> Received MissionEnded push message for: mission_id <uuid> - mission_state MISSION_STATE_<state>`                                                            | `MissionStateReported`                                       | confirmed |

- A completed pickup objective is contractual progress, not proof that the cargo is in the hold. Haulmate only suggests confirming the load.
- `MISSION_STATE_COMPLETED` ends a contract as completed; other mission states (`MISSION_STATE_ENDED`) are kept on the contract but do not change its status. Unknown `EndMission` types end it as `endedUnknown`, never as completed.
- `phase_<uuid>` objectives and `MISSION_OBJECTIVE_STATE_WITHDRAWN` are ignored until their meaning is confirmed.
- Batch deliveries log all `EndMission` records first and then all `Awarded` notifications in the same order, so payouts without `MissionId` are matched first-in first-out and flagged as `sequence`.
- Objective ids are `pickup_<uuid>_<n>` and `dropoff_<uuid>_<n>` (older builds: `dropoff_<uuid>_<n>_<m>`).
- The contract name encodes the shape: `…_AtoB`, `…_SingleToMulti4`, `…_Multi3ToSingle`, and usually the commodity, e.g. `RedWind_Pyro_SmallGrade_Solar_CFP_StationToOutpost_Hydrogen_CargoHauling_SingleToMulti4`.
- Hauling generators seen: `RedWind_Hauling`, `Covalex_Hauling`, `LingFamilyHauling_Hauling`, `VisitingIasi` (Iasi contracts with `HaulCargo` in the name).
- Marker positions are relative to the body or station zone. **Confirmed** stable across sessions for the same place, so a position identifies a place. Haulmate keeps a table of positions seen at named drop-offs (`src/data/known-places.json`) to name pickups, which have no text. With the current table about 91 % of pickups resolve.

## Location, ship and travel

| Pattern                                                                      | Event                        | Status    |
| ---------------------------------------------------------------------------- | ---------------------------- | --------- |
| `requested inventory for Location[<code>]`                                   | `LocationChanged`            | confirmed |
| `<AccountLoginCharacterStatus_Character> Character: … name <handle> - state` | `PlayerIdentified`           | confirmed |
| `selected point <id> as their destination`                                   | `QuantumDestinationSelected` | confirmed |

Location codes are structured: `RR_P6_LEO` (rest stop in low orbit of Pyro VI, Ruin Station), `RR_P2_L4` (Pyro II L4, Checkmate), `RR_JP_PyroStanton` (Stanton Gateway in Pyro), `Pyro4_Outpost_…`, `Stanton1_Lorville`, `Stanton3b_ArcCorp_Area056`. The body can be read from the code.

The ship comes from the party voice channel the game opens when you board: `'<Manufacturer> <Model> : <owner>'`. Only channels owned by the local player count as the current ship.

## Localisation

With a translated client the notification texts are translated. Match through the keys in `global.ini` (as NOVA does) rather than English text, after English support works.

## Privacy

The log contains player handles, account ids and entity ids. `scripts/anonymise-log.js` keeps only the records Haulmate needs and replaces names and ids. Review its output before committing a fixture.

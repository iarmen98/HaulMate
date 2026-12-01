import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EventDeduplicator, parseLog, parseRecord } from '../../src/parser';

const AT = '<2026-07-14T16:37:59.043Z>';
const MISSION_ID = '9cdc930a-748f-4e04-b3ee-b61aa32034df';

function objectiveState(tag: string, objectiveId: string, state: string): string {
  return `${AT} [Notice] <${tag}> Received ${tag} push message for: mission_id ${MISSION_ID} - objective_id ${objectiveId} - state MISSION_OBJECTIVE_STATE_${state} - created 0 - flags=ShowInLog| [Team_GameServices][Missions]`;
}

describe('objective state records', () => {
  it('reads pickup progress and completion', () => {
    expect(parseRecord(objectiveState('ObjectiveUpserted', 'pickup_7f26_2', 'INPROGRESS'))).toMatchObject({
      type: 'ObjectiveProgressed',
      missionId: MISSION_ID,
      objectiveId: 'pickup_7f26_2',
    });
    expect(parseRecord(objectiveState('ObjectiveUpserted', 'pickup_7f26_2', 'COMPLETED'))).toMatchObject({
      type: 'ObjectiveCompleted',
      objectiveId: 'pickup_7f26_2',
    });
  });

  it('ignores phase objectives and states it does not know', () => {
    expect(parseRecord(objectiveState('ObjectiveComplete', 'phase_7f26', 'COMPLETED'))).toBeNull();
    expect(parseRecord(objectiveState('ObjectiveUpserted', 'dropoff_7f26_0', 'WITHDRAWN'))).toBeNull();
  });
});

describe('mission end records', () => {
  it('reads MissionEnded push messages', () => {
    expect(
      parseRecord(
        `${AT} [Notice] <MissionEnded> Received MissionEnded push message for: mission_id ${MISSION_ID} - mission_state MISSION_STATE_ENDED [Team_GameServices][Missions]`,
      ),
    ).toMatchObject({
      type: 'MissionStateReported',
      missionId: MISSION_ID,
      missionState: 'MISSION_STATE_ENDED',
    });
  });

  it('keeps unknown EndMission completion types instead of dropping them', () => {
    expect(
      parseRecord(
        `${AT} [Notice] <EndMission> Ending mission for player. MissionId[${MISSION_ID}] Player[Player1] PlayerId[1] CompletionType[Expire] Reason[Timeout] [Team_MissionFeatures][Missions]`,
      ),
    ).toMatchObject({ type: 'ContractEndUnclassified', missionId: MISSION_ID, completionType: 'Expire' });
  });
});

describe('payout notifications', () => {
  it('keeps the mission id when the notification carries one', () => {
    expect(
      parseRecord(
        `${AT} [Notice] <SHUDEvent_OnNotification> Added notification "Awarded 50,250 aUEC: " [5] to queue. New queue size: 1, MissionId: [${MISSION_ID}], ObjectiveId: [] [Team_CoreGameplayFeatures][Missions][Comms]`,
      ),
    ).toMatchObject({ type: 'PayoutReceived', amountAuec: 50250, missionId: MISSION_ID });
  });
});

describe('evidence and duplicates', () => {
  const record = objectiveState('ObjectiveUpserted', 'dropoff_7f26_0', 'COMPLETED');

  it('records the source, the original line and a stable record id', () => {
    const first = parseRecord(record, 'Game.log');
    const second = parseRecord(record, 'Game Build(1) 14 Jul 26 (16 37 59).log');

    expect(first?.evidence).toMatchObject({ line: record, sourceName: 'Game.log' });
    expect(first?.evidence?.recordId).toMatch(/^[0-9a-f]{16}$/);
    expect(second?.evidence?.recordId).toBe(first?.evidence?.recordId);
  });

  it('drops a record read twice', () => {
    const deduplicator = new EventDeduplicator();
    const event = parseRecord(record);

    expect(event && deduplicator.accept(event)).toBe(true);
    expect(event && deduplicator.accept(event)).toBe(false);
    expect(parseLog(`${record}\n${record}\n`)).toHaveLength(1);
  });

  it('does not lose events from the fixtures when deduplicating', () => {
    const text = readFileSync(new URL('../fixtures/pyro-4-2-session.log', import.meta.url), 'utf8');
    const events = parseLog(text);

    expect(parseLog(`${text}\n${text}`)).toHaveLength(events.length);
    expect(new Set(events.map((event) => event.evidence?.recordId)).size).toBe(events.length);
  });
});

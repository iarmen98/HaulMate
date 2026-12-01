import { describe, expect, it } from 'vitest';
import type { HaulmateEvent } from '../../src/parser';
import { buildCargoLegs } from '../../src/state/cargo-legs';
import { buildState } from '../../src/state/hauling-state';

const MISSION_A = 'aaaaaaaa-0000-0000-0000-000000000001';
const MISSION_B = 'bbbbbbbb-0000-0000-0000-000000000002';
const NO_INPUTS = { scuOverrides: {}, loadedLegIds: new Set<string>(), deliveredLegIds: new Set<string>() };

function accepted(missionId: string, atMs: number): HaulmateEvent {
  return { type: 'ContractAccepted', atMs, missionId, title: 'Haul' };
}

function marker(missionId: string, objectiveId: string): HaulmateEvent {
  return {
    type: 'ObjectiveMarkerCreated',
    atMs: 1,
    missionId,
    objectiveId,
    kind: objectiveId.startsWith('pickup') ? 'pickup' : 'dropoff',
    generatorName: 'RedWind_Hauling',
    contractName: 'RedWind_Pyro_SmallGrade_Solar_CFP_StationToOutpost_Hydrogen_CargoHauling_AtoB',
    position: { x: 1, y: 2, z: 3 },
  };
}

describe('contract reconciliation', () => {
  it('does not reopen a completed contract when its acceptance is replayed', () => {
    const state = buildState([
      accepted(MISSION_A, 1),
      { type: 'ContractCompleted', atMs: 5, missionId: MISSION_A },
      accepted(MISSION_A, 1),
    ]);

    expect(state.contracts[MISSION_A]).toMatchObject({ status: 'completed', endedAtMs: 5, acceptedAtMs: 1 });
  });

  it('marks unknown endings as ended without counting them as completed', () => {
    const state = buildState([
      accepted(MISSION_A, 1),
      { type: 'ContractEndUnclassified', atMs: 5, missionId: MISSION_A, completionType: 'Expire' },
    ]);

    expect(state.contracts[MISSION_A]).toMatchObject({
      status: 'endedUnknown',
      unclassifiedCompletionType: 'Expire',
    });
  });

  it('lets a later completion report classify an unknown ending', () => {
    const state = buildState([
      accepted(MISSION_A, 1),
      { type: 'ContractEndUnclassified', atMs: 5, missionId: MISSION_A, completionType: 'Expire' },
      {
        type: 'MissionStateReported',
        atMs: 6,
        missionId: MISSION_A,
        missionState: 'MISSION_STATE_COMPLETED',
      },
    ]);

    expect(state.contracts[MISSION_A]).toMatchObject({ status: 'completed', endedAtMs: 5 });
  });

  it('records other mission states without changing the status', () => {
    const state = buildState([
      accepted(MISSION_A, 1),
      { type: 'MissionStateReported', atMs: 6, missionId: MISSION_A, missionState: 'MISSION_STATE_ENDED' },
    ]);

    expect(state.contracts[MISSION_A]).toMatchObject({
      status: 'active',
      reportedMissionState: 'MISSION_STATE_ENDED',
    });
  });

  it('keeps the evidence of each contract event', () => {
    const evidence = { recordId: 'abc', line: '<…> Contract Accepted', sourceName: 'Game.log' };
    const state = buildState([{ ...accepted(MISSION_A, 1), evidence }]);

    expect(state.contracts[MISSION_A]?.evidence).toEqual([evidence]);
  });
});

describe('payout attribution', () => {
  const completedBoth: HaulmateEvent[] = [
    accepted(MISSION_A, 1),
    accepted(MISSION_B, 2),
    { type: 'ContractCompleted', atMs: 10, missionId: MISSION_A },
    { type: 'ContractCompleted', atMs: 11, missionId: MISSION_B },
  ];

  it('uses the mission id when the payout carries it', () => {
    const state = buildState([
      ...completedBoth,
      { type: 'PayoutReceived', atMs: 12, amountAuec: 900, missionId: MISSION_B },
    ]);

    expect(state.contracts[MISSION_B]?.payoutAuec).toBe(900);
    expect(state.contracts[MISSION_A]?.payoutAuec).toBeNull();
    expect(state.payouts[0]?.attribution).toBe('missionId');
  });

  it('flags payouts matched by order when several contracts are waiting', () => {
    const state = buildState([
      ...completedBoth,
      { type: 'PayoutReceived', atMs: 12, amountAuec: 100, missionId: null },
      { type: 'PayoutReceived', atMs: 13, amountAuec: 200, missionId: null },
    ]);

    expect(state.payouts.map((payout) => [payout.missionId, payout.attribution])).toEqual([
      [MISSION_A, 'sequence'],
      [MISSION_B, 'timing'],
    ]);
  });

  it('never pays a contract twice', () => {
    const state = buildState([
      ...completedBoth,
      { type: 'PayoutReceived', atMs: 12, amountAuec: 100, missionId: MISSION_A },
      { type: 'PayoutReceived', atMs: 13, amountAuec: 100, missionId: MISSION_A },
    ]);

    expect(state.contracts[MISSION_A]?.payoutAuec).toBe(100);
    expect(state.payouts.map((payout) => payout.attribution)).toEqual(['missionId', 'none']);
  });

  it('leaves a payout unassigned when nothing is waiting for one', () => {
    const state = buildState([
      accepted(MISSION_A, 1),
      { type: 'PayoutReceived', atMs: 12, amountAuec: 100, missionId: null },
    ]);

    expect(state.payouts[0]).toMatchObject({ missionId: null, attribution: 'none' });
  });
});

describe('pickup progress on cargo legs', () => {
  it('reports a completed pickup without marking the cargo as loaded', () => {
    const state = buildState([
      accepted(MISSION_A, 1),
      marker(MISSION_A, 'pickup_u_0'),
      marker(MISSION_A, 'dropoff_u_0'),
      { type: 'ObjectiveProgressed', atMs: 2, missionId: MISSION_A, objectiveId: 'pickup_u_0' },
      { type: 'ObjectiveCompleted', atMs: 3, missionId: MISSION_A, objectiveId: 'pickup_u_0' },
      { type: 'ObjectiveProgressed', atMs: 4, missionId: MISSION_A, objectiveId: 'pickup_u_0' },
    ]);

    const [leg] = buildCargoLegs(state.contracts[MISSION_A] ?? (undefined as never), NO_INPUTS);

    expect(leg).toMatchObject({ pickupProgress: 'completed', status: 'toLoad' });
    expect(state.contracts[MISSION_A]?.objectives['pickup_u_0']).toMatchObject({
      completed: true,
      inProgress: false,
      completedAtMs: 3,
    });
  });
});

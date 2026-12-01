import type { EventEvidence, HaulmateEvent, ObjectiveKind, Vector3 } from '../parser/events';

export type ContractStatus = 'active' | 'completed' | 'failed' | 'abandoned' | 'endedUnknown';

export type PayoutAttribution = 'missionId' | 'timing' | 'sequence' | 'none';

export interface ContractObjective {
  objectiveId: string;
  kind: ObjectiveKind;
  position: Vector3 | null;
  commodity: string | null;
  totalScu: number | null;
  destinationName: string | null;
  inProgress: boolean;
  completed: boolean;
  completedAtMs: number | null;
}

export interface Contract {
  missionId: string;
  title: string;
  accepted: boolean;
  contractName: string;
  generatorName: string;
  status: ContractStatus;
  acceptedAtMs: number | null;
  endedAtMs: number | null;
  payoutAuec: number | null;
  reportedMissionState: string | null;
  unclassifiedCompletionType: string | null;
  objectives: Readonly<Record<string, ContractObjective>>;
  evidence: readonly EventEvidence[];
}

export interface Payout {
  atMs: number;
  amountAuec: number;
  missionId: string | null;
  attribution: PayoutAttribution;
}

export interface HaulingState {
  playerName: string | null;
  shipName: string | null;
  locationCode: string | null;
  quantumTargetId: string | null;
  contracts: Readonly<Record<string, Contract>>;
  payouts: readonly Payout[];
  unknownHaulingLineCount: number;
  firstEventAtMs: number | null;
  lastEventAtMs: number | null;
}

const PAYOUT_MATCH_WINDOW_MS = 15_000;
const CONTRACT_EVIDENCE_LIMIT = 50;
const COMPLETED_MISSION_STATE = 'MISSION_STATE_COMPLETED';

export const INITIAL_HAULING_STATE: HaulingState = {
  playerName: null,
  shipName: null,
  locationCode: null,
  quantumTargetId: null,
  contracts: {},
  payouts: [],
  unknownHaulingLineCount: 0,
  firstEventAtMs: null,
  lastEventAtMs: null,
};

function createContract(missionId: string): Contract {
  return {
    missionId,
    title: '',
    accepted: false,
    contractName: '',
    generatorName: '',
    status: 'active',
    acceptedAtMs: null,
    endedAtMs: null,
    payoutAuec: null,
    reportedMissionState: null,
    unclassifiedCompletionType: null,
    objectives: {},
    evidence: [],
  };
}

function createObjective(objectiveId: string): ContractObjective {
  return {
    objectiveId,
    kind: objectiveId.startsWith('pickup_') ? 'pickup' : 'dropoff',
    position: null,
    commodity: null,
    totalScu: null,
    destinationName: null,
    inProgress: false,
    completed: false,
    completedAtMs: null,
  };
}

function updateContract(
  state: HaulingState,
  missionId: string,
  update: (contract: Contract) => Contract,
): HaulingState {
  const contract = state.contracts[missionId] ?? createContract(missionId);
  return { ...state, contracts: { ...state.contracts, [missionId]: update(contract) } };
}

function updateObjective(
  contract: Contract,
  objectiveId: string,
  update: (objective: ContractObjective) => ContractObjective,
): Contract {
  const objective = contract.objectives[objectiveId] ?? createObjective(objectiveId);
  return { ...contract, objectives: { ...contract.objectives, [objectiveId]: update(objective) } };
}

function canEnd(contract: Contract | undefined, status: ContractStatus): contract is Contract {
  if (!contract) {
    return false;
  }
  return contract.status === 'active' || (contract.status === 'endedUnknown' && status !== 'endedUnknown');
}

function endContract(
  state: HaulingState,
  missionId: string,
  status: ContractStatus,
  atMs: number,
): HaulingState {
  const contract = state.contracts[missionId];
  if (!canEnd(contract, status)) {
    return state;
  }
  return updateContract(state, missionId, (current) => ({
    ...current,
    status,
    endedAtMs: current.endedAtMs ?? atMs,
  }));
}

function isAwaitingPayout(contract: Contract, atMs: number): boolean {
  return (
    contract.status === 'completed' &&
    contract.payoutAuec === null &&
    contract.endedAtMs !== null &&
    atMs - contract.endedAtMs >= 0 &&
    atMs - contract.endedAtMs <= PAYOUT_MATCH_WINDOW_MS
  );
}

function attributePayout(
  state: HaulingState,
  atMs: number,
  missionId: string | null,
): { contract: Contract | null; attribution: PayoutAttribution } {
  if (missionId !== null) {
    const contract = state.contracts[missionId];
    return contract && contract.payoutAuec === null
      ? { contract, attribution: 'missionId' }
      : { contract: null, attribution: 'none' };
  }
  const candidates = Object.values(state.contracts)
    .filter((contract) => isAwaitingPayout(contract, atMs))
    .sort((left, right) => (left.endedAtMs ?? 0) - (right.endedAtMs ?? 0));
  const [earliest] = candidates;
  if (!earliest) {
    return { contract: null, attribution: 'none' };
  }
  return { contract: earliest, attribution: candidates.length === 1 ? 'timing' : 'sequence' };
}

function findEventMissionId(event: HaulmateEvent): string | null {
  return 'missionId' in event ? event.missionId : null;
}

function attachEvidence(state: HaulingState, event: HaulmateEvent): HaulingState {
  const missionId = findEventMissionId(event);
  const evidence = event.evidence;
  if (missionId === null || evidence === undefined) {
    return state;
  }
  const contract = state.contracts[missionId];
  if (!contract) {
    return state;
  }
  const merged = [...contract.evidence, evidence].slice(-CONTRACT_EVIDENCE_LIMIT);
  return { ...state, contracts: { ...state.contracts, [missionId]: { ...contract, evidence: merged } } };
}

function applyEvent(state: HaulingState, event: HaulmateEvent): HaulingState {
  switch (event.type) {
    case 'PlayerIdentified':
      return { ...state, playerName: event.playerName };
    case 'ContractAccepted':
      return updateContract(state, event.missionId, (contract) => ({
        ...contract,
        title: event.title,
        accepted: true,
        acceptedAtMs: Math.min(contract.acceptedAtMs ?? event.atMs, event.atMs),
      }));
    case 'ObjectiveMarkerCreated':
      return updateContract(state, event.missionId, (contract) =>
        updateObjective(
          { ...contract, contractName: event.contractName, generatorName: event.generatorName },
          event.objectiveId,
          (objective) => ({ ...objective, kind: event.kind, position: event.position }),
        ),
      );
    case 'ObjectiveAdded':
      return updateContract(state, event.missionId, (contract) =>
        updateObjective(contract, event.objectiveId, (objective) => ({
          ...objective,
          kind: 'dropoff',
          commodity: event.commodity,
          totalScu: event.totalScu,
          destinationName: event.destination,
        })),
      );
    case 'ObjectiveCompleted':
      return updateContract(state, event.missionId, (contract) =>
        updateObjective(contract, event.objectiveId, (objective) => ({
          ...objective,
          inProgress: false,
          completed: true,
          completedAtMs: objective.completedAtMs ?? event.atMs,
        })),
      );
    case 'ObjectiveProgressed':
      return updateContract(state, event.missionId, (contract) =>
        updateObjective(contract, event.objectiveId, (objective) => ({
          ...objective,
          inProgress: !objective.completed,
        })),
      );
    case 'ContractEndUnclassified': {
      const ended = endContract(state, event.missionId, 'endedUnknown', event.atMs);
      return ended.contracts[event.missionId]
        ? updateContract(ended, event.missionId, (contract) => ({
            ...contract,
            unclassifiedCompletionType: event.completionType,
          }))
        : ended;
    }
    case 'MissionStateReported': {
      if (!state.contracts[event.missionId]) {
        return state;
      }
      const reported = updateContract(state, event.missionId, (contract) => ({
        ...contract,
        reportedMissionState: event.missionState,
      }));
      return event.missionState === COMPLETED_MISSION_STATE
        ? endContract(reported, event.missionId, 'completed', event.atMs)
        : reported;
    }
    case 'ContractCompleted':
      return endContract(state, event.missionId, 'completed', event.atMs);
    case 'ContractFailed':
      return endContract(state, event.missionId, 'failed', event.atMs);
    case 'ContractAbandoned':
      return endContract(state, event.missionId, 'abandoned', event.atMs);
    case 'PayoutReceived': {
      const { contract, attribution } = attributePayout(state, event.atMs, event.missionId);
      const payout: Payout = {
        atMs: event.atMs,
        amountAuec: event.amountAuec,
        missionId: contract?.missionId ?? null,
        attribution,
      };
      const withPayout = { ...state, payouts: [...state.payouts, payout] };
      return contract
        ? updateContract(withPayout, contract.missionId, (current) => ({
            ...current,
            payoutAuec: event.amountAuec,
          }))
        : withPayout;
    }
    case 'LocationChanged':
      return { ...state, locationCode: event.locationCode };
    case 'ShipBoarded':
      return state.playerName === null || state.playerName === event.ownerName
        ? { ...state, shipName: event.shipName }
        : state;
    case 'ShipLeft':
      return state;
    case 'QuantumDestinationSelected':
      return { ...state, quantumTargetId: event.pointId };
    case 'UnknownHaulingLineFound':
      return { ...state, unknownHaulingLineCount: state.unknownHaulingLineCount + 1 };
  }
}

export function reduceEvent(state: HaulingState, event: HaulmateEvent): HaulingState {
  const next = attachEvidence(applyEvent(state, event), event);
  return {
    ...next,
    firstEventAtMs: next.firstEventAtMs ?? event.atMs,
    lastEventAtMs: event.atMs,
  };
}

export function buildState(
  events: Iterable<HaulmateEvent>,
  initial: HaulingState = INITIAL_HAULING_STATE,
): HaulingState {
  let state = initial;
  for (const event of events) {
    state = reduceEvent(state, event);
  }
  return state;
}

export function isHaulingContract(contract: Contract): boolean {
  return (
    /Haul/i.test(contract.generatorName) ||
    /Haul|Cargo/i.test(contract.contractName) ||
    Object.values(contract.objectives).some((objective) => objective.totalScu !== null)
  );
}

export function listActiveHaulingContracts(state: HaulingState): Contract[] {
  return Object.values(state.contracts)
    .filter((contract) => contract.accepted && contract.status === 'active' && isHaulingContract(contract))
    .sort((left, right) => (left.acceptedAtMs ?? 0) - (right.acceptedAtMs ?? 0));
}

export function listCompletedHaulingContracts(state: HaulingState): Contract[] {
  return Object.values(state.contracts)
    .filter((contract) => contract.status === 'completed' && isHaulingContract(contract))
    .sort((left, right) => (left.endedAtMs ?? 0) - (right.endedAtMs ?? 0));
}

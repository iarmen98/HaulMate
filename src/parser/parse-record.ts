import type { HaulmateEvent, ObjectiveKind } from './events';
import { computeRecordId } from './record-id';

const TIMESTAMP_PATTERN = /^<(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?)>/;
const NOTIFICATION_PATTERN =
  /<SHUDEvent_OnNotification> Added notification "([\s\S]*?)" \[\d+\] to queue\.[\s\S]*?MissionId: \[([0-9a-f-]*)\], ObjectiveId: \[([^\]]*)\]/;
const MARKER_PATTERN =
  /<CLocalMissionPhaseMarker::CreateMarker> Creating objective marker: missionId \[([0-9a-f-]+)\], generator name \[([^\]]*)\], contract \[([^\]]*)\][\s\S]*?objectiveId \[((pickup|dropoff)_[^\]]+)\][\s\S]*?position \[x: (-?[\d.]+), y: (-?[\d.]+), z: (-?[\d.]+)\]/;
const OBJECTIVE_STATE_PATTERN =
  /<(?:ObjectiveUpserted|ObjectiveComplete)> Received \w+ push message for: mission_id ([0-9a-f-]+) - objective_id ((?:pickup|dropoff)_\S+) - state MISSION_OBJECTIVE_STATE_(\w+)/;
const MISSION_ENDED_PATTERN =
  /<MissionEnded> Received MissionEnded push message for: mission_id ([0-9a-f-]+) - mission_state (\w+)/;
const MARKER_AREA_PATTERN =
  /<CObjectiveMarkerComponent::(RemovePlayer|AddPlayer)> [\s\S]*?(added to|removed from) removed player list[\s\S]*?missionId\[([0-9a-f-]+)\], objectiveId\[([^\]]+)\]/;
const FREIGHT_ELEVATOR_PATTERN = /<CEntityComponentFreightElevatorUIProvider::FillUnstowRequest>/;
const END_MISSION_PATTERN =
  /<EndMission> Ending mission for player\. MissionId\[([0-9a-f-]+)\][\s\S]*?CompletionType\[(\w+)\]/;
const LOCATION_PATTERN = /requested inventory for Location\[([^\]]+)\]/;
const CHARACTER_PATTERN = /<AccountLoginCharacterStatus_Character> Character: [\s\S]*? - name (\S+) - state/;
const QUANTUM_ROUTE_PATTERN = /Successfully calculated route to (\S+) fuel estimate/;
const QUANTUM_ARRIVED_PATTERN = /<Quantum Drive Arrived - Arrived at Final Destination>/;
const QUANTUM_DESTINATION_PATTERN = /selected point (\S+) as their destination/;

const CONTRACT_ACCEPTED_PATTERN = /^Contract Accepted:\s*([\s\S]*?)\s*:?\s*$/;
const MARKUP_PATTERN = /<[A-Za-z0-9]+>[\s\S]*?<\/[A-Za-z0-9]+>|<\/?[A-Za-z0-9]+>/g;
const NEW_DELIVERY_PATTERN = /^New Objective: Deliver (\d+)\/(\d+) SCU of ([\s\S]+?) to ([\s\S]+?)\s*:?\s*$/;
const DELIVERY_COMPLETE_PATTERN = /^Objective Complete: Deliver \d+\/\d+ SCU of /;
const PAYOUT_PATTERN = /^Awarded ([\d,]+) aUEC/;
const CHANNEL_PATTERN = /^You have (joined|left the) channel '(.+) : ([^']+)'\.?$/;
const HAULING_HINT_PATTERN = /\bSCU\b|Hauler|Cargo Haul|Shipment/;

const EMPTY_MISSION_ID = '00000000-0000-0000-0000-000000000000';
const EVIDENCE_MAX_LENGTH = 400;

export function parseTimestamp(record: string): number | null {
  const match = TIMESTAMP_PATTERN.exec(record);
  if (!match?.[1]) {
    return null;
  }
  const iso = match[1].endsWith('Z') ? match[1] : `${match[1]}Z`;
  const atMs = Date.parse(iso);
  return Number.isNaN(atMs) ? null : atMs;
}

function normaliseText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/\s*:\s*$/, '')
    .trim();
}

function parseNotification(
  atMs: number,
  rawText: string,
  missionId: string,
  objectiveId: string,
): HaulmateEvent | null {
  const text = normaliseText(rawText);
  const hasMission = missionId.length > 0 && missionId !== EMPTY_MISSION_ID;

  const accepted = CONTRACT_ACCEPTED_PATTERN.exec(text);
  if (accepted && hasMission) {
    const title = (accepted[1] ?? '').replace(MARKUP_PATTERN, '').replace(/\s+/g, ' ').trim();
    return { type: 'ContractAccepted', atMs, missionId, title };
  }

  const delivery = NEW_DELIVERY_PATTERN.exec(text);
  if (delivery && hasMission && objectiveId) {
    return {
      type: 'ObjectiveAdded',
      atMs,
      missionId,
      objectiveId,
      deliveredScu: Number(delivery[1]),
      totalScu: Number(delivery[2]),
      commodity: delivery[3]?.trim() ?? '',
      destination: delivery[4]?.trim() ?? '',
    };
  }

  if (DELIVERY_COMPLETE_PATTERN.test(text) && hasMission && objectiveId) {
    return { type: 'ObjectiveCompleted', atMs, missionId, objectiveId };
  }

  if (text.startsWith('Contract Complete:') && hasMission) {
    return { type: 'ContractCompleted', atMs, missionId };
  }

  if (text.startsWith('Contract Failed:') && hasMission) {
    return { type: 'ContractFailed', atMs, missionId };
  }

  if (text.startsWith('Contract Withdrawn:') && hasMission) {
    return { type: 'ContractAbandoned', atMs, missionId };
  }

  const payout = PAYOUT_PATTERN.exec(text);
  if (payout?.[1]) {
    return {
      type: 'PayoutReceived',
      atMs,
      amountAuec: Number(payout[1].replace(/,/g, '')),
      missionId: hasMission ? missionId : null,
    };
  }

  const channel = CHANNEL_PATTERN.exec(text);
  if (channel?.[2] && channel[3]) {
    return {
      type: channel[1] === 'joined' ? 'ShipBoarded' : 'ShipLeft',
      atMs,
      shipName: channel[2].trim(),
      ownerName: channel[3].trim(),
    };
  }

  if (HAULING_HINT_PATTERN.test(text) && !text.startsWith('Contract Shared:')) {
    return { type: 'UnknownHaulingLineFound', atMs, text };
  }

  return null;
}

function parseEndMission(atMs: number, missionId: string, completionType: string): HaulmateEvent | null {
  switch (completionType) {
    case 'Complete':
      return { type: 'ContractCompleted', atMs, missionId };
    case 'Fail':
      return { type: 'ContractFailed', atMs, missionId };
    case 'Abandon':
    case 'Deactivate':
    case 'Withdraw':
      return { type: 'ContractAbandoned', atMs, missionId };
    default:
      return { type: 'ContractEndUnclassified', atMs, missionId, completionType };
  }
}

function parseObjectiveState(
  atMs: number,
  missionId: string,
  objectiveId: string,
  state: string,
): HaulmateEvent | null {
  switch (state) {
    case 'COMPLETED':
      return { type: 'ObjectiveCompleted', atMs, missionId, objectiveId };
    case 'INPROGRESS':
      return { type: 'ObjectiveProgressed', atMs, missionId, objectiveId };
    default:
      return null;
  }
}

function describeEvidence(record: string, sourceName: string | undefined): HaulmateEvent['evidence'] {
  const firstLine = record.split('\n', 1)[0] ?? '';
  const line =
    firstLine.length > EVIDENCE_MAX_LENGTH ? `${firstLine.slice(0, EVIDENCE_MAX_LENGTH)}…` : firstLine;
  const recordId = computeRecordId(record);
  return sourceName === undefined ? { recordId, line } : { recordId, line, sourceName };
}

export function parseRecord(record: string, sourceName?: string): HaulmateEvent | null {
  const event = parseRecordBody(record);
  if (event === null) {
    return null;
  }
  const evidence = describeEvidence(record, sourceName);
  return evidence === undefined ? event : { ...event, evidence };
}

function parseRecordBody(record: string): HaulmateEvent | null {
  const atMs = parseTimestamp(record);
  if (atMs === null) {
    return null;
  }

  const notification = NOTIFICATION_PATTERN.exec(record);
  if (notification) {
    return parseNotification(atMs, notification[1] ?? '', notification[2] ?? '', notification[3] ?? '');
  }

  const marker = MARKER_PATTERN.exec(record);
  if (marker) {
    return {
      type: 'ObjectiveMarkerCreated',
      atMs,
      missionId: marker[1] ?? '',
      generatorName: marker[2] ?? '',
      contractName: marker[3] ?? '',
      objectiveId: marker[4] ?? '',
      kind: marker[5] as ObjectiveKind,
      position: { x: Number(marker[6]), y: Number(marker[7]), z: Number(marker[8]) },
    };
  }

  const objectiveState = OBJECTIVE_STATE_PATTERN.exec(record);
  if (objectiveState?.[1] && objectiveState[2] && objectiveState[3]) {
    return parseObjectiveState(atMs, objectiveState[1], objectiveState[2], objectiveState[3]);
  }

  const missionEnded = MISSION_ENDED_PATTERN.exec(record);
  if (missionEnded?.[1] && missionEnded[2]) {
    return { type: 'MissionStateReported', atMs, missionId: missionEnded[1], missionState: missionEnded[2] };
  }

  const markerArea = MARKER_AREA_PATTERN.exec(record);
  if (markerArea?.[3] && markerArea[4] && !/OnDisconnect: 1/.test(record)) {
    return {
      type: markerArea[2] === 'added to' ? 'ObjectiveAreaEntered' : 'ObjectiveAreaLeft',
      atMs,
      missionId: markerArea[3],
      objectiveId: markerArea[4],
    };
  }

  if (FREIGHT_ELEVATOR_PATTERN.test(record)) {
    return { type: 'FreightElevatorUsed', atMs };
  }

  const endMission = END_MISSION_PATTERN.exec(record);
  if (endMission?.[1] && endMission[2]) {
    return parseEndMission(atMs, endMission[1], endMission[2]);
  }

  const location = LOCATION_PATTERN.exec(record);
  if (location?.[1]) {
    return { type: 'LocationChanged', atMs, locationCode: location[1] };
  }

  const character = CHARACTER_PATTERN.exec(record);
  if (character?.[1]) {
    return { type: 'PlayerIdentified', atMs, playerName: character[1] };
  }

  const route = QUANTUM_ROUTE_PATTERN.exec(record);
  if (route?.[1]) {
    return { type: 'QuantumRouteCalculated', atMs, destinationId: route[1] };
  }

  if (QUANTUM_ARRIVED_PATTERN.test(record)) {
    return { type: 'QuantumTravelArrived', atMs };
  }

  const quantum = QUANTUM_DESTINATION_PATTERN.exec(record);
  if (quantum?.[1]) {
    return { type: 'QuantumDestinationSelected', atMs, pointId: quantum[1] };
  }

  return null;
}

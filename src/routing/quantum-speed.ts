import type { TravelTiming } from './types';

export interface MeasuredQuantumTrip {
  distanceFuel: number | null;
  calculatedAtMs: number;
  arrivedAtMs: number | null;
}

export interface JumpSample {
  distanceFuel: number;
  travelMs: number;
  arrivedAtMs: number;
}

export interface QuantumSpeed {
  engagedBaseMs: number;
  msPerFuel: number;
  sampleCount: number;
}

export const QUANTUM_PREP_MS = 20_000;
export const CALIBRATED_JUMP_COUNT = 3;

const MIN_TRAVEL_MS = 10_000;
const MAX_TRAVEL_MS = 1_200_000;
const MIN_DISTANCE_SPREAD = 0.2;
const MIN_PAIR_SPREAD = 0.1;

function computeMedian(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

export function collectJumpSamples(
  trips: readonly MeasuredQuantumTrip[],
  jumpMarksMs: readonly number[],
): JumpSample[] {
  return trips.flatMap((trip) => {
    const { distanceFuel, arrivedAtMs } = trip;
    if (arrivedAtMs === null || distanceFuel === null || distanceFuel <= 0) {
      return [];
    }
    const marks = jumpMarksMs.filter((markMs) => markMs > trip.calculatedAtMs && markMs < arrivedAtMs);
    if (marks.length === 0) {
      return [];
    }
    const travelMs = arrivedAtMs - Math.max(...marks);
    return travelMs >= MIN_TRAVEL_MS && travelMs <= MAX_TRAVEL_MS
      ? [{ distanceFuel, travelMs, arrivedAtMs }]
      : [];
  });
}

function fitSpeedLine(samples: readonly JumpSample[]): Omit<QuantumSpeed, 'sampleCount'> | null {
  const distances = samples.map((sample) => sample.distanceFuel);
  const longest = Math.max(...distances);
  if (samples.length < 2 || (longest - Math.min(...distances)) / longest < MIN_DISTANCE_SPREAD) {
    return null;
  }
  const slopes = samples.flatMap((left) => {
    const slopesFromLeft = samples.flatMap((right) => {
      const spread = right.distanceFuel - left.distanceFuel;
      return Math.abs(spread) / longest < MIN_PAIR_SPREAD ? [] : [(right.travelMs - left.travelMs) / spread];
    });
    return slopesFromLeft.length === 0 ? [] : [computeMedian(slopesFromLeft)];
  });
  if (slopes.length === 0) {
    return null;
  }
  const msPerFuel = computeMedian(slopes);
  if (msPerFuel <= 0) {
    return null;
  }
  const engagedBaseMs = computeMedian(
    samples.map((sample) => sample.travelMs - msPerFuel * sample.distanceFuel),
  );
  return engagedBaseMs < 0 ? null : { engagedBaseMs, msPerFuel };
}

export function estimateQuantumSpeed(
  samples: readonly JumpSample[],
  prior: Pick<TravelTiming, 'quantumBaseMs' | 'quantumMsPerFuel'>,
): QuantumSpeed | null {
  if (samples.length === 0) {
    return null;
  }
  const fitted = fitSpeedLine(samples);
  if (fitted) {
    return { ...fitted, sampleCount: samples.length };
  }
  const priorEngagedBaseMs = Math.max(0, prior.quantumBaseMs - QUANTUM_PREP_MS);
  const scale = computeMedian(
    samples.map(
      (sample) => sample.travelMs / (priorEngagedBaseMs + prior.quantumMsPerFuel * sample.distanceFuel),
    ),
  );
  return {
    engagedBaseMs: priorEngagedBaseMs * scale,
    msPerFuel: prior.quantumMsPerFuel * scale,
    sampleCount: samples.length,
  };
}

export function applyQuantumSpeed(timing: TravelTiming, speed: QuantumSpeed | null): TravelTiming {
  return speed === null
    ? timing
    : { ...timing, quantumBaseMs: QUANTUM_PREP_MS + speed.engagedBaseMs, quantumMsPerFuel: speed.msPerFuel };
}

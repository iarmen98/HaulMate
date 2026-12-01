import { describe, expect, it } from 'vitest';
import {
  applyQuantumSpeed,
  collectJumpSamples,
  DEFAULT_TRAVEL_TIMING,
  estimateQuantumSpeed,
  QUANTUM_PREP_MS,
} from '../../src/routing';
import type { JumpSample } from '../../src/routing';

const PRIOR = { quantumBaseMs: 140_000, quantumMsPerFuel: 0.1 };
const SECOND_MS = 1000;

function sample(distanceFuel: number, travelMs: number, arrivedAtMs = 0): JumpSample {
  return { distanceFuel, travelMs, arrivedAtMs };
}

describe('collectJumpSamples', () => {
  it('times a jump from the last mark to the arrival', () => {
    const trips = [{ distanceFuel: 1_000_000, calculatedAtMs: 0, arrivedAtMs: 300 * SECOND_MS }];

    expect(collectJumpSamples(trips, [20 * SECOND_MS, 40 * SECOND_MS])).toEqual([
      { distanceFuel: 1_000_000, travelMs: 260 * SECOND_MS, arrivedAtMs: 300 * SECOND_MS },
    ]);
  });

  it('ignores unmarked, unfinished and unplaced trips', () => {
    const trips = [
      { distanceFuel: 1_000_000, calculatedAtMs: 0, arrivedAtMs: 300 * SECOND_MS },
      { distanceFuel: 1_000_000, calculatedAtMs: 400 * SECOND_MS, arrivedAtMs: null },
      { distanceFuel: null, calculatedAtMs: 800 * SECOND_MS, arrivedAtMs: 1000 * SECOND_MS },
    ];

    expect(collectJumpSamples(trips, [500 * SECOND_MS, 900 * SECOND_MS])).toEqual([]);
  });

  it('drops marks that leave an implausible travel time', () => {
    const trips = [{ distanceFuel: 1_000_000, calculatedAtMs: 0, arrivedAtMs: 300 * SECOND_MS }];

    expect(collectJumpSamples(trips, [295 * SECOND_MS])).toEqual([]);
  });
});

describe('estimateQuantumSpeed', () => {
  it('knows nothing before the first timed jump', () => {
    expect(estimateQuantumSpeed([], PRIOR)).toBeNull();
  });

  it('scales the prior from a single jump', () => {
    const priorEngagedMs = PRIOR.quantumBaseMs - QUANTUM_PREP_MS + PRIOR.quantumMsPerFuel * 1_000_000;
    const speed = estimateQuantumSpeed([sample(1_000_000, priorEngagedMs / 2)], PRIOR);

    expect(speed?.msPerFuel).toBeCloseTo(PRIOR.quantumMsPerFuel / 2);
    expect(speed?.engagedBaseMs).toBeCloseTo((PRIOR.quantumBaseMs - QUANTUM_PREP_MS) / 2);
  });

  it('fits base and speed once jumps of different lengths are timed', () => {
    const samples = [sample(500_000, 90_000), sample(1_000_000, 115_000), sample(2_000_000, 165_000)];
    const speed = estimateQuantumSpeed(samples, PRIOR);

    expect(speed?.msPerFuel).toBeCloseTo(0.05);
    expect(speed?.engagedBaseMs).toBeCloseTo(65_000);
    expect(speed?.sampleCount).toBe(3);
  });

  it('shrugs off one badly timed jump', () => {
    const samples = [
      sample(500_000, 90_000),
      sample(1_000_000, 115_000),
      sample(1_500_000, 140_000),
      sample(2_000_000, 400_000),
    ];

    expect(estimateQuantumSpeed(samples, PRIOR)?.msPerFuel).toBeCloseTo(0.05);
  });

  it('falls back to scaling when every jump has the same length', () => {
    const speed = estimateQuantumSpeed([sample(1_000_000, 110_000), sample(1_000_000, 110_000)], PRIOR);

    expect(speed?.msPerFuel).toBeCloseTo(PRIOR.quantumMsPerFuel * (110_000 / 220_000));
  });
});

describe('applyQuantumSpeed', () => {
  it('adds the preparation time to the learnt base', () => {
    const timing = applyQuantumSpeed(DEFAULT_TRAVEL_TIMING, {
      engagedBaseMs: 60_000,
      msPerFuel: 0.05,
      sampleCount: 1,
    });

    expect(timing.quantumBaseMs).toBe(QUANTUM_PREP_MS + 60_000);
    expect(timing.quantumMsPerFuel).toBe(0.05);
  });

  it('keeps the timing when nothing is learnt', () => {
    expect(applyQuantumSpeed(DEFAULT_TRAVEL_TIMING, null)).toBe(DEFAULT_TRAVEL_TIMING);
  });
});

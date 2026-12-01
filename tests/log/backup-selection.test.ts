import { describe, expect, it } from 'vitest';
import { BACKUP_MAX_FILES, SESSION_GAP_MS, selectSessionBackups } from '../../src/log/backup-selection';

const CURRENT_STARTED_AT_MS = Date.parse('2026-12-01T20:00:00Z');
const MINUTE_MS = 60 * 1000;

function run(name: string, startedMinutesAgo: number | null, endedMinutesAgo: number) {
  return {
    name,
    startedAtMs: startedMinutesAgo === null ? null : CURRENT_STARTED_AT_MS - startedMinutesAgo * MINUTE_MS,
    endedAtMs: CURRENT_STARTED_AT_MS - endedMinutesAgo * MINUTE_MS,
    value: name,
  };
}

describe('selectSessionBackups', () => {
  it('chains game runs separated by short restarts, oldest first', () => {
    expect(
      selectSessionBackups(
        [run('crash.log', 90, 5), run('first.log', 200, 100), run('yesterday.log', 1500, 1400)],
        CURRENT_STARTED_AT_MS,
      ),
    ).toEqual(['first.log', 'crash.log']);
  });

  it('reads no backup when the last run ended long before this one', () => {
    expect(selectSessionBackups([run('earlier.log', 300, 120)], CURRENT_STARTED_AT_MS)).toEqual([]);
  });

  it('includes a run that ended exactly at the gap limit', () => {
    const edge = run('edge.log', 200, SESSION_GAP_MS / MINUTE_MS);

    expect(selectSessionBackups([edge], CURRENT_STARTED_AT_MS)).toEqual(['edge.log']);
  });

  it('stops the chain when a run has no readable start', () => {
    expect(
      selectSessionBackups(
        [run('unknown-start.log', null, 2), run('before.log', 120, 100)],
        CURRENT_STARTED_AT_MS,
      ),
    ).toEqual(['unknown-start.log']);
  });

  it('ignores files that are not logs or that end after this run started', () => {
    expect(
      selectSessionBackups([run('notes.txt', 30, 2), run('future.log', 10, -5)], CURRENT_STARTED_AT_MS),
    ).toEqual([]);
  });

  it('keeps at most the newest runs of a long session', () => {
    const runs = Array.from({ length: BACKUP_MAX_FILES + 2 }, (_, index) =>
      run(`${index}.log`, index * 10 + 9, index * 10 + 1),
    );

    const selected = selectSessionBackups(runs, CURRENT_STARTED_AT_MS);

    expect(selected).toHaveLength(BACKUP_MAX_FILES);
    expect(selected.at(-1)).toBe('0.log');
  });
});

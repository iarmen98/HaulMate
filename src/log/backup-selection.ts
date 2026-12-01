export const BACKUP_FOLDER_NAME = 'logbackups';
export const BACKUP_MAX_FILES = 4;
export const SESSION_GAP_MS = 30 * 60 * 1000;

export interface BackupCandidate<T> {
  name: string;
  startedAtMs: number | null;
  endedAtMs: number;
  value: T;
}

export function isBackupLogName(name: string): boolean {
  return name.toLowerCase().endsWith('.log');
}

export function selectSessionBackups<T>(
  candidates: readonly BackupCandidate<T>[],
  currentStartedAtMs: number,
): T[] {
  const newestFirst = candidates
    .filter((candidate) => isBackupLogName(candidate.name) && candidate.endedAtMs <= currentStartedAtMs)
    .sort((left, right) => right.endedAtMs - left.endedAtMs);
  const selected: T[] = [];
  let nextStartedAtMs = currentStartedAtMs;
  for (const candidate of newestFirst) {
    if (selected.length >= BACKUP_MAX_FILES || nextStartedAtMs - candidate.endedAtMs > SESSION_GAP_MS) {
      break;
    }
    selected.unshift(candidate.value);
    if (candidate.startedAtMs === null) {
      break;
    }
    nextStartedAtMs = candidate.startedAtMs;
  }
  return selected;
}

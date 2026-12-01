import { EventDeduplicator } from '../parser/event-deduplicator';
import { parseRecord, parseTimestamp } from '../parser/parse-record';
import { RecordSplitter } from '../parser/record-splitter';
import type { HaulmateEvent } from '../parser/events';
import {
  BACKUP_FOLDER_NAME,
  BACKUP_MAX_FILES,
  isBackupLogName,
  selectSessionBackups,
} from './backup-selection';
import type { BackupCandidate } from './backup-selection';
import { createFileHandleSource, createFileSource, createTextSource } from './file-handle-source';
import { GAME_LOG_FILE_NAME } from './folder-access';
import { LogFollower } from './log-follower';
import type { LogSource } from './log-follower';

export type LogWorkerRequest =
  | { type: 'followFolder'; folder: FileSystemDirectoryHandle }
  | { type: 'readFile'; file: File }
  | { type: 'readText'; text: string }
  | { type: 'appendText'; text: string; restarted: boolean }
  | { type: 'stop' };

export type LogWorkerResponse =
  | {
      type: 'events';
      events: HaulmateEvent[];
      restarted: boolean;
      isInitialRead: boolean;
      historySourceNames: string[];
    }
  | { type: 'error'; message: string };

const POLL_INTERVAL_MS = 1000;
const HEADER_BYTE_COUNT = 1024;

const scope = self as unknown as {
  postMessage(message: LogWorkerResponse): void;
  addEventListener(type: 'message', listener: (message: MessageEvent<LogWorkerRequest>) => void): void;
};

let runId = 0;
const pushedSplitter = new RecordSplitter();
const pushedDeduplicator = new EventDeduplicator();
let isFirstPush = true;

function parseRecords(records: readonly string[], sourceName: string): HaulmateEvent[] {
  const events: HaulmateEvent[] = [];
  for (const record of records) {
    const event = parseRecord(record, sourceName);
    if (event) {
      events.push(event);
    }
  }
  return events;
}

async function readAllRecords(source: LogSource): Promise<string[]> {
  const follower = new LogFollower(source);
  const { records } = await follower.poll();
  return [...records, ...follower.flush()];
}

async function readStartedAtMs(file: Blob): Promise<number | null> {
  const header = await file.slice(0, HEADER_BYTE_COUNT).text();
  for (const line of header.split('\n')) {
    const atMs = parseTimestamp(line.trimStart());
    if (atMs !== null) {
      return atMs;
    }
  }
  return null;
}

async function listSessionBackups(
  folder: FileSystemDirectoryHandle,
  currentStartedAtMs: number,
): Promise<File[]> {
  let backupFolder: FileSystemDirectoryHandle;
  try {
    backupFolder = await folder.getDirectoryHandle(BACKUP_FOLDER_NAME);
  } catch {
    return [];
  }
  const files: File[] = [];
  for await (const entry of backupFolder.values()) {
    if (entry.kind === 'file' && isBackupLogName(entry.name)) {
      files.push(await entry.getFile());
    }
  }
  const newestFiles = files
    .sort((left, right) => right.lastModified - left.lastModified)
    .slice(0, BACKUP_MAX_FILES);
  const candidates: BackupCandidate<File>[] = await Promise.all(
    newestFiles.map(async (file) => ({
      name: file.name,
      startedAtMs: await readStartedAtMs(file),
      endedAtMs: file.lastModified,
      value: file,
    })),
  );
  return selectSessionBackups(candidates, currentStartedAtMs);
}

async function readHistory(
  folder: FileSystemDirectoryHandle,
  gameLog: File,
  deduplicator: EventDeduplicator,
): Promise<{ events: HaulmateEvent[]; sourceNames: string[] }> {
  const currentStartedAtMs = (await readStartedAtMs(gameLog)) ?? Date.now();
  const files = await listSessionBackups(folder, currentStartedAtMs);
  const events: HaulmateEvent[] = [];
  for (const file of files) {
    const records = await readAllRecords(createFileSource(file));
    events.push(...deduplicator.filter(parseRecords(records, file.name)));
  }
  return { events, sourceNames: files.map((file) => file.name) };
}

async function readOnce(source: LogSource, sourceName: string, currentRun: number): Promise<void> {
  const records = await readAllRecords(source);
  if (currentRun === runId) {
    scope.postMessage({
      type: 'events',
      events: new EventDeduplicator().filter(parseRecords(records, sourceName)),
      restarted: true,
      isInitialRead: true,
      historySourceNames: [],
    });
  }
}

async function followFolder(folder: FileSystemDirectoryHandle, currentRun: number): Promise<void> {
  const handle = await folder.getFileHandle(GAME_LOG_FILE_NAME);
  const follower = new LogFollower(createFileHandleSource(handle));
  const deduplicator = new EventDeduplicator();
  let isInitialRead = true;
  while (currentRun === runId) {
    const { records, restarted } = await follower.poll();
    if (currentRun !== runId) {
      return;
    }
    if (restarted || isInitialRead) {
      deduplicator.reset();
      const history = await readHistory(folder, await handle.getFile(), deduplicator);
      if (currentRun !== runId) {
        return;
      }
      scope.postMessage({
        type: 'events',
        events: [...history.events, ...deduplicator.filter(parseRecords(records, GAME_LOG_FILE_NAME))],
        restarted: true,
        isInitialRead,
        historySourceNames: history.sourceNames,
      });
    } else if (records.length > 0) {
      scope.postMessage({
        type: 'events',
        events: deduplicator.filter(parseRecords(records, GAME_LOG_FILE_NAME)),
        restarted: false,
        isInitialRead: false,
        historySourceNames: [],
      });
    }
    isInitialRead = false;
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

function appendText(text: string, restarted: boolean): void {
  if (restarted) {
    pushedSplitter.reset();
    pushedDeduplicator.reset();
  }
  const events = pushedDeduplicator.filter(parseRecords(pushedSplitter.push(text), GAME_LOG_FILE_NAME));
  if (events.length > 0 || restarted) {
    scope.postMessage({
      type: 'events',
      events,
      restarted,
      isInitialRead: isFirstPush,
      historySourceNames: [],
    });
    isFirstPush = false;
  }
}

scope.addEventListener('message', (message) => {
  const request = message.data;
  if (request.type === 'appendText') {
    appendText(request.text, request.restarted);
    return;
  }
  runId += 1;
  const currentRun = runId;
  const run = (): Promise<void> => {
    switch (request.type) {
      case 'followFolder':
        return followFolder(request.folder, currentRun);
      case 'readFile':
        return readOnce(createFileSource(request.file), request.file.name, currentRun);
      case 'readText':
        return readOnce(createTextSource(request.text), 'demo', currentRun);
      case 'stop':
        pushedSplitter.reset();
        pushedDeduplicator.reset();
        isFirstPush = true;
        return Promise.resolve();
    }
  };
  run().catch((error: unknown) => {
    scope.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  });
});

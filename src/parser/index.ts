import { EventDeduplicator } from './event-deduplicator';
import { parseRecord } from './parse-record';
import { computeRecordId } from './record-id';
import { RecordSplitter, splitRecords } from './record-splitter';
import type { HaulmateEvent } from './events';

export type * from './events';
export { computeRecordId, EventDeduplicator, parseRecord, RecordSplitter, splitRecords };

export function parseLog(text: string, sourceName?: string): HaulmateEvent[] {
  const deduplicator = new EventDeduplicator();
  return splitRecords(text)
    .map((record) => parseRecord(record, sourceName))
    .filter((event): event is HaulmateEvent => event !== null && deduplicator.accept(event));
}

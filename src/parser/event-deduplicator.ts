import type { HaulmateEvent } from './events';

export class EventDeduplicator {
  private readonly seenRecordIds = new Set<string>();

  accept(event: HaulmateEvent): boolean {
    const recordId = event.evidence?.recordId;
    if (recordId === undefined) {
      return true;
    }
    if (this.seenRecordIds.has(recordId)) {
      return false;
    }
    this.seenRecordIds.add(recordId);
    return true;
  }

  filter(events: readonly HaulmateEvent[]): HaulmateEvent[] {
    return events.filter((event) => this.accept(event));
  }

  reset(): void {
    this.seenRecordIds.clear();
  }
}

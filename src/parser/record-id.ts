const FNV_PRIME = 0x01000193;
const FIRST_SEED = 0x811c9dc5;
const SECOND_SEED = 0x050c5d1f;

function hashWithSeed(text: string, seed: number): number {
  let hash = seed;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, FNV_PRIME);
  }
  return hash >>> 0;
}

export function computeRecordId(record: string): string {
  const first = hashWithSeed(record, FIRST_SEED).toString(16).padStart(8, '0');
  const second = hashWithSeed(record, SECOND_SEED).toString(16).padStart(8, '0');
  return `${first}${second}`;
}

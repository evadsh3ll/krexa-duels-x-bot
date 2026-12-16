/**
 * The Daily Drop: one winner a day, provably fair.
 *
 * Entries: one per X account per UTC day, for a duel that FINISHED and whose
 * result was posted on X (the bot verifies the post exists and links the duel).
 * Win or lose counts. Practice duels count (so no purchase is ever needed).
 *
 * Draw at 00:05 UTC for the day before:
 *   1. entries frozen and published (sorted list + its sha256) BEFORE the seed exists
 *   2. seed = the drand beacon round that comes out after the freeze (public, unpredictable)
 *   3. winner index = sha256(seed ‖ date ‖ listHash) mod n
 * Anyone can recompute it from the published list and the drand round.
 */
import { createHash } from 'node:crypto';

export interface Entry { xUserId: string; handle: string; duelCode: string; resultPostId: string }

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export function freeze(entries: Array<Entry>): { list: Array<Entry>; listHash: string } {
  const seen = new Set<string>();
  const list = [...entries].sort((x, y) => x.xUserId.localeCompare(y.xUserId) || x.duelCode.localeCompare(y.duelCode))
    .filter((e) => (seen.has(e.xUserId) ? false : (seen.add(e.xUserId), true)));
  return { list, listHash: sha(JSON.stringify(list)) };
}

export function drawWinner(list: Array<Entry>, listHash: string, drandRandomness: string, dateUtc: string): { winner: Entry; index: number; proof: string } {
  if (!list.length) { throw new Error('no entries'); }
  const proof = sha(`${drandRandomness}|${dateUtc}|${listHash}`);
  const index = Number(BigInt(`0x${proof}`) % BigInt(list.length));
  return { winner: list[index], index, proof };
}

/**
 * Which mentions are duel requests, and who is being challenged.
 *
 * Accepted (case-insensitive), as a reply to the campaign post or anywhere:
 *   "@krexa_xyz duel @friend"      "@friend @krexa_xyz duel me"      "duel @friend @krexa_xyz"
 * Exactly ONE other handle besides ours and the author. Zero or 2+ → ignored
 * (we never guess who they meant).
 */
export const BOT_HANDLE = 'krexa_xyz';
const TRIGGER = /\b(duel|1v1|challenge)\b/i;
const HANDLE = /@([A-Za-z0-9_]{1,15})\b/g;

export interface DuelRequest { challenger: string; opponent: string }

export function parseDuelRequest(text: string, authorHandle: string, replyToHandles: Array<string> = []): DuelRequest | null {
  if (!TRIGGER.test(text)) { return null; }
  const me = authorHandle.toLowerCase();
  // X prefixes replies with the handles of the thread ("@krexa_xyz @someone ...") — those are not a tag.
  const auto = new Set(replyToHandles.map((h) => h.toLowerCase()));
  const tagged = new Set<string>();
  for (const m of text.matchAll(HANDLE)) {
    const h = m[1].toLowerCase();
    if (h !== BOT_HANDLE && h !== me && !auto.has(h)) { tagged.add(h); }
  }
  if (tagged.size !== 1) { return null; }
  return { challenger: me, opponent: [...tagged][0] };
}

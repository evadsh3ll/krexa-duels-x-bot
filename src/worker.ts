/**
 * The bot loop. A skeleton: every I/O call is an injected port, so this file
 * shows the ORDER of things and the guards, and the dev wires the ports to the
 * real services in apps/api:
 *
 *   mentions  → x-client.ts fetchMentions(sinceId)          (already exists, polled each minute)
 *   timeline  → TikHub user-posts (already used by kash-x / reel-video-source), X API as fallback
 *   markets   → jupiter-1000x.ts markets1000x() + stats
 *   store     → new Prisma model XDuel (see prisma/schema.prisma)
 *   reply     → x-client.ts postReply(tweetId, text)        (billed: ~$0.20 with a link)
 *
 * A player does NOT need a Krexa account to be challenged. The bot only makes a
 * pending XDuel with both picks locked. Each player opens the link, signs in
 * with X (x-identity.ts proves they ARE that handle), and when both have
 * claimed, the server calls duel.ts createDuel + acceptDuel with the locked
 * picks as a PRACTICE duel. Real money only if both switch it on in the app.
 * The bot itself never touches a wallet.
 */
import { parseDuelRequest } from './parse.ts';
import { profileOf } from './profile.ts';
import { pickDuel } from './pick.ts';
import { duelReply } from './reply.ts';
import type { Classifier } from './sentiment.ts';
import type { MarketInfo, PlayerPick, Post } from './types.ts';

export interface XAccount { id: string; handle: string; createdAt: string; posts: number; protected: boolean; suspended: boolean }
export interface Mention { id: string; text: string; author: XAccount; replyToHandles: Array<string> }

export interface Ports {
  fetchMentions(sinceId: string | null): Promise<{ mentions: Array<Mention>; newestId: string | null }>;
  lookup(handle: string): Promise<XAccount | null>;
  timeline(userId: string, max: number): Promise<Array<Post>>;
  markets(): Promise<Array<MarketInfo>>;
  classifier: Classifier;
  /** Inserts the request row; returns false if this tweet was already handled (idempotency). */
  claimMention(tweetId: string): Promise<boolean>;
  saveDuel(d: { code: string; mentionId: string; picks: [PlayerPick, PlayerPick]; evidence: Record<string, Array<string>>; snapshotHash: string }): Promise<void>;
  activeDuelBetween(a: string, b: string): Promise<boolean>;
  requestsToday(handle: string | null): Promise<number>; // null = everyone
  optedOut(handle: string): Promise<boolean>;
  reply(tweetId: string, text: string): Promise<void>;
  newCode(): string;
  sha256(s: string): string;
}

export const LIMITS = {
  perChallengerPerDay: 3,
  globalPerDay: 500,        // X reply + read budget
  minAccountAgeDays: 30,
  minPosts: 20,
  timelineMax: 200,
  leverage: 1000,
  seconds: 60,
  claimLink: (code: string) => `krexa.xyz/d/${code}`,
};

export type Outcome = 'ignored' | 'duplicate' | 'capped' | 'refused' | 'created';

export async function handleMention(m: Mention, ports: Ports): Promise<Outcome> {
  const req = parseDuelRequest(m.text, m.author.handle, m.replyToHandles);
  if (!req) { return 'ignored'; }
  if (!(await ports.claimMention(m.id))) { return 'duplicate'; }
  if ((await ports.requestsToday(null)) > LIMITS.globalPerDay || (await ports.requestsToday(req.challenger)) > LIMITS.perChallengerPerDay) { return 'capped'; }

  const opp = await ports.lookup(req.opponent);
  const fine = (a: XAccount | null) => a && !a.protected && !a.suspended && a.posts >= LIMITS.minPosts
    && Date.now() - Date.parse(a.createdAt) >= LIMITS.minAccountAgeDays * 86_400_000;
  // Refusals are silent (no reply): a reply costs money and tells spammers what to tweak.
  if (!fine(m.author) || !fine(opp) || await ports.optedOut(req.opponent) || await ports.activeDuelBetween(req.challenger, req.opponent)) { return 'refused'; }

  const markets = await ports.markets();
  const live = new Set(markets.filter((x) => x.live).map((x) => x.symbol));
  const [pa, pb] = await Promise.all([ports.timeline(m.author.id, LIMITS.timelineMax), ports.timeline(opp!.id, LIMITS.timelineMax)]);
  const [A, B] = await Promise.all([profileOf(req.challenger, pa, live, ports.classifier), profileOf(req.opponent, pb, live, ports.classifier)]);

  const code = ports.newCode();
  const picks = pickDuel(A, B, markets, code);
  await ports.saveDuel({
    code, mentionId: m.id, picks,
    evidence: Object.fromEntries([A, B].map((p) => [p.handle, p.coins.slice(0, 3).flatMap((c) => c.evidence)])),
    // Locks the inputs: the picks can be re-derived and audited later.
    snapshotHash: ports.sha256(JSON.stringify({ code, pa: pa.map((x) => x.id), pb: pb.map((x) => x.id), markets })),
  });
  await ports.reply(m.id, duelReply(picks[0], picks[1], LIMITS.claimLink(code), { leverage: LIMITS.leverage, seconds: LIMITS.seconds, practice: true }));
  return 'created';
}

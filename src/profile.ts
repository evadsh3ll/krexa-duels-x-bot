/**
 * Step 3: one player's timeline → a score per coin.
 *
 *   w      = explicit × recency × kind × engagement           (per mention)
 *   A_c    = Σ w                                              (how much they talk about c)
 *   share  = A_c / Σ_all A                                    (normalised, so a heavy poster can't out-shout a light one)
 *   B'_c   = Σ w·q·v / (Σ w·q + K)                            (bias, v = +1 bull / −1 bear / 0, shrunk by K)
 *   S_c    = share × (0.6 + 0.4·|B'_c|)                       (conviction makes a coin "more theirs")
 *
 * Constants are in CONFIG so they can be tuned without touching the maths.
 */
import { mentionsIn } from './extract.ts';
import type { Classifier } from './sentiment.ts';
import type { CoinProfile, Label, Mention, PlayerProfile, Post, Symbol } from './types.ts';

export const CONFIG = {
  halfLifeDays: 14,      // a post 14 days old counts half
  maxAgeDays: 60,        // older posts are ignored
  kindWeight: { original: 1, quote: 0.85, reply: 0.7 },
  engagementCap: 2,      // likes/reposts can at most double a post's weight
  shrinkK: 1.0,          // bias needs ~1 unit of confident evidence before it moves far from 0
  minPosts: 2,           // a coin needs 2 posts to be eligible...
  freshCashtagDays: 7,   // ...or 1 cashtag post from the last 7 days
};

const DAY = 86_400_000;
const stanceValue = (s: Label['stance']) => (s === 'bull' ? 1 : s === 'bear' ? -1 : 0);

export function weightOf(post: Post, mention: Mention, now: number): number {
  const age = Math.max(0, (now - Date.parse(post.createdAt)) / DAY);
  if (age > CONFIG.maxAgeDays) { return 0; }
  const recency = 0.5 ** (age / CONFIG.halfLifeDays);
  const engagement = Math.min(CONFIG.engagementCap, 1 + 0.25 * Math.log10(1 + post.likes + 2 * post.reposts));
  return mention.explicit * recency * CONFIG.kindWeight[post.kind] * engagement;
}

export async function profileOf(handle: string, posts: Array<Post>, live: ReadonlySet<Symbol>, classifier: Classifier, now = Date.now()): Promise<PlayerProfile> {
  const items: Array<{ post: Post; mention: Mention; w: number }> = [];
  for (const post of posts) {
    for (const mention of mentionsIn(post, live)) {
      const w = weightOf(post, mention, now);
      if (w > 0) { items.push({ post, mention, w }); }
    }
  }
  const labels = await classifier.classify(items.map(({ post, mention }) => ({ post, mention })));
  const key = (postId: string, s: Symbol) => `${postId}|${s}`;
  const label = new Map(labels.map((l) => [key(l.postId, l.symbol), l]));

  type Acc = { mass: number; num: number; den: number; bull: number; confident: number; posts: Set<string>; fresh: boolean; ev: Array<[string, number]> };
  const acc = new Map<Symbol, Acc>();
  let moodNum = 0, moodDen = 0;
  for (const { post, mention, w } of items) {
    const l = label.get(key(post.id, mention.symbol));
    const q = l?.confidence ?? 0, v = stanceValue(l?.stance ?? 'unclear');
    const a = acc.get(mention.symbol) ?? { mass: 0, num: 0, den: 0, bull: 0, confident: 0, posts: new Set(), fresh: false, ev: [] };
    a.mass += w; a.num += w * q * v; a.den += w * q; a.posts.add(post.id); a.ev.push([post.id, w * (0.5 + q)]);
    if (v !== 0 && q >= 0.5) { a.confident += 1; if (v > 0) { a.bull += 1; } }
    if (mention.explicit >= 1 && now - Date.parse(post.createdAt) <= CONFIG.freshCashtagDays * DAY) { a.fresh = true; }
    acc.set(mention.symbol, a);
    moodNum += w * q * v; moodDen += w * q;
  }

  const total = [...acc.values()].reduce((s, a) => s + a.mass, 0) || 1;
  const coins: Array<CoinProfile> = [...acc.entries()].map(([symbol, a]) => {
    const bias = a.num / (a.den + CONFIG.shrinkK);
    const share = a.mass / total;
    return {
      symbol, mass: a.mass, share, posts: a.posts.size, bias,
      bullishPct: a.confident ? a.bull / a.confident : 0.5,
      score: share * (0.6 + 0.4 * Math.abs(bias)),
      eligible: a.posts.size >= CONFIG.minPosts || a.fresh,
      evidence: a.ev.sort((x, y) => y[1] - x[1]).slice(0, 3).map(([id]) => id),
    };
  }).sort((x, y) => y.score - x.score || x.symbol.localeCompare(y.symbol));

  return { handle, coins, mood: moodNum / (moodDen + CONFIG.shrinkK), postsRead: posts.length };
}

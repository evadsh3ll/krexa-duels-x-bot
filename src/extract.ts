/**
 * Step 1: find which 1000x markets a post is about.
 *
 * Rules (see docs/ALGORITHM.md §1):
 * - $CASHTAG of a live market → explicit 1.0
 * - unambiguous name ("solana") → 0.8
 * - risky word ("sol", "gold") → 0.5, only with trading context in the same post
 * - a shill list (more than 4 different cashtags in one post) is down-weighted: each coin gets explicit / k
 * - one mention per coin per post (the strongest one)
 */
import { ALIASES, EXPLICIT, TRADING_CONTEXT } from './markets.ts';
import type { Mention, Post, Symbol } from './types.ts';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = (w: string) => new RegExp(`(^|[^\\w$])${esc(w)}(?![\\w])`, 'i');

export function mentionsIn(post: Post, live: ReadonlySet<Symbol>): Array<Mention> {
  const text = post.text.replace(/https?:\/\/\S+/g, ' ');
  const best = new Map<Symbol, Mention>();
  const put = (symbol: Symbol, explicit: number, matched: string) => {
    if (!live.has(symbol)) { return; }
    const cur = best.get(symbol);
    if (!cur || explicit > cur.explicit) { best.set(symbol, { postId: post.id, symbol, explicit, matched }); }
  };

  // cashtags: $SOL, $sol. Not "$5" or "$SOL123".
  const tags = new Set<Symbol>();
  for (const m of text.matchAll(/\$([A-Za-z]{2,6})(?![A-Za-z0-9])/g)) { tags.add(m[1].toUpperCase()); }
  for (const s of tags) { put(s, EXPLICIT.cashtag, `$${s}`); }

  const trading = TRADING_CONTEXT.test(text) || tags.size > 0;
  for (const [symbol, alias] of Object.entries(ALIASES)) {
    for (const n of alias.names) { if (word(n).test(text)) { put(symbol, EXPLICIT.name, n); break; } }
    if (trading) { for (const r of alias.risky) { if (word(r).test(text)) { put(symbol, EXPLICIT.risky, r); break; } } }
  }

  const out = [...best.values()];
  // Shill lists ("$BTC $ETH $SOL $HYPE $ZEC $NEAR 🚀") say little about any one coin.
  if (tags.size > 4) { for (const m of out) { m.explicit = m.explicit / tags.size; } }
  return out;
}

/**
 * How people write each 1000x market on X.
 *
 * The LIST of markets is never hardcoded: it comes from Jupiter's GET /markets
 * (apps/api/src/services/jupiter-1000x.ts → markets1000x()). This file only
 * holds aliases. A market with no entry here still matches by cashtag ($ZEC).
 *
 * Two kinds of alias:
 * - `names`: unambiguous words ("bitcoin", "solana"). Count anywhere.
 * - `risky`: words that are also normal English or other things ("sol", "near",
 *   "hype", "gold", "oil"). Count ONLY when the post is clearly about trading
 *   (see TRADING_CONTEXT), and at a lower weight.
 */
import type { Symbol } from './types.ts';

export interface Alias { names: Array<string>; risky: Array<string> }

export const ALIASES: Record<Symbol, Alias> = {
  BTC: { names: ['bitcoin', 'btc', 'xbt', '₿'], risky: ['corn'] },
  SOL: { names: ['solana'], risky: ['sol'] },
  ETH: { names: ['ethereum', 'eth', 'ether'], risky: [] },
  ZEC: { names: ['zcash', 'zec'], risky: [] },
  HYPE: { names: ['hyperliquid'], risky: ['hype'] },
  XAU: { names: ['xau', 'xauusd'], risky: ['gold'] },
  WTI: { names: ['wti', 'crude oil', 'crude'], risky: ['oil'] },
  SPY: { names: ['spy', 's&p 500', 's&p500', 'sp500', 'spx', 's&p'], risky: [] },
  NVDA: { names: ['nvidia', 'nvda'], risky: [] },
  NEAR: { names: ['near protocol'], risky: ['near'] },
};

/** Words that make a "risky" alias count: the post is about trading, not the sun or a hype video. */
export const TRADING_CONTEXT = /\b(long|short|longed|shorted|pump|dump|ath|chart|leverage|lev|bull(ish)?|bear(ish)?|bought|sold|buy|sell|entry|tp|sl|liq(uidat\w*)?|breakout|support|resistance|bag|bags|moon|rekt|perp|perps|calls?|puts?|\d+x)\b|\$\d/i;

/** Weights for how explicit a mention is. */
export const EXPLICIT = { cashtag: 1.0, name: 0.8, risky: 0.5 } as const;

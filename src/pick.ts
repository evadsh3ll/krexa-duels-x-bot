/**
 * Steps 5–6: coins assigned → final picks with a side and a reason.
 *
 * Wildcard (a player with no usable coin talk): the highest-volume live market
 * that nobody else holds. Deterministic, never random, and labelled as a
 * wildcard in the reply so nobody thinks we misread them.
 *
 * Side, in order:
 *   1. coin bias  B'_c ≥ +τ → LONG,  ≤ −τ → SHORT
 *   2. overall mood M_p (their stance across all coins) past ±τ
 *   3. momentum: follow the coin's 24h move (up → LONG)
 */
import { assignPair } from './assign.ts';
import type { MarketInfo, PlayerPick, PlayerProfile, SideReason, Symbol } from './types.ts';

export const TAU = 0.15;

function sideOf(bias: number | null, mood: number, m: MarketInfo | undefined): { long: boolean; sideReason: SideReason } {
  if (bias !== null && Math.abs(bias) >= TAU) { return { long: bias > 0, sideReason: 'coin_bias' }; }
  if (Math.abs(mood) >= TAU) { return { long: mood > 0, sideReason: 'overall_mood' }; }
  return { long: (m?.change24h ?? 0) >= 0, sideReason: 'momentum' };
}

export function pickDuel(challenger: PlayerProfile, opponent: PlayerProfile, markets: Array<MarketInfo>, duelId: string): [PlayerPick, PlayerPick] {
  const live = markets.filter((m) => m.live);
  const symbols = live.map((m) => m.symbol);
  const [a, b] = assignPair(challenger, opponent, symbols, duelId);

  const taken = new Set<Symbol>([a.symbol, b.symbol].filter((s): s is Symbol => s !== null));
  const wildcard = (): Symbol => {
    const s = [...live].sort((x, y) => y.volume24h - x.volume24h || x.symbol.localeCompare(y.symbol)).find((m) => !taken.has(m.symbol));
    if (!s) { throw new Error('No free market left for a wildcard'); }
    taken.add(s.symbol);
    return s.symbol;
  };

  const build = (p: PlayerProfile, symbol: Symbol | null, other: PlayerProfile, otherSymbol: Symbol | null): PlayerPick => {
    const sym = symbol ?? wildcard();
    const coin = p.coins.find((c) => c.symbol === sym && c.eligible);
    const top = p.coins.find((c) => c.eligible);
    const pickReason = !coin ? 'wildcard' : top && top.symbol !== sym ? 'next_coin' : 'top_coin';
    const side = sideOf(coin ? coin.bias : null, p.mood, live.find((m) => m.symbol === sym));
    return {
      handle: p.handle, symbol: sym, ...side, pickReason,
      posts: coin?.posts ?? 0, bullishPct: coin?.bullishPct ?? 0.5,
      ...(pickReason === 'next_coin' && top && top.symbol === otherSymbol ? { lost: { symbol: top.symbol, to: other.handle } } : {}),
    };
  };
  const pa = build(challenger, a.symbol, opponent, b.symbol);
  const pb = build(opponent, b.symbol, challenger, pa.symbol);
  if (pa.symbol === pb.symbol) { throw new Error('invariant: duel coins must differ'); }
  return [pa, pb];
}

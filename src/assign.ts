/**
 * Step 4: give every player a coin, NO TWO PLAYERS ON THE SAME COIN.
 *
 * This is an assignment problem: players are rows, coins are columns, the cell
 * is the player's score S_c for that coin (0 if not eligible). We pick the
 * one-coin-per-player, one-player-per-coin matching with the highest total.
 *
 * - 2 players (a duel): brute force over all coin pairs, M² with M ≈ 10. Exact.
 * - N players (a showdown round): Hungarian algorithm, O(n³). Exact.
 *   `capacity` lets a coin hold more than one player when N > number of markets
 *   (column duplicated `capacity` times). Default 1 = strictly unique.
 *
 * Why "maximise the total" is the fair rule: when both players love BTC, the one
 * for whom BTC is a bigger share of their talk keeps it, and the other drops to
 * their next coin, because that loses the least total "fit". Scores are shares
 * (each player's sum to ≤ 1), so posting more doesn't buy you the coin.
 *
 * Ties are broken deterministically (same inputs → same picks, always):
 * total score → more posts on the contested coin → seeded hash of (duelId, handle, coin).
 */
import type { PlayerProfile, Symbol } from './types.ts';

export interface Assignment { handle: string; symbol: Symbol | null; score: number }

/** FNV-1a: a stable, dependency-free hash for tie-breaks. */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h;
}

const scoreOf = (p: PlayerProfile, s: Symbol) => { const c = p.coins.find((x) => x.symbol === s); return c && c.eligible ? c.score : 0; };
const postsOf = (p: PlayerProfile, s: Symbol) => p.coins.find((x) => x.symbol === s)?.posts ?? 0;

/** Two players. Returns null symbols for a player with no eligible coin (wildcard is decided later). */
export function assignPair(a: PlayerProfile, b: PlayerProfile, markets: Array<Symbol>, seed: string): [Assignment, Assignment] {
  let best: { sa: Symbol | null; sb: Symbol | null; total: number; posts: number; tie: number } | null = null;
  // null = "wildcard, decided later". Always an option, so two players who only ever talk about the same coin still get a pairing.
  const opts = (p: PlayerProfile): Array<Symbol | null> => [...markets.filter((s) => scoreOf(p, s) > 0), null];
  for (const sa of opts(a)) {
    for (const sb of opts(b)) {
      if (sa !== null && sa === sb) { continue; } // the rule: never the same coin
      const total = (sa ? scoreOf(a, sa) : 0) + (sb ? scoreOf(b, sb) : 0);
      const posts = (sa ? postsOf(a, sa) : 0) + (sb ? postsOf(b, sb) : 0);
      const tie = hash32(`${seed}|${a.handle}:${sa}|${b.handle}:${sb}`);
      const better = !best || total > best.total + 1e-12
        || (Math.abs(total - best.total) <= 1e-12 && (posts > best.posts || (posts === best.posts && tie < best.tie)));
      if (better) { best = { sa, sb, total, posts, tie }; }
    }
  }
  const r = best!;
  return [{ handle: a.handle, symbol: r.sa, score: r.sa ? scoreOf(a, r.sa) : 0 }, { handle: b.handle, symbol: r.sb, score: r.sb ? scoreOf(b, r.sb) : 0 }];
}

/** N players, exact, via the Hungarian algorithm on a cost matrix (cost = −score). */
export function assignMany(players: Array<PlayerProfile>, markets: Array<Symbol>, capacity = 1): Array<Assignment> {
  const cols: Array<Symbol> = markets.flatMap((s) => Array.from({ length: capacity }, () => s));
  const n = Math.max(players.length, cols.length);
  // Square matrix; dummy rows/cols cost 0. Scores ≤ 1, so cost = 1 − score keeps it non-negative.
  const cost = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i < players.length && j < cols.length ? 1 - scoreOf(players[i], cols[j]) : 1)));
  const match = hungarian(cost);
  return players.map((p, i) => {
    const j = match[i];
    const s = j < cols.length ? cols[j] : null;
    const sc = s ? scoreOf(p, s) : 0;
    return { handle: p.handle, symbol: sc > 0 ? s : null, score: sc };
  });
}

/** Classic O(n³) Hungarian (Kuhn–Munkres) for a square cost matrix. Returns col index per row. */
export function hungarian(a: Array<Array<number>>): Array<number> {
  const n = a.length, INF = Number.POSITIVE_INFINITY;
  const u = new Array(n + 1).fill(0), v = new Array(n + 1).fill(0), p = new Array(n + 1).fill(0), way = new Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i; let j0 = 0;
    const minv = new Array(n + 1).fill(INF), used = new Array(n + 1).fill(false);
    do {
      used[j0] = true; const i0 = p[j0]; let delta = INF, j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) { continue; }
        const cur = a[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= n; j++) { if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else { minv[j] -= delta; } }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const res = new Array(n).fill(-1);
  for (let j = 1; j <= n; j++) { if (p[j]) { res[p[j] - 1] = j - 1; } }
  return res;
}

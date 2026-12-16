/** Shared types for the Duels X bot. Everything here is plain data: no I/O. */

/** A 1000x market symbol exactly as Jupiter's GET /markets spells it ("SOL", "XAU"). */
export type Symbol = string;

/** One post from a player's timeline, already fetched (TikHub or X API). */
export interface Post {
  id: string;
  text: string;
  createdAt: string; // ISO
  kind: 'original' | 'reply' | 'quote';
  likes: number;
  reposts: number;
}

/** A coin found in one post. `explicit` is how sure we are the post is about that market (0..1). */
export interface Mention {
  postId: string;
  symbol: Symbol;
  explicit: number;
  /** The words that matched, for the audit trail only. Never posted publicly. */
  matched: string;
}

export type Stance = 'bull' | 'bear' | 'neutral' | 'unclear';

/** The sentiment of ONE post toward ONE coin. */
export interface Label {
  postId: string;
  symbol: Symbol;
  stance: Stance;
  confidence: number; // 0..1
}

/** What one player's timeline says about one coin. */
export interface CoinProfile {
  symbol: Symbol;
  mass: number;      // A_c: summed mention weight
  share: number;     // A_c / sum of A over all coins (0..1)
  posts: number;     // n_c: distinct posts that mention it
  bias: number;      // B'_c in [-1, 1], shrunk toward 0 when evidence is thin
  bullishPct: number; // for the reply: share of confident labels that are bull
  score: number;     // S_c: what the assignment maximises
  eligible: boolean;
  evidence: Array<string>; // top post ids, strongest first
}

export interface PlayerProfile {
  handle: string;
  coins: Array<CoinProfile>; // sorted by score, best first
  mood: number;              // M_p in [-1, 1]: overall market mood across all coin talk
  postsRead: number;
}

export type PickReason =
  | 'top_coin'          // their highest-scoring coin
  | 'next_coin'         // their top coin went to the other player; this is their next best
  | 'wildcard';         // no usable coin talk: assigned from the remaining markets

export type SideReason = 'coin_bias' | 'overall_mood' | 'momentum';

export interface PlayerPick {
  handle: string;
  symbol: Symbol;
  long: boolean;
  pickReason: PickReason;
  sideReason: SideReason;
  posts: number;
  bullishPct: number;
  /** When pickReason is next_coin: the coin they lost and who took it. */
  lost?: { symbol: Symbol; to: string };
}

export interface MarketInfo {
  symbol: Symbol;
  live: boolean;
  /** 24h price change, e.g. 0.031 = +3.1%. Used only as the last side tie-break. */
  change24h: number;
  /** 24h volume in USD. Used only to rank wildcard markets. */
  volume24h: number;
}

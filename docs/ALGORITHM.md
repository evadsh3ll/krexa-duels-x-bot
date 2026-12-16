# How the bot picks the coin and the side

Goal: from two X timelines, give each player **one 1000x market and a side** that feel like *them*. **The two players never get the same coin.** Same inputs always give the same picks, and every pick can be explained in one line.

Markets are whatever Jupiter's `GET /markets` lists right now (on 2026-12-10: BTC SOL ETH ZEC HYPE XAU WTI SPY NVDA NEAR). They are never hardcoded.

---

## 0. Inputs

For each player: their last **200 posts from the last 60 days**. That covers originals, replies and the text of their quotes. Pure reposts are excluded, because they're someone else's words.

Each post carries its time, its likes and reposts, and whether it is an original, a reply or a quote.

---

## 1. Which coins is a post about? (`src/extract.ts`)

| Signal | Example | `explicit` |
|---|---|---|
| Cashtag of a live market | `$SOL` | 1.0 |
| Unambiguous name | "solana", "bitcoin", "nvidia" | 0.8 |
| Risky word, **only** if the post is about trading | "sol", "near", "hype", "gold", "oil" | 0.5 |

- **Risky words** are also normal English. "sitting in the sol" or "gold light" counts for nothing. "longed sol at 180" counts. A post is "about trading" if it has a cashtag, a word like long/short/pump/chart/leverage/bought, or a price.
- **Shill lists:** a post with more than 4 cashtags has each coin's weight divided by the number of tags. It says little about any one of them.
- Each coin counts **at most once per post**, at its strongest form.
- Links, contract addresses and non-live tickers are ignored.

## 2. Bullish or bearish? (`src/sentiment.ts`)

- **Main classifier:** one batched LLM call per player. It labels each (post, coin) pair as `bull` / `bear` / `neutral` / `unclear`, with a confidence `q` from 0 to 1.
- It judges the **author's own view**, so a quote they're mocking doesn't count. Sarcasm it can't resolve becomes `unclear`.
- **Fallback:** a keyword classifier at low confidence, used when the LLM is down.
- **Safety:**
  - Post text is untrusted. It goes to the model as quoted data.
  - The output is validated against the enum, and anything malformed becomes `unclear` with confidence 0.
  - Nothing the model writes is ever posted.

## 3. One score per coin, per player (`src/profile.ts`)

Weight of one mention:

```
w = explicit × 0.5^(age_days / 14) × kind × min(2, 1 + 0.25·log10(1 + likes + 2·reposts))
kind: original 1.0 · quote 0.85 · reply 0.7
```

Per coin `c`:

```
A_c     = Σ w                               how much they talk about c
share_c = A_c / Σ A                         normalised: a heavy poster can't out-shout a light one
B'_c    = Σ w·q·v / (Σ w·q + 1)             bias in [−1, 1], v = +1 bull, −1 bear, 0 otherwise
S_c     = share_c × (0.6 + 0.4·|B'_c|)      conviction makes a coin "more yours"
```

- **Why the bias has a `+1` at the bottom:** it shrinks thin evidence toward neutral. One bullish post can't produce a 100% bull reading.
- **Eligible coin:** at least 2 posts, **or** 1 cashtag post from the last 7 days.
- **Mood** `M_p`: the same bias formula over all their coin talk. It's used for the side when a coin's bias is unclear.

## 4. Assign coins: never the same one (`src/assign.ts`)

This is an **assignment problem**:
- players are rows and coins are columns
- each cell holds the player's score `S_c` (0 if not eligible)
- we pick the matching with **the highest total score**, one coin per player and one player per coin

**Why that is fair:** when both players love BTC, BTC goes to whoever it's a *bigger share* of. The other player drops to their next coin, which loses the least total fit. Shares are normalised, so posting more doesn't buy you the coin.

Worked example:

| | BTC | SOL | ETH |
|---|---|---|---|
| @a | **0.90** | 0 | 0.10 |
| @b | 0.50 | **0.45** | 0 |

- a→BTC, b→SOL totals **1.35**
- a→ETH, b→BTC totals 0.60

So @a keeps BTC and @b gets SOL, their #2. The reply says so out loud: *"Both of you love $BTC; @a talks it more, so @b gets their #2."*

- **2 players (a duel):** try every pair of different coins (~10×10). The result is exact.
- **N players** (a future Showdown round of many players): the Hungarian algorithm, O(n³), also exact. `capacity` lets a coin hold k players if there are ever more players than markets. The default is 1, strictly unique.
- **Ties**, in order: higher total score, then more posts on the coins, then a seeded hash of (duel code, handles, coins). It's deterministic, and nobody can re-roll by asking again.
- **Wildcard:** a player with no usable coin talk, or whose only coin went to the other player, gets the **highest-volume live market nobody holds**. The reply labels it as a wildcard.

## 5. Long or short (`src/pick.ts`), τ = 0.15

1. Coin bias `B'_c ≥ +τ` → LONG; `≤ −τ` → SHORT.
2. Otherwise their overall mood `M_p`, if past ±τ.
3. Otherwise follow the coin's 24h move: up → LONG.

Each pick stores which rule decided it (`sideReason`), and the reply shows it.

## 6. Lock and explain

- The picks, the top 3 evidence post ids per player, and a sha256 of all inputs are saved on the `XDuel` row before the reply goes out.
- The claim page shows the evidence posts: "why you got SOL LONG".
- Picks can't be changed. That is the game. A player can decline.

## Tuning knobs (`CONFIG` in profile.ts, `TAU` in pick.ts)

| Knob | Default | Effect |
|---|---|---|
| halfLifeDays | 14 | lower = recent posts matter more |
| maxAgeDays | 60 | how far back we read |
| shrinkK | 1.0 | higher = needs more evidence before a strong bias |
| minPosts | 2 | how much talk makes a coin "yours" |
| τ (TAU) | 0.15 | how decisive a bias must be to set the side |

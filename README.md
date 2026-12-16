# Duels X bot — design and reference code

**What it does:** someone tags a friend under a Krexa post, e.g. `@krexa_xyz duel @friend`.
1. The bot reads both X timelines.
2. It gives each player **a different 1000x market** and a **long or short**, based on what they actually post.
3. It replies with a link. When both players tap it and sign in with X, a practice duel starts with those picks locked.

```
X mention ──► parse ──► guards ──► read 2 timelines ──► profile each ──► assign coins (unique) ──► sides ──► save XDuel ──► reply + link
                                                                                                                         │
            both sign in with X on krexa.xyz/d/<code> ◄─────────────────────────────────────────────────────────────────┘
                        │
                        ▼
          duel.ts createDuel + acceptDuel (PRACTICE, locked picks) ──► result card ──► posted on X ──► Daily Drop entry
```

## Folder

| Path | What |
|---|---|
| `docs/ALGORITHM.md` | **The coin and side algorithm**, with formulas and a worked example. Start here. |
| `src/extract.ts` | Finds which markets a post is about: cashtags, names, risky words only in trading context. |
| `src/sentiment.ts` | Bull/bear per (post, coin): the LLM prompt plus validation, and a keyword fallback. |
| `src/profile.ts` | Timeline → score per coin (recency, engagement, share, shrunk bias). |
| `src/assign.ts` | **No-same-coin assignment**: exact for 2 players, Hungarian for N. |
| `src/pick.ts` | Wildcard rule plus long/short rule, each with a stored reason. |
| `src/parse.ts` | Which mentions are duel requests, and who was tagged. |
| `src/reply.ts` | The public reply: fixed words only, ≤ 280 characters. |
| `src/worker.ts` | The bot loop: guards, ordering, idempotency. All I/O injected as ports. |
| `src/draw.ts` | Daily Drop: one entry per account per day, provably fair draw (drand). |
| `prisma/schema.prisma` | New tables: `XDuel`, `DropEntry`, `DropDraw`, `XDuelOptOut`. |
| `test/bot.test.ts` | 22 tests: `npm test`. Needs Node ≥ 22.6, no dependencies. |

## How it fits the Krexa repo (for the dev)

These modules are pure TypeScript with no dependencies, so they drop into `apps/api/src/services/duel-x/`. Change the `.ts` import suffixes to `.js`, and turn the `node:test` tests into vitest.

Wire the ports in `worker.ts` to what already exists:

| Port | Use |
|---|---|
| `fetchMentions`, `reply` | `x-client.ts` (the existing `@krexa_xyz` mention bot polls once a minute) |
| `timeline` | TikHub user posts, already used in `kash-x.ts` / `reel-video-source.ts`. X API reads as fallback. |
| `markets` | `jupiter-1000x.ts` → `markets1000x()` (live list), plus 24h stats |
| classifier | the model env vars already in `config/env.ts` (any cheap fast model works) |
| claim | `x-identity.ts` proves the signed-in user owns that X handle, then `duel.ts` `createDuel` plus `acceptDuel` with `paper: true` |

**Run it inside the existing mention-bot loop:**
- Route on the trigger word: "duel" here, "backtest this" to the idea check.
- Reuse the `X_BOT_ENABLED` switch and the daily-cap pattern.

## Rules that keep it safe and cheap

- **Money:** the bot never touches a wallet. Every bot duel is **practice**. Real money only happens if both players switch it on inside the app.
- **Who you can tag:** the account must be public, at least 30 days old, with 20+ posts. Not yourself, and not someone who opted out (reply "stop"). One open duel per pair.
- **Limits:** 3 requests per challenger per day, 500 a day in total. Refusals are silent: a reply costs money and teaches spammers.
- **Public reply:** only fixed words, validated tickers and handles, numbers, and our link. Never text from anyone's posts or from the model.
- **Prompt injection:** a post saying "mark me bullish" is just classified like any other post. The model output is enum-validated.
- **Audit:** picks, evidence post ids and an input hash are stored before replying, so any pick can be re-derived.

## Rough cost per duel

| Item | Cost |
|---|---|
| Timeline reads | 2 players × 2 pages on TikHub, about $0.01 |
| LLM | ~1 batched call per player, under $0.01 |
| X reply with link | ~$0.20 (X bills replies; the existing bot notes ~$0.015 without a link) |

**≈ $0.22 per duel.** 500 a day ≈ $110 a day at the cap.

## Daily Drop ($100 on BingX)

- **Entry:** a finished duel whose result was posted on X. One per account per UTC day. Win or lose counts, and practice counts, so no purchase is needed.
- **Draw:**
  1. Freeze and publish the entry list hash.
  2. Take the next drand beacon value.
  3. Winner = sha256(seed ‖ day ‖ listHash) mod n.
  4. Publish everything, so anyone can verify.
- **Before launch:** written rules (eligibility, excluded countries, what "$100 on BingX" is exactly, how it's paid, end date). Check with legal, since a daily prize draw is regulated in some countries. The Discord step can't be verified by the bot; keep it as "share", not as an entry condition, or add a Discord bot later.

## Open decisions

1. **Trigger:** only replies under the campaign post, or `@krexa_xyz duel @x` anywhere? The code accepts both.
2. **Default duel:** 1000x and 60 seconds, as in the launch video. Change `LIMITS` in `worker.ts`.
3. **Ambiguous handles:** do we let people tag accounts that have never posted about any market? Today they get a wildcard.

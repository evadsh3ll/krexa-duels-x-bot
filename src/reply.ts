/**
 * The public reply. Same policy as the existing mention bot (x-mentions.ts):
 * it is a post under OUR name, so nothing in it comes from anyone's posts or
 * from the model. Only fixed words, validated tickers, validated handles,
 * numbers, and our own link. Always ≤ 280 characters.
 */
import type { PlayerPick } from './types.ts';

export const MAX = 280;
const okHandle = (h: string) => /^[A-Za-z0-9_]{1,15}$/.test(h);
const okSym = (s: string) => /^[A-Z0-9]{1,6}$/.test(s);

function line(p: PlayerPick): string {
  const side = p.long ? 'LONG' : 'SHORT';
  const why = p.pickReason === 'wildcard' ? 'wildcard, no coin talk found'
    : p.sideReason === 'coin_bias' ? `${p.posts} posts, ${Math.round((p.long ? p.bullishPct : 1 - p.bullishPct) * 100)}% ${p.long ? 'bullish' : 'bearish'}`
    : p.sideReason === 'overall_mood' ? `${p.posts} posts, side from your overall mood`
    : `${p.posts} posts, side from 24h trend`;
  return `@${p.handle}: $${p.symbol} ${side} (${why})`;
}

export function duelReply(a: PlayerPick, b: PlayerPick, link: string, opts: { leverage: number; seconds: number; practice: boolean }): string {
  if (![a.handle, b.handle].every(okHandle) || ![a.symbol, b.symbol].every(okSym)) { throw new Error('unsafe reply input'); }
  const clash = b.lost ? `Both of you love $${b.lost.symbol}; @${a.handle} talks it more, so @${b.handle} gets their #2.` : a.lost ? `Both of you love $${a.lost.symbol}; @${b.handle} talks it more, so @${a.handle} gets their #2.` : '';
  const terms = `${opts.leverage}x · ${opts.seconds >= 60 ? `${Math.round(opts.seconds / 60)} min` : `${opts.seconds}s`}${opts.practice ? ' · practice' : ''}`;
  const head = 'Duel set.';
  const tail = `Both tap to start: ${link}`;
  for (const parts of [[head, line(a), 'vs', line(b), clash, terms, tail], [head, line(a), 'vs', line(b), terms, tail]]) {
    const t = parts.filter(Boolean).join('\n').replace('\nvs\n', '\nvs\n');
    if (t.length <= MAX) { return t; }
  }
  // Short form: drop the reasons.
  const s = (p: PlayerPick) => `@${p.handle} $${p.symbol} ${p.long ? 'LONG' : 'SHORT'}`;
  return `${head}\n${s(a)} vs ${s(b)}\n${terms}\n${tail}`;
}

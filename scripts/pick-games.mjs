// Picks five finished games with closing lines and writes site/data/today.json.
// Runs every morning from .github/workflows/daily.yml. Needs Node 20+, no packages.
import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import { LEAGUES } from '../site/scoring.js';

const FEEDS = {
  nfl: ['football', 'nfl'], cfb: ['football', 'college-football'],
  nba: ['basketball', 'nba'], wnba: ['basketball', 'wnba'],
  mcbb: ['basketball', 'mens-college-basketball'], wcbb: ['basketball', 'womens-college-basketball'],
  nhl: ['hockey', 'nhl'], mlb: ['baseball', 'mlb'],
};
export const ROUNDS = 5;
const MAX_PER_LEAGUE = 2;     // relaxed only when few sports are in season
const LOOK_BACK = [3, 7, 14]; // days; widens if there are not enough games
const DATA = new URL('../site/data/', import.meta.url);

// ---- reading the feeds ----
export const toNumber = v => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (/^(even|ev)$/i.test(v ?? '')) return 100;
  const m = /[+-]?\d+(\.\d+)?/.exec(String(v ?? '').replace('−', '-'));
  return m ? +m[0] : /^pk$/i.test(v ?? '') ? 0 : null;
};
const first = (...xs) => { for (const x of xs) { const n = toNumber(x); if (n !== null) return n; } return null; };

export function readOdds(json, league) {
  const item = (json.items ?? []).filter(o => !/live/i.test(o.provider?.name ?? ''))
    .sort((a, b) => (a.provider?.priority ?? 99) - (b.provider?.priority ?? 99))[0];
  if (!item) return null;
  const h = item.homeTeamOdds ?? {}, a = item.awayTeamOdds ?? {};
  const total = first(item.close?.total?.american, item.overUnder);
  let line;
  if (LEAGUES[league].ml) {
    const hm = first(h.close?.moneyLine?.american, h.moneyLine), am = first(a.close?.moneyLine?.american, a.moneyLine);
    if (hm === null || am === null) return null;
    const fav = Math.min(hm, am);
    line = fav >= -100 || hm === am ? 0 : hm < am ? fav + 100 : -(fav + 100);
  } else line = first(h.close?.pointSpread?.american, item.spread);
  return line === null || total === null ? null : { line, total };
}

export function readGames(json, league, day) {
  return (json.events ?? []).flatMap(e => {
    const c = e.competitions?.[0], st = (c?.status ?? e.status)?.type;
    if (!st?.completed || !/FINAL/.test(st.name ?? '')) return [];
    const side = w => {
      const x = c.competitors?.find(t => t.homeAway === w), t = x?.team;
      return t && { place: t.location, nick: t.name ?? '', abbr: t.abbreviation, color: t.color ?? '', alt: t.alternateColor ?? '', score: +x.score };
    };
    const home = side('home'), away = side('away');
    if (!home?.place || !away?.place) return [];
    // Two teams in one city (Lakers and Clippers) read better with nicknames up front.
    if (home.place === away.place) for (const t of [home, away]) [t.place, t.nick] = [t.nick, t.place];
    return [{ id: e.id, league, day, neutral: !!c.neutralSite, note: c.notes?.[0]?.headline ?? '', away, home }];
  });
}

export function usable(g) {
  const L = LEAGUES[g.league];
  return Math.abs(g.line) <= L.line[0] && g.total >= L.total[0] && g.total <= L.total[1];
}

// ---- choosing ----
export function rng(text) { // same date, same shuffle
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; };
}
export function shuffle(xs, rand) {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
// Goes league by league so a 30-game college slate can't crowd out everything else.
export function* order(games, rand) {
  const piles = shuffle(Object.values(Object.groupBy(games, g => g.league)), rand).map(p => shuffle(p, rand));
  while (piles.some(p => p.length)) for (const p of piles) if (p.length) yield p.pop();
}
export async function choose(games, rand, getOdds) {
  const picked = [], spare = [], count = {};
  for (const g of order(games, rand)) {
    if (picked.length === ROUNDS) break;
    const full = (count[g.league] ?? 0) >= MAX_PER_LEAGUE;
    if (full && spare.length >= ROUNDS) continue;
    const odds = await getOdds(g);
    if (!odds || !usable({ ...g, ...odds })) continue;
    if (full) spare.push({ ...g, ...odds });
    else { picked.push({ ...g, ...odds }); count[g.league] = (count[g.league] ?? 0) + 1; }
  }
  return shuffle([...picked, ...spare].slice(0, ROUNDS), rand);
}

// ---- running ----
async function getJSON(url) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`${r.status} from ${url}`);
      return await r.json();
    } catch (e) { if (i === 2) throw e; await new Promise(s => setTimeout(s, 1500 * (i + 1))); }
  }
}
const back = (date, n) => { const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

async function main() {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  const current = JSON.parse(await readFile(new URL('today.json', DATA), 'utf8').catch(() => '{}'));
  if (current.date === today && process.env.FORCE !== 'true') return console.log(`Games for ${today} are already set.`);

  await mkdir(new URL('archive/', DATA), { recursive: true });
  const used = new Set();
  for (const f of (await readdir(new URL('archive/', DATA))).filter(f => f.endsWith('.json')).sort().slice(-30))
    for (const g of JSON.parse(await readFile(new URL('archive/' + f, DATA), 'utf8')).games) used.add(g.id);

  const games = [];
  let picks = [], from = 1;
  const cache = new Map();
  const getOdds = async g => {
    if (!cache.has(g.id)) {
      const [s, l] = FEEDS[g.league];
      cache.set(g.id, await getJSON(`https://sports.core.api.espn.com/v2/sports/${s}/leagues/${l}/events/${g.id}/competitions/${g.id}/odds`)
        .then(j => readOdds(j, g.league)).catch(e => (console.warn('No odds:', e.message), null)));
    }
    return cache.get(g.id);
  };
  for (const days of LOOK_BACK) {
    for (; from <= days; from++) {
      const day = back(today, from);
      // Without extra filters, the college feeds return mostly ranked teams, which suits a guessing game.
      const found = await Promise.all(Object.entries(FEEDS).map(([key, [s, l]]) =>
        getJSON(`https://site.api.espn.com/apis/site/v2/sports/${s}/${l}/scoreboard?dates=${day.replaceAll('-', '')}`)
          .then(j => readGames(j, key, day)).catch(e => (console.warn('Skipped a feed:', e.message), []))));
      games.push(...found.flat().filter(g => !used.has(g.id)));
    }
    picks = await choose(games, rng(today), getOdds);
    if (picks.length === ROUNDS) break;
  }
  if (picks.length < ROUNDS) throw new Error(`Only found ${picks.length} games with lines. Yesterday's set stays up.`);
  const out = JSON.stringify({ date: today, games: picks }, null, 1) + '\n';
  await writeFile(new URL('today.json', DATA), out);
  await writeFile(new URL(`archive/${today}.json`, DATA), out);
  for (const g of picks) console.log(`${g.league}: ${g.away.place} at ${g.home.place}  line ${g.line}  total ${g.total}`);
}
if (process.argv[1] && import.meta.url === new URL('file://' + process.argv[1]).href) await main();

import test from 'node:test';
import assert from 'node:assert/strict';
import { points, scoreGame, outcome } from '../site/scoring.js';
import { readOdds, readGames, choose, rng, usable, toNumber } from './pick-games.mjs';

test('closer guesses score more', () => {
  assert.equal(points(-7, -7, 14), 100);
  assert.equal(points(-3.5, -7, 14), 75);
  assert.equal(points(7, -7, 14), 0);
  assert.equal(points(40, -7, 14), 0);
});
const nba = { items: [{ provider: { name: 'DraftKings', priority: 1 }, overUnder: 219, spread: 2,
  homeTeamOdds: { moneyLine: 102, close: { pointSpread: { american: '+1.5' } } },
  awayTeamOdds: { moneyLine: -121, close: { pointSpread: { american: '-1.5' } } }, close: { total: { american: '218.5' } } }] };
test('reads closing numbers first', () => assert.deepEqual(readOdds(nba, 'nba'), { line: 1.5, total: 218.5 }));
test('falls back when there is no close', () => assert.deepEqual(readOdds({ items: [{ spread: -14, overUnder: 42.5 }] }, 'nfl'), { line: -14, total: 42.5 }));
test('moneylines from either side', () => {
  const o = (h, a) => readOdds({ items: [{ overUnder: 6.5, homeTeamOdds: { moneyLine: h }, awayTeamOdds: { moneyLine: a } }] }, 'nhl').line;
  assert.equal(o(134, -162), 62); assert.equal(o(-162, 134), -62); assert.equal(o(-110, -110), 0);
});
test('no odds, no game', () => { assert.equal(readOdds({ items: [] }, 'nba'), null); assert.equal(toNumber('OFF'), null); });
const ev = (id, name, done) => ({ id, competitions: [{ status: { type: { completed: done, name } }, competitors: ['home', 'away'].map(w => ({ homeAway: w, score: '20', team: { location: w, name: 'X', abbreviation: w[0] } })) }] });
test('only finished games count', () => assert.deepEqual(readGames({ events: [ev('1', 'STATUS_FINAL', true), ev('2', 'STATUS_POSTPONED', false), ev('3', 'STATUS_CANCELED', true)] }, 'nba', '2026-12-22').map(g => g.id), ['1']));
const pool = n => Object.entries(n).flatMap(([league, k]) => Array.from({ length: k }, (_, i) => ({ id: league + i, league })));
const odds = async g => ({ line: 3, total: { nba: 220, mcbb: 150, nhl: 6, nfl: 44, mlb: 8 }[g.league] });
test('five picks, mixed, repeatable', async () => {
  const p = pool({ mcbb: 30, nba: 8, nhl: 6, nfl: 3 });
  const a = await choose(p, rng('2026-12-25'), odds), b = await choose(p, rng('2026-12-25'), odds);
  assert.equal(a.length, 5); assert.deepEqual(a, b); assert.equal(new Set(a.map(g => g.id)).size, 5);
  assert.equal(new Set(a.map(g => g.league)).size, 4);
});
test('one sport in season still fills the day', async () => assert.equal((await choose(pool({ mlb: 15 }), rng('x'), odds)).length, 5));
test('covers and totals', () => {
  const g = { league: 'cfb', line: -17.5, total: 51.5, home: { place: 'Texas', score: 44 }, away: { place: 'Boise State', score: 18 } };
  assert.equal(outcome(g), 'Texas covered and the over hit'); assert.ok(usable(g));
  assert.equal(scoreGame(g, { line: -17.5, total: 51.5 }).sum, 200);
  assert.equal(outcome({ ...g, line: -26, total: 62 }), 'the spread was a push and the total was a push');
});

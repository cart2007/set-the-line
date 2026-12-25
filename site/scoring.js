// How far off you can be before a guess is worth nothing, and slider limits, per league.
// line: [slider limit, zero-point miss]   total: [min, max, zero-point miss]
export const LEAGUES = {
  nfl:   { name: 'NFL',                         line: [21, 14],   total: [28, 64, 20] },
  cfb:   { name: 'college football',            line: [50, 20],   total: [28, 84, 26] },
  nba:   { name: 'NBA',                         line: [24, 14],   total: [190, 262, 30] },
  wnba:  { name: 'WNBA',                        line: [24, 14],   total: [140, 196, 26] },
  mcbb:  { name: "men's college basketball",    line: [45, 20],   total: [110, 190, 34] },
  wcbb:  { name: "women's college basketball",  line: [50, 24],   total: [100, 184, 34] },
  nhl:   { name: 'NHL',                         line: [300, 150], total: [4, 9, 2.5], ml: true },
  mlb:   { name: 'MLB',                         line: [300, 150], total: [5, 15, 4],  ml: true },
};

// Lines are stored from the home team's side: negative means home is favored.
// Moneylines use the same idea with 100 taken off: home at -162 is stored as -62.
export function points(guess, real, zeroAt, grace = 0) {
  const miss = Math.max(0, Math.abs(guess - real) - grace);
  return Math.max(0, Math.round(100 * (1 - miss / zeroAt)));
}

export function scoreGame(game, guess) {
  const L = LEAGUES[game.league];
  // Moneylines move in steps of 5 on the slider, so the nearest step counts as exact.
  const line = points(guess.line, game.line, L.line[1], L.ml ? 2.5 : 0);
  const total = points(guess.total, game.total, L.total[2]);
  return { line, total, sum: line + total };
}

export function outcome(game) {
  const { home, away, line, total } = game;
  const margin = home.score - away.score, sum = home.score + away.score;
  const ou = sum === total ? 'the total was a push' : sum > total ? 'the over hit' : 'the under hit';
  let side;
  if (LEAGUES[game.league].ml) {
    const fav = line < 0 ? home : away;
    side = line === 0 ? `${margin > 0 ? home.place : away.place} won`
      : `the favorite ${(fav === home) === (margin > 0) ? 'won' : 'lost'}`;
  } else {
    const m = margin + line;
    side = m === 0 ? 'the spread was a push' : `${m > 0 ? home.place : away.place} covered`;
  }
  return `${side} and ${ou}`;
}

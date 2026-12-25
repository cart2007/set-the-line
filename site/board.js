import { BOARD } from './config.js';

export const boardOn = !!(BOARD.url && BOARD.key);
const read = k => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// The random id proves a score belongs to this browser. It is never shown to anyone.
export const me = {
  id: read('stl:player') ?? '',
  name: read('stl:name') ?? '',
  save(n) { this.name = n; write('stl:name', n); },
};
if (!me.id) { me.id = crypto.randomUUID(); write('stl:player', me.id); }

async function call(fn, body) {
  const r = await fetch(`${BOARD.url}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { apikey: BOARD.key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
export const submit = (name, day, score) => call('submit_score', { p_player: me.id, p_name: name, p_day: day, p_score: score });
export const fetchBoard = (board, day) => call('leaderboard', { p_board: board, p_day: day, p_player: me.id });
export const rowsHTML = rows => `<ol class="ranks">${rows.map(r =>
  `<li class="${r.me ? 'me' : ''}"><span>${+r.rank}</span><i>${esc(r.name)}${r.me ? ' (you)' : ''}</i><b>${(+r.score).toLocaleString('en-US')}</b></li>`).join('')}</ol>`;

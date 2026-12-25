// Confirms the leaderboard answers. The daily visit also keeps the free database from pausing.
import { BOARD } from '../site/config.js';
const call = async (fn, body) => {
  const r = await fetch(`${BOARD.url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: BOARD.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${await r.text()}`);
  return r.json();
};
if (BOARD.url) {
  const day = new Date().toISOString().slice(0, 10), id = '00000000-0000-4000-8000-000000000000';
  const board = await call('leaderboard', { p_board: 'all', p_day: day, p_player: id });
  // An invalid name, so nothing is saved.
  const reply = await call('submit_score', { p_player: id, p_name: '!', p_day: day, p_score: 0 });
  if (!Array.isArray(board.rows) || reply.ok !== false) throw new Error('Unexpected answer from the leaderboard');
  // An unknown step, so nothing is counted.
  const c = await fetch(`${BOARD.url}/rest/v1/rpc/count_visit`, { method: 'POST', headers: { apikey: BOARD.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_visitor: id, p_step: 'check' }) });
  if (!c.ok) throw new Error(`count_visit: ${c.status} ${await c.text()}`);
  console.log(`Leaderboard is up, ${board.rows.length} players listed.`);
}

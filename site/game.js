import { LEAGUES, scoreGame, outcome } from './scoring.js';

const app = document.getElementById('app');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const day = (s, o) => new Date(s + 'T12:00:00').toLocaleDateString('en-US', o);

// ---- team colors ----
const rgb = h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
const lum = h => { const [r, g, b] = rgb(h).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const apart = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i])) > 110;
const ink = h => lum(h) > .18 ? '#000' : '#fff';
function colors(g) {
  const ok = c => /^[0-9a-f]{6}$/i.test(c || '');
  const h = ok(g.home.color) ? g.home.color : '222222';
  const a = [g.away.color, g.away.alt, 'e4e4e4', '333333'].find(c => ok(c) && apart(c, h));
  return { h, a };
}

// ---- wording ----
const num = n => String(Math.abs(n));
function lineText(g, v) {
  if (LEAGUES[g.league].ml) return v === 0 ? 'Even' : `${(v < 0 ? g.home : g.away).abbr} −${100 + Math.abs(v)}`;
  return v === 0 ? "Pick 'em" : `${(v < 0 ? g.home : g.away).abbr} −${num(v)}`;
}
const missText = m => m === 0 ? 'Dead on' : `${+m.toFixed(1)} off`;

let set, state, stats;

async function start() {
  try {
    const r = await fetch('data/today.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    set = await r.json();
  } catch {
    app.innerHTML = `<p class="msg">Today's games didn't load. Check your connection, then reload the page.</p>`;
    return;
  }
  document.getElementById('date').textContent = day(set.date, { weekday: 'long', month: 'long', day: 'numeric' });
  state = load('stl:' + set.date, { guesses: [] });
  stats = load('stl:stats', { days: {} });
  state.guesses.length >= set.games.length ? finish() : round(state.guesses.length);
}

const pips = now => `<ol class="rounds" aria-label="Round ${now + 1} of ${set.games.length}">${set.games.map((g, i) => {
  const s = state.guesses[i] && scoreGame(g, state.guesses[i]).sum;
  return `<li class="${i === now ? 'now' : ''}"><i style="width:${s == null ? 0 : s / 2}%"></i></li>`;
}).join('')}</ol>`;

function field(g, scores) {
  const { a, h } = colors(g);
  const names = `<div><b>${esc(g.away.place)}</b><span>${esc(g.away.nick)}</span>${scores ? `<em>${+g.away.score}</em>` : ''}</div>
    <div><b>${esc(g.home.place)}</b><span>${esc(g.home.nick)}</span>${scores ? `<em>${+g.home.score}</em>` : ''}</div>`;
  return `<div class="side" style="--c:#${a};--t:${ink(a)}">${names}</div>
    <div class="side home" aria-hidden="true" style="--c:#${h};--t:${ink(h)}">${names}</div><div class="edge"></div>`;
}
const about = g => `<p class="about">${esc(LEAGUES[g.league].name.replace(/^./, c => c.toUpperCase()))}, ${day(g.day, { weekday: 'long', month: 'short', day: 'numeric' })}, ${g.neutral ? 'neutral site' : `at ${esc(g.home.place)}`}${g.note ? `. ${esc(g.note)}` : ''}</p>`;

function round(i) {
  const g = set.games[i], L = LEAGUES[g.league], max = L.line[0];
  const step = L.ml ? 5 : .5, [lo, hi] = L.total;
  const v = { line: 0, total: Math.round((lo + hi) / 2) };
  app.innerHTML = `${pips(i)}
  <div class="field">${field(g)}
    <input id="line" type="range" min="${-max}" max="${max}" step="${step}" value="0" aria-label="${L.ml ? 'Favorite and moneyline' : 'Favorite and spread'}">
  </div>${about(g)}
  <div class="panel">
    <section class="pick"><h2>${L.ml ? 'Moneyline' : 'Spread'}</h2>
      <div class="dial"><button class="plain" data-k="line" data-d="-1" aria-label="Move toward ${esc(g.home.place)}">‹</button><div class="val" id="lineV"></div><button class="plain" data-k="line" data-d="1" aria-label="Move toward ${esc(g.away.place)}">›</button></div>
      <small>${L.ml ? "Drag the border into the underdog's side. −150 is a modest favorite, −300 a heavy one." : "Drag the border into the underdog's side."}</small></section>
    <section class="pick"><h2>Over/under</h2>
      <div class="dial"><button class="plain" data-k="total" data-d="-1" aria-label="Lower total">−</button><div class="val" id="totalV"></div><button class="plain" data-k="total" data-d="1" aria-label="Higher total">+</button></div>
      <input id="total" type="range" min="${lo}" max="${hi}" step="0.5" value="${v.total}" aria-label="Over/under"></section>
  </div>
  <div class="go"><button id="lock">Lock it in</button></div>`;
  const F = app.querySelector('.field'), line = app.querySelector('#line'), total = app.querySelector('#total');
  const draw = () => {
    v.line = +line.value; v.total = +total.value;
    F.style.setProperty('--p', (v.line + max) / (2 * max));
    app.querySelector('#lineV').textContent = lineText(g, v.line);
    line.setAttribute('aria-valuetext', lineText(g, v.line));
    app.querySelector('#totalV').textContent = v.total;
  };
  line.oninput = total.oninput = draw;
  app.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
    const el = b.dataset.k === 'line' ? line : total;
    el.value = +el.value + b.dataset.d * el.step; draw();
  });
  app.querySelector('#lock').onclick = () => {
    state.guesses[i] = { ...v }; save('stl:' + set.date, state); reveal(i);
  };
  draw();
}

function reveal(i) {
  const g = set.games[i], L = LEAGUES[g.league], max = L.line[0], u = state.guesses[i], s = scoreGame(g, u);
  const pos = x => Math.min(1, Math.max(0, (x + max) / (2 * max)));
  const lineMiss = Math.abs(u.line - g.line), last = i === set.games.length - 1;
  const cell = (name, real, mine, miss, pts) => `<section class="cell"><h2>${name}</h2><div class="val">${esc(real)}</div>
    <p>You said ${esc(mine)}</p><p>${miss}</p><strong>${pts} points</strong></section>`;
  app.innerHTML = `${pips(i)}
  <div class="field" style="--p:${pos(u.line)};--r:${pos(g.line)}">${field(g, true)}<div class="real"></div></div>
  <p class="about">The striped line is where the sportsbooks had it.</p>
  <div class="panel" role="status">
    ${cell(L.ml ? 'Real moneyline' : 'Real spread', lineText(g, g.line), lineText(g, u.line), missText(L.ml && lineMiss <= 2.5 ? 0 : lineMiss), s.line)}
    ${cell('Real over/under', g.total, u.total, missText(Math.abs(u.total - g.total)), s.total)}
  </div>
  <p class="out">${esc(outcome(g).replace(/^./, c => c.toUpperCase()))}.</p>
  <div class="go"><button id="next">${last ? 'See your score' : 'Next game'}</button></div>`;
  const n = app.querySelector('#next');
  n.onclick = () => { last ? finish() : round(i + 1); scrollTo(0, 0); };
  n.focus({ preventScroll: true });
}

function finish() {
  const rows = set.games.map((g, i) => ({ g, s: scoreGame(g, state.guesses[i]).sum }));
  const sum = rows.reduce((t, r) => t + r.s, 0);
  if (stats.days[set.date] !== sum) { stats.days[set.date] = sum; save('stl:stats', stats); }
  const all = Object.values(stats.days);
  let streak = 0;
  for (let d = new Date(set.date + 'T12:00:00Z'); stats.days[d.toISOString().slice(0, 10)] != null; d.setUTCDate(d.getUTCDate() - 1)) streak++;
  const word = sum >= 900 ? 'The books should hire you.' : sum >= 750 ? 'Sharp. Very few misses.' : sum >= 550 ? 'Solid read on the board.' : sum >= 350 ? 'A few got away from you.' : 'Rough slate. New games tomorrow.';
  app.innerHTML = `<div class="total"><b>${sum}</b><p>out of 1,000. ${word}</p></div>
  <ol class="card">${rows.map(({ g, s }) => { const c = colors(g); return `<li style="--a:#${c.a};--h:#${c.h}"><span>${esc(g.away.place)} at ${esc(g.home.place)}</span><b>${s}</b></li>`; }).join('')}</ol>
  <div class="stats"><div><b>${streak}</b>day streak</div><div><b>${Math.round(all.reduce((a, b) => a + b, 0) / all.length)}</b>average</div><div><b>${Math.max(...all)}</b>best day</div></div>
  <div class="go"><button id="share">Copy result</button></div><p class="msg" style="padding:0 20px 32px">Five new games every morning.</p>`;
  const share = app.querySelector('#share');
  share.onclick = async () => {
    const bar = rows.map(r => r.s >= 160 ? '🟩' : r.s >= 100 ? '🟨' : r.s >= 50 ? '🟧' : '🟥').join('');
    const url = /github\.io$/.test(location.hostname) ? '\n' + location.origin + location.pathname : '';
    const text = `Set the Line, ${day(set.date, { month: 'short', day: 'numeric' })}\n${bar} ${sum}/1000${url}`;
    try { await navigator.clipboard.writeText(text); share.textContent = 'Copied'; }
    catch { share.parentElement.insertAdjacentHTML('afterend', `<p class="msg" style="padding:0 20px 24px;white-space:pre-line">${esc(text)}</p>`); }
  };
}
start();

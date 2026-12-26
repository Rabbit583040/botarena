import { playDuel, leaderboard, compareVersions, exportDuel, importDuel, ORDERS_PER_LEG, START_CAPACITY } from './engine.js';
import { BOTS, botById, makeVersion } from './bots.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let roster = [...BOTS];
const findBot = (id) => roster.find((b) => b.id === id) || botById(id);

/* ---------- robot portraits (procedural SVG, per-bot hardware) ---------- */
function robotSVG(bot, size = 150) {
  const c = bot.color, a = bot.accent;
  const antenna = {
    fin: `<path d="M75 6 L86 34 L64 34 Z" fill="${a}"/><circle cx="75" cy="8" r="4" fill="#fff"/>`,
    dish: `<line x1="75" y1="34" x2="75" y2="16" stroke="${a}" stroke-width="4"/><path d="M52 16 Q75 -4 98 16 Q75 26 52 16Z" fill="${a}"/><circle cx="75" cy="13" r="3.5" fill="#fff"/>`,
    twin: `<line x1="58" y1="34" x2="50" y2="12" stroke="${a}" stroke-width="4" stroke-linecap="round"/><line x1="92" y1="34" x2="100" y2="12" stroke="${a}" stroke-width="4" stroke-linecap="round"/><circle cx="50" cy="10" r="5" fill="${c}"/><circle cx="100" cy="10" r="5" fill="${c}"/>`,
    ball: `<line x1="75" y1="34" x2="75" y2="18" stroke="${a}" stroke-width="4"/><circle cx="75" cy="13" r="8" fill="${c}"/><circle cx="72" cy="10" r="2.6" fill="#fff"/>`,
  }[bot.antenna || 'ball'];
  const eyes = bot.eyes === 'visor'
    ? `<rect x="46" y="52" width="58" height="17" rx="8.5" fill="#0a1024"/><rect x="52" y="57" width="20" height="7" rx="3.5" fill="${c}"/><rect x="78" y="57" width="20" height="7" rx="3.5" fill="${c}"/>`
    : `<circle cx="60" cy="60" r="10" fill="#0a1024"/><circle cx="90" cy="60" r="10" fill="#0a1024"/><circle cx="60" cy="60" r="5" fill="${c}"/><circle cx="90" cy="60" r="5" fill="${c}"/><circle cx="62" cy="57" r="1.8" fill="#fff"/><circle cx="92" cy="57" r="1.8" fill="#fff"/>`;
  return `<svg class="robot" width="${size}" height="${size}" viewBox="0 0 150 150" role="img" aria-label="${esc(bot.name)} robot">
  <defs><linearGradient id="g-${bot.id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="${a}"/></linearGradient>
  <linearGradient id="m-${bot.id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3d4f8f"/><stop offset="1" stop-color="#1b2852"/></linearGradient></defs>
  ${antenna}
  <rect x="34" y="46" width="10" height="26" rx="5" fill="url(#m-${bot.id})"/><rect x="106" y="46" width="10" height="26" rx="5" fill="url(#m-${bot.id})"/>
  <circle cx="39" cy="59" r="3" fill="${c}"/><circle cx="111" cy="59" r="3" fill="${c}"/>
  <rect x="42" y="32" width="66" height="52" rx="16" fill="url(#m-${bot.id})" stroke="${c}" stroke-width="2.5"/>
  <rect x="42" y="32" width="66" height="14" rx="7" fill="url(#g-${bot.id})" opacity=".9"/>
  ${eyes}
  <rect x="62" y="75" width="26" height="4" rx="2" fill="${c}" opacity=".85"/>
  <path d="M30 96 Q14 108 20 126" stroke="url(#m-${bot.id})" stroke-width="11" fill="none" stroke-linecap="round"/>
  <path d="M120 96 Q136 108 130 126" stroke="url(#m-${bot.id})" stroke-width="11" fill="none" stroke-linecap="round"/>
  <circle cx="20" cy="128" r="8" fill="${a}"/><circle cx="130" cy="128" r="8" fill="${a}"/>
  <rect x="46" y="88" width="58" height="40" rx="13" fill="url(#m-${bot.id})" stroke="${c}" stroke-width="2.5"/>
  <rect x="56" y="96" width="38" height="22" rx="6" fill="#0a1024"/>
  <rect x="60" y="112" width="7" height="4" fill="${c}"/><rect x="69" y="107" width="7" height="9" fill="${c}"/><rect x="78" y="101" width="7" height="15" fill="${a}"/><rect x="87" y="104" width="5" height="12" fill="#fff" opacity=".8"/>
  <rect x="58" y="128" width="34" height="16" rx="3" fill="#b07a3f"/><rect x="58" y="128" width="34" height="5" fill="#8a5a2b"/><line x1="75" y1="128" x2="75" y2="144" stroke="#8a5a2b" stroke-width="3"/>
  <ellipse cx="75" cy="146" rx="30" ry="4" fill="#0a1024"/><rect x="52" y="140" width="46" height="7" rx="3.5" fill="url(#g-${bot.id})"/>
  </svg>`;
}

/* ---------- shared duel stage rendering ---------- */
function sideState(log, pos) {
  // totals / wins / capacity for display sides A (log.bots[0]) and B (log.bots[1])
  const [A, B] = log.bots;
  const out = { [A.id]: { score: 0, won: 0, cap: START_CAPACITY }, [B.id]: { score: 0, won: 0, cap: START_CAPACITY } };
  for (let i = 0; i <= pos && i < log.entries.length; i++) {
    const e = log.entries[i];
    if (e.winner) { out[e.winner].score += e.profit; out[e.winner].won++; }
    e.seats.forEach((id, seat) => { out[id].cap = e.capacityAfter[seat]; });
  }
  if (pos >= 0 && log.entries[pos] && log.entries[pos].leg === 2 && pos === ORDERS_PER_LEG) { /* leg2 start caps already in entry */ }
  return out;
}
function botCardHTML(bot, side, log, pos, entry) {
  const st = sideState(log, pos)[bot.id];
  const seat = entry ? entry.seats.indexOf(bot.id) : (side === 'A' ? 0 : 1);
  const isWinner = entry && entry.winner === bot.id;
  const capPct = Math.round((st.cap / START_CAPACITY) * 100);
  return `<div class="bot-head"><span class="seat-tag ${seat === 0 ? 'priority' : ''}">${side} · SEAT ${seat}${seat === 0 ? ' ★ TIE PRIORITY' : ''}</span>
    <span class="seat-tag">${isWinner ? '🏆 WON ORDER' : 'ORDERS WON ' + st.won}</span></div>
  <div class="bot-name">${esc(bot.name)}</div><p class="bot-tag">${esc(bot.tagline)}</p>
  <div class="robot-wrap">${robotSVG(bot)}</div>
  <div class="bot-stats">
    <div class="stat"><label>SCORE</label><b>${st.score}</b> <span class="sub">pts</span></div>
    <div class="stat"><label>CAPACITY LEFT</label><b>${st.cap}</b> <span class="sub">/ ${START_CAPACITY}</span></div>
  </div>
  <div class="bar"><i style="width:${capPct}%"></i></div>
  <div class="bar-label"><span>CAPACITY</span><span>${capPct}%</span></div>`;
}
function orderHTML(log, pos) {
  const e = pos >= 0 ? log.entries[pos] : null;
  const next = log.entries[Math.min(pos + 1, 59)];
  const o = e || next;
  const room = o.ceiling - o.cost;
  return `<div class="order-no">${e ? 'Order' : 'Next order'}<b>#${o.index + 1}<span style="color:var(--dim);font-size:15px"> / 30</span></b></div>
  <div class="parcel">📦</div>
  <div class="order-facts">
    <div class="fact"><label>SIZE</label><b>${o.size}</b> <span class="sub" style="color:var(--muted)">units</span></div>
    <div class="fact ceiling"><label>PRICE CEILING</label><b>${o.ceiling}</b></div>
    <div class="fact cost"><label>COST 3×${o.size}</label><b>${o.cost}</b></div>
    <div class="fact room"><label>MAX PROFIT</label><b>${room > 0 ? '+' + room : room}</b></div>
  </div>
  <div class="leg-pill">LEG ${o.leg} / 2<br><span style="font-weight:600;font-size:10.5px">${o.leg === 1 ? 'A holds seat 0' : 'seats swapped · B seat 0'}</span></div>`;
}
function revealHTML(log, pos, botsBySide) {
  const e = pos >= 0 ? log.entries[pos] : null;
  const card = (bot) => {
    if (!e) return `<div class="bid-card sealed" style="--c:${bot.color}"><div class="who">${esc(bot.name)} · sealed bid</div><div class="bid">•••</div><div class="note">Press Play or Step to reveal both bids at once.</div></div>`;
    const seat = e.seats.indexOf(bot.id);
    const bid = e.bids[seat], valid = e.valid[seat], won = e.winner === bot.id;
    const note = bid === null ? 'passed — keeps capacity for later orders'
      : !valid ? `invalid: ${esc(e.reasons[seat])}`
      : won ? `wins · profit ${bid} − ${e.cost} = <b style="color:var(--green)">+${e.profit}</b> · capacity −${e.size}`
      : `valid, but ${e.winner ? 'beaten by the lower bid' : 'no winner'} · capacity kept`;
    return `<div class="bid-card flip ${won ? 'won' : 'lost'}" style="--c:${bot.color}"><div class="who">${esc(bot.name)} ${won ? '🏆' : ''}</div><div class="bid">${bid === null ? 'PASS' : bid}</div><div class="note">${note}</div></div>`;
  };
  return `${card(botsBySide[0])}<div class="vs">VS</div>${card(botsBySide[1])}`;
}
function chartSVG(log, pos, botsBySide) {
  const W = 640, H = 104, pad = 8;
  let a = 0, b = 0; const pa = [0], pb = [0];
  for (const e of log.entries) { if (e.winner === botsBySide[0].id) a += e.profit; if (e.winner === botsBySide[1].id) b += e.profit; pa.push(a); pb.push(b); }
  const max = Math.max(20, a, b) * 1.12;
  const X = (i) => pad + (i / 60) * (W - 2 * pad), Y = (v) => H - 12 - (v / max) * (H - 26);
  const line = (pts, upto) => pts.slice(0, upto + 1).map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  const upto = pos + 1;
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    ${[0.25, 0.5, 0.75, 1].map((f) => `<line x1="${pad}" x2="${W - pad}" y1="${Y(max * f / 1.12)}" y2="${Y(max * f / 1.12)}" stroke="#26356b" stroke-dasharray="3 5"/>`).join('')}
    <line x1="${X(30)}" x2="${X(30)}" y1="6" y2="${H - 12}" stroke="#ffb02e" stroke-dasharray="4 4" opacity=".7"/>
    <text x="${X(30) + 5}" y="15" fill="#ffb02e" font-size="10" font-weight="700">LEG 2 · SEATS SWAPPED</text>
    <path d="${line(pa, 60)}" fill="none" stroke="${botsBySide[0].color}" stroke-width="1.4" opacity=".28"/>
    <path d="${line(pb, 60)}" fill="none" stroke="${botsBySide[1].color}" stroke-width="1.4" opacity=".28"/>
    <path d="${line(pa, upto)}" fill="none" stroke="${botsBySide[0].color}" stroke-width="3" stroke-linejoin="round"/>
    <path d="${line(pb, upto)}" fill="none" stroke="${botsBySide[1].color}" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="${X(upto)}" cy="${Y(pa[upto])}" r="4.5" fill="${botsBySide[0].color}" stroke="#fff"/>
    <circle cx="${X(upto)}" cy="${Y(pb[upto])}" r="4.5" fill="${botsBySide[1].color}" stroke="#fff"/>
    <text x="${pad}" y="${H - 1}" fill="#64749f" font-size="9.5">order 1</text>
    <text x="${W - pad - 34}" y="${H - 1}" fill="#64749f" font-size="9.5">order 60</text></svg>`;
}
function timelineHTML(log, pos, botsBySide) {
  return log.entries.map((e, i) => {
    const w = e.winner ? botsBySide.find((b) => b.id === e.winner) : null;
    return `<button class="tick ${i === 30 ? 'leg2' : ''} ${i <= pos ? 'done' : ''} ${i === pos ? 'current' : ''} ${e.winner ? '' : 'unfilled'}"
      data-pos="${i}" style="--tc:${w ? w.color : '#3a4468'}" title="Leg ${e.leg} order ${e.index + 1}: size ${e.size}, ceiling ${e.ceiling}${e.winner ? ', won by ' + esc(w.name) + ' +' + e.profit : ', unfilled'}"></button>`;
  }).join('');
}
function renderStage(prefix, state) {
  const { log, pos } = state;
  const botsBySide = log.bots.map((b) => findBot(b.id) || { ...b, color: '#93a4d4', accent: '#64749f', tagline: 'imported bot', antenna: 'ball', eyes: 'round' });
  const entry = pos >= 0 ? log.entries[pos] : null;
  const cardA = $(prefix + 'card-a'), cardB = $(prefix + 'card-b');
  cardA.style.setProperty('--c', botsBySide[0].color); cardA.style.setProperty('--a', botsBySide[0].accent);
  cardB.style.setProperty('--c', botsBySide[1].color); cardB.style.setProperty('--a', botsBySide[1].accent);
  cardA.innerHTML = botCardHTML(botsBySide[0], 'A', log, pos, entry);
  cardB.innerHTML = botCardHTML(botsBySide[1], 'B', log, pos, entry);
  cardA.classList.toggle('winner-glow', !!entry && entry.winner === botsBySide[0].id);
  cardB.classList.toggle('winner-glow', !!entry && entry.winner === botsBySide[1].id);
  $(prefix + 'order' + (prefix ? '' : '-card')).innerHTML = orderHTML(log, pos);
  $(prefix + 'reveal').innerHTML = revealHTML(log, pos, botsBySide);
  const whyEl = $(prefix + 'why');
  if (entry) whyEl.innerHTML = `<b>Why:</b> ${esc(entry.why)}`;
  else whyEl.innerHTML = `<b>Sealed bids:</b> both bots bid blind on size, ceiling and their own capacity. Lowest valid bid (above cost, at or under the ceiling) wins; ties go to seat 0.`;
  $(prefix + 'chart').innerHTML = chartSVG(log, pos, botsBySide);
  $(prefix + 'chart-legend').innerHTML = botsBySide.map((b) => `<span class="dot" style="background:${b.color}"></span>${esc(b.name)}`).join(' &nbsp; ');
  $(prefix + 'timeline').innerHTML = timelineHTML(log, pos, botsBySide);
  $(prefix + 'timeline').querySelectorAll('.tick').forEach((t) => t.addEventListener('click', () => { state.pos = +t.dataset.pos; stopPlay(state); renderAll(); }));
  const st = sideState(log, pos);
  $(prefix + 'position').textContent = pos < 0 ? 'ready · 0 / 60 orders'
    : `leg ${entry.leg} · order ${entry.index + 1}/30 · ${pos + 1}/60 · ${st[botsBySide[0].id].score}–${st[botsBySide[1].id].score}`;
  return botsBySide;
}

/* ---------- arena + replay state ---------- */
const arena = { log: null, pos: -1, timer: null };
const replay = { log: null, pos: -1, timer: null };
function stopPlay(state) { if (state.timer) { clearInterval(state.timer); state.timer = null; } syncPlayButtons(); }
function syncPlayButtons() {
  $('btn-play').textContent = arena.timer ? '⏸ Pause' : (arena.pos >= 59 ? '↺ Replay duel' : '▶ Play');
  $('rep-play').textContent = replay.timer ? '⏸ Pause' : (replay.pos >= 59 ? '↺ Replay duel' : '▶ Play');
}
function togglePlay(state, speedMs) {
  if (state.timer) { stopPlay(state); return; }
  if (state.pos >= 59) state.pos = -1;
  state.timer = setInterval(() => {
    if (state.pos >= 59) { stopPlay(state); renderAll(); return; }
    state.pos++; renderAll();
    if (state.pos >= 59) stopPlay(state);
  }, speedMs);
  syncPlayButtons();
}
function fillBotSelects() {
  const opts = roster.map((b) => `<option value="${b.id}">${esc(b.name)}</option>`).join('');
  for (const id of ['sel-a', 'sel-b', 'rep-a', 'rep-b', 'cmp-family']) {
    const el = $(id), keep = el.value; el.innerHTML = opts; if (keep) el.value = keep;
  }
}
function newArenaDuel(pos = -1) {
  stopPlay(arena);
  arena.log = playDuel(findBot($('sel-a').value), findBot($('sel-b').value), $('inp-seed').value.trim() || '42');
  arena.pos = pos;
  renderAll();
}
function loadReplay(pos = -1, log = null) {
  stopPlay(replay);
  replay.log = log || playDuel(findBot($('rep-a').value), findBot($('rep-b').value), $('rep-seed').value.trim() || '42');
  replay.pos = pos;
  renderAll();
}
function renderArenaExtras(botsBySide) {
  const { log, pos } = arena;
  $('chip-seed').textContent = log.seed;
  $('chip-hash').textContent = log.hash;
  const leg = pos >= 30 ? 2 : 1;
  $('queue').innerHTML = log.entries.filter((e) => e.leg === leg).map((e) => {
    const i = (leg - 1) * 30 + e.index;
    const cls = i === pos ? 'now' : i < pos ? 'done' : '';
    const won = e.winner === botsBySide[0].id ? 'won-a' : e.winner === botsBySide[1].id ? 'won-b' : '';
    return `<div class="q-card ${cls} ${won}" style="--qa:${botsBySide[0].color};--qb:${botsBySide[1].color}" title="Order ${e.index + 1}: size ${e.size}, ceiling ${e.ceiling}"><div class="qs">${e.size}📦</div><div class="qc">≤${e.ceiling} · c${e.cost}</div></div>`;
  }).join('');
  const rows = [];
  for (let i = Math.max(0, pos - 5); i <= pos; i++) {
    const e = log.entries[i];
    const w = e.winner ? botsBySide.find((b) => b.id === e.winner) : null;
    const bidOf = (bot) => { const s = e.seats.indexOf(bot.id); return e.bids[s] === null ? 'pass' : e.bids[s]; };
    rows.push(`<div class="log-row ${i === pos ? 'now' : ''}" data-pos="${i}"><span class="mono">L${e.leg} #${e.index + 1}</span>
      <span>${e.size}📦 ≤${e.ceiling} · ${esc(botsBySide[0].name)} <b>${bidOf(botsBySide[0])}</b> vs ${esc(botsBySide[1].name)} <b>${bidOf(botsBySide[1])}</b></span>
      <span>${w ? `<b style="color:${w.color}">${esc(w.name)} +${e.profit}</b>` : '<span style="color:var(--muted)">unfilled</span>'}</span></div>`);
  }
  $('log').innerHTML = rows.length ? rows.reverse().join('') : '<div class="meta">No orders revealed yet — press Play.</div>';
  $('log').querySelectorAll('.log-row').forEach((r) => r.addEventListener('click', () => { arena.pos = +r.dataset.pos; stopPlay(arena); renderAll(); }));
}
function renderReplayExtras(botsBySide) {
  const { log, pos } = replay;
  $('rep-chip-seed').textContent = log.seed;
  $('rep-chip-hash').textContent = log.hash;
  const [A, B] = log.bots;
  $('rep-chip-result').textContent = `${A.name} ${log.totals[A.id]}–${log.totals[B.id]} ${B.name}${log.winner ? ' · ' + botsBySide.find((b) => b.id === log.winner).name + ' wins' : ' · draw'}`;
  const bidOf = (e, bot) => { const s = e.seats.indexOf(bot.id); return e.bids[s] === null ? 'pass' : e.bids[s] + (e.valid[s] ? '' : ' ✗'); };
  $('rep-table').innerHTML = `<table><thead><tr><th>Leg</th><th>#</th><th>Size</th><th>Ceiling</th><th>Cost</th><th>${esc(botsBySide[0].name)} bid</th><th>${esc(botsBySide[1].name)} bid</th><th>Winner</th><th>Profit</th><th>Why</th></tr></thead><tbody>${
    log.entries.map((e, i) => {
      const w = e.winner ? botsBySide.find((b) => b.id === e.winner) : null;
      return `<tr class="clickable ${i === pos ? 'now' : ''}" data-pos="${i}"><td>${e.leg}</td><td>${e.index + 1}</td><td>${e.size}📦</td><td>${e.ceiling}</td><td>${e.cost}</td>
      <td class="mono">${bidOf(e, botsBySide[0])}</td><td class="mono">${bidOf(e, botsBySide[1])}</td>
      <td>${w ? `<span class="dot" style="background:${w.color}"></span><b>${esc(w.name)}</b>` : '—'}</td><td class="mono">${e.winner ? '+' + e.profit : '0'}</td>
      <td style="color:var(--muted);font-size:12px">${esc(e.why)}</td></tr>`;
    }).join('')}</tbody></table>`;
  $('rep-table').querySelectorAll('tr[data-pos]').forEach((r) => r.addEventListener('click', () => { replay.pos = +r.dataset.pos; stopPlay(replay); renderAll(); }));
  const now = $('rep-table').querySelector('tr.now');
  if (now) now.scrollIntoView({ block: 'nearest' });
}
function renderAll() {
  if (arena.log) renderArenaExtras(renderStage('', arena));
  if (replay.log) renderReplayExtras(renderStage('rep-', replay));
  syncPlayButtons();
}

/* ---------- leaderboard ---------- */
let league = null;
function runLeague() {
  const seed = $('league-seed').value.trim() || '7';
  league = leaderboard(BOTS, seed);
  $('league-meta').textContent = `${BOTS.length} bots · ${league.duels.length} duels · ${league.duels.length * 2} seat-order matches · league seed ${seed}`;
  const medals = ['🥇', '🥈', '🥉'];
  $('league-table').innerHTML = `<table><thead><tr><th>#</th><th>Bot</th><th>P</th><th>W</th><th>D</th><th>L</th><th>Pts</th><th>Avg score</th><th>For–Against</th><th>Diff</th><th>Duels won</th></tr></thead><tbody>${
    league.rows.map((r, i) => {
      const bot = botById(r.id);
      return `<tr class="${i === 0 ? 'first' : ''}"><td class="rank">${medals[i] || i + 1}</td>
      <td><span class="dot" style="background:${bot.color}"></span><b style="color:${bot.color};font-size:15px">${esc(r.name)}</b></td>
      <td class="mono">${r.played}</td><td class="mono">${r.w}</td><td class="mono">${r.d}</td><td class="mono">${r.l}</td>
      <td class="mono" style="font-size:17px;font-weight:900;color:var(--amber)">${r.points}</td>
      <td class="mono">${r.avgScore.toFixed(1)}</td><td class="mono">${r.scoreFor}–${r.scoreAgainst}</td>
      <td class="mono" style="color:${r.diff >= 0 ? 'var(--green)' : 'var(--red)'}">${r.diff >= 0 ? '+' : ''}${r.diff}</td>
      <td class="mono">${r.duelsWon}${r.duelsDrawn ? ' (+' + r.duelsDrawn + ' drawn)' : ''}</td></tr>`;
    }).join('')}</tbody></table>
    <p class="hint" style="margin-top:8px">P/W/D/L and points count each leg as one seat-order match (both seat orders per pair). Avg score is profit per leg. Click any duel below to replay it from its seed.</p>`;
  $('roster').innerHTML = league.rows.map((r) => {
    const bot = botById(r.id);
    return `<div class="roster-card" style="--c:${bot.color}">${robotSVG(bot, 52)}<div><b>${esc(bot.name)}</b><p>${esc(bot.tagline)}</p></div><div class="pts"><b style="font-size:18px;color:var(--amber)">${r.points} pts</b><br><span style="color:var(--muted);font-size:11px">avg ${r.avgScore.toFixed(1)}</span></div></div>`;
  }).join('');
  $('league-duels').innerHTML = league.duels.map((log, i) => {
    const [A, B] = log.bots.map((b) => botById(b.id));
    const w = log.winner ? botById(log.winner) : null;
    return `<div class="duel-card" data-duel="${i}"><div class="vs-line"><span style="color:${A.color}">${esc(A.name)}</span> vs <span style="color:${B.color}">${esc(B.name)}</span></div>
    <div class="score">${log.totals[A.id]}–${log.totals[B.id]}</div>
    <div class="sub">${w ? '🏆 ' + esc(w.name) : 'draw'} · legs ${log.legs[0].score.join('–')} / ${log.legs[1].score.slice().reverse().join('–')}<br>seed <span class="mono">${esc(log.seed)}</span> · hash <span class="mono">${log.hash}</span></div></div>`;
  }).join('');
  $('league-duels').querySelectorAll('[data-duel]').forEach((card) => card.addEventListener('click', () => {
    const log = league.duels[+card.dataset.duel];
    $('rep-a').value = log.bots[0].id; $('rep-b').value = log.bots[1].id; $('rep-seed').value = log.seed;
    loadReplay(59, log); switchView('replay');
  }));
}

/* ---------- version lab ---------- */
const knobs = {
  x: { marginShift: -2, reserve: 0, minRoom: 1 },
  y: { marginShift: 1, reserve: 3, minRoom: 3 },
};
function versionPanelHTML(which) {
  const k = knobs[which];
  const slider = (key, label, min, max) => `<div class="knob"><label>${label}</label>
    <input type="range" min="${min}" max="${max}" step="1" value="${k[key]}" data-which="${which}" data-key="${key}">
    <output>${k[key] > 0 && key === 'marginShift' ? '+' : ''}${k[key]}</output></div>`;
  return `<div class="panel-title">Version ${which.toUpperCase()}</div>
    <h3 id="cmp-name-${which}"></h3><p class="hint" id="cmp-tag-${which}"></p>
    ${slider('marginShift', 'Margin shift', -4, 6)}
    ${slider('reserve', 'Capacity reserve', 0, 10)}
    ${slider('minRoom', 'Min room to bid', 1, 10)}
    <p class="hint">Margin shift moves every bid; reserve holds capacity back until the last 6 orders; min room passes thin orders.</p>`;
}
function runCompare() {
  const family = findBot($('cmp-family').value);
  const botX = makeVersion(family, 'v1.0', knobs.x);
  const botY = makeVersion(family, 'v2.0', knobs.y);
  const oppIds = [...document.querySelectorAll('#cmp-opponents input:checked')].map((i) => i.value);
  const opponents = (oppIds.length ? oppIds : BOTS.filter((b) => b.id !== family.id).slice(0, 3).map((b) => b.id)).map(botById);
  const seeds = $('cmp-seeds').value.split(/[,\s]+/).filter(Boolean).slice(0, 6);
  const res = compareVersions(botX, botY, opponents, seeds.length ? seeds : ['42']);
  for (const [which, bot] of [['x', botX], ['y', botY]]) {
    const el = $('cmp-name-' + which);
    if (el) { el.innerHTML = `<span style="--c:${bot.color};color:${bot.color}">${esc(bot.name)}</span>`; $('cmp-tag-' + which).textContent = bot.tagline; }
  }
  const diff = res.yTotal - res.xTotal;
  const xW = res.matches.filter((m) => m.xResult === 'W').length, yW = res.matches.filter((m) => m.yResult === 'W').length;
  $('cmp-summary').innerHTML = `<div class="panel-title">Same ${opponents.length} opponents · same ${seeds.length} seeds · ${res.matches.length} duels each</div>
    <div class="opp-pick" id="cmp-opponents">${BOTS.filter((b) => b.id !== family.id).map((b) =>
      `<label><input type="checkbox" value="${b.id}" ${opponents.some((o) => o.id === b.id) ? 'checked' : ''}>${esc(b.name)}</label>`).join('')}</div>
    <div class="cmp-big">
      <div><label>${esc(botX.name)} TOTAL</label><div class="num" style="color:${botX.color}">${res.xTotal}</div><span class="meta">${xW} duel wins</span></div>
      <div class="diff-badge ${diff > 0 ? 'pos' : diff < 0 ? 'neg' : ''}">${diff > 0 ? '▲ +' + diff + ' for v2.0' : diff < 0 ? '▼ ' + diff + ' for v2.0' : '= dead even'}</div>
      <div><label>${esc(botY.name)} TOTAL</label><div class="num" style="color:${botY.color}">${res.yTotal}</div><span class="meta">${yW} duel wins</span></div>
    </div>
    <p class="hint">${res.changedCount} of ${res.matches.length * 60} orders changed bid or winner between versions. Opponents above: pick any three, then re-run.</p>`;
  document.querySelectorAll('#cmp-opponents input').forEach((i) => i.addEventListener('change', runCompare));
  $('cmp-table').innerHTML = `<table><thead><tr><th>Opponent</th><th>Seed</th><th>${esc(botX.name)}</th><th></th><th>${esc(botY.name)}</th><th></th><th>Diff (Y−X)</th><th>Changed orders</th></tr></thead><tbody>${
    res.matches.map((m) => `<tr><td><span class="dot" style="background:${m.opponent.color}"></span><b>${esc(m.opponent.name)}</b></td><td class="mono">${esc(m.seed)}</td>
      <td class="mono"><b>${m.xScore}</b>–${m.xOpp}</td><td><span class="pill ${m.xResult.toLowerCase()}">${m.xResult}</span></td>
      <td class="mono"><b>${m.yScore}</b>–${m.yOpp}</td><td><span class="pill ${m.yResult.toLowerCase()}">${m.yResult}</span></td>
      <td class="mono" style="font-weight:900;color:${m.diff > 0 ? 'var(--green)' : m.diff < 0 ? 'var(--red)' : 'var(--muted)'}">${m.diff > 0 ? '+' : ''}${m.diff}</td>
      <td class="mono">${m.changed.length} / 60</td></tr>`).join('')}</tbody></table>`;
  const changedRows = res.matches.flatMap((m) => m.changed.map((c) => ({ ...c, opp: m.opponent, seed: m.seed })));
  $('cmp-changed-meta').textContent = `— ${changedRows.length} orders`;
  $('cmp-changed').innerHTML = changedRows.length ? `<table><thead><tr><th>vs</th><th>Seed</th><th>Leg #</th><th>Order</th><th>v1.0 bid</th><th>v2.0 bid</th><th>Outcome change</th></tr></thead><tbody>${
    changedRows.slice(0, 120).map((c) => `<tr><td><span class="dot" style="background:${c.opp.color}"></span>${esc(c.opp.name)}</td><td class="mono">${esc(c.seed)}</td>
      <td class="mono">L${c.leg} #${c.index + 1}</td><td class="mono">${c.size}📦 ≤${c.ceiling}</td>
      <td class="mono">${c.xBid === null ? 'pass' : c.xBid}${c.xWon ? ' 🏆+' + c.xProfit : ''}</td>
      <td class="mono">${c.yBid === null ? 'pass' : c.yBid}${c.yWon ? ' 🏆+' + c.yProfit : ''}</td>
      <td>${c.xWon === c.yWon ? '<span style="color:var(--muted)">same winner, new price</span>' : c.yWon ? '<b style="color:var(--green)">v2.0 gains the order</b>' : '<b style="color:var(--red)">v2.0 loses the order</b>'}</td></tr>`).join('')}</tbody></table>`
    : '<p class="hint">No order changed — the two tunings bid identically on these seeds.</p>';
}

/* ---------- developer page ---------- */
function devExport() {
  $('dev-json').value = exportDuel(arena.log);
  $('dev-msg').textContent = `Exported ${arena.log.bots.map((b) => b.name).join(' vs ')} · seed ${arena.log.seed} · hash ${arena.log.hash} · ${arena.log.entries.length} entries.`;
}
function devImport(text) {
  try {
    const log = importDuel(text);
    $('rep-seed').value = log.seed;
    if (findBot(log.bots[0].id)) $('rep-a').value = log.bots[0].id;
    if (findBot(log.bots[1].id)) $('rep-b').value = log.bots[1].id;
    loadReplay(59, log);
    $('dev-msg').textContent = `✓ Import verified: hash ${log.hash} matches contents. Opened in Replay — ${log.bots[0].name} ${log.totals[log.bots[0].id]}–${log.totals[log.bots[1].id]} ${log.bots[1].name}.`;
    switchView('replay');
  } catch (err) {
    $('dev-msg').textContent = '✗ Import failed: ' + err.message;
  }
}

/* ---------- navigation + wiring ---------- */
let currentView = 'arena';
function switchView(view) {
  currentView = view;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === view));
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + view));
  if (view === 'league' && !league) runLeague();
  if (view === 'compare') runCompare();
}
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => switchView(t.dataset.view)));

function step(state, delta) { stopPlay(state); state.pos = Math.max(-1, Math.min(59, state.pos + delta)); renderAll(); }
$('btn-play').addEventListener('click', () => togglePlay(arena, +$('sel-speed').value));
$('rep-play').addEventListener('click', () => togglePlay(replay, 750));
$('btn-fwd').addEventListener('click', () => step(arena, 1));
$('btn-back').addEventListener('click', () => step(arena, -1));
$('btn-start').addEventListener('click', () => { stopPlay(arena); arena.pos = -1; renderAll(); });
$('btn-end').addEventListener('click', () => { stopPlay(arena); arena.pos = 59; renderAll(); });
$('rep-fwd').addEventListener('click', () => step(replay, 1));
$('rep-back').addEventListener('click', () => step(replay, -1));
$('rep-start').addEventListener('click', () => { stopPlay(replay); replay.pos = -1; renderAll(); });
$('rep-end').addEventListener('click', () => { stopPlay(replay); replay.pos = 59; renderAll(); });
$('btn-new').addEventListener('click', () => newArenaDuel());
$('sel-a').addEventListener('change', () => newArenaDuel());
$('sel-b').addEventListener('change', () => newArenaDuel());
$('inp-seed').addEventListener('change', () => newArenaDuel());
$('btn-swap').addEventListener('click', () => { const a = $('sel-a').value; $('sel-a').value = $('sel-b').value; $('sel-b').value = a; newArenaDuel(); });
$('btn-random-seed').addEventListener('click', () => { $('inp-seed').value = String(1 + Math.floor(Math.random() * 99999)); newArenaDuel(); });
$('rep-load').addEventListener('click', () => loadReplay());
$('btn-to-replay').addEventListener('click', () => {
  $('rep-a').value = $('sel-a').value; $('rep-b').value = $('sel-b').value; $('rep-seed').value = arena.log.seed;
  loadReplay(arena.pos, arena.log); switchView('replay');
});
$('btn-export-arena').addEventListener('click', () => { switchView('dev'); devExport(); });
$('league-run').addEventListener('click', runLeague);
$('cmp-run').addEventListener('click', runCompare);
$('cmp-family').addEventListener('change', runCompare);
$('cmp-seeds').addEventListener('change', runCompare);
$('panel-x').innerHTML = versionPanelHTML('x');
$('panel-y').innerHTML = versionPanelHTML('y');
document.querySelectorAll('input[type=range][data-which]').forEach((r) => r.addEventListener('input', () => {
  knobs[r.dataset.which][r.dataset.key] = +r.value;
  r.nextElementSibling.textContent = (r.dataset.key === 'marginShift' && +r.value > 0 ? '+' : '') + r.value;
  runCompare();
}));
$('dev-export').addEventListener('click', devExport);
$('dev-import').addEventListener('click', () => devImport($('dev-json').value));
$('dev-download').addEventListener('click', () => {
  if (!$('dev-json').value) devExport();
  const url = URL.createObjectURL(new Blob([$('dev-json').value], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = `botarena-seed${arena.log.seed}-${arena.log.hash}.json`; a.click();
  URL.revokeObjectURL(url);
});
$('dev-file').addEventListener('change', async (e) => { if (e.target.files[0]) { $('dev-json').value = await e.target.files[0].text(); devImport($('dev-json').value); } });
$('custom-add').addEventListener('click', () => {
  const name = $('custom-name').value.trim() || 'Eigenbau';
  try {
    const fn = new Function('state', $('custom-body').value);
    const probe = fn({ order: { index: 0, size: 2, ceiling: 20 }, ordersLeft: 30, capacity: 24, cost: 6, seat: 0, leg: 1, history: [], rng: () => 0.5 });
    if (probe !== null && !Number.isInteger(probe)) throw new Error('bid must return an integer or null, got ' + probe);
    const bot = { id: 'custom-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, color: '#e879f9', accent: '#38bdf8',
      tagline: 'Your custom bot — added live from the Developer page', antenna: 'ball', eyes: 'round', bid: (s) => fn(s) };
    roster = roster.filter((b) => b.id !== bot.id).concat(bot);
    fillBotSelects(); $('sel-b').value = bot.id; newArenaDuel();
    $('custom-msg').textContent = `✓ ${name} added and seated as Bot B in the Arena.`;
  } catch (err) { $('custom-msg').textContent = '✗ ' + err.message; }
});
document.addEventListener('keydown', (e) => {
  if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
  const state = currentView === 'replay' ? replay : arena;
  if (e.code === 'Space') { e.preventDefault(); togglePlay(state, currentView === 'replay' ? 750 : +$('sel-speed').value); }
  else if (e.key === 'ArrowRight') step(state, 1);
  else if (e.key === 'ArrowLeft') step(state, -1);
  else if (e.key === 'Home') { stopPlay(state); state.pos = -1; renderAll(); }
  else if (e.key === 'End') { stopPlay(state); state.pos = 59; renderAll(); }
  else if (['1', '2', '3', '4', '5'].includes(e.key)) switchView(['arena', 'replay', 'league', 'compare', 'dev'][+e.key - 1]);
});

/* ---------- boot + screenshot staging (?shot=arena|replay|league|compare) ---------- */
fillBotSelects();
$('sel-a').value = 'taktik'; $('sel-b').value = 'marge';
$('rep-a').value = 'taktik'; $('rep-b').value = 'marge';
$('cmp-family').value = 'taktik';
const shot = new URLSearchParams(location.search).get('shot');
if (shot === 'arena') { newArenaDuel(7); loadReplay(7); }
else if (shot === 'replay') { newArenaDuel(41); loadReplay(41); switchView('replay'); }
else if (shot === 'league') { newArenaDuel(59); loadReplay(59); switchView('league'); }
else if (shot === 'compare') { newArenaDuel(59); loadReplay(59); switchView('compare'); }
else if (shot === 'dev') { newArenaDuel(59); loadReplay(59); switchView('dev'); devExport(); }
else { newArenaDuel(); loadReplay(); }

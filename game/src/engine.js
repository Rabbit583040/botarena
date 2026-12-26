// BotArena engine — sealed-bid delivery orders, exactly to the bounty spec.
// 30 orders (size 1-5, ceiling 8-28), each bot starts a leg with 24 capacity,
// hidden integer bid or pass, valid iff bid > cost (3/unit), bid <= ceiling and
// capacity suffices. Lowest valid bid wins; equal bids go to seat priority
// (seat 0). Winner spends capacity, earns bid - cost. The same 30-order
// sequence is played twice with seats swapped; higher total wins, equal = draw.
// Pure and deterministic: same seed + same bots => byte-identical duel log.

export const ORDERS_PER_LEG = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

export function hashSeed(value) {
  const s = String(value);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function rngFrom(seedValue) {
  let a = hashSeed(seedValue) || 1;
  return function rng() { // mulberry32
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function ordersForSeed(seed) {
  const rng = rngFrom('orders:' + seed);
  return Array.from({ length: ORDERS_PER_LEG }, (_, i) => {
    const size = 1 + Math.floor(rng() * 5);   // 1..5 capacity units
    // Ceiling pays at most 8..28, priced per unit so big orders pay more
    // but a fat small order is still a prize worth fighting over.
    const perUnit = 3.4 + rng() * 4.6;        // 3.4..8.0 points per unit
    const ceiling = Math.max(8, Math.min(28, Math.round(size * perUnit + rng() * 3)));
    return { index: i, size, ceiling };
  });
}
export function bidValidity(bid, order, capacity) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'pass' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'not an integer' };
  if (capacity < order.size) return { valid: false, reason: 'not enough capacity' };
  if (bid <= COST_PER_UNIT * order.size) return { valid: false, reason: 'at or below cost ' + COST_PER_UNIT * order.size };
  if (bid > order.ceiling) return { valid: false, reason: 'above ceiling ' + order.ceiling };
  return { valid: true, reason: 'valid' };
}

// One leg: seat0 has tie priority. bots are {id, name, bid(state)->int|null}.
function playLeg(orders, seatBots, seed, leg) {
  const cap = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const history = [];
  const rngs = seatBots.map((b) => rngFrom(`bot:${seed}:${leg}:${b.id}`));
  const entries = orders.map((order) => {
    const bids = seatBots.map((bot, seat) => {
      const state = {
        order: { ...order }, orderIndex: order.index,
        ordersLeft: ORDERS_PER_LEG - order.index,
        capacity: cap[seat], cost: COST_PER_UNIT * order.size,
        seat, leg, history: history.map((h) => ({ ...h })),
        rng: rngs[seat],
      };
      const raw = bot.bid(state);
      return raw === null || raw === undefined ? null : Math.round(raw);
    });
    const validity = bids.map((bid, seat) => bidValidity(bid, order, cap[seat]));
    let winnerSeat = null;
    const validSeats = [0, 1].filter((s) => validity[s].valid);
    if (validSeats.length === 1) winnerSeat = validSeats[0];
    else if (validSeats.length === 2) winnerSeat = bids[0] <= bids[1] ? 0 : 1; // tie -> seat 0
    let profit = 0;
    if (winnerSeat !== null) {
      profit = bids[winnerSeat] - COST_PER_UNIT * order.size;
      cap[winnerSeat] -= order.size;
      score[winnerSeat] += profit;
    }
    const why = explain(order, seatBots, bids, validity, winnerSeat, profit);
    const entry = {
      leg, index: order.index, size: order.size, ceiling: order.ceiling,
      cost: COST_PER_UNIT * order.size,
      seats: seatBots.map((b) => b.id),
      bids, valid: validity.map((v) => v.valid), reasons: validity.map((v) => v.reason),
      winnerSeat, winner: winnerSeat === null ? null : seatBots[winnerSeat].id,
      profit, capacityAfter: [...cap], scoreAfter: [...score], why,
    };
    history.push({ index: order.index, size: order.size, ceiling: order.ceiling, bids: [...bids], winnerSeat });
    return entry;
  });
  return { entries, score, capacityLeft: cap };
}
function explain(order, seatBots, bids, validity, winnerSeat, profit) {
  const name = (s) => seatBots[s].name;
  if (winnerSeat === null) {
    const parts = [0, 1].map((s) => bids[s] === null ? `${name(s)} passed` : `${name(s)} bid ${bids[s]} (${validity[s].reason})`);
    return `No valid bid — ${parts.join('; ')}. Order unfilled, nobody spends capacity.`;
  }
  const loser = 1 - winnerSeat;
  if (!validity[loser].valid)
    return `${name(winnerSeat)} wins unopposed at ${bids[winnerSeat]}: ${bids[loser] === null ? name(loser) + ' passed' : name(loser) + ' bid ' + bids[loser] + ' was invalid (' + validity[loser].reason + ')'}. Profit ${bids[winnerSeat]} − cost ${COST_PER_UNIT * order.size} = +${profit}, capacity −${order.size}.`;
  if (bids[0] === bids[1])
    return `Equal bids at ${bids[0]} — seat priority decides, so ${name(0)} (seat 0) takes it. Profit +${profit}, capacity −${order.size}.`;
  return `${name(winnerSeat)} undercuts ${name(loser)} ${bids[winnerSeat]} vs ${bids[loser]} — lowest valid bid wins. Profit ${bids[winnerSeat]} − cost ${COST_PER_UNIT * order.size} = +${profit}, capacity −${order.size}.`;
}

export function playDuel(botA, botB, seed) {
  const orders = ordersForSeed(seed);
  const leg1 = playLeg(orders, [botA, botB], seed, 1); // A seat 0
  const leg2 = playLeg(orders, [botB, botA], seed, 2); // seats swapped
  const totals = {
    [botA.id]: leg1.score[0] + leg2.score[1],
    [botB.id]: leg1.score[1] + leg2.score[0],
  };
  const log = {
    format: 'botarena-duel/1', seed: String(seed),
    bots: [{ id: botA.id, name: botA.name }, { id: botB.id, name: botB.name }],
    orders, legs: [leg1, leg2],
    entries: [...leg1.entries, ...leg2.entries],
    totals,
    winner: totals[botA.id] === totals[botB.id] ? null : (totals[botA.id] > totals[botB.id] ? botA.id : botB.id),
  };
  log.hash = duelHash(log);
  return log;
}
export function duelHash(log) {
  const core = JSON.stringify({ seed: log.seed, bots: log.bots.map((b) => b.id), entries: log.entries.map((e) => [e.leg, e.index, e.size, e.ceiling, e.bids, e.winner, e.profit, e.capacityAfter, e.scoreAfter]), totals: log.totals });
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57; // cyrb53
  for (let i = 0; i < core.length; i++) {
    const ch = core.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')).slice(0, 12);
}
export function exportDuel(log) { return JSON.stringify(log, null, 2); }
export function importDuel(text) {
  const log = JSON.parse(text);
  if (!log || log.format !== 'botarena-duel/1') throw new Error('not a botarena-duel/1 log');
  if (!Array.isArray(log.entries) || log.entries.length !== 60) throw new Error('duel log must hold 60 entries (30 orders × 2 legs)');
  if (!Array.isArray(log.bots) || log.bots.length !== 2) throw new Error('duel log must name two bots');
  const recomputed = duelHash(log);
  if (log.hash && log.hash !== recomputed) throw new Error(`hash mismatch: log says ${log.hash}, contents hash to ${recomputed}`);
  log.hash = recomputed;
  return log;
}
// Round-robin: every pair, both seat orders. A duel already plays both seats,
// so each leg is one seat-order match in the standings (3 pts win, 1 draw).
export function leaderboard(bots, seedBase = 7) {
  const table = new Map(bots.map((b) => [b.id, { id: b.id, name: b.name, played: 0, w: 0, d: 0, l: 0, points: 0, scoreFor: 0, scoreAgainst: 0, duelsWon: 0, duelsDrawn: 0 }]));
  const duels = [];
  for (let i = 0; i < bots.length; i++) for (let j = i + 1; j < bots.length; j++) {
    const seed = `${seedBase}-${bots[i].id}-vs-${bots[j].id}`;
    const log = playDuel(bots[i], bots[j], seed);
    duels.push(log);
    log.legs.forEach((leg, li) => {
      const ids = li === 0 ? [bots[i].id, bots[j].id] : [bots[j].id, bots[i].id];
      ids.forEach((id, seat) => {
        const row = table.get(id);
        row.played++; row.scoreFor += leg.score[seat]; row.scoreAgainst += leg.score[1 - seat];
        if (leg.score[seat] > leg.score[1 - seat]) { row.w++; row.points += 3; }
        else if (leg.score[seat] === leg.score[1 - seat]) { row.d++; row.points += 1; }
        else row.l++;
      });
    });
    if (log.winner) table.get(log.winner).duelsWon++;
    else { table.get(bots[i].id).duelsDrawn++; table.get(bots[j].id).duelsDrawn++; }
  }
  const rows = [...table.values()].map((r) => ({ ...r, avgScore: r.played ? r.scoreFor / r.played : 0, diff: r.scoreFor - r.scoreAgainst }));
  rows.sort((a, b) => b.points - a.points || b.diff - a.diff || b.avgScore - a.avgScore || a.name.localeCompare(b.name));
  return { rows, duels };
}
// Version comparison: X and Y vs the same opponents on the same seeds.
export function compareVersions(botX, botY, opponents, seeds) {
  const matches = [];
  for (const opp of opponents) for (const seed of seeds) {
    const xLog = playDuel(botX, opp, seed);
    const yLog = playDuel(botY, opp, seed);
    const changed = [];
    for (let k = 0; k < 60; k++) {
      const a = xLog.entries[k], b = yLog.entries[k];
      const aMine = a.winner === botX.id, bMine = b.winner === botY.id;
      const aBid = a.seats[0] === botX.id ? a.bids[0] : a.bids[1];
      const bBid = b.seats[0] === botY.id ? b.bids[0] : b.bids[1];
      if (aMine !== bMine || aBid !== bBid) changed.push({
        leg: a.leg, index: a.index, size: a.size, ceiling: a.ceiling,
        xBid: aBid, yBid: bBid, xWon: aMine, yWon: bMine,
        xProfit: aMine ? a.profit : 0, yProfit: bMine ? b.profit : 0,
      });
    }
    matches.push({
      opponent: opp, seed: String(seed),
      xScore: xLog.totals[botX.id], xOpp: xLog.totals[opp.id],
      yScore: yLog.totals[botY.id], yOpp: yLog.totals[opp.id],
      diff: yLog.totals[botY.id] - xLog.totals[botX.id],
      xResult: xLog.winner === botX.id ? 'W' : xLog.winner === null ? 'D' : 'L',
      yResult: yLog.winner === botY.id ? 'W' : yLog.winner === null ? 'D' : 'L',
      changed, xHash: xLog.hash, yHash: yLog.hash,
    });
  }
  return {
    matches,
    xTotal: matches.reduce((s, m) => s + m.xScore, 0),
    yTotal: matches.reduce((s, m) => s + m.yScore, 0),
    changedCount: matches.reduce((s, m) => s + m.changed.length, 0),
  };
}

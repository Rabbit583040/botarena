import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playDuel, ordersForSeed, bidValidity, leaderboard, compareVersions, exportDuel, importDuel } from '../game/src/engine.js';
import { BOTS, botById, makeVersion } from '../game/src/bots.js';

test('orders: 30 per leg, size 1-5, ceiling 8-28, seed-deterministic', () => {
  const a = ordersForSeed(42), b = ordersForSeed(42);
  assert.deepEqual(a, b);
  assert.equal(a.length, 30);
  for (const o of a) { assert.ok(o.size >= 1 && o.size <= 5); assert.ok(o.ceiling >= 8 && o.ceiling <= 28); }
  assert.notDeepEqual(ordersForSeed(43), a);
});
test('bid validity: above cost, at/below ceiling, capacity, integer, pass', () => {
  const order = { index: 0, size: 3, ceiling: 20 }; // cost 9
  assert.equal(bidValidity(9, order, 24).valid, false);
  assert.equal(bidValidity(10, order, 24).valid, true);
  assert.equal(bidValidity(20, order, 24).valid, true);
  assert.equal(bidValidity(21, order, 24).valid, false);
  assert.equal(bidValidity(15, order, 2).valid, false);
  assert.equal(bidValidity(15.5, order, 24).valid, false);
  assert.equal(bidValidity(null, order, 24).valid, false);
});
test('duel: 60 entries, same orders both legs, seats swapped, totals add up', () => {
  const log = playDuel(botById('sprint'), botById('taktik'), 42);
  assert.equal(log.entries.length, 60);
  for (let i = 0; i < 30; i++) {
    assert.equal(log.entries[i].size, log.entries[i + 30].size);
    assert.equal(log.entries[i].ceiling, log.entries[i + 30].ceiling);
    assert.deepEqual(log.entries[i].seats, ['sprint', 'taktik']);
    assert.deepEqual(log.entries[i + 30].seats, ['taktik', 'sprint']);
  }
  const sum = (id) => log.entries.filter((e) => e.winner === id).reduce((s, e) => s + e.profit, 0);
  assert.equal(log.totals.sprint, sum('sprint'));
  assert.equal(log.totals.taktik, sum('taktik'));
  for (const e of log.entries) {
    assert.ok(e.capacityAfter.every((c) => c >= 0 && c <= 24));
    if (e.winner) assert.equal(e.profit, e.bids[e.winnerSeat] - e.cost);
  }
});
test('tie goes to seat 0 in both legs', () => {
  const twin = (id) => ({ id, name: id, bid: (s) => (s.capacity >= s.order.size && s.cost + 2 <= s.order.ceiling ? s.cost + 2 : null) });
  const log = playDuel(twin('aa'), twin('bb'), 5);
  let ties = 0;
  for (const e of log.entries) if (e.valid[0] && e.valid[1] && e.bids[0] === e.bids[1]) { ties++; assert.equal(e.winnerSeat, 0); }
  assert.ok(ties > 0, 'expected some tied bids');
});
test('determinism: same seed + bots => identical log and hash, incl. Zufall-fix', () => {
  const a = playDuel(botById('zufall'), botById('konter'), 'seed-9');
  const b = playDuel(botById('zufall'), botById('konter'), 'seed-9');
  assert.equal(exportDuel(a), exportDuel(b));
  assert.equal(a.hash, b.hash);
  assert.notEqual(playDuel(botById('zufall'), botById('konter'), 'seed-10').hash, a.hash);
});
test('all built-in bots only ever place valid bids or pass', () => {
  for (const x of BOTS) for (const y of BOTS) {
    if (x === y) continue;
    const log = playDuel(x, y, 123);
    for (const e of log.entries) e.bids.forEach((bid, seat) => {
      if (bid !== null) assert.ok(e.valid[seat], `${x.id} vs ${y.id} leg${e.leg}#${e.index} bid ${bid} invalid: ${e.reasons[seat]}`);
    });
  }
});
test('leaderboard maths: pairs, both seats, 3/1 points, avg score', () => {
  const { rows, duels } = leaderboard(BOTS, 7);
  assert.equal(duels.length, (BOTS.length * (BOTS.length - 1)) / 2);
  for (const r of rows) {
    assert.equal(r.played, (BOTS.length - 1) * 2);
    assert.equal(r.w + r.d + r.l, r.played);
    assert.equal(r.points, r.w * 3 + r.d);
    assert.ok(Math.abs(r.avgScore - r.scoreFor / r.played) < 1e-9);
  }
  assert.equal(rows.reduce((s, r) => s + r.w, 0), rows.reduce((s, r) => s + r.l, 0));
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].points >= rows[i].points);
});
test('export/import roundtrip and tamper detection', () => {
  const log = playDuel(botById('marge'), botById('sparsam'), 99);
  const back = importDuel(exportDuel(log));
  assert.equal(back.hash, log.hash);
  assert.deepEqual(back.totals, log.totals);
  const tampered = JSON.parse(exportDuel(log));
  tampered.entries[0].profit += 5;
  assert.throws(() => importDuel(JSON.stringify(tampered)), /hash mismatch/);
});
test('version comparison: same opponents/seeds, diff and changed orders consistent', () => {
  const fam = botById('taktik');
  const x = makeVersion(fam, 'v1.0', { marginShift: 2, reserve: 4, minRoom: 3 });
  const y = makeVersion(fam, 'v2.0', { marginShift: -1, reserve: 0, minRoom: 1 });
  const opps = [botById('sprint'), botById('marge'), botById('zufall')];
  const res = compareVersions(x, y, opps, ['42', '7', '99']);
  assert.equal(res.matches.length, 9);
  assert.equal(res.yTotal - res.xTotal, res.matches.reduce((s, m) => s + m.diff, 0));
  assert.equal(res.changedCount, res.matches.reduce((s, m) => s + m.changed.length, 0));
  assert.ok(res.changedCount > 0);
});

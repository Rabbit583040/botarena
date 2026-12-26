# botarena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Rabbit583040/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Rabbit583040/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena** — a replayable duel arena for autonomous bots. Six deterministic
strategies fight sealed-bid delivery duels: watch a duel live order by order,
replay a loss move by move with the reason every order was won or lost, run
the round-robin league, and A/B two tunings of your own bot against identical
opponents on identical seeds. Static files, desktop Chrome, no network.

## Run it

```sh
node serve.ts          # serves game/ on http://localhost:8080
# or: cd game && python3 -m http.server 8080
```

Open the page, pick Bot A / Bot B and a seed, press **Play**. Keys:
`Space` play/pause, `←`/`→` step, `1`–`5` switch screens, `Home`/`End` jump.

## The discipline: sealed-bid delivery orders

- A duel is exactly **30 delivery orders**, played **twice with seats
  swapped** (60 orders total). Each order needs **1–5 capacity** and pays at
  most **8–28** (its price ceiling).
- Each bot starts a leg with **24 capacity**. On every order both bots see the
  order size, the ceiling and their own remaining capacity, and submit one
  hidden integer bid, or pass.
- A bid is valid only if it is **above cost (3 points per capacity unit)**,
  **not above the ceiling**, and the bot has **enough capacity** left.
- The **lowest valid bid wins**; equal bids go to **seat priority** (seat 0).
  The winner spends the capacity and earns **bid − cost**.
- Higher total over both legs wins the duel; equal totals are a draw.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play order by
   order with sealed-bid reveal, winner, capacity bars, running score, score
   race chart, order queue, duel log and a 60-order timeline scrubber.
   Play/pause/step forward/back.
2. **Replay** — rebuild any finished duel from its seed alone and step
   through every order, with a plain-language *why* for each result, the full
   60-order table, and the seed + duel-log hash on screen.
3. **Leaderboard** — round-robin of all six built-in bots (each pair, both
   seat orders): W/D/L, league points (3 per win, 1 per draw), average score,
   for–against, and every duel clickable into Replay.
4. **Version Lab** — tune version X and version Y (margin shift, capacity
   reserve, minimum room) and run both against the same three opponents on
   the same seeds; see the total difference and every order whose bid or
   winner changed.
5. **Developer** — the bot interface, how to add a bot (including a live
   custom-bot box), and JSON export/import of a full duel log with hash
   re-verification on import.

## Built-in bots (all deterministic)

| Bot | Strategy |
|---|---|
| **Sprint** | Bids cost+1, wins volume, earns almost nothing per order |
| **Marge** | Margin first; passes thin orders, paces capacity |
| **Taktik** | Adaptive; prices capacity against orders still to come |
| **Zufall-fix** | Seeded pseudo-random (same seed, same chaos) |
| **Sparsam** | Value sniper; waits for fat ceilings, bids high when it strikes |
| **Konter** | Counter-puncher; undercuts the opponent's revealed habits |

## Bot interface

A bot is a JavaScript object with a `bid(state)` function. It receives only
what the spec allows it to see and returns one integer bid, or `null` to pass:

```js
const myBot = {
  id: 'mybot', name: 'MyBot',
  bid(state) {
    // state.order       { index, size, ceiling }
    // state.ordersLeft  orders remaining in this leg
    // state.capacity    your capacity left (starts 24)
    // state.cost        3 * size — a valid bid must beat this
    // state.seat        0 (wins ties) or 1
    // state.leg         1 or 2 (seats swap in leg 2)
    // state.history     revealed past orders [{index,size,ceiling,bids,winnerSeat}]
    // state.rng         seeded PRNG — use this, never Math.random
    if (state.capacity < state.order.size) return null;
    const room = state.order.ceiling - state.cost;
    if (room < 2) return null;
    return state.cost + Math.ceil(room / 3);
  }
};
```

**Add a bot:** append an entry (`id`, `name`, `color`, `accent`, `tagline`,
`bid(state)`) to `BOTS` in `game/src/bots.js`. It immediately appears in the
Arena, Replay, league and Version Lab. Keep it deterministic — draw
randomness only from `state.rng`.

## Determinism

Orders derive from the seed (mulberry32); each bot's `state.rng` is seeded by
(seed, leg, bot id). The same seed and the same two bots always produce the
identical duel log, verified by a 12-hex-char hash (cyrb53 over seed, bots,
every bid, winner, profit, capacity and score) shown on the Arena and Replay
screens and re-checked on JSON import.

## Layout & verification

- `game/` — the static app (`index.html` + `src/engine.js` pure rules,
  `src/bots.js` strategies, `src/app.js` UI, `src/style.css`); no build step,
  no network requests
- `screenshots/` — live duel, replay, leaderboard, version comparison
  (seed + log hash readable in the first two)
- `main.ts` — Node 22 program that copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` via the vendored make.fun library
- `vendor/makefun-game.ts` — make.fun kit library, unchanged
- `tests/engine.test.mjs` — rules, determinism, seat swap, league maths,
  export/import roundtrip: `node --test tests/engine.test.mjs`
- Local dossier check: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`

MIT licensed; see `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>

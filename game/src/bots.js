// Built-in bots. A bot is { id, name, tagline, color, bid(state) } where
// state = { order:{index,size,ceiling}, orderIndex, ordersLeft, capacity,
//           cost, seat, leg, history, rng } and bid returns an integer or
// null (pass). Bots only see what the spec allows: order size, ceiling and
// their own remaining capacity, plus the revealed history of past orders.
// Every bot is deterministic; Zufall-fix draws only from state.rng, which the
// engine seeds from (seed, leg, bot id).

const clampBid = (bid, s) => {
  if (s.capacity < s.order.size) return null;
  const b = Math.floor(bid);
  if (b <= s.cost || b > s.order.ceiling) return null;
  return b;
};

export const BOTS = [
  {
    id: 'sprint', name: 'Sprint', color: '#ffb02e', accent: '#ff7847',
    tagline: 'Volume hunter — bids cost+1 and takes almost everything',
    style: 'low', antenna: 'fin', eyes: 'visor',
    bid(s) { return clampBid(s.cost + 1, s); },
  },
  {
    id: 'marge', name: 'Marge', color: '#2ee6a8', accent: '#0ea5e9',
    tagline: 'Margin first — only bids when the ceiling leaves real profit',
    style: 'margin', antenna: 'dish', eyes: 'round',
    bid(s) {
      const room = s.order.ceiling - s.cost;
      if (room < 5) return null;
      if (s.ordersLeft > 7 && room / s.order.size < 1.6) return null; // pace capacity
      if (s.capacity <= 9 && s.ordersLeft > 5 && room / s.order.size < 2.5) return null;
      return clampBid(s.cost + Math.max(2, Math.round(room * 0.72)), s);
    },
  },
  {
    id: 'taktik', name: 'Taktik', color: '#38bdf8', accent: '#818cf8',
    tagline: 'Adaptive — prices capacity against orders still to come',
    style: 'adaptive', antenna: 'twin', eyes: 'visor',
    bid(s) {
      const room = s.order.ceiling - s.cost;
      if (room < 1) return null;
      // Scarcity: capacity per remaining order. Plenty -> bid low, scarce -> hold out.
      const perOrder = s.capacity / Math.max(1, s.ordersLeft);
      const urgency = s.ordersLeft <= 6 ? 0.42 : perOrder > 1.1 ? 0.5 : perOrder > 0.65 ? 0.62 : 0.8;
      const profitPerUnit = room / s.order.size;
      if (perOrder < 0.85 && profitPerUnit < 2.3 && s.ordersLeft > 5) return null; // save capacity
      if (perOrder < 0.5 && profitPerUnit < 3.2 && s.ordersLeft > 3) return null;
      return clampBid(s.cost + Math.max(1, Math.round(room * urgency)), s);
    },
  },
  {
    id: 'zufall', name: 'Zufall-fix', color: '#f472b6', accent: '#a78bfa',
    tagline: 'Seeded pseudo-random — same seed, same chaos, every time',
    style: 'random', antenna: 'ball', eyes: 'round',
    bid(s) {
      const room = s.order.ceiling - s.cost;
      if (room < 1 || s.capacity < s.order.size) return null;
      if (s.rng() < 0.14) return null;
      return clampBid(s.cost + 1 + Math.floor(s.rng() * room), s);
    },
  },
  {
    id: 'sparsam', name: 'Sparsam', color: '#a3e635', accent: '#facc15',
    tagline: 'Value sniper — waits for fat ceilings, ignores thin orders',
    style: 'sniper', antenna: 'dish', eyes: 'visor',
    bid(s) {
      const room = s.order.ceiling - s.cost;
      const perUnit = room / s.order.size;
      const late = s.ordersLeft <= 8;
      if (perUnit < (late ? 0.9 : 1.8)) return null;
      return clampBid(s.cost + Math.max(1, Math.round(room * (late ? 0.45 : 0.75))), s);
    },
  },
  {
    id: 'konter', name: 'Konter', color: '#fb7185', accent: '#f97316',
    tagline: 'Counter-puncher — undercuts the opponent\u2019s revealed habits',
    style: 'counter', antenna: 'twin', eyes: 'round',
    bid(s) {
      const room = s.order.ceiling - s.cost;
      if (room < 1) return null;
      if (s.capacity <= 8 && s.ordersLeft > 6 && room / s.order.size < 2) return null;
      const oppBids = s.history
        .map((h) => h.bids[1 - s.seat])
        .filter((b, i) => b !== null && s.history[i].size === s.order.size);
      let target;
      if (oppBids.length) {
        const avg = oppBids.reduce((a, b) => a + b, 0) / oppBids.length;
        target = Math.floor(avg) - 2; // slip one point under their habit
        if (target <= s.cost) target = s.cost + 1;
      } else target = s.cost + Math.max(1, Math.round(room * 0.55));
      return clampBid(Math.min(target, s.order.ceiling), s);
    },
  },
];
export const botById = (id) => BOTS.find((b) => b.id === id) || BOTS[0];

// A versioned variant for the comparison lab: same brain, tuned knobs.
// marginShift moves every bid, reserve keeps capacity back until late,
// minRoom passes on orders whose ceiling leaves less room than that.
export function makeVersion(base, label, { marginShift = 0, reserve = 0, minRoom = 1 } = {}) {
  return {
    id: `${base.id}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '')}`,
    name: `${base.name} ${label}`, color: base.color, accent: base.accent,
    tagline: `${base.tagline} · margin ${marginShift >= 0 ? '+' : ''}${marginShift}, reserve ${reserve}, min room ${minRoom}`,
    style: base.style, antenna: base.antenna, eyes: base.eyes,
    bid(s) {
      if (s.order.ceiling - s.cost < minRoom) return null;
      if (reserve > 0 && s.ordersLeft > 6 && s.capacity - s.order.size < reserve) return null;
      const raw = base.bid(s);
      if (raw === null) return null;
      return clampBid(raw + marginShift, s) ?? (marginShift > 0 ? clampBid(s.order.ceiling, s) : null);
    },
  };
}

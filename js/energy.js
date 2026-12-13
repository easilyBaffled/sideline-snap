// Scouting energy: a per-snap pool spent before the snap on intel and in-play help.
export const ENERGY_POOL = 4;

export const CARDS = [
  { id: 'tendency', name: 'TENDENCY CARD', cost: 1, kind: 'intel', blurb: 'Real 2007 Giants numbers for this down and distance' },
  { id: 'booth', name: 'BOOTH HEADSET', cost: 2, kind: 'intel', blurb: 'The producer names the target and depth' },
  { id: 'spot', name: 'STAND-HERE MARKER', cost: 1, kind: 'help', blurb: 'The editor’s spot, right away' },
  { id: 'bullet', name: 'BULLET TIME', cost: 2, kind: 'help', blurb: 'Slow-mo when the ball comes near you' },
  { id: 'zoom', name: 'AUTO-ZOOM', cost: 1, kind: 'help', blurb: 'Zoom frames the ball’s owner' },
  { id: 'now', name: '“NOW” FLASH', cost: 1, kind: 'help', blurb: 'Brackets flash at the catch, hit or sack' },
];
const COST = Object.fromEntries(CARDS.map((c) => [c.id, c.cost]));

export const newLoadout = (pool = ENERGY_POOL) => ({ owned: new Set(), left: pool });
export const has = (L, id) => !!L && L.owned.has(id);
export const canAfford = (L, id) => L.left >= COST[id];

// Buys the card if affordable and not owned, refunds it if owned. Returns whether it's owned afterward.
export function toggle(L, id) {
  if (!(id in COST)) return false;
  if (L.owned.has(id)) { L.owned.delete(id); L.left += COST[id]; return false; }
  if (!canAfford(L, id)) return false;
  L.owned.add(id); L.left -= COST[id]; return true;
}

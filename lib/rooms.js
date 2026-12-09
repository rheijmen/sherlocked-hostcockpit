// Rooms, locations and host desks. Plain config, no secrets.
// Quinbook event ids and L1nda layer ids were read from the live APIs (spike tests 1 and 3).
// Grouping is config because it is not settled whether the shared Vault/Architect desk has
// one computer (combined view) or two (one per room). Both work: /vault, /architect and /desk/vault-architect.

export const LOCATIONS = {
  beurs: { name: 'Beurs van Berlage' },
  'brain-fog': { name: "Sherlock's Brain Fog" },
};

export const ROOMS = {
  vault: { name: 'The Vault', short: 'Vault', location: 'beurs', desk: 'vault-architect', quinbookEventId: 12770, l1ndaLayerId: 48, accent: '#b8860b' },
  architect: { name: 'The Architect', short: 'Architect', location: 'beurs', desk: 'vault-architect', quinbookEventId: 12943, l1ndaLayerId: 47, accent: '#2f6fb5' },
  alchemist: { name: 'The Alchemist', short: 'Alchemist', location: 'beurs', desk: 'alchemist', quinbookEventId: 14287, l1ndaLayerId: 12, accent: '#2e8b57' },
  'brain-fog': { name: "Sherlock's Brain Fog", short: 'Brain Fog', location: 'brain-fog', desk: 'brain-fog', quinbookEventId: 21097, l1ndaLayerId: 52, accent: '#8a4fbf' },
};

export const DESKS = {
  'vault-architect': { name: 'Vault & Architect', rooms: ['vault', 'architect'] },
  alchemist: { name: 'The Alchemist', rooms: ['alchemist'] },
  'brain-fog': { name: "Sherlock's Brain Fog", rooms: ['brain-fog'] },
};

// L1nda layer for the Saturday turbo reset shifts (not a room).
export const L1NDA_RESET_LAYER_ID = 51;

export const ROOM_IDS = Object.keys(ROOMS);

export function roomByEventId(iEvent) {
  return ROOM_IDS.find((id) => ROOMS[id].quinbookEventId === Number(iEvent)) || null;
}

// Resolve a page request to a view: one room, or a desk with several rooms.
export function resolveView({ room, desk }) {
  if (room && ROOMS[room]) {
    return { kind: 'room', id: room, title: ROOMS[room].name, rooms: [room], accent: ROOMS[room].accent };
  }
  if (desk && DESKS[desk]) {
    const rooms = DESKS[desk].rooms;
    return { kind: 'desk', id: desk, title: DESKS[desk].name, rooms, accent: ROOMS[rooms[0]].accent };
  }
  return null;
}

// Room catalog as the admin API returns it (contract A.6).
export function roomCatalog() {
  return ROOM_IDS.map((id) => ({ id, name: ROOMS[id].name }));
}

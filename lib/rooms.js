// Rooms, locations and host desks. Plain config, no secrets.
// Quinbook event ids and L1nda layer ids were read from the live APIs (spike tests 1 and 3).
// gameMinutes: how long a game runs, for the time bar (Rik, 2026-12-09); Quinbook slots can be shorter.
// One page per room (/vault, /architect, /alchemist, /brain-fog). The shared Vault/Architect desk view was dropped.

export const LOCATIONS = {
  beurs: { name: 'Beurs van Berlage' },
  'brain-fog': { name: "Sherlock's Brain Fog" },
};

export const ROOMS = {
  vault: { name: 'The Vault', short: 'Vault', location: 'beurs', desk: 'vault', quinbookEventId: 12770, l1ndaLayerId: 48, gameMinutes: 80, accent: '#3fa35f' },
  architect: { name: 'The Architect', short: 'Architect', location: 'beurs', desk: 'architect', quinbookEventId: 12943, l1ndaLayerId: 47, gameMinutes: 60, accent: '#e8c21a' },
  alchemist: { name: 'The Alchemist', short: 'Alchemist', location: 'beurs', desk: 'alchemist', quinbookEventId: 14287, l1ndaLayerId: 12, gameMinutes: 90, accent: '#ab78e6' },
  'brain-fog': { name: "Sherlock's Brain Fog", short: 'Brain Fog', location: 'brain-fog', desk: 'brain-fog', quinbookEventId: 21097, l1ndaLayerId: 52, gameMinutes: 75, accent: '#4a90e2' },
};

export const DESKS = {
  // The shared Vault & Architect desk view was dropped (Rik, 2026-12-09): each room computer has its own page.
  vault: { name: 'The Vault', rooms: ['vault'] },
  architect: { name: 'The Architect', rooms: ['architect'] },
  alchemist: { name: 'The Alchemist', rooms: ['alchemist'] },
  'brain-fog': { name: "Sherlock's Brain Fog", rooms: ['brain-fog'] },
};

// Host shift profiles per room per weekday. Sherlocked OS is the source of truth (Settings, Beurs & hosts,
// namespace 'venue'); OS pushes it into the cockpit settings (settings.venue, same shape as OS, rooms keyed by
// Quinbook iEvent). This default mirrors OS's default as of 2026-12-09: Vault, Architect and Alchemist run
// Turbo on Saturday and Sunday, Brain Fog one shift. Rik: changes on 1 January, so it must come from OS.
const WEEK_STANDARD_TURBO = ['standard', 'standard', 'standard', 'standard', 'standard', 'turbo', 'turbo'];
export const DEFAULT_VENUE = {
  shiftProfiles: [
    { id: 'standard', name: 'Standard', starts: ['10:00', '18:00'] },
    { id: 'turbo', name: 'Turbo', starts: ['10:00', '16:30'] },
    { id: 'single', name: 'Single shift', starts: ['10:00'] },
  ],
  roster: {
    12770: { name: 'The Vault', days: WEEK_STANDARD_TURBO },
    12943: { name: 'The Architect', days: WEEK_STANDARD_TURBO },
    14287: { name: 'The Alchemist', days: WEEK_STANDARD_TURBO },
    21097: { name: "Sherlock's Brain Fog", days: Array(7).fill('single') },
  },
};

// Rooms whose page shows the separate resetter on Turbo days (Rik, 2026-12-09).
export const RESET_ROOMS = ['vault', 'architect'];

// Only the Vault and the Architect ever run Turbo (Rik, 2026-12-10), whatever the venue roster says.
export const TURBO_ROOMS = ['vault', 'architect'];
export function isTurbo(roomId, isoDate, venue) {
  if (!TURBO_ROOMS.includes(roomId)) return false;
  const v = venue && venue.roster && venue.shiftProfiles ? venue : DEFAULT_VENUE;
  const weekday = (new Date(`${isoDate}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 = Monday
  const profileId = v.roster[String(ROOMS[roomId]?.quinbookEventId)]?.days?.[weekday];
  return profileId === 'turbo';
}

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

// Official game length per room: settings.gameMinutes (pushed by OS, later from Ms Adler) wins over the defaults above.
export function gameMinutesFor(room, settingsDoc) {
  const v = settingsDoc?.settings?.gameMinutes?.[room];
  return Number.isInteger(v) && v >= 15 && v <= 240 ? v : ROOMS[room]?.gameMinutes || null;
}

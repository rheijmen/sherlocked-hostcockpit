// Preview-only demo data (Rik, 2026-12-12): ?demo=ringing and ?demo=voicemail show the look without a real call.
// Never in production (VERCEL_ENV), never stored, fake number and text only.
export const DEMO_NUMBER = '+31600000000';
export const demoAllowed = (env = process.env) => env.VERCEL_ENV !== 'production';

export function demoVoicemail(now = new Date()) {
  return {
    kind: 'voicemail', id: 'demo-vm', at: new Date(now.getTime() - 12 * 60e3).toISOString(), number: DEMO_NUMBER,
    transcript: 'Hi, this is Demo. We booked The Vault for 19:00 tonight but we are stuck in traffic and will be about fifteen minutes late.\nCould you let the host know? Thanks, see you soon.',
  };
}

export function demoNotice() {
  return { id: 'ntc_DEMO', text: 'Demo: The Vault, lock 3 sticks today', priority: 'high', rooms: [],
    detail: { body: 'Use the spare key from the red box behind the desk.\nTell the next host when you are done.', url: 'https://www.example.com/vault-lock-3' } };
}

// Loader overrides for a demo, shared by the page and its polls (/api/view), so the demo survives a refresh.
export async function demoDeps(demo) {
  if (demo === 'voicemail') {
    const { listMissed } = await import('./missed-calls.js');
    return { missed: async () => [demoVoicemail(), ...((await listMissed().catch(() => [])) || [])] };
  }
  if (demo === 'notice') {
    const { noticesForRooms } = await import('./notices.js');
    const more = [{ id: 'ntc_DEMO2', text: 'Demo: The Alchemist, the lamp at the door is out', priority: 'fault', rooms: [] }, { id: 'ntc_DEMO3', text: 'Demo: new batteries are in the drawer behind the desk', priority: 'normal', rooms: [] }];
    return { notices: async (rooms) => [demoNotice(), ...more, ...((await noticesForRooms(rooms).catch(() => [])) || [])] };
  }
  if (demo === 'handover') return { handoverDemo: true };
  if (demo === 'nohost') return { nohostDemo: true };
  if (demo === 'snow' || demo === 'nye' || demo === 'newyear') return { festDemo: demo };
  if (demo === 'reviews') {
    const { demoReviews } = await import('./reviews.js');
    return { reviewsDemo: true, reviews: async () => demoReviews() };
  }
  if (demo === 'contacts') {
    const { readSettings } = await import('./settings.js');
    const { demoContacts, DEMO_TRELLO } = await import('./contacts.js');
    return { settings: async () => { const d = structuredClone(await readSettings()); d.staticTexts = { ...(d.staticTexts || {}), contacts: demoContacts(), contactsUrl: DEMO_TRELLO }; return d; } };
  }
  return {};
}
// Demos that need their data on every poll carry ?demo= in the client's poll query.
export const POLLED_DEMOS = ['notice', 'voicemail', 'contacts', 'handover', 'nohost', 'reviews', 'snow', 'nye', 'newyear'];

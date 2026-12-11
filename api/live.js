// Live call state for the page, polled every ~3 s while the tab is visible (backlog B2). Behind the whitelist.
// Reads KV only; a first name only from today's bookings already cached in this instance.
import { json } from '../lib/http.js';
import { listRinging, liveView } from '../lib/live.js';
import { deskNumbers } from '../lib/missed-calls.js';
import { getQuinbook } from '../lib/quinbook.js';
import { amsterdamParts } from '../lib/time.js';

export async function GET() {
  if (!deskNumbers().length) return json({ ringing: [] });
  const ringing = await listRinging().catch(() => null);
  if (!ringing) return json({ ringing: [], error: true });
  const rows = ringing.length ? getQuinbook().cachedRows(amsterdamParts().date) : null;
  return json({ ringing: liveView(ringing, rows) });
}

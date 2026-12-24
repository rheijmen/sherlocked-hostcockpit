// Person card for a hotline caller (decision 17). Behind the IP whitelist like the page itself.
// GET /api/person?number=+31...&scope=near|wide&lang=nl -> { info, history, firstName, complete }. Non-callers get the near window only (complete at once); 404 for an unusable number.
import { json } from '../lib/http.js';
import { loadPerson } from '../lib/person.js';
import { renderPerson } from '../lib/render.js';
import { readSettings } from '../lib/settings.js';
import { pickLang } from '../lib/i18n.js';
import { DEMO_NUMBER, demoAllowed, demoVoicemail } from '../lib/demo.js';
import { normalisePhone } from '../lib/phone.js';

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const scope = q.get('scope') === 'near' ? 'near' : 'wide';
  // Preview-only demo voicemail: its person card shows the fake voicemail in Call history.
  const demo = demoAllowed() && normalisePhone(q.get('number')) === DEMO_NUMBER;
  const p = await loadPerson(q.get('number'), demo ? { scope, history: async () => [demoVoicemail()] } : { scope }).catch(() => undefined);
  if (p === undefined) return json({ error: 'unavailable' }, 503);
  if (!p) return json({ error: 'not found' }, 404);
  const settings = await readSettings().catch(() => null);
  const lang = pickLang(q.get('lang'), settings?.staticTexts?.language, process.env.COCKPIT_LANG);
  const { info, history, historyCount } = renderPerson(p, lang);
  return json({ info, history, historyCount, firstName: p.firstName, complete: scope === 'wide' || !p.caller });
}

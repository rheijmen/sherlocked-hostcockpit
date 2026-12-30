// Voicemail intake from Make (decision 17). See handleVoicemailWebhook in lib/missed-calls.js.
import { handleVoicemailWebhook } from '../../lib/missed-calls.js';
import { recordStatus } from '../../lib/status.js';

async function handle(request) {
  const res = await handleVoicemailWebhook(request);
  if (res.status === 200) await recordStatus('make', true);
  else if (res.status >= 500) await recordStatus('make', false, `voicemail HTTP ${res.status}`);
  return res;
}
export const POST = handle;
export const GET = handle;

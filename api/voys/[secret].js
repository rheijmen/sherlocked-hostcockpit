// Voys call notifications (missed calls, MVP element 14). See lib/missed-calls.js.
import { ipAddress } from '@vercel/functions';
import { handleVoysWebhook } from '../../lib/missed-calls.js';
import { recordStatus } from '../../lib/status.js';

const handle = (request) => handleVoysWebhook(request, {
  ip: ipAddress(request) || request.headers.get('x-real-ip') || '',
  record: (ok, err) => recordStatus('voys', ok, err),
});
export const POST = handle;
export const GET = handle;

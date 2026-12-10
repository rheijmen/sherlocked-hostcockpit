// Throwaway spike: decide "missed call" from Voys call notification events.
// Field names follow the Voys docs as seen in search snippets (not yet a live payload):
// call_id, timestamp, status, reason, direction, caller{number,name}, destination{number,target}.
// Reason strings differ between Voys pages ("no-answer" vs "no answer", "abandon" vs "abandoned"),
// so normalise before comparing.

const norm = (s) => String(s || '').toLowerCase().replace(/[\s_]+/g, '-');
const MISSED_REASONS = new Set(['no-answer', 'busy', 'cancelled', 'canceled', 'abandon', 'abandoned']);
const FAILED_REASONS = new Set(['failed']);

// Verdict for one payload in isolation (used by the receiver log).
function classify(p) {
  if (!p || typeof p !== 'object') return 'unparsed';
  const status = norm(p.status);
  if (status !== 'ended') return `event:${status || 'unknown'}`;
  const reason = norm(p.reason);
  if (MISSED_REASONS.has(reason)) return `missed:${reason}`;
  if (FAILED_REASONS.has(reason)) return 'missed?:failed';
  if (reason === 'completed') return 'answered-or-ended';
  return `ended:unknown-reason:${reason}`;
}

// Stateful: one call_id goes through several events. A call is missed when
// - it is inbound and was dialled to the host desk number,
// - it ended with a missed reason, and
// - no "in-progress" event was seen for that call_id (nobody picked up).
// In memory only; entries older than 48 h are dropped.
function createTracker({ deskNumbers, normalise, retentionMs = 48 * 3600e3 }) {
  const desk = new Set(deskNumbers.map(normalise));
  const calls = new Map();
  return {
    ingest(p) {
      if (!p || !p.call_id) return null;
      const c = calls.get(p.call_id) || { answered: false, first: p.timestamp };
      calls.set(p.call_id, c);
      const status = norm(p.status);
      if (status === 'in-progress') c.answered = true;
      if (status !== 'ended') return null;
      if (norm(p.direction) !== 'inbound') return null;
      const dialled = normalise(p.destination && p.destination.number);
      if (desk.size && !desk.has(dialled)) return null; // notifications cover the whole account
      // Live data 2026-12-10: calls that end in voicemail / a closed-hours message end with
      // reason "completed" but never had an in-progress event (target null). So the deciding
      // signal is "no in-progress seen", not the reason.
      if (c.answered) return null;
      const v = classify(p);
      return {
        callId: p.call_id,
        at: c.first || p.timestamp,
        number: (p.caller && p.caller.number) || null, // null = withheld (format unverified)
        name: (p.caller && p.caller.name) || null,
        reason: norm(p.reason),
        uncertain: v.startsWith('missed?'),
        likelyVoicemail: norm(p.reason) === 'completed', // ended "completed" without pickup
      };
    },
    prune(now = Date.now()) {
      for (const [id, c] of calls) if (now - Date.parse(c.first || 0) > retentionMs) calls.delete(id);
    },
  };
}

module.exports = { classify, createTracker };

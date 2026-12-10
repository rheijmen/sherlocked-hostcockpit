// Run: node spikes/missed-calls/missed.test.js  (fake numbers only; field names from docs, unverified live)
const assert = require('assert');
const { classify, createTracker } = require('./missed');
const { normalise } = require('./phone');

const DESK = '+31201234567';
const ev = (id, status, extra = {}) => ({
  call_id: id, timestamp: '2026-12-07T13:41:25+00:00', status, direction: 'inbound',
  caller: { number: '+31612345678', name: '' }, destination: { number: DESK }, ...extra,
});
const t = createTracker({ deskNumbers: [DESK], normalise });

// 1. ringing -> ended no-answer: missed
assert.strictEqual(t.ingest(ev('a', 'ringing')), null);
assert.strictEqual(t.ingest(ev('a', 'ended', { reason: 'no-answer' })).reason, 'no-answer');
// 2. answered: in-progress then ended completed -> not missed
t.ingest(ev('b', 'ringing')); t.ingest(ev('b', 'in-progress'));
assert.strictEqual(t.ingest(ev('b', 'ended', { reason: 'completed' })), null);
// 3. caller hangs up while ringing -> missed (cancelled), spelling variant
assert.ok(t.ingest(ev('c', 'ended', { reason: 'Cancelled' })));
// 4. queue abandon, both spellings
assert.ok(t.ingest(ev('d', 'ended', { reason: 'abandon' })));
assert.ok(t.ingest(ev('e', 'ended', { reason: 'abandoned' })));
// 5. "no answer" with a space (onze-apis spelling)
assert.ok(t.ingest(ev('f', 'ended', { reason: 'no answer' })));
// 6. other number on the account -> ignored
assert.strictEqual(t.ingest(ev('g', 'ended', { reason: 'busy', destination: { number: '+31209999999' } })), null);
// 7. outbound -> ignored
assert.strictEqual(t.ingest(ev('h', 'ended', { reason: 'no-answer', direction: 'outbound' })), null);
// 8. failed -> flagged uncertain
assert.strictEqual(t.ingest(ev('i', 'ended', { reason: 'failed' })).uncertain, true);
// 9. answered then transferred and the transfer not answered: still answered once -> not missed
t.ingest(ev('j', 'in-progress')); t.ingest(ev('j', 'cold-transfer'));
assert.strictEqual(t.ingest(ev('j', 'ended', { reason: 'no-answer' })), null);
// 10. live pattern: created -> ringing -> ended completed, never in-progress = voicemail/closed message -> missed
t.ingest(ev('k', 'created')); t.ingest(ev('k', 'ringing'));
const k = t.ingest(ev('k', 'ended', { reason: 'completed', destination: { number: DESK, target: null } }));
assert.ok(k && k.likelyVoicemail);
// 11. recording_created event (no direction, no destination) is ignored
assert.strictEqual(t.ingest({ status: 'recording_created', call_id: 'b' }), null);
assert.strictEqual(classify({ status: 'ringing' }), 'event:ringing');
console.log('missed.test.js: all checks passed');

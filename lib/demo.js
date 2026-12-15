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

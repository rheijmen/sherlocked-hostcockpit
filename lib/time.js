// Everything on screen is Amsterdam local time. Quinbook and L1nda give local times without offset
// ("2026-12-09T19:30:00"), so we compare local strings and never convert those.
const TZ = 'Europe/Amsterdam';

export function amsterdamParts(date = new Date()) {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', weekday: 'short',
  });
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}:${p.second}`, hour: Number(p.hour), weekday: p.weekday };
}

// "2026-12-09T14:05:00" for now, in Amsterdam.
export function localNow(date = new Date()) {
  const p = amsterdamParts(date);
  return `${p.date}T${p.time}`;
}

export function addDays(isoDate, n) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function hhmm(localIso) {
  return String(localIso || '').slice(11, 16);
}

export function greetingFor(hour) {
  if (hour >= 6 && hour < 12) return 'Goedemorgen';
  if (hour >= 12 && hour < 18) return 'Goedemiddag';
  if (hour >= 18) return 'Goedenavond';
  return 'Goedenacht';
}

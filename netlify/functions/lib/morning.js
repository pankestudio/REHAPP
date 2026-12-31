// Morgen-Erinnerung „Was ist heute das Eine?“ (31.12.2026).
// Reine Logik ohne Speicher, damit sie im Unit-Test läuft.
// record.morning = { time: 'HH:MM', tz: 'Europe/Berlin' } (pro Gerät, null = aus)
// record.morningSent = 'JJJJ-MM-TT' (lokales Datum der letzten Erinnerung)
// record.eineDate    = 'JJJJ-MM-TT' (an diesem Tag ist das Eine schon gesetzt)

// Ortszeit in einer Zeitzone als { date: 'JJJJ-MM-TT', min: Minuten seit Mitternacht }
function localNow(tz, now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: tz || 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(p => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, min: Number(parts.hour) * 60 + Number(parts.minute) };
}

// Fällig ab der eingestellten Zeit, höchstens 3 Stunden danach (fällt der
// Server länger aus, kommt mittags keine Morgen-Erinnerung mehr), einmal pro
// Tag, und nicht, wenn das Eine heute schon steht.
function morningDue(record, now = new Date()) {
  const m = record && record.morning;
  if (!m || !/^\d{2}:\d{2}$/.test(m.time || '')) return null;
  let local;
  try { local = localNow(m.tz, now); } catch (err) { local = localNow('Europe/Berlin', now); }
  const [h, mi] = m.time.split(':').map(Number);
  const start = h * 60 + mi;
  if (local.min < start || local.min > start + 180) return null;
  if (record.morningSent === local.date || record.eineDate === local.date) return null;
  return local.date;
}

const MORNING_TEXT = 'Guten Morgen. Was ist heute das Eine?';

module.exports = { localNow, morningDue, MORNING_TEXT };

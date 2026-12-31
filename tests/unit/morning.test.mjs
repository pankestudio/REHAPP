// Morgen-Erinnerung „Was ist heute das Eine?“ (netlify/functions/lib/morning.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { localNow, morningDue } = require('../../netlify/functions/lib/morning.js');

const at = iso => new Date(iso);
const rec = (extra = {}) => ({ subscription: {}, morning: { time: '08:30', tz: 'Europe/Berlin' }, ...extra });

test('Ortszeit Berlin im Winter ist UTC+1', () => {
  assert.deepEqual(localNow('Europe/Berlin', at('2027-01-01T07:30:00Z')), { date: '2027-01-01', min: 510 });
});
test('vor der Zeit nicht fällig, ab der Zeit fällig', () => {
  assert.equal(morningDue(rec(), at('2027-01-01T07:25:00Z')), null);
  assert.equal(morningDue(rec(), at('2027-01-01T07:30:00Z')), '2027-01-01');
});
test('nur einmal pro Tag', () => {
  assert.equal(morningDue(rec({ morningSent: '2027-01-01' }), at('2027-01-01T07:35:00Z')), null);
  assert.equal(morningDue(rec({ morningSent: '2027-01-01' }), at('2027-01-02T07:35:00Z')), '2027-01-02');
});
test('nicht, wenn das Eine schon steht', () => {
  assert.equal(morningDue(rec({ eineDate: '2027-01-01' }), at('2027-01-01T07:35:00Z')), null);
});
test('nicht später als 3 Stunden nach der Zeit', () => {
  assert.equal(morningDue(rec(), at('2027-01-01T10:31:00Z')), null);
});
test('aus, ohne Zeit oder kaputte Zeitzone', () => {
  assert.equal(morningDue(rec({ morning: null }), at('2027-01-01T07:35:00Z')), null);
  assert.equal(morningDue(rec({ morning: { time: '8:30' } }), at('2027-01-01T07:35:00Z')), null);
  assert.equal(morningDue(rec({ morning: { time: '08:30', tz: 'Mars/Olymp' } }), at('2027-01-01T07:35:00Z')), '2027-01-01');
});
test('Sommerzeit: 08:30 Berlin ist 06:30 UTC', () => {
  assert.equal(morningDue(rec(), at('2027-07-01T06:30:00Z')), '2027-07-01');
});

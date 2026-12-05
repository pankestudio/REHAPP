// Server-Logik des Geräte-Abgleichs (netlify/functions/sync.js) mit einem
// Speicher im Arbeitsspeicher statt Netlify Blobs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { handle } = require('../../netlify/functions/sync.js');

// Wie @netlify/blobs bzw. der Ersatz auf dem Server: ETag, onlyIfMatch, onlyIfNew
const mkStore = () => {
  const m = new Map();
  const etag = k => String(m.get(k).length) + ':' + m.get(k);
  return {
    m,
    get: async k => (m.has(k) ? JSON.parse(m.get(k)) : null),
    getWithMetadata: async k => (m.has(k) ? { data: JSON.parse(m.get(k)), etag: etag(k) } : null),
    setJSON: async (k, v, o = {}) => {
      if (o.onlyIfNew && m.has(k)) return { modified: false };
      if (o.onlyIfMatch && (!m.has(k) || etag(k) !== o.onlyIfMatch)) return { modified: false };
      m.set(k, JSON.stringify(v)); return { modified: true };
    },
  };
};
const ID = 'ABCDEFGHJKLMNPQR', TOK = 'a'.repeat(64), BAD = 'b'.repeat(64);
const data = { v: 1, z: 0, iv: 'aXY=', ct: 'Y3Q=' };
const post = (store, body) => handle({ httpMethod: 'POST', body: JSON.stringify(body) }, store);
const get = (store, token = TOK, id = ID) => handle({ httpMethod: 'GET', queryStringParameters: { id }, headers: { 'x-sync-token': token } }, store);

test('unbekannter Code → 404', async () => { assert.equal((await get(mkStore())).statusCode, 404); });
test('anlegen, lesen, Version zählt hoch', async () => {
  const s = mkStore();
  assert.equal((await post(s, { id: ID, token: TOK, expected: 0, data })).statusCode, 200);
  const r = await get(s);
  assert.equal(r.statusCode, 200);
  assert.equal(JSON.parse(r.body).version, 1);
  assert.equal(JSON.parse((await post(s, { id: ID, token: TOK, expected: 1, data })).body).version, 2);
});
test('falsches Token → 403, Klartext-Token wird nicht gespeichert', async () => {
  const s = mkStore();
  await post(s, { id: ID, token: TOK, expected: 0, data });
  assert.equal((await get(s, BAD)).statusCode, 403);
  assert.equal((await post(s, { id: ID, token: BAD, expected: 1, data })).statusCode, 403);
  assert.ok(!s.m.get(ID).includes(TOK));
});
test('veraltete Version → 409', async () => {
  const s = mkStore();
  await post(s, { id: ID, token: TOK, expected: 0, data });
  await post(s, { id: ID, token: TOK, expected: 1, data });
  const r = await post(s, { id: ID, token: TOK, expected: 1, data });
  assert.equal(r.statusCode, 409);
  assert.equal(JSON.parse(r.body).version, 2);
});
test('ungültige Eingaben → 400', async () => {
  const s = mkStore();
  assert.equal((await get(s, TOK, 'kurz')).statusCode, 400);
  assert.equal((await post(s, { id: ID, token: TOK, expected: 0, data: { foo: 1 } })).statusCode, 400);
  assert.equal((await post(s, { id: ID, token: 'x', expected: 0, data })).statusCode, 400);
});

test('zwei gleichzeitige Schreibvorgänge: nur einer gewinnt', async () => {
  const s = mkStore();
  await post(s, { id: ID, token: TOK, expected: 0, data });
  const [a, b] = await Promise.all([post(s, { id: ID, token: TOK, expected: 1, data }), post(s, { id: ID, token: TOK, expected: 1, data })]);
  assert.deepEqual([a.statusCode, b.statusCode].sort(), [200, 409]);
});

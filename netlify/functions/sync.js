// Geräte-Abgleich (Runde 6b). Speichert pro Abgleich-Code einen verschlüsselten
// Datenstand. Der Server kann den Inhalt nicht lesen: Verschlüsselt wird im
// Browser mit einem Schlüssel aus Code + Passwort. Zur Berechtigung schickt
// das Gerät ein Token, das aus demselben Passwort abgeleitet ist; gespeichert
// wird nur dessen SHA-256.
//
// GET  /.netlify/functions/sync?id=CODE        Header x-sync-token
//      → 200 { version, data } · 404 unbekannt · 403 falsches Token
// POST /.netlify/functions/sync  { id, token, expected, data }
//      → 200 { version } · 409 { version } wenn inzwischen ein anderer Stand da ist

const crypto = require('crypto');

const ID_RE = /^[A-Z2-9]{16}$/;
const TOKEN_RE = /^[a-f0-9]{64}$/;
const MAX_BYTES = 5 * 1024 * 1024;

const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(body),
});
const sameHash = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

async function defaultStore(event) {
  const blobs = require('@netlify/blobs');
  if (typeof blobs.connectLambda === 'function') { try { blobs.connectLambda(event); } catch (err) { /* lokal ohne Lambda-Kontext */ } }
  return blobs.getStore({ name: 'rehapp-sync', consistency: 'strong' });
}

async function handle(event, store) {
  if (event.httpMethod === 'GET') {
    const q = event.queryStringParameters || {};
    const id = String(q.id || '');
    const token = String((event.headers || {})['x-sync-token'] || '');
    if (!ID_RE.test(id) || !TOKEN_RE.test(token)) return json(400, { error: 'Ungültige Anfrage' });
    const rec = await store.get(id, { type: 'json' });
    if (!rec) return json(404, { error: 'Unbekannter Code' });
    if (!sameHash(rec.tokenHash, sha(token))) return json(403, { error: 'Passwort passt nicht' });
    return json(200, { version: rec.version, data: rec.data, updatedAt: rec.updatedAt });
  }

  if (event.httpMethod === 'POST') {
    const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : (event.body || '');
    if (Buffer.byteLength(raw, 'utf8') > MAX_BYTES) return json(413, { error: 'Zu groß' });
    let body;
    try { body = JSON.parse(raw); } catch (err) { return json(400, { error: 'Ungültiges JSON' }); }
    const id = String(body.id || '');
    const token = String(body.token || '');
    const expected = Number(body.expected);
    const data = body.data;
    if (!ID_RE.test(id) || !TOKEN_RE.test(token) || !Number.isInteger(expected) || expected < 0) return json(400, { error: 'Ungültige Anfrage' });
    if (!data || typeof data !== 'object' || typeof data.ct !== 'string' || typeof data.iv !== 'string') return json(400, { error: 'Daten fehlen' });
    const got = await store.getWithMetadata(id, { type: 'json' });
    const rec = got ? got.data : null;
    const tokenHash = sha(token);
    if (rec) {
      if (!sameHash(rec.tokenHash, tokenHash)) return json(403, { error: 'Passwort passt nicht' });
      if (rec.version !== expected) return json(409, { version: rec.version });
    } else if (expected !== 0) {
      return json(404, { error: 'Unbekannter Code' });
    }
    const version = (rec ? rec.version : 0) + 1;
    // Nur schreiben, wenn zwischen Lesen und Schreiben niemand anderes geschrieben hat
    const res = await store.setJSON(id, { version, tokenHash, data, updatedAt: new Date().toISOString() },
      got ? { onlyIfMatch: got.etag } : { onlyIfNew: true });
    if (res && res.modified === false) return json(409, { version: rec ? rec.version + 1 : 1 });
    return json(200, { version });
  }

  return json(405, { error: 'Method Not Allowed' });
}

exports.handle = handle;
exports.handler = async (event) => {
  try {
    return await handle(event, await defaultStore(event));
  } catch (err) {
    console.error('sync', err);
    return json(500, { error: 'Abgleich gerade nicht möglich' });
  }
};

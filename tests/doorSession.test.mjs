// Tests de la sesión de la puerta (lib/doorSession.js).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

class MemStorage {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}
globalThis.window = { sessionStorage: new MemStorage(), localStorage: new MemStorage() };

const {
  DOOR_SESSION_KEY, DOOR_TTL_MS, buildDoorSession, clearDoorSession, doorLoginError,
  isDoorSessionValid, readDoorSession, rememberClub, rememberedClub, saveDoorSession, staffIdFromToken,
} = await import('@/lib/doorSession.js');

const NOW = Date.parse('2026-12-17T22:00:00Z');
const login = (over = {}) => ({
  ok: true,
  token: 'h.eyJzdGFmZklkIjoiNjc1YTEyMzQ1Njc4OTBhYmNkZWYxMjM0In0.s',
  expiresAt: new Date(NOW + DOOR_TTL_MS).toISOString(),
  staff: { name: 'Ana López' },
  club: { name: 'Sala Aurora', logo: null },
  ...over,
});

beforeEach(() => {
  window.sessionStorage = new MemStorage();
  window.localStorage = new MemStorage();
});

test('el login se guarda en sessionStorage y localStorage con su caducidad', () => {
  saveDoorSession(buildDoorSession('Sala-Aurora', login(), NOW));
  for (const s of [window.sessionStorage, window.localStorage]) {
    const v = JSON.parse(s.getItem(DOOR_SESSION_KEY));
    assert.equal(v.doorSlug, 'sala-aurora');
    assert.equal(v.expiresAt, new Date(NOW + DOOR_TTL_MS).toISOString());
  }
  assert.ok(readDoorSession('sala-aurora', NOW + 1000));
});

test('nunca dura más de 14 h aunque el servidor diga otra cosa', () => {
  const s = buildDoorSession('x', login({ expiresAt: new Date(NOW + 48 * 3600e3).toISOString() }), NOW);
  assert.equal(Date.parse(s.expiresAt), NOW + DOOR_TTL_MS);
});

test('caducada o de otra puerta: no vale y se borra', () => {
  saveDoorSession(buildDoorSession('sala-aurora', login(), NOW));
  assert.equal(readDoorSession('otro-club', NOW), null);
  assert.equal(readDoorSession('sala-aurora', NOW + DOOR_TTL_MS + 1), null);
  assert.equal(window.localStorage.getItem(DOOR_SESSION_KEY), null);
  assert.equal(window.sessionStorage.getItem(DOOR_SESSION_KEY), null);
});

test('un token del panel no es una sesión de puerta', () => {
  window.localStorage.setItem('nv_token', 'token-del-club');
  assert.equal(readDoorSession('sala-aurora', NOW), null);
  assert.equal(isDoorSessionValid({ token: 'x', doorSlug: 'sala-aurora' }, 'sala-aurora', NOW), false);
});

test('al salir se borra la sesión pero se recuerda el club para el próximo login', () => {
  saveDoorSession(buildDoorSession('sala-aurora', login(), NOW));
  clearDoorSession();
  assert.equal(readDoorSession('sala-aurora', NOW), null);
  assert.deepEqual(rememberedClub('sala-aurora'), { name: 'Sala Aurora', logo: null });
});

test('staffId del token para el contador', () => {
  assert.equal(staffIdFromToken(login().token), '675a1234567890abcdef1234');
  assert.equal(staffIdFromToken('basura'), '');
});

test('errores del login: genérico y bloqueo por intentos', () => {
  assert.equal(doorLoginError(401), 'Usuario o PIN incorrectos.');
  assert.equal(doorLoginError(429), 'Demasiados intentos. Prueba en 15 minutos.');
  assert.match(doorLoginError(500), /conexión/);
});

test('el nombre y el logo de /api/door/club/:slug se recuerdan por puerta', () => {
  rememberClub('Sala-Aurora', { name: 'Sala Aurora', logo: 'https://x/logo.png' });
  assert.deepEqual(rememberedClub('sala-aurora'), { name: 'Sala Aurora', logo: 'https://x/logo.png' });
  assert.equal(rememberedClub('otro'), null);
  rememberClub('sala-aurora', { name: '' });
  assert.equal(rememberedClub('sala-aurora').name, 'Sala Aurora');
});

// Tests de lib/geocodeNotice.js (aviso del mapa al guardar el evento).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { geocodeNotice, GEOCODE_NOT_FOUND_TEXT, GEOCODE_CITY_TEXT } from '@/lib/geocodeNotice';

test('geocode: "not_found" -> aviso claro', () => {
  assert.deepEqual(geocodeNotice({ _id: 'e', geocode: 'not_found' }), { tone: 'warn', text: GEOCODE_NOT_FOUND_TEXT });
});

test('not_found manda aunque quede la precisión de antes', () => {
  assert.equal(geocodeNotice({ geocode: 'not_found', geoPrecision: 'city' }).tone, 'warn');
});

test('precisión «city» -> aviso suave', () => {
  assert.deepEqual(geocodeNotice({ geoPrecision: 'city' }), { tone: 'info', text: GEOCODE_CITY_TEXT });
});

test('exact, postal, sin campo o sin respuesta: sin aviso', () => {
  assert.equal(geocodeNotice({ geoPrecision: 'exact' }), null);
  assert.equal(geocodeNotice({ geoPrecision: 'postal' }), null);
  assert.equal(geocodeNotice({}), null);
  assert.equal(geocodeNotice(null), null);
  assert.equal(geocodeNotice('ok'), null);
});

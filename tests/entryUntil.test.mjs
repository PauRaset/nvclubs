// Tests de lib/entryUntil.js («Entrada con lista hasta», hora de Madrid).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entryUntilISO, entryUntilToTime, parseTime } from '@/lib/entryUntil';

// Invierno: Madrid = UTC+1. Inicio sábado 20 dic 2026, 23:30 en Madrid.
const winter = { startAt: '2026-12-20T22:30:00.000Z' };

test('una hora anterior a la de inicio cuenta como del día siguiente', () => {
  assert.equal(entryUntilISO('02:30', winter), '2026-12-21T01:30:00.000Z');
});

test('una hora posterior a la de inicio es del mismo día', () => {
  assert.equal(entryUntilISO('23:59', winter), '2026-12-20T22:59:00.000Z');
});

test('la misma hora de inicio no pasa al día siguiente', () => {
  assert.equal(entryUntilISO('23:30', winter), '2026-12-20T22:30:00.000Z');
});

test('evento que empieza de madrugada (01:00): 03:00 es esa misma madrugada', () => {
  assert.equal(entryUntilISO('03:00', { startAt: '2026-12-20T00:00:00.000Z' }), '2026-12-20T02:00:00.000Z');
});

test('verano: Madrid = UTC+2', () => {
  // Inicio 1 ago 2026, 23:00 en Madrid
  assert.equal(entryUntilISO('01:15', { startAt: '2026-08-01T21:00:00.000Z' }), '2026-08-01T23:15:00.000Z');
});

test('cambio de hora de octubre: la noche del 24 al 25 de octubre de 2026', () => {
  // Inicio 24 oct 23:00 (UTC+2 = 21:00Z); a las 03:00 del 25 se vuelve a UTC+1
  assert.equal(entryUntilISO('05:00', { startAt: '2026-10-24T21:00:00.000Z' }), '2026-10-25T04:00:00.000Z');
});

test('sin hora válida o sin inicio: null', () => {
  assert.equal(entryUntilISO('', winter), null);
  assert.equal(entryUntilISO('25:00', winter), null);
  assert.equal(entryUntilISO('02:30', {}), null);
  assert.equal(parseTime('2:30')?.hh, 2);
});

test('entryUntil guardado -> HH:MM de Madrid', () => {
  assert.equal(entryUntilToTime('2026-12-21T01:30:00.000Z'), '02:30');
  assert.equal(entryUntilToTime('2026-08-01T23:15:00.000Z'), '01:15');
  assert.equal(entryUntilToTime(null), '');
});

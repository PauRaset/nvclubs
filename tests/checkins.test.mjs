// Tests de lib/checkins.js (resumen de check-ins de la puerta).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  attendancePct,
  eventCheckins,
  eventRange,
  last30Range,
  normalizeSummary,
  staffLabel,
  staffRows,
} from '@/lib/checkins';

const paid = (eventId, qty, extra = {}) => ({ eventId, status: 'paid', items: [{ qty, unitAmount: 1000 }], ...extra });

test('last30Range: días UTC, hoy incluido', () => {
  const now = Date.parse('2026-12-17T10:00:00Z');
  assert.deepEqual(last30Range(now), { from: '2026-11-17', to: '2026-12-17' });
});

test('eventRange: del día anterior al inicio a dos días después del final; sin fecha, {}', () => {
  assert.deepEqual(eventRange({ startAt: '2026-12-19T22:00:00Z', endAt: '2026-12-20T06:00:00Z' }), { from: '2026-12-18', to: '2026-12-22' });
  assert.deepEqual(eventRange({}), {});
});

test('normalizeSummary: números siempre y total calculado si falta', () => {
  const s = normalizeSummary({ byEvent: [{ eventId: 'a', checkins: '3', byStaff: [{ name: null, type: 'key', checkins: 3 }] }] });
  assert.equal(s.total, 3);
  assert.deepEqual(s.byEvent[0].byStaff[0], { name: '', type: 'key', checkins: 3 });
  assert.deepEqual(normalizeSummary(null), { total: 0, byEvent: [] });
  assert.equal(eventCheckins(s, 'zz').checkins, 0);
});

test('staffLabel: portero por nombre, clave antigua, panel del club y registros antiguos', () => {
  assert.equal(staffLabel({ name: 'Ana', type: 'door' }), 'Ana');
  assert.equal(staffLabel({ name: '', type: 'key' }), 'Clave antigua');
  assert.equal(staffLabel({ name: 'Sala Aurora', type: 'club' }), 'Panel del club');
  assert.equal(staffLabel({ name: null, type: null }), 'Sin registrar');
});

test('staffRows: suma las filas con la misma etiqueta y ordena de más a menos', () => {
  const rows = staffRows([
    { name: 'Ana', type: 'door', checkins: 4 },
    { name: 'Gestor 1', type: 'club', checkins: 2 },
    { name: 'Gestor 2', type: 'club', checkins: 3 },
    { name: null, type: 'key', checkins: 1 },
    { name: 'Luis', type: 'door', checkins: 0 },
  ]);
  assert.deepEqual(rows.map((r) => [r.label, r.checkins]), [['Panel del club', 5], ['Ana', 4], ['Clave antigua', 1]]);
});

test('attendancePct: check-ins sobre entradas emitidas de esos eventos; si no cuadra, null', () => {
  const orders = [paid('a', 8), paid('a', 2), paid('b', 10), { eventId: 'a', status: 'pending', items: [{ qty: 50 }] }];
  assert.equal(attendancePct([{ eventId: 'a', checkins: 7 }, { eventId: 'b', checkins: 8 }], orders), 75);
  // Evento sin pedidos: fuera de la cuenta
  assert.equal(attendancePct([{ eventId: 'a', checkins: 5 }, { eventId: 'x', checkins: 40 }], orders), 50);
  // Más check-ins que entradas: no cuadra
  assert.equal(attendancePct([{ eventId: 'b', checkins: 11 }], orders), null);
  assert.equal(attendancePct([], orders), null);
});

// Tests de lib/eventMetrics.js (ventas de tandas y de la lista de promotores).
// npm test  ->  node --import ./tests/alias.mjs --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  attendeesCount,
  eventSales,
  isFreeListOrder,
  isPaidListOrder,
  listWasActive,
  orderLabel,
  promoterListRows,
  salesTierRows,
  salesTotals,
} from '@/lib/eventMetrics';

const EV = 'e1';
const tierOrder = (id, tierId, cents, qty, extra = {}) => ({
  _id: id, eventId: EV, status: 'paid', channel: 'general', tierId,
  items: [{ ticketTypeId: tierId, name: tierId, unitAmount: cents, qty }], ...extra,
});
const reducedOrder = (id, promoterId, code, cents = 800, extra = {}) => ({
  _id: id, eventId: EV, status: 'paid', channel: 'list', promoterId, promoterCode: code, qty: 1,
  tierId: null, items: [{ ticketTypeId: null, name: `Lista · ${code}`, unitAmount: cents, qty: 1 }], ...extra,
});
const freeOrder = (id, promoterId, code, extra = {}) => ({
  _id: id, eventId: EV, status: 'paid', channel: 'list', promoterId, promoterCode: code, qty: 1, amountEUR: 0, ...extra,
});

const event = {
  _id: EV,
  capacity: 300,
  ticketsSold: 9, // 5 de tandas + 3 de lista reducida + 1 gratis (cuenta para el aforo)
  ticketTiers: [
    { tierId: 't1', name: 'Early', priceEUR: 10, quantity: 100, sold: 3, order: 0 },
    { tierId: 't2', name: 'General', priceEUR: 15, quantity: 100, sold: 2, order: 1 },
  ],
};
const orders = [
  tierOrder('o1', 't1', 1000, 3),
  tierOrder('o2', 't2', 1500, 2),
  tierOrder('o3', 't2', 1500, 1, { status: 'pending' }), // no cuenta
  reducedOrder('l1', 'p1', 'PAU'),
  reducedOrder('l2', 'p1', 'PAU'),
  reducedOrder('l3', 'p2', 'LAURA', 800, { refundedCents: 300 }), // reembolso parcial
  reducedOrder('l4', 'p2', 'LAURA', 800, { status: 'refunded' }), // no cuenta
  freeOrder('f1', 'p2', 'LAURA'),
];
const stats = {
  rows: [
    { promoterId: 'p2', name: 'Laura', code: 'LAURA', signedUp: 2, scanned: 1 },
    { promoterId: 'p1', name: 'Pau', code: 'PAU', signedUp: 2, scanned: 0 },
    { promoterId: 'p3', name: 'Inés', code: 'INES', signedUp: 0, scanned: 0 },
  ],
  totals: { list: { signedUp: 4, scanned: 1 } },
};

test('distingue pedidos de lista pagados y gratis', () => {
  assert.equal(isPaidListOrder(orders[3]), true);
  assert.equal(isFreeListOrder(orders[3]), false);
  assert.equal(isFreeListOrder(orders[7]), true);
  assert.equal(isPaidListOrder(orders[0]), false);
  assert.equal(isPaidListOrder(orders[6]), false); // reembolsado
});

test('salesTotals: los apuntados gratis no son ventas y la suma es tandas + lista', () => {
  const t = salesTotals(orders);
  assert.equal(t.generalCents, 3 * 1000 + 2 * 1500);
  assert.equal(t.generalTickets, 5);
  assert.equal(t.listCents, 800 + 800 + (800 - 300));
  assert.equal(t.listPaid, 3);
  assert.equal(t.listFree, 1);
  assert.equal(t.cents, t.generalCents + t.listCents);
  assert.equal(t.tickets, 8);
  assert.equal(t.orders, 5);
});

test('eventSales: el aforo es ticketsSold (ya incluye la lista) y dice cuántas de lista incluye', () => {
  const withFree = eventSales(event, orders, { listConsumesCapacity: true });
  assert.equal(withFree.sold, 9);
  assert.equal(withFree.capacity, 300);
  assert.equal(withFree.listInCapacity, 4);
  const withoutFree = eventSales(event, orders, { listConsumesCapacity: false });
  assert.equal(withoutFree.sold, 9);
  assert.equal(withoutFree.listInCapacity, 3);
  assert.equal(withoutFree.cents, salesTotals(orders).cents);
});

test('salesTierRows: tandas sin la lista y total igual a los ingresos generales', () => {
  const { rows, total } = salesTierRows(event, orders);
  assert.deepEqual(rows.map((r) => [r.name, r.cents]), [['Early', 3000], ['General', 3000]]);
  assert.equal(total.cents, salesTotals(orders).generalCents);
  assert.equal(total.cents + salesTotals(orders).listCents, salesTotals(orders).cents);
});

test('salesTierRows: un evento sin tandas tiene la fila «Entrada general»', () => {
  const single = { _id: EV, price: 12, ticketTiers: [] };
  const os = [
    { _id: 'g1', eventId: EV, status: 'paid', qty: 2, items: [{ ticketTypeId: null, name: 'Entrada', unitAmount: 1200, qty: 2 }] },
    reducedOrder('l1', 'p1', 'PAU'),
  ];
  const { rows, total } = salesTierRows(single, os);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'Entrada general');
  assert.equal(rows[0].sold, 2);
  assert.equal(rows[0].cents, 2400);
  assert.equal(total.cents, 2400);
});

test('salesTierRows: ventas de una tanda que ya no existe van a «Otras entradas»', () => {
  const { rows } = salesTierRows(event, [...orders, tierOrder('o9', 'borrada', 2000, 1)]);
  assert.equal(rows.at(-1).name, 'Otras entradas');
  assert.equal(rows.at(-1).cents, 2000);
});

test('promoterListRows: una fila por promotor con apuntados, pagados, ingresos y escaneados', () => {
  const { rows, total } = promoterListRows(stats, orders, { mode: 'reduced', priceEUR: 8 });
  const byCode = Object.fromEntries(rows.map((r) => [r.code, r]));
  assert.deepEqual(rows.map((r) => r.code), ['LAURA', 'PAU', 'INES']);
  assert.equal(byCode.PAU.type, 'reduced');
  assert.equal(byCode.PAU.priceCents, 800);
  assert.equal(byCode.PAU.paid, 2);
  assert.equal(byCode.PAU.cents, 1600);
  assert.equal(byCode.PAU.signedUp, 2);
  assert.equal(byCode.LAURA.type, 'mixed'); // un pago y un apuntado gratis
  assert.equal(byCode.LAURA.cents, 500);
  assert.equal(byCode.LAURA.scanned, 1);
  assert.equal(byCode.INES.type, 'reduced'); // sin pedidos: el modo de la lista
  assert.equal(byCode.INES.priceCents, 800);
  assert.equal(total.cents, salesTotals(orders).listCents);
  assert.equal(total.paid, 3);
  assert.equal(total.signedUp, 4);
  assert.equal(total.scanned, 1);
});

test('promoterListRows: lista gratis', () => {
  const { rows } = promoterListRows(
    { rows: [{ promoterId: 'p1', name: 'Pau', code: 'PAU', signedUp: 1, scanned: 1 }] },
    [freeOrder('f1', 'p1', 'PAU')],
    { mode: 'free' },
  );
  assert.equal(rows[0].type, 'free');
  assert.equal(rows[0].paid, 0);
  assert.equal(rows[0].cents, 0);
});

test('promoterListRows: atribuye por código si falta promoterId y agrupa los huérfanos', () => {
  const os = [
    reducedOrder('a', '', 'pau'),
    reducedOrder('b', 'p-borrado', 'VIEJO'),
    reducedOrder('c', '', ''),
  ];
  const { rows, total } = promoterListRows(stats, os, { mode: 'reduced', priceEUR: 8 });
  const byKey = Object.fromEntries(rows.map((r) => [r.code || r.name, r]));
  assert.equal(byKey.PAU.paid, 1);
  assert.equal(byKey.VIEJO.paid, 1);
  assert.equal(byKey.VIEJO.scanned, null);
  assert.equal(byKey['Sin promotor'].paid, 1);
  assert.equal(rows.at(-1).name, 'Sin promotor');
  assert.equal(total.cents, 2400);
});

test('promoterListRows: sin estadísticas, apuntados = pedidos de lista y escaneados desconocidos', () => {
  const { rows, hasScans } = promoterListRows(null, orders, { mode: 'reduced', priceEUR: 8 });
  const laura = rows.find((r) => r.code === 'LAURA');
  assert.equal(laura.signedUp, 2);
  assert.equal(laura.scanned, null);
  assert.equal(hasScans, false);
});

test('listWasActive', () => {
  assert.equal(listWasActive({ enabled: true }, null, []), true);
  assert.equal(listWasActive(null, { totals: { list: { signedUp: 3 } } }, []), true);
  assert.equal(listWasActive(null, null, [freeOrder('f', 'p', 'X')]), true);
  assert.equal(listWasActive(null, null, [orders[0]]), false);
});

test('orderLabel: tandas y lista (con el nombre del promotor si se conoce)', () => {
  assert.equal(orderLabel(orders[0]), 't1 × 3');
  assert.equal(orderLabel(orders[3]), 'Lista · PAU × 1');
  assert.equal(orderLabel(orders[3], 'Pau'), 'Lista · PAU (Pau) × 1');
  assert.equal(orderLabel(orders[7], 'Laura'), 'Lista · LAURA (Laura) × 1');
});

test('attendeesCount: el contador manda; el array solo de respaldo', () => {
  assert.equal(attendeesCount({ attendeesCount: 12 }), 12);
  assert.equal(attendeesCount({ attendeesCount: 3, attendees: ['a'] }), 3);
  assert.equal(attendeesCount({ attendeesCount: 0, attendees: ['a', 'b'] }), 0);
  assert.equal(attendeesCount({ attendees: ['a', 'b'] }), 2);
  assert.equal(attendeesCount({}), 0);
  assert.equal(attendeesCount(null), 0);
});

test('canEditEvent: solo false lo bloquea (sin dato, como antes)', async () => {
  const { canEditEvent } = await import('@/lib/eventMetrics');
  assert.equal(canEditEvent({ canEdit: false }), false);
  assert.equal(canEditEvent({ canEdit: true }), true);
  assert.equal(canEditEvent({}), true);
  assert.equal(canEditEvent(null), true);
});

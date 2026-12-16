'use client';
// Bloque «Lista de promotores» de Ventas (Resumen) y de Entradas (solo lectura):
// Promotor · Tipo · Apuntados · Pagados · Ingresos · Escaneados, con «Total lista».
import { formatEUR } from '@/lib/price';
import { promoterListRows } from '@/lib/eventMetrics';
import { Table } from '@/components/ui';

const intFmt = (n) => (Number(n) || 0).toLocaleString('es-ES');
const eur = (cents) => formatEUR(Math.round(Number(cents) || 0) / 100);

export function listTypeLabel(row) {
  if (row.type === 'free') return 'Gratis';
  const price = row.priceCents ? ` ${eur(row.priceCents)}` : '';
  return row.type === 'mixed' ? `Gratis y reducido${price}` : `Reducido${price}`;
}

export default function PromoterListSales({ stats, orders, guestList, caption = 'Ventas de la lista de promotores' }) {
  const { rows, total, hasScans } = promoterListRows(stats, orders, guestList);
  const anyPaid = rows.some((r) => r.type !== 'free');
  const columns = [
    {
      key: 'name',
      label: 'Promotor',
      align: 'wrap',
      render: (r) => (
        <span className="nv-promoter-cell">
          <strong>{r.name || (r.key === '_none' ? 'Sin promotor' : 'Promotor')}</strong>
          {r.code && <span className="nv-mono nv-muted"> {r.code}</span>}
        </span>
      ),
    },
    { key: 'type', label: 'Tipo', render: (r) => listTypeLabel(r) },
    { key: 'signedUp', label: 'Apuntados', align: 'num', render: (r) => intFmt(r.signedUp) },
    ...(anyPaid ? [{ key: 'paid', label: 'Pagados', align: 'num', render: (r) => (r.type === 'free' ? '—' : intFmt(r.paid)) }] : []),
    { key: 'cents', label: 'Ingresos', align: 'num', render: (r) => (r.type === 'free' ? '—' : eur(r.cents)) },
    { key: 'scanned', label: 'Escaneados', align: 'num', render: (r) => (r.scanned === null ? '—' : intFmt(r.scanned)) },
  ];
  const footer = {
    name: <strong>Total lista</strong>,
    type: '',
    signedUp: <strong>{intFmt(total.signedUp)}</strong>,
    paid: <strong>{intFmt(total.paid)}</strong>,
    cents: <strong>{eur(total.cents)}</strong>,
    scanned: <strong>{hasScans ? intFmt(total.scanned) : '—'}</strong>,
  };
  const nameOf = (r) => r.name || (r.key === '_none' ? 'Sin promotor' : 'Promotor');
  const facts = (r, scanned) => [
    `${intFmt(r.signedUp)} ${Number(r.signedUp) === 1 ? 'apuntado' : 'apuntados'}`,
    r.type !== 'free' ? `${intFmt(r.paid)} ${r.paid === 1 ? 'pagado' : 'pagados'}` : '',
    scanned !== null ? `${intFmt(scanned)} ${scanned === 1 ? 'escaneado' : 'escaneados'}` : '',
  ].filter(Boolean).join(' · ');
  return (
    <>
      <div className="nv-only-desktop">
        <Table
          columns={columns}
          rows={rows}
          rowKey={(r) => r.key}
          footer={footer}
          caption={caption}
          empty="Ningún promotor tiene la lista activa en este evento."
        />
      </div>
      {/* Móvil: una fila apilada por promotor, con los ingresos siempre a la vista */}
      <ul className="nv-only-mobile nv-sales-list" aria-label={caption}>
        {rows.map((r) => (
          <li key={r.key}>
            <span className="nv-sales-list-main">
              <strong>{nameOf(r)}{r.code && <span className="nv-mono nv-muted"> {r.code}</span>}</strong>
              <span className="nv-small nv-muted">{listTypeLabel(r)} · {facts(r, r.scanned)}</span>
            </span>
            <span className="nv-sales-list-value">{r.type === 'free' ? '—' : eur(r.cents)}</span>
          </li>
        ))}
        <li className="is-total">
          <span className="nv-sales-list-main">
            <strong>Total lista</strong>
            <span className="nv-small nv-muted">{facts({ ...total, type: anyPaid ? 'reduced' : 'free' }, hasScans ? total.scanned : null)}</span>
          </span>
          <span className="nv-sales-list-value">{eur(total.cents)}</span>
        </li>
      </ul>
    </>
  );
}

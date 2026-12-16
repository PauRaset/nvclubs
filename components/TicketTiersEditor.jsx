'use client';
import { parsePriceInput, formatEUR } from '@/lib/price';
import Switch from '@/components/Switch';
import Menu from '@/components/ui/Menu';

/* ====== Utilidades ====== */
const normName = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const soldOf = (t) => Number(t?.sold) || 0;
const reservedOf = (t) => Number(t?.reserved) || 0;
const isZeroQty = (t) => String(t?.quantity ?? '').trim() === '0';
// "Sin límite" solo se activa con la casilla (`_unlimited`). Las tandas que
// llegan del servidor con quantity 0 ya eran ilimitadas.
const isUnlimited = (t) => (t?._unlimited !== undefined ? t._unlimited : isZeroQty(t));
// Cantidad 0 escrita a mano: la tanda no se vende (se envía pausada).
const isZeroLimited = (t) => !isUnlimited(t) && isZeroQty(t);
const isSellable = (t) => t?.active !== false && !isZeroLimited(t);

let keySeq = 0;
const newKey = () => `tier-${Date.now()}-${keySeq++}`;
const rowKey = (t, i) => t._key || t.tierId || `idx-${i}`;

/* Fila vacía nueva */
export function emptyTier(extra = {}) {
  return { _key: newKey(), name: '', priceEUR: '', quantity: '', active: true, containsAlcohol: false, _unlimited: false, ...extra };
}

/* Precio más bajo entre las tandas que se venden (o null) */
export function minTierPrice(tiers) {
  const prices = (Array.isArray(tiers) ? tiers : [])
    .filter(isSellable)
    .map(t => parsePriceInput(t?.priceEUR))
    .filter(n => n !== null);
  return prices.length ? Math.min(...prices) : null;
}

/* Devuelve un string de error o null */
export function validateTiers(tiers) {
  if (!Array.isArray(tiers) || tiers.length === 0) {
    return 'Añade al menos una tanda de entradas.';
  }
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    const name = String(t?.name ?? '').trim();
    if (!name) return `La tanda ${i + 1} no tiene nombre.`;

    const price = parsePriceInput(t?.priceEUR);
    if (price === null) return `El precio de "${name}" no es válido. Usa un número como 12,50.`;
    if (price > 999999) return `El precio de "${name}" es demasiado alto.`;

    const rawQty = String(t?.quantity ?? '').trim();
    const qty = Number(rawQty);
    if (rawQty === '' || !Number.isInteger(qty) || qty < 0) {
      return `La cantidad de "${name}" debe ser un número entero (0 = sin límite).`;
    }
    const locked = soldOf(t) + reservedOf(t);
    if (qty > 0 && qty < locked) {
      return `La cantidad de "${name}" no puede ser menor que ${locked} (entradas ya vendidas o reservadas).`;
    }
  }
  return null;
}

/* Prepara las tandas para enviarlas al backend: números normalizados,
   `order` por posición y sin los campos que gestiona el servidor. */
export function serializeTiers(tiers) {
  return (Array.isArray(tiers) ? tiers : []).map((t, i) => {
    // eslint-disable-next-line no-unused-vars
    const { sold, reserved, _key, _unlimited, ...rest } = t;
    return {
      ...rest,
      name: String(t.name ?? '').trim(),
      priceEUR: parsePriceInput(t.priceEUR),
      quantity: Number(String(t.quantity ?? '').trim()),
      order: i,
      // El backend lee quantity 0 como ilimitado: una tanda a 0 sin la
      // casilla marcada se envía pausada para que no se venda.
      active: t.active !== false && !isZeroLimited(t),
      // Tramo con alcohol: los menores de 18 no pueden comprarlo.
      containsAlcohol: t.containsAlcohol === true,
    };
  });
}

/*
 * Editor de tandas: una fila por tanda (nombre · precio · cantidad o «Sin límite» ·
 * vendidas · incluye alcohol · Activa/Pausada · subir/bajar · menú ⋯).
 * Controlado (value / onChange). Lo que se envía al backend sale de
 * serializeTiers, que no cambia con el diseño.
 */
export default function TicketTiersEditor({ value = [], onChange, capacity, mode, minAge }) {
  const tiers = Array.isArray(value) ? value : [];
  const isEdit = mode === 'edit';
  // Evento +16: el interruptor de alcohol se destaca, porque es lo único que
  // impide que un menor compre un tramo con consumición alcohólica.
  const minorsCanBuy = Number(minAge) > 0 && Number(minAge) < 18;

  // En creación no hay ventas; en edición, lo vendido/reservado bloquea.
  const lockedOf = (t) => (isEdit ? soldOf(t) + reservedOf(t) : 0);

  function emit(next) {
    onChange?.(next.map((t, i) => ({ ...t, order: i })));
  }

  function patch(idx, changes) {
    emit(tiers.map((t, i) => (i === idx ? { ...t, ...changes } : t)));
  }

  function move(idx, dir) {
    const j = idx + dir;
    if (j < 0 || j >= tiers.length) return;
    const next = [...tiers];
    [next[idx], next[j]] = [next[j], next[idx]];
    emit(next);
  }

  function remove(idx) {
    emit(tiers.filter((_, i) => i !== idx));
  }

  function addRow() {
    emit([...tiers, emptyTier()]);
  }

  function toggleUnlimited(idx, checked) {
    const locked = lockedOf(tiers[idx]);
    patch(idx, { _unlimited: checked, quantity: checked ? 0 : (locked > 0 ? locked : '') });
  }

  function onQtyBlur(idx) {
    const t = tiers[idx];
    const locked = lockedOf(t);
    const raw = String(t.quantity ?? '').trim();
    if (raw === '' || isUnlimited(t)) return;
    const n = Number(raw);
    if (locked > 0 && Number.isFinite(n) && n < locked) patch(idx, { quantity: locked });
  }

  // Etiquetas "Tanda N" para nombres repetidos
  const counts = new Map();
  tiers.forEach(t => {
    const k = normName(t.name);
    if (k) counts.set(k, (counts.get(k) || 0) + 1);
  });
  const seen = new Map();
  const tandaLabels = tiers.map(t => {
    const k = normName(t.name);
    if (!k || counts.get(k) < 2) return null;
    const n = (seen.get(k) || 0) + 1;
    seen.set(k, n);
    return `Tanda ${n}`;
  });

  // Resumen
  const activeTiers = tiers.filter(t => t.active !== false);
  const anyUnlimited = activeTiers.some(isUnlimited);
  const totalQty = activeTiers.reduce((acc, t) => acc + (Number(t.quantity) || 0), 0);
  const minPrice = minTierPrice(tiers);
  const cap = Number(capacity) || 0;
  const overCapacity = cap > 0 && !anyUnlimited && totalQty > cap;

  return (
    <div className="nv-tiers">
      <div className="nv-tiers-summary">
        <strong>Aforo {anyUnlimited ? 'sin límite' : totalQty}</strong>
        {minPrice !== null && <span> · desde {formatEUR(minPrice)}</span>}
        <span className="nv-muted"> · {tiers.length === 1 ? '1 tanda' : `${tiers.length} tandas`}</span>
      </div>

      {minorsCanBuy && (
        <div role="note" className="nv-notice nv-notice-warn nv-small">
          Evento +16: marca «Incluye alcohol» en los tramos con consumición alcohólica.
          Los demás tramos los podrán comprar los menores de 16 y 17 años.
        </div>
      )}

      {overCapacity && (
        <div role="status" className="nv-notice nv-notice-warn nv-small">
          Has configurado {totalQty} entradas en tandas, pero el aforo del evento es {cap}.
          Se venderán como máximo {cap}.
        </div>
      )}

      <ul className="nv-tier-list">
        {tiers.map((t, idx) => {
          const n = idx + 1;
          const locked = lockedOf(t);
          const hasSales = locked > 0;
          const unlimited = isUnlimited(t);
          const sold = soldOf(t);
          const label = tandaLabels[idx];
          const paused = t.active === false;
          const alcohol = t.containsAlcohol === true;

          return (
            <li key={rowKey(t, idx)} className={`nv-tier${paused ? ' is-paused' : ''}`}>
              <div className="nv-tier-fields">
                <div className="nv-tier-name">
                  <input
                    className="nv-input"
                    value={t.name ?? ''}
                    onChange={e => patch(idx, { name: e.target.value })}
                    placeholder="Nombre, p. ej. General"
                    maxLength={80}
                    aria-label={`Nombre de la tanda ${n}`}
                  />
                  {label && <span className="nv-badge nv-badge-info nv-tier-seq">{label}</span>}
                </div>
                <div className="nv-tier-price">
                  <input
                    className="nv-input"
                    type="text"
                    inputMode="decimal"
                    value={t.priceEUR ?? ''}
                    onChange={e => patch(idx, { priceEUR: e.target.value })}
                    placeholder="12,50"
                    aria-label={`Precio de la tanda ${n} (€)`}
                  />
                  <span className="nv-input-suffix" aria-hidden="true">€</span>
                </div>
                <div className="nv-tier-qty">
                  {unlimited ? (
                    <input className="nv-input" type="text" value="Sin límite" disabled aria-label={`Cantidad de la tanda ${n}: sin límite`} />
                  ) : (
                    <input
                      className="nv-input"
                      type="number"
                      min={locked}
                      step="1"
                      inputMode="numeric"
                      value={t.quantity ?? ''}
                      onChange={e => patch(idx, { quantity: e.target.value, _unlimited: false })}
                      onBlur={() => onQtyBlur(idx)}
                      placeholder="Cantidad"
                      aria-label={`Cantidad de la tanda ${n}`}
                    />
                  )}
                  <label className="nv-check">
                    <input
                      type="checkbox"
                      checked={unlimited}
                      onChange={e => toggleUnlimited(idx, e.target.checked)}
                      aria-label={`Sin límite (tanda ${n})`}
                    />
                    <span aria-hidden="true">Sin límite</span>
                  </label>
                </div>
              </div>

              <div className="nv-tier-meta">
                {isEdit && (
                  <span className="nv-small nv-muted nv-num">
                    {unlimited ? `${sold} vendidas` : `${sold} de ${Number(t.quantity) || 0} vendidas`}
                  </span>
                )}
                <span className={`nv-tier-alcohol${minorsCanBuy && !alcohol ? ' is-warn' : ''}`}>
                  <Switch
                    checked={alcohol}
                    onChange={(on) => patch(idx, { containsAlcohol: on })}
                    ariaLabel={`Incluye alcohol (tanda ${n}). Los menores de 18 no podrán comprarla.`}
                  />
                  <span aria-hidden="true" className="nv-small">Incluye alcohol</span>
                </span>
                <span className={`nv-badge ${paused ? 'nv-badge-neutral' : 'nv-badge-success'}`}>{paused ? 'Pausada' : 'Activa'}</span>
                <span className="nv-tier-actions">
                  <button type="button" className="nv-icon-btn" onClick={() => move(idx, -1)} disabled={idx === 0} aria-label={`Subir la tanda ${n}`}>↑</button>
                  <button type="button" className="nv-icon-btn" onClick={() => move(idx, 1)} disabled={idx === tiers.length - 1} aria-label={`Bajar la tanda ${n}`}>↓</button>
                  <Menu
                    label={`Más acciones de la tanda ${n}`}
                    items={[
                      { label: paused ? 'Reactivar venta' : 'Pausar venta', onSelect: () => patch(idx, { active: paused }) },
                      {
                        label: 'Eliminar',
                        danger: true,
                        onSelect: () => remove(idx),
                        disabled: isEdit && hasSales,
                        reason: 'Tiene entradas vendidas: no se puede eliminar. Puedes pausarla para dejar de venderla.',
                      },
                    ]}
                  />
                </span>
              </div>

              {isZeroLimited(t) && (
                <p className="nv-small nv-tier-warn">
                  Con 0 entradas esta tanda no se venderá. Marca «Sin límite» si quieres venta ilimitada.
                </p>
              )}
            </li>
          );
        })}
      </ul>

      <p className="nv-hint" style={{ margin: 0 }}>
        Repite el mismo nombre para crear tandas: se venderán en orden y, al agotarse una, se activará la siguiente
        automáticamente. «Incluye alcohol»: los menores de 18 no podrán comprar ese tramo.
      </p>

      <div>
        <button type="button" onClick={addRow} className="nv-btn nv-btn-secondary">+ Añadir tanda</button>
      </div>
    </div>
  );
}

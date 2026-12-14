'use client';

// Lista de promotores de un evento (panel del club).
//
// - GuestListFields: componente controlado (value / onChange), como TicketTiersEditor.
// - validateGuestList / serializeGuestList: validación y body del PUT.
// - EventGuestListEditor (default): la tarjeta completa, con su carga, su
//   botón "Guardar lista" y su aviso de cambios sin guardar. Va aparte del
//   formulario del evento: usa PUT /api/events/:id/guest-list-config y no
//   toca el PUT del evento.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Switch from '@/components/Switch';
import DataTable from '@/components/DataTable';
import { toast } from '@/components/Toast';
import useUnsavedChangesGuard from '@/lib/useUnsavedChangesGuard';
import { getGuestListConfig, saveGuestListConfig } from '@/lib/promotersApi';
import { sanitizeCapacityInput } from '@/lib/eventAccess';
import { toLocalInputValue, localToISO, formatLocalPreview } from '@/lib/datetimeLocal';
import { formatEUR, parsePriceInput } from '@/lib/price';

// Mismo criterio que el backend (guestListRoutes.js): sin endAt, el evento
// termina 12 h después de empezar.
const DEFAULT_EVENT_DURATION_MS = 12 * 60 * 60 * 1000;

// Precio mínimo de una lista de precio reducido (lo mínimo que cobra Stripe;
// MIN_LIST_PRICE_CENTS en el backend).
export const MIN_LIST_PRICE_EUR = 0.5;

export const MODE_LOCKED_TEXT =
  'Ya hay gente apuntada a esta lista: no se puede cambiar entre gratis y de pago. Puedes cambiar el precio.';

export const GUEST_LIST_SAVED_EVENT = 'nv:guest-list-saved';

/* ------------------------------ Utilidades ------------------------------ */

const intOrZero = (s) => (String(s ?? '').trim() === '' ? 0 : Number(s));
const capText = (n) => (Number(n) > 0 ? String(n) : 'sin límite');

/** Fin del evento como Date (o null). */
export function eventEndDate(event) {
  if (!event) return null;
  if (event.endAt) {
    const d = new Date(event.endAt);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const start = event.startAt || event.date;
  if (!start) return null;
  const d = new Date(new Date(start).getTime() + DEFAULT_EVENT_DURATION_MS);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Respuesta de GET/PUT guest-list-config -> value del editor. */
export function configToValue(config) {
  const gl = config?.guestList || {};
  const list = Array.isArray(config?.promoters) ? config.promoters : [];
  const mode = gl.mode === 'reduced' ? 'reduced' : 'free';
  const price = Number(gl.priceEUR);
  return {
    enabled: gl.enabled === true,
    mode,
    priceEUR: mode === 'reduced' && price > 0 ? (Number.isInteger(price) ? String(price) : price.toFixed(2).replace('.', ',')) : '',
    savedMode: mode, // solo lectura: el modo guardado (para modeLocked)
    modeLocked: config?.modeLocked === true, // solo lectura
    closesAt: toLocalInputValue(gl.closesAt),
    capacity: String(Number(gl.capacity) || 0),
    perPromoterCapacity: String(Number(gl.perPromoterCapacity) || 0),
    consumesEventCapacity: gl.consumesEventCapacity !== false,
    signedUp: Number(gl.signedUp) || 0, // solo lectura
    configured: !!gl.configured, // solo lectura
    promoters: list.map((p) => ({
      promoterId: String(p.promoterId),
      name: p.name || '',
      code: p.code || '',
      enabled: p.enabled !== false,
      capacity: p.capacityOverride === null || p.capacityOverride === undefined ? '' : String(p.capacityOverride),
      signedUp: Number(p.signedUp) || 0, // solo lectura
    })),
  };
}

/** Devuelve un mensaje de error o null. */
export function validateGuestList(value, { event = null } = {}) {
  const isInt = (s) => /^\d+$/.test(String(s ?? '').trim());

  if (value.mode !== 'free' && value.mode !== 'reduced') return 'Elige el tipo de lista: gratis o precio reducido.';
  if (value.modeLocked && value.savedMode && value.mode !== value.savedMode) {
    return 'Ya hay gente apuntada a esta lista: no se puede cambiar entre gratis y de pago.';
  }
  if (value.mode === 'reduced') {
    const price = parsePriceInput(value.priceEUR);
    if (price === null) return 'Indica el precio de la lista, por ejemplo 8 o 7,50.';
    if (price < MIN_LIST_PRICE_EUR) return 'El precio de la lista debe ser de al menos 0,50 €.';
    if (price > 999999) return 'El precio de la lista es demasiado alto.';
  }

  if (String(value.capacity).trim() !== '' && !isInt(value.capacity)) {
    return 'El cupo total debe ser un número entero (0 = sin límite).';
  }
  const capacity = intOrZero(value.capacity);
  if (capacity > 0 && capacity < (value.signedUp || 0)) {
    return `El cupo total no puede ser menor que las personas ya apuntadas (${value.signedUp}).`;
  }

  if (String(value.perPromoterCapacity).trim() !== '' && !isInt(value.perPromoterCapacity)) {
    return 'El cupo por promotor debe ser un número entero (0 = sin límite).';
  }

  if (value.closesAt) {
    const iso = localToISO(value.closesAt);
    if (!iso) return 'La hora límite no es una fecha válida.';
    const end = eventEndDate(event);
    if (end && new Date(iso).getTime() > end.getTime()) {
      return `La hora límite no puede ser posterior al final del evento (${end.toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}).`;
    }
  }

  for (const p of value.promoters || []) {
    if (String(p.capacity ?? '').trim() !== '' && !isInt(p.capacity)) {
      return `El cupo de ${p.name || p.code} debe ser un número entero o quedar vacío.`;
    }
  }
  return null;
}

/**
 * Body del PUT. En promoters solo van las EXCEPCIONES (deshabilitado o con
 * cupo propio): los activos que no aparecen quedan habilitados con el cupo
 * por defecto, que es lo que hace el backend.
 */
export function serializeGuestList(value) {
  const reduced = value.mode === 'reduced';
  return {
    enabled: !!value.enabled,
    mode: reduced ? 'reduced' : 'free',
    // Gratis: siempre 0. Precio reducido: el precio que recibe el club.
    priceEUR: reduced ? parsePriceInput(value.priceEUR) ?? 0 : 0,
    closesAt: value.closesAt ? localToISO(value.closesAt) : null,
    capacity: intOrZero(value.capacity),
    perPromoterCapacity: intOrZero(value.perPromoterCapacity),
    // Las plazas de pago siempre cuentan para el aforo.
    consumesEventCapacity: reduced ? true : !!value.consumesEventCapacity,
    promoters: (value.promoters || [])
      .filter((p) => !p.enabled || String(p.capacity ?? '').trim() !== '')
      .map((p) => ({
        promoterId: p.promoterId,
        enabled: !!p.enabled,
        capacity: String(p.capacity ?? '').trim() === '' ? null : Number(p.capacity),
      })),
  };
}

/** Lo que cuenta para "cambios sin guardar" (sin los campos de solo lectura). */
const comparable = (v) => (v ? JSON.stringify(serializeGuestList(v)) : '');

/* --------------------------- Componente controlado --------------------------- */

function Help({ children, id }) {
  return <div id={id} className="nv-small nv-muted" style={{ marginTop: 6 }}>{children}</div>;
}

export function GuestListFields({ value, onChange, event = null, disabled = false }) {
  const patch = (changes) => onChange?.({ ...value, ...changes });
  const patchPromoter = (idx, changes) =>
    onChange?.({ ...value, promoters: value.promoters.map((p, i) => (i === idx ? { ...p, ...changes } : p)) });

  const eventCapacity = Number(event?.capacity) || 0;
  const defaultCap = intOrZero(value.perPromoterCapacity);
  const end = eventEndDate(event);
  const dim = value.enabled ? 1 : 0.6;
  const reduced = value.mode === 'reduced';
  const modeLocked = !!value.modeLocked;
  // Pasar a precio reducido deja el aforo activado (el backend lo exige).
  const setMode = (mode) => patch(mode === 'reduced' ? { mode, consumesEventCapacity: true } : { mode });

  const columns = [
    {
      key: 'name',
      label: 'Promotor',
      align: 'wrap',
      render: (p) => <span style={{ fontWeight: 800 }}>{p.name}</span>,
    },
    {
      key: 'code',
      label: 'Código',
      render: (p) => <span className="nv-badge nv-badge-indigo nv-mono">{p.code}</span>,
    },
    {
      key: 'enabled',
      label: 'Habilitado en este evento',
      render: (p, i) => (
        <Switch
          checked={p.enabled}
          onChange={(v) => patchPromoter(i, { enabled: v })}
          ariaLabel={`Habilitar a ${p.name} en este evento`}
          disabled={disabled}
        />
      ),
    },
    {
      key: 'capacity',
      label: 'Cupo propio',
      render: (p, i) => (
        <input
          className="nv-input"
          type="text"
          inputMode="numeric"
          value={p.capacity}
          onChange={(e) => patchPromoter(i, { capacity: sanitizeCapacityInput(e.target.value) })}
          placeholder={`Por defecto (${capText(defaultCap)})`}
          aria-label={`Cupo propio de ${p.name}. Vacío: usa el cupo por defecto`}
          disabled={disabled || !p.enabled}
          style={{ minWidth: 170, minHeight: 40, padding: '8px 12px' }}
        />
      ),
    },
    {
      key: 'signedUp',
      label: 'Apuntados',
      align: 'num',
      render: (p) => {
        const cap = String(p.capacity).trim() !== '' ? Number(p.capacity) : defaultCap;
        return cap > 0 ? `${p.signedUp} / ${cap}` : p.signedUp;
      },
    },
  ];

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <Switch
        checked={value.enabled}
        onChange={(v) => patch({ enabled: v })}
        label="Activar lista para este evento"
        disabled={disabled}
      />

      <div style={{ display: 'grid', gap: 18, opacity: dim, transition: 'opacity .14s ease' }}>
        <div>
          <div className="nv-label">Tipo de lista</div>
          <div
            role="radiogroup"
            aria-label="Tipo de lista"
            aria-describedby={modeLocked ? 'gl-mode-locked' : undefined}
            style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 10 }}
          >
            {[
              { v: 'free', label: 'Gratis', help: 'Entran gratis apuntándose con el código de un promotor.' },
              { v: 'reduced', label: 'Precio reducido', help: 'Pagan un precio especial por estar en lista, con tarjeta al apuntarse.' },
            ].map((opt) => {
              const checked = value.mode === opt.v;
              const off = disabled || modeLocked;
              return (
                <label
                  key={opt.v}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    padding: '12px 14px',
                    borderRadius: 'var(--nv-r-sm)',
                    border: `1px solid ${checked ? 'var(--nv-accent-border)' : 'var(--nv-border-strong)'}`,
                    background: checked ? 'var(--nv-accent-soft)' : 'rgba(255,255,255,0.03)',
                    cursor: off ? 'not-allowed' : 'pointer',
                    opacity: modeLocked && !checked ? 0.6 : 1,
                    fontSize: 14,
                  }}
                >
                  <input
                    type="radio"
                    name="guestListMode"
                    value={opt.v}
                    checked={checked}
                    disabled={off}
                    onChange={() => setMode(opt.v)}
                    style={{ marginTop: 3, accentColor: 'var(--nv-accent)' }}
                  />
                  <span style={{ display: 'grid', gap: 4 }}>
                    <span style={{ fontWeight: 800 }}>{opt.label}</span>
                    <span className="nv-muted" style={{ fontSize: 13, lineHeight: 1.45 }}>{opt.help}</span>
                  </span>
                </label>
              );
            })}
          </div>
          {modeLocked && (
            <div id="gl-mode-locked" className="nv-notice nv-notice-warn" style={{ padding: '10px 14px', fontSize: 13, marginTop: 10 }}>
              {MODE_LOCKED_TEXT}
            </div>
          )}
        </div>

        {reduced && (
          <div className="nv-field" style={{ maxWidth: 360 }}>
            <label className="nv-label" htmlFor="gl-price">
              Precio de la lista (€) <span style={{ color: 'var(--nv-accent)' }}>*</span>
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="gl-price"
                className="nv-input"
                type="text"
                inputMode="decimal"
                value={value.priceEUR}
                onChange={(e) => patch({ priceEUR: e.target.value.replace(/[^\d.,]/g, '') })}
                placeholder="8"
                disabled={disabled}
                required
                aria-describedby="gl-price-help"
                style={{ paddingRight: 40 }}
              />
              <span aria-hidden="true" className="nv-muted" style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', fontWeight: 800 }}>
                €
              </span>
            </div>
            <Help id="gl-price-help">
              El cliente pagará este precio más los gastos de gestión de NightVibe. Tú recibes el precio completo de la lista. Mínimo 0,50 €.
            </Help>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 14 }}>
          <div className="nv-field">
            <label className="nv-label" htmlFor="gl-closes">Hora límite para apuntarse</label>
            <input
              id="gl-closes"
              className="nv-input"
              type="datetime-local"
              value={value.closesAt}
              onChange={(e) => patch({ closesAt: e.target.value })}
              max={end ? toLocalInputValue(end) : undefined}
              disabled={disabled}
              aria-describedby="gl-closes-help"
            />
            <Help id="gl-closes-help">
              Después de esta hora ya no se podrá apuntar nadie.
              {value.closesAt
                ? ` Seleccionada: ${formatLocalPreview(value.closesAt)}.`
                : ' Vacía: se puede apuntar hasta que acabe el evento.'}
            </Help>
            {value.closesAt && (
              <button
                type="button"
                onClick={() => patch({ closesAt: '' })}
                disabled={disabled}
                className="nv-link-accent nv-small"
                style={{ background: 'none', border: 0, padding: 0, marginTop: 6, cursor: 'pointer', justifySelf: 'start' }}
              >
                Quitar hora límite
              </button>
            )}
          </div>

          <div className="nv-field">
            <label className="nv-label" htmlFor="gl-capacity">Cupo total de la lista</label>
            <input
              id="gl-capacity"
              className="nv-input"
              type="text"
              inputMode="numeric"
              value={value.capacity}
              onChange={(e) => patch({ capacity: sanitizeCapacityInput(e.target.value) })}
              placeholder="0"
              disabled={disabled}
              aria-describedby="gl-capacity-help"
            />
            <Help id="gl-capacity-help">
              0 = sin límite.{value.signedUp > 0 && ` Ya hay ${value.signedUp} apuntados: no puede ser menor.`}
            </Help>
          </div>

          <div className="nv-field">
            <label className="nv-label" htmlFor="gl-per-promoter">Cupo por promotor por defecto</label>
            <input
              id="gl-per-promoter"
              className="nv-input"
              type="text"
              inputMode="numeric"
              value={value.perPromoterCapacity}
              onChange={(e) => patch({ perPromoterCapacity: sanitizeCapacityInput(e.target.value) })}
              placeholder="0"
              disabled={disabled}
              aria-describedby="gl-per-promoter-help"
            />
            <Help id="gl-per-promoter-help">0 = sin límite. Cada promotor puede tener su propio cupo en la tabla.</Help>
          </div>
        </div>

        <div style={{ display: 'grid', gap: 8 }}>
          <Switch
            checked={reduced ? true : value.consumesEventCapacity}
            onChange={(v) => patch({ consumesEventCapacity: v })}
            label="Las plazas de lista cuentan para el aforo del evento"
            disabled={disabled || reduced}
          />
          {reduced && <Help>Las plazas de pago siempre cuentan para el aforo del evento.</Help>}
          {eventCapacity > 0 ? (
            <Help>
              {reduced || value.consumesEventCapacity
                ? `Cada persona apuntada ocupa una de las ${eventCapacity} plazas del aforo.`
                : `La lista va aparte: no ocupa plazas del aforo (${eventCapacity}).`}
            </Help>
          ) : (
            <div className="nv-notice nv-notice-warn" style={{ padding: '10px 14px', fontSize: 13 }}>
              Este evento no tiene aforo definido, así que la lista no lo controla.
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gap: 10 }}>
          <div>
            <h3 className="nv-h4">Promotores activos</h3>
            <Help>Desactiva a quien no deba tener lista en este evento. Cupo propio vacío = usa el cupo por defecto.</Help>
          </div>
          {value.promoters.length === 0 ? (
            <div className="nv-card-soft nv-row" style={{ justifyContent: 'space-between' }}>
              <span className="nv-small" style={{ color: 'var(--nv-text-soft)' }}>
                Tu club aún no tiene promotores activos. Sin promotores nadie se puede apuntar a la lista.
              </span>
              <Link href="/promoters/new" className="nv-btn nv-btn-secondary" style={{ minHeight: 40, padding: '0 14px' }}>
                Crear promotores
              </Link>
            </div>
          ) : (
            <DataTable columns={columns} rows={value.promoters} rowKey={(p) => p.promoterId} caption="Promotores de la lista" />
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------- Tarjeta ------------------------------- */

export default function EventGuestListEditor({ eventId, event = null }) {
  const [state, setState] = useState('loading'); // loading | ok | forbidden | error
  const [loadError, setLoadError] = useState('');
  const [value, setValue] = useState(null);
  const [baseline, setBaseline] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const dirty = state === 'ok' && comparable(value) !== comparable(baseline);
  useUnsavedChangesGuard(dirty && !saving);

  const load = useCallback(async () => {
    if (!eventId) return;
    setState('loading');
    setLoadError('');
    setSaveError('');
    try {
      const v = configToValue(await getGuestListConfig(eventId));
      setValue(v);
      setBaseline(v);
      setState('ok');
    } catch (err) {
      if (err?.status === 403) {
        setState('forbidden');
      } else {
        setLoadError(err?.message || 'No se ha podido cargar la lista.');
        setState('error');
      }
    }
  }, [eventId]);

  useEffect(() => {
    load();
  }, [load]);

  async function onSave() {
    setSaveError('');
    const problem = validateGuestList(value, { event });
    if (problem) {
      setSaveError(problem);
      toast.error(problem);
      return;
    }
    setSaving(true);
    try {
      const v = configToValue(await saveGuestListConfig(eventId, serializeGuestList(value)));
      setValue(v);
      setBaseline(v);
      toast.success(v.enabled ? 'Lista guardada. Ya está activa para este evento.' : 'Lista guardada (desactivada).');
      window.dispatchEvent(new CustomEvent(GUEST_LIST_SAVED_EVENT, { detail: { eventId } }));
    } catch (err) {
      const msg = err?.status === 403
        ? 'Solo el club que creó este evento puede configurar su lista.'
        : err?.message || 'No se ha podido guardar la lista.';
      // Alguien se ha apuntado mientras se editaba: bloquea el selector ya.
      if (err?.code === 'list_mode_locked') {
        setValue((v) => (v ? { ...v, modeLocked: true } : v));
        setBaseline((b) => (b ? { ...b, modeLocked: true } : b));
      }
      setSaveError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  function onDiscard() {
    setValue(baseline);
    setSaveError('');
  }

  return (
    <section className="nv-card" aria-labelledby="guest-list-title" style={{ display: 'grid', gap: 18 }}>
      <div className="nv-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0, flex: '1 1 320px' }}>
          <div className="nv-row" style={{ gap: 8 }}>
            <h2 id="guest-list-title" className="nv-h3">Lista de promotores</h2>
            {state === 'ok' && (
              <span className={`nv-badge ${baseline?.enabled ? 'nv-badge-success' : 'nv-badge-neutral'}`}>
                {baseline?.enabled ? 'Activa' : 'Desactivada'}
              </span>
            )}
            {state === 'ok' && baseline?.mode === 'reduced' && (
              <span className="nv-badge nv-badge-indigo">Precio reducido · {formatEUR(parsePriceInput(baseline.priceEUR) ?? 0)}</span>
            )}
            {state === 'ok' && baseline?.signedUp > 0 && (
              <span className="nv-badge">{baseline.signedUp} apuntados</span>
            )}
          </div>
          <p className="nv-small nv-muted" style={{ margin: '6px 0 0', maxWidth: 720 }}>
            La gente se apunta con el código o el enlace de un promotor, gratis o pagando un precio reducido. Se guarda aparte del formulario del evento.
          </p>
        </div>
        {state === 'ok' && (
          <div className="nv-row" style={{ gap: 8 }}>
            {dirty && <span className="nv-badge nv-badge-warn">Cambios sin guardar</span>}
            {dirty && (
              <button type="button" className="nv-btn nv-btn-ghost" onClick={onDiscard} disabled={saving}>
                Descartar
              </button>
            )}
            <button type="button" className="nv-btn nv-btn-primary" onClick={onSave} disabled={saving || !dirty}>
              {saving ? 'Guardando…' : 'Guardar lista'}
            </button>
          </div>
        )}
      </div>

      {state === 'loading' && (
        <div style={{ display: 'grid', gap: 12 }}>
          <div className="nv-skeleton nv-skeleton-line lg" style={{ width: '35%' }} />
          <div className="nv-skeleton" style={{ height: 90, borderRadius: 14 }} />
          <div className="nv-skeleton" style={{ height: 160, borderRadius: 14 }} />
        </div>
      )}

      {state === 'forbidden' && (
        <div role="alert" className="nv-notice nv-notice-warn">
          Solo el club que creó este evento puede configurar su lista de promotores.
        </div>
      )}

      {state === 'error' && (
        <div role="alert" className="nv-notice nv-notice-error nv-row" style={{ justifyContent: 'space-between' }}>
          <span>{loadError}</span>
          <button type="button" className="nv-btn nv-btn-ghost" onClick={load} style={{ minHeight: 38 }}>Reintentar</button>
        </div>
      )}

      {state === 'ok' && value && (
        <>
          {saveError && <div role="alert" className="nv-notice nv-notice-error">{saveError}</div>}
          <GuestListFields value={value} onChange={setValue} event={event} disabled={saving} />
        </>
      )}
    </section>
  );
}

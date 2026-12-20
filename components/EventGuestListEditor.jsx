'use client';

// Lista de promotores de un evento (panel del club).
//
// - GuestListFields: componente controlado (value / onChange), como TicketTiersEditor.
// - validateGuestList / serializeGuestList: validación y body del PUT.
// - EventGuestListEditor (default): la tarjeta completa, con su carga, su
//   barra fija de guardar (solo con cambios) y su aviso de cambios sin guardar. Va aparte del
//   formulario del evento: usa PUT /api/events/:id/guest-list-config y no
//   toca el PUT del evento.
import { useCallback, useEffect, useState } from 'react';
import Switch from '@/components/Switch';
import { Button, EmptyState, ErrorState, Input, RadioCards, SaveBar, Skeleton, Table } from '@/components/ui';
import { toast } from '@/components/Toast';
import useUnsavedChangesGuard from '@/lib/useUnsavedChangesGuard';
import { getGuestListConfig, saveGuestListConfig } from '@/lib/promotersApi';
import { sanitizeCapacityInput } from '@/lib/eventAccess';
import { toLocalInputValue, localToISO, formatLocalPreview } from '@/lib/datetimeLocal';
import { formatEUR, parsePriceInput } from '@/lib/price';
import { entryUntilISO, entryUntilPreview, entryUntilToTime, parseTime } from '@/lib/entryUntil';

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
    // «Entrada con lista hasta»: solo la hora (HH:MM de Madrid); '' = sin límite.
    entryUntil: entryUntilToTime(gl.entryUntil),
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

export const ENTRY_UNTIL_HELP = 'Después de esta hora, el escáner avisará y la puerta decide.';

/** Error del campo «Entrada con lista hasta» o null. */
export function validateEntryUntil(value, event) {
  const time = String(value?.entryUntil || '').trim();
  if (!time) return null;
  if (!parseTime(time)) return 'Escribe una hora válida, por ejemplo 02:30.';
  if (!entryUntilISO(time, event)) return 'El evento no tiene fecha de inicio: no se puede calcular el día de esta hora.';
  return null;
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

  const entryProblem = validateEntryUntil(value, event);
  if (entryProblem) return entryProblem;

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
 * entryUntil: la hora se convierte en fecha con el inicio del evento (una hora
 * anterior a la de inicio es del día siguiente); campo vacío -> null (se quita).
 */
export function serializeGuestList(value, { event = null } = {}) {
  const reduced = value.mode === 'reduced';
  return {
    enabled: !!value.enabled,
    mode: reduced ? 'reduced' : 'free',
    // Gratis: siempre 0. Precio reducido: el precio que recibe el club.
    priceEUR: reduced ? parsePriceInput(value.priceEUR) ?? 0 : 0,
    closesAt: value.closesAt ? localToISO(value.closesAt) : null,
    entryUntil: String(value.entryUntil || '').trim() ? entryUntilISO(value.entryUntil, event) : null,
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
// (entryUntil se compara como la hora escrita: sin evento no se puede pasar a fecha.)
const comparable = (v) => (v ? JSON.stringify({ ...serializeGuestList(v), entryUntil: String(v.entryUntil || '').trim() }) : '');

/* --------------------------- Componente controlado --------------------------- */

function Help({ children, id }) {
  return <div id={id} className="nv-hint">{children}</div>;
}

const MODE_OPTIONS = [
  { value: 'free', label: 'Gratis', help: 'Entran gratis apuntándose con el código de un promotor.' },
  { value: 'reduced', label: 'Precio reducido', help: 'Pagan un precio especial por estar en lista, con tarjeta al apuntarse.' },
];

/** Resumen en una línea: tipo · cierre · cupo total · apuntados. */
export function guestListSummary(value) {
  if (!value) return '';
  const type = value.mode === 'reduced'
    ? `Precio reducido${parsePriceInput(value.priceEUR) ? ` (${formatEUR(parsePriceInput(value.priceEUR))})` : ''}`
    : 'Gratis';
  const closes = value.closesAt ? `cierra ${formatLocalPreview(value.closesAt)}` : 'abierta hasta el final';
  const cap = intOrZero(value.capacity) > 0 ? `cupo ${intOrZero(value.capacity)}` : 'sin cupo total';
  const signed = `${value.signedUp || 0} apuntados`;
  return [type, closes, cap, signed].join(' · ');
}

export function GuestListFields({ value, onChange, event = null, disabled = false, showEnable = true, entryUntilError = '' }) {
  const patch = (changes) => onChange?.({ ...value, ...changes });
  const patchPromoter = (idx, changes) =>
    onChange?.({ ...value, promoters: value.promoters.map((p, i) => (i === idx ? { ...p, ...changes } : p)) });

  const eventCapacity = Number(event?.capacity) || 0;
  const defaultCap = intOrZero(value.perPromoterCapacity);
  const end = eventEndDate(event);
  const reduced = value.mode === 'reduced';
  const modeLocked = !!value.modeLocked;
  // Pasar a precio reducido deja el aforo activado (el backend lo exige).
  const setMode = (mode) => patch(mode === 'reduced' ? { mode, consumesEventCapacity: true } : { mode });
  // «Entrada con lista hasta»: qué día y hora cuenta, para que no haya dudas con la madrugada.
  const entryIso = value.entryUntil ? entryUntilISO(value.entryUntil, event) : null;
  const entryError = entryUntilError || (value.entryUntil && !parseTime(value.entryUntil) ? 'Escribe una hora válida, por ejemplo 02:30.' : '');

  const columns = [
    {
      key: 'name',
      label: 'Promotor',
      align: 'wrap',
      render: (p) => (
        <span style={{ display: 'grid', gap: 2 }}>
          <strong>{p.name}</strong>
          <span className="nv-mono nv-small nv-muted">{p.code}</span>
        </span>
      ),
    },
    {
      key: 'enabled',
      label: 'En este evento',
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
          className="nv-input nv-input-sm"
          type="text"
          inputMode="numeric"
          value={p.capacity}
          onChange={(e) => patchPromoter(i, { capacity: sanitizeCapacityInput(e.target.value) })}
          placeholder={`Por defecto (${capText(defaultCap)})`}
          aria-label={`Cupo propio de ${p.name}. Vacío: usa el cupo por defecto`}
          disabled={disabled || !p.enabled}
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
    <div className="nv-form-grid">
      {showEnable && (
        <Switch
          checked={value.enabled}
          onChange={(v) => patch({ enabled: v })}
          label="Lista activada"
          disabled={disabled}
          className="nv-switch-lg"
        />
      )}

      <div className={`nv-form-grid nv-list-fields${value.enabled ? '' : ' is-off'}`}>
        <div className="nv-field">
          <div className="nv-label" id="gl-mode-label">Tipo de lista</div>
          <RadioCards
            name="guestListMode"
            label="Tipo de lista"
            value={value.mode}
            onChange={setMode}
            options={MODE_OPTIONS}
            disabled={disabled || modeLocked}
            describedBy={modeLocked ? 'gl-mode-locked' : undefined}
            columns={2}
          />
          {modeLocked && (
            <div id="gl-mode-locked" className="nv-notice nv-notice-warn" style={{ marginTop: 10 }}>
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
              <span aria-hidden="true" className="nv-input-suffix">€</span>
            </div>
            <Help id="gl-price-help">
              El cliente pagará este precio más los gastos de gestión de NightVibe. Tú recibes el precio completo de la lista. Mínimo 0,50 €.
            </Help>
          </div>
        )}

        <div className="nv-form-row nv-form-row-3">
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
              {value.closesAt ? 'Después de esta hora ya no se podrá apuntar nadie.' : 'Vacía: se puede apuntar hasta que acabe el evento.'}
            </Help>
            {value.closesAt && (
              <button type="button" onClick={() => patch({ closesAt: '' })} disabled={disabled} className="nv-link-btn">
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
            <label className="nv-label" htmlFor="gl-per-promoter">Cupo por promotor</label>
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
            <Help id="gl-per-promoter-help">Por defecto. 0 = sin límite. Cada promotor puede tener el suyo abajo.</Help>
          </div>
        </div>

        <div className="nv-entry-until">
          <Input
            id="gl-entry-until"
            type="time"
            label="Entrada con lista hasta"
            value={value.entryUntil || ''}
            onChange={(e) => patch({ entryUntil: e.target.value })}
            disabled={disabled}
            error={entryError || undefined}
            hint={`${ENTRY_UNTIL_HELP}${entryIso ? ` Cuenta hasta el ${entryUntilPreview(entryIso)} (hora de Madrid).` : ' Opcional: vacío, sin hora límite.'}`}
          />
          {value.entryUntil && (
            <button type="button" onClick={() => patch({ entryUntil: '' })} disabled={disabled} className="nv-link-btn">
              Quitar hora de entrada
            </button>
          )}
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
            <div className="nv-notice nv-notice-warn">Este evento no tiene aforo definido, así que la lista no lo controla.</div>
          )}
        </div>

        <div style={{ display: 'grid', gap: 10 }}>
          <div>
            <h3 className="nv-card-title" style={{ margin: 0 }}>Promotores</h3>
            <Help>Desactiva a quien no deba tener lista en este evento. Cupo propio vacío = usa el cupo por promotor.</Help>
          </div>
          {value.promoters.length === 0 ? (
            <EmptyState
              title="Tu club aún no tiene promotores activos"
              description="Sin promotores nadie se puede apuntar a la lista."
              action={<Button variant="secondary" href="/promoters?nuevo=1">Crear promotores</Button>}
            />
          ) : (
            <Table columns={columns} rows={value.promoters} rowKey={(p) => p.promoterId} caption="Promotores de la lista" />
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
  const [entryUntilError, setEntryUntilError] = useState(''); // 400 invalid_entry_until o validación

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
    setEntryUntilError('');
    const entryProblem = validateEntryUntil(value, event);
    if (entryProblem) {
      setEntryUntilError(entryProblem);
      toast.error(entryProblem);
      return;
    }
    const problem = validateGuestList(value, { event });
    if (problem) {
      setSaveError(problem);
      toast.error(problem);
      return;
    }
    setSaving(true);
    try {
      const v = configToValue(await saveGuestListConfig(eventId, serializeGuestList(value, { event })));
      setValue(v);
      setBaseline(v);
      toast.success(v.enabled ? 'Lista guardada. Ya está activa para este evento.' : 'Lista guardada (desactivada).');
      window.dispatchEvent(new CustomEvent(GUEST_LIST_SAVED_EVENT, { detail: { eventId } }));
    } catch (err) {
      const msg = err?.status === 403
        ? 'Solo el club que creó este evento puede configurar su lista.'
        : err?.message || 'No se ha podido guardar la lista.';
      // Hora de entrada no válida: error del campo, no de la tarjeta.
      if (err?.code === 'invalid_entry_until') {
        setEntryUntilError(msg);
        toast.error(msg);
        return;
      }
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
    setEntryUntilError('');
  }

  return (
    <section className="nv-card" aria-labelledby="guest-list-title" style={{ display: 'grid', gap: 18 }}>
      <div className="nv-list-head">
        <div style={{ minWidth: 0, display: 'grid', gap: 6 }}>
          <h2 id="guest-list-title" className="nv-card-title" style={{ margin: 0 }}>Lista de promotores</h2>
          {state === 'ok' && value ? (
            <p className="nv-list-summary">{value.enabled ? guestListSummary(value) : 'Desactivada: nadie se puede apuntar.'}</p>
          ) : (
            <p className="nv-list-summary">La gente se apunta con el código o el enlace de un promotor.</p>
          )}
        </div>
        {state === 'ok' && value && (
          <Switch
            checked={value.enabled}
            onChange={(v) => setValue({ ...value, enabled: v })}
            label="Lista activada"
            disabled={saving}
            className="nv-switch-lg"
          />
        )}
      </div>

      {state === 'loading' && <Skeleton lines={5} height={18} />}

      {state === 'forbidden' && (
        <div role="alert" className="nv-notice nv-notice-warn">
          Solo el club que creó este evento puede configurar su lista de promotores.
        </div>
      )}

      {state === 'error' && <ErrorState message={loadError} onRetry={load} />}

      {state === 'ok' && value && (
        <>
          {saveError && <div role="alert" className="nv-notice nv-notice-error">{saveError}</div>}
          <GuestListFields
            value={value}
            onChange={(v) => { if (v.entryUntil !== value.entryUntil) setEntryUntilError(''); setValue(v); }}
            event={event}
            disabled={saving}
            showEnable={false}
            entryUntilError={entryUntilError}
          />
          <SaveBar visible={dirty} saving={saving} onSave={onSave} onDiscard={onDiscard} error={saveError} />
        </>
      )}
    </section>
  );
}

'use client';
// Formulario del evento (crear en /events/new y editar en la pestaña Datos).
//
// Tarjetas: Información básica · Fecha y lugar · Música · Acceso y edad (con las
// entradas) y, en la columna lateral, Portada con «Así se verá en la app».
// Barra fija abajo solo con cambios («Tienes cambios sin guardar» · Descartar ·
// Guardar cambios); al salir con cambios, aviso (useUnsavedChangesGuard).
//
// El cuerpo del POST/PUT lo construye lib/eventPayload.js con la misma lógica de
// siempre: para los mismos datos, el payload es idéntico al de antes del rediseño.
import { useEffect, useMemo, useState } from 'react';
import {
  createEvent,
  updateEvent,
  uploadEventImage,
  fetchEventPhotos,
  deleteEventPhoto,
} from '@/lib/eventsApi';
import { getUser } from '@/lib/apiClient';
import { toast } from '@/components/Toast';
import TicketTiersEditor, { minTierPrice, emptyTier } from '@/components/TicketTiersEditor';
import GenrePicker from '@/components/event/GenrePicker';
import { Button, Card, Input, RadioCards, SaveBar, Segmented, Textarea } from '@/components/ui';
import useUnsavedChangesGuard from '@/lib/useUnsavedChangesGuard';
import { parsePriceInput, formatEUR } from '@/lib/price';
import { localToISO } from '@/lib/datetimeLocal';
import { cropCoverImage } from '@/lib/coverImage';
import { geocodeNotice, stashGeocodeNotice, takeGeocodeNotice, STREET_HINT } from '@/lib/geocodeNotice';
import { buildEventPayload, initialEventForm, mergedCategories } from '@/lib/eventPayload';
import {
  sanitizeCapacityInput,
  describeEventSaveError,
  EVENT_MIN_AGE_OPTIONS,
} from '@/lib/eventAccess';

/* Extrae un id de propietario desde createdBy (string u objeto) */
function ownerIdFrom(createdBy) {
  if (!createdBy) return null;
  if (typeof createdBy === 'string') return createdBy;
  return createdBy._id || createdBy.id || createdBy.toString?.() || null;
}

const ACCESS_OPTIONS = [
  { value: 'free_open', label: 'Entrada libre', help: 'Cualquiera puede entrar, sin entrada. La gente marca que va.' },
  { value: 'free_limited', label: 'Gratis con aforo', help: 'Gratis, pero hay que reservar plaza.' },
  { value: 'paid', label: 'De pago', help: 'Se venden entradas.' },
];

const AGE_OPTIONS = EVENT_MIN_AGE_OPTIONS.map((n) => ({ value: n, label: `+${n}` }));

const cardDateFmt = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// Lo que se ve en la tarjeta de la app como precio.
function pricePreview({ accessType, useTiers, tiers, price }) {
  if (accessType === 'free_open') return 'Entrada libre';
  if (accessType === 'free_limited') return 'Gratis';
  if (useTiers) {
    const min = minTierPrice(tiers);
    return min !== null && min > 0 ? `Desde ${formatEUR(min)}` : 'Precio pendiente';
  }
  const n = parsePriceInput(price);
  return n !== null && n > 0 ? formatEUR(n) : 'Precio pendiente';
}

function AppPreview({ image, form }) {
  const iso = localToISO(form.startAt);
  const date = iso ? cardDateFmt.format(new Date(iso)) : 'Fecha pendiente';
  const style = mergedCategories(form)[0];
  return (
    <figure className="nv-app-preview" aria-label="Así se verá en la app">
      <div className="nv-cover">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" />
        ) : (
          <div className="nv-cover-empty">{form.title.trim() || 'Tu portada'}</div>
        )}
      </div>
      <figcaption className="nv-app-preview-body">
        <strong className="nv-app-preview-title">{form.title.trim() || 'Nombre del evento'}</strong>
        <span className="nv-small nv-muted">{date}</span>
        <span className="nv-app-preview-row">
          <span className="nv-app-preview-price">{pricePreview(form)}</span>
          {style && <span className="nv-chip is-selected nv-chip-sm">{style}</span>}
        </span>
      </figcaption>
    </figure>
  );
}

export default function EventForm({ initial = null, onSaved, mode = 'create' }) {
  const [form, setForm] = useState(() => initialEventForm(initial, mode));
  const [baseline, setBaseline] = useState(form);
  // ¿El evento guardado tiene tandas? (si se dejan de usar, se envía ticketTiers: [])
  const [hadTiers, setHadTiers] = useState(() => Array.isArray(initial?.ticketTiers) && initial.ticketTiers.length > 0);
  const set = (field) => (v) => setForm((f) => ({ ...f, [field]: v }));
  const onInput = (field) => (e) => set(field)(e.target.value);

  // Imagen
  const [imageFile, setImageFile] = useState(null);
  const [preview, setPreview] = useState(null);

  // Galería (solo en edición)
  const [photos, setPhotos] = useState([]); // [{url, byUsername?, uploadedAt?}]
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [deletingIdx, setDeletingIdx] = useState(null);

  // Estado
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  // Aviso del mapa tras guardar (geocode: "not_found" o precisión «city»).
  const [geoNotice, setGeoNotice] = useState(null);

  const dirty = useMemo(
    () => !!imageFile || JSON.stringify(form) !== JSON.stringify(baseline),
    [form, baseline, imageFile]
  );
  useUnsavedChangesGuard(dirty && !saving);

  // Previsualización inicial
  useEffect(() => {
    const p = initial?.imageUrl || initial?.image || null;
    if (p && typeof p === 'string') setPreview(p);
  }, [initial]);

  // Aviso del mapa que dejó la creación del evento (se enseña una vez, aquí).
  useEffect(() => {
    if (mode === 'create') return;
    const n = takeGeocodeNotice(initial?._id || initial?.id);
    if (n) setGeoNotice(n);
  }, [initial, mode]);

  // Al tocar la dirección, el aviso de la dirección guardada ya no vale.
  const onAddressInput = (field) => (e) => {
    setGeoNotice(null);
    set(field)(e.target.value);
  };

  // Cargar galería en modo edición
  useEffect(() => {
    const id = initial?.id || initial?._id || initial?._raw?._id;
    if (!id || mode === 'create') return;

    (async () => {
      setLoadingPhotos(true);
      const r = await fetchEventPhotos(id);
      if (r.ok) {
        // El backend responde { photos: [...] } (antes se esperaba un array suelto).
        const raw = Array.isArray(r.data) ? r.data : Array.isArray(r.data?.photos) ? r.data.photos : [];
        const list = raw.map(p => (typeof p === 'string' ? { url: p } : p));
        setPhotos(list);
      }
      setLoadingPhotos(false);
    })();
  }, [initial, mode]);

  // ====== owner ======
  const currentUserId = getUser()?.id || null;
  const createdByCandidate = initial?.createdBy ?? initial?._raw?.createdBy ?? null;
  const createdById = ownerIdFrom(createdByCandidate);
  const computedIsOwner = currentUserId && createdById
    ? String(currentUserId) === String(createdById)
    : false;

  const isOwner = initial?.isOwner ?? computedIsOwner;

  // Imagen
  function onPick(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    setImageFile(f);
    setPreview(URL.createObjectURL(f));
  }

  function fail(message) {
    setSaving(false);
    setFormError(message);
    toast.error(message, { duration: 7000 });
  }

  function discard() {
    setForm(baseline);
    setImageFile(null);
    setPreview(initial?.imageUrl || initial?.image || null);
    setFormError('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError('');
    setSaving(true);

    const built = buildEventPayload(form, { hadTiers });
    if (built.error) return fail(built.error);
    const { payload } = built;

    const res = mode === 'create'
      ? await createEvent(payload)
      : await updateEvent(initial?._id || initial?.id, payload);

    if (!res.ok) return fail(describeEventSaveError(res));

    const saved = res.data;

    // Mapa: al editar, el aviso sale junto a la dirección; al crear, el portal pasa
    // a la ficha, así que se avisa también con un mensaje y se deja para Datos.
    const notice = geocodeNotice(saved);
    if (mode === 'create') {
      if (notice) {
        stashGeocodeNotice(saved?._id || saved?.id, notice);
        toast(notice.text, notice.tone, { duration: notice.tone === 'warn' ? 12000 : 6000 });
      }
    } else {
      setGeoNotice(notice);
    }

    // Al editar se queda en la página: el formulario pasa a ser el evento guardado
    // (tandas con su tierId, categorías ya unidas…), como si se acabara de abrir.
    if (mode !== 'create') {
      const next = saved && typeof saved === 'object' && Array.isArray(saved.ticketTiers)
        ? initialEventForm(saved, mode)
        : { ...form, categories: mergedCategories(form), otherCats: '' };
      setForm(next);
      setBaseline(next);
      setHadTiers(next.tiers.length > 0);
    }

    // Subida de imagen si se seleccionó. El backend devuelve `_id` (no `id`).
    if (imageFile) {
      let imageOk = false;
      const targetId = saved?._id || saved?.id || initial?._id || initial?.id;
      try {
        if (targetId) {
          const cropped = await cropCoverImage(imageFile);
          const up = await uploadEventImage(targetId, cropped);
          imageOk = up.ok;
        }
      } catch (err) {
        console.error(err);
      }

      if (!imageOk) {
        setSaving(false);
        if (mode === 'create') {
          // Se lleva al usuario a la ficha del evento (allí puede subir la portada).
          toast.error('El evento se ha creado, pero la portada no se ha podido subir. Súbela desde aquí.', { duration: 8000 });
          if (onSaved) onSaved(saved);
        } else {
          // Ya está en la ficha: se queda aquí con el aviso; la portada sigue pendiente.
          const text = 'Los cambios se han guardado, pero la portada no se ha podido subir. Vuelve a intentarlo.';
          setFormError(text);
          toast.error(text, { duration: 8000 });
        }
        return;
      }
      setImageFile(null);
    }

    toast.success(mode === 'create' ? 'Evento creado correctamente.' : 'Cambios guardados correctamente.');
    setSaving(false);
    if (onSaved) onSaved(saved);
  }

  async function handleDeletePhoto(idx) {
    if (idx < 0 || idx >= photos.length) return;
    const id = initial?.id || initial?._id || initial?._raw?._id;
    if (!id) return;
    if (!isOwner) return;

    const photo = photos[idx];
    setDeletingIdx(idx);
    try {
      if (!photo?.photoId && !photo?.url) {
        toast.error('No se ha podido identificar la foto. Recarga la página.');
        return;
      }
      const r = await deleteEventPhoto(id, { photoId: photo.photoId, url: photo.url });
      if (r.ok) {
        setPhotos(prev => prev.filter((_, i) => i !== idx));
        toast.success('Foto eliminada.');
      } else {
        toast.error(r.data?.message || `No se pudo borrar (HTTP ${r.status})`);
      }
    } catch (e) {
      console.error(e);
      toast.error('No se pudo borrar la foto.');
    } finally {
      setDeletingIdx(null);
    }
  }

  const previewImage = preview || initial?.imageUrl || initial?.image || null;
  const { accessType, useTiers, tiers, capacity, minAge } = form;
  const creating = mode === 'create';

  // ====== UI ======
  return (
    <form onSubmit={handleSubmit} className="nv-event-form">
      {formError && <div role="alert" className="nv-notice nv-notice-error">{formError}</div>}

      <div className="nv-form-cols">
        <div className="nv-form-main">
          <Card title="Información básica">
            <div className="nv-form-grid">
              <Input
                label="Nombre del evento"
                value={form.title}
                onChange={onInput('title')}
                required
                maxLength={120}
                placeholder="p. ej. Noche Aurora"
              />
              <Textarea
                label="Descripción"
                value={form.description}
                onChange={onInput('description')}
                rows={5}
                placeholder="Cuéntale a la gente qué hará especial tu evento…"
              />
              <Input
                label="Vestimenta (opcional)"
                value={form.dressCode}
                onChange={onInput('dressCode')}
                placeholder="casual, elegante..."
                maxLength={80}
                hint="Opcional. Se muestra en la ficha del evento en la app."
              />
            </div>
          </Card>

          <Card title="Fecha y lugar">
            <div className="nv-form-grid">
              <div className="nv-form-row nv-form-row-2">
                <Input label="Inicio" type="datetime-local" value={form.startAt} onChange={onInput('startAt')} required />
                <Input label="Fin" type="datetime-local" value={form.endAt} onChange={onInput('endAt')} required />
              </div>
              <div className="nv-form-row nv-form-row-address">
                <Input label="Calle" value={form.street} onChange={onAddressInput('street')} placeholder="Passeig Marítim 8" hint={STREET_HINT} />
                <Input label="Ciudad" value={form.city} onChange={onAddressInput('city')} />
                <Input label="Código postal" value={form.postalCode} onChange={onAddressInput('postalCode')} inputMode="numeric" />
              </div>
              {geoNotice && (
                <div
                  role={geoNotice.tone === 'warn' ? 'alert' : 'status'}
                  className={`nv-geo-notice ${geoNotice.tone === 'warn' ? 'is-warn' : 'is-info'}`}
                >
                  <span className="nv-geo-notice-icon" aria-hidden="true">{geoNotice.tone === 'warn' ? '!' : 'i'}</span>
                  <span>{geoNotice.text}</span>
                </div>
              )}
            </div>
          </Card>

          <Card title="Música" subtitle="Los estilos ayudan a que la gente encuentre tu evento en la app.">
            <div className="nv-form-grid">
              <GenrePicker value={form.categories} onChange={set('categories')} />
              <Input
                label="Otras categorías (separadas por comas)"
                value={form.otherCats}
                onChange={onInput('otherCats')}
                placeholder="p. ej. techno melódico, indie dance"
              />
            </div>
          </Card>

          <Card title="Acceso y edad">
            <div className="nv-form-grid">
              <RadioCards
                name="accessType"
                label="Tipo de acceso"
                value={accessType}
                onChange={set('accessType')}
                options={ACCESS_OPTIONS}
              />

              {accessType === 'free_open' && (
                <p className="nv-notice nv-notice-info nv-small" style={{ margin: 0 }}>
                  Los asistentes marcarán que van; no se emiten entradas.
                  {hadTiers && ' Al guardar se quitarán las tandas que tenía el evento.'}
                </p>
              )}

              {accessType === 'free_limited' && (
                <div className="nv-form-row nv-form-row-3">
                  <Input
                    label="Aforo"
                    type="text"
                    inputMode="numeric"
                    value={capacity}
                    onChange={(e) => set('capacity')(sanitizeCapacityInput(e.target.value))}
                    placeholder="p. ej. 200"
                    required
                    hint={`Plazas gratis que se pueden reservar.${hadTiers ? ' Al guardar se quitarán las tandas que tenía el evento.' : ''}`}
                  />
                </div>
              )}

              {accessType === 'paid' && (
                <div className="nv-form-grid" role="group" aria-label="Entradas">
                  <div className="nv-form-row nv-form-row-3">
                    {!useTiers && (
                      <Input
                        label="Precio (€)"
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        value={form.price}
                        onChange={onInput('price')}
                        placeholder="p. ej. 15"
                      />
                    )}
                    <Input
                      label="Aforo (opcional)"
                      type="text"
                      inputMode="numeric"
                      value={capacity}
                      onChange={(e) => set('capacity')(sanitizeCapacityInput(e.target.value))}
                      placeholder="Sin límite"
                      hint="Máximo de entradas en total. Vacío = sin límite."
                    />
                  </div>
                  <label className="nv-check nv-check-lg">
                    <input
                      type="checkbox"
                      checked={useTiers}
                      onChange={(e) => {
                        const on = e.target.checked;
                        // Al activar sin tandas, arranca con una fila con el precio actual
                        setForm((f) => ({
                          ...f,
                          useTiers: on,
                          tiers: on && f.tiers.length === 0 ? [emptyTier({ priceEUR: f.price, order: 0 })] : f.tiers,
                        }));
                      }}
                    />
                    <span>Varios tipos de entrada o tandas</span>
                  </label>
                  {useTiers && (
                    <TicketTiersEditor
                      value={tiers}
                      onChange={set('tiers')}
                      capacity={capacity === '' ? null : Number(capacity)}
                      mode={mode}
                      minAge={minAge}
                    />
                  )}
                </div>
              )}

              <div className="nv-field">
                <span className="nv-label" id="event-min-age-label">Edad mínima</span>
                <Segmented
                  name="minAge"
                  label="Edad mínima"
                  value={minAge}
                  onChange={(n) => set('minAge')(Number(n))}
                  options={AGE_OPTIONS}
                  describedBy="event-min-age-help"
                />
                <p id="event-min-age-help" className="nv-hint">
                  Los usuarios que no tengan esta edad el día del evento no podrán comprar ni apuntarse.
                </p>
              </div>
              {minAge < 18 && (
                <div role="note" className="nv-notice nv-notice-warn nv-small">
                  Evento +16: los menores de 18 podrán comprar entradas.
                  {accessType === 'paid' && useTiers
                    ? ' Marca «Incluye alcohol» en los tramos con consumición alcohólica para que no puedan comprarlos.'
                    : accessType === 'paid'
                      ? ' Si la entrada incluye consumición con alcohol, usa «Varios tipos de entrada o tandas» y marca «Incluye alcohol» en ese tramo.'
                      : ''}
                </div>
              )}
            </div>
          </Card>

          {!creating && (
            <Card title="Fotos de la galería" subtitle="Las fotos aprobadas que se ven en el evento.">
              {loadingPhotos ? (
                <p className="nv-small nv-muted" style={{ margin: 0 }}>Cargando galería…</p>
              ) : photos.length === 0 ? (
                <p className="nv-small nv-muted" style={{ margin: 0 }}>Aún no hay fotos en la galería.</p>
              ) : (
                <div className="nv-gallery">
                  {photos.map((ph, idx) => (
                    <div key={`${ph.url}-${idx}`} className="nv-gallery-cell">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={ph.url} alt={`Foto ${idx + 1} de la galería`} loading="lazy" />
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => handleDeletePhoto(idx)}
                          disabled={deletingIdx === idx}
                          className="nv-btn nv-btn-danger nv-btn-sm nv-gallery-delete"
                        >
                          {deletingIdx === idx ? 'Borrando…' : 'Eliminar'}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {!isOwner && photos.length > 0 && (
                <p className="nv-hint">Solo el creador del evento puede eliminar fotos.</p>
              )}
            </Card>
          )}
        </div>

        <aside className="nv-form-side">
          <Card title="Portada">
            <div className="nv-form-grid">
              <div>
                <p className="nv-small nv-muted" style={{ margin: '0 0 8px' }}>Así se verá en la app</p>
                <AppPreview image={previewImage} form={form} />
              </div>
              <label className="nv-btn nv-btn-secondary nv-btn-block nv-file-btn">
                {previewImage ? 'Cambiar portada' : 'Subir portada'}
                <input type="file" accept="image/*" onChange={onPick} className="nv-visually-hidden" />
              </label>
              <p className="nv-hint" style={{ margin: 0 }}>Formato horizontal 16:9. Se sube al guardar.</p>
            </div>
          </Card>
        </aside>
      </div>

      <SaveBar
        visible={creating || dirty}
        message={creating ? 'Evento nuevo sin guardar' : 'Tienes cambios sin guardar'}
        saving={saving}
        saveType="submit"
        saveLabel={creating ? 'Crear evento' : 'Guardar cambios'}
        savingLabel={creating ? 'Creando…' : 'Guardando…'}
        onDiscard={dirty ? discard : undefined}
        error={formError}
      />
    </form>
  );
}

'use client';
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
import TicketTiersEditor, {
  validateTiers,
  serializeTiers,
  minTierPrice,
  emptyTier,
} from '@/components/TicketTiersEditor';
import { parsePriceInput, formatEUR } from '@/lib/price';
import {
  ACCESS_TYPE_OPTIONS,
  initialAccessType,
  initialCapacityInput,
  sanitizeCapacityInput,
  describeEventSaveError,
  EVENT_MIN_AGE_OPTIONS,
  initialMinAge,
} from '@/lib/eventAccess';

/* --- Recorte simple: centra y reescala a 800x450 --- */
async function cropTo800x450(file) {
  const img = document.createElement('img');
  img.src = URL.createObjectURL(file);
  await new Promise(r => { img.onload = r; img.onerror = r; });
  const canvas = document.createElement('canvas');
  const targetW = 800, targetH = 450;
  canvas.width = targetW; canvas.height = targetH;
  const ctx = canvas.getContext('2d');

  const { naturalWidth:w, naturalHeight:h } = img;
  const targetRatio = 16/9;
  const srcRatio = w / h;
  let sw, sh, sx, sy;
  if (srcRatio > targetRatio) {
    sh = h;
    sw = Math.round(h * targetRatio);
    sx = Math.floor((w - sw) / 2);
    sy = 0;
  } else {
    sw = w;
    sh = Math.round(w / targetRatio);
    sx = 0;
    sy = Math.floor((h - sh) / 2);
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      const cropped = new File([blob], `event-hero-800x450.webp`, { type: 'image/webp' });
      resolve(cropped);
    }, 'image/webp', 0.9);
  });
}

/* ====== Géneros (lista amplia y ordenada alfabéticamente) ====== */
const ALL_GENRES = [
  'Afro', 'Afrobeat', 'Afrobeats', 'Amapiano',
  'Ambient', 'Bass House', 'Big Room', 'Breakbeat', 'Breaks',
  'Commercial', 'Dancehall', 'Dembow', 'Deep House', 'Disco', 'Drum & Bass',
  'Dubstep', 'EDM', 'Electro', 'Funk', 'Garage', 'Hardcore', 'Hardstyle',
  'Hip-Hop', 'House', 'Indie Dance', 'J-Pop', 'K-Pop', 'Latin',
  'Lo-Fi', 'Melodic Techno', 'Minimal / Deep Tech', 'Nu-Disco',
  'Pop', 'Progressive House', 'Psytrance', 'R&B', 'Rap', 'Reggaeton',
  'Salsa', 'Synthwave', 'Tech House', 'Techno', 'Trap', 'Trance',
  'UK Garage', 'Bachata', 'Merengue', 'Chillout', 'Soul'
].sort((a, b) => a.localeCompare(b));

/* Convierte Date o ISO a valor para <input type="datetime-local"> (YYYY-MM-DDTHH:mm) */
function toLocalInputValue(v) {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  const yyyy = d.getFullYear();
  const mm = pad(d.getMonth() + 1);
  const dd = pad(d.getDate());
  const hh = pad(d.getHours());
  const mi = pad(d.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}

/* Pasa valor de <input datetime-local> a ISO */
function localToISO(v) {
  if (!v) return null;

  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) return null;

  const [, ys, ms, ds, hs, mins] = m;
  const year = Number(ys);
  const month = Number(ms);
  const day = Number(ds);
  const hour = Number(hs);
  const minute = Number(mins);

  const d = new Date(year, month - 1, day, hour, minute, 0, 0);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function formatLocalPreview(v) {
  if (!v) return 'No seleccionada';
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) return v;

  const [, ys, ms, ds, hs, mins] = m;
  const d = new Date(Number(ys), Number(ms) - 1, Number(ds), Number(hs), Number(mins), 0, 0);

  return d.toLocaleString('es-ES', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/* Extrae un id de propietario desde createdBy (string u objeto) */
function ownerIdFrom(createdBy) {
  if (!createdBy) return null;
  if (typeof createdBy === 'string') return createdBy;
  return createdBy._id || createdBy.id || createdBy.toString?.() || null;
}

/* Utilidades pequeñas */
const uniq = (arr) => Array.from(new Set(arr));

function formatSummaryDate(v) {
  if (!v) return 'Pendiente';
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) return 'Pendiente';
  const [, ys, ms, ds, hs, mins] = m;
  const d = new Date(Number(ys), Number(ms) - 1, Number(ds), Number(hs), Number(mins), 0, 0);
  return d.toLocaleString('es-ES', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// Resumen de acceso para la vista previa: el tipo dice si es gratis, no el precio.
function accessPreview({ accessType, capacity, useTiers, minTier, price }) {
  if (accessType === 'free_open') return 'Entrada libre';
  if (accessType === 'free_limited') {
    const cap = Number(capacity);
    return Number.isInteger(cap) && cap > 0 ? `Gratis · ${cap} plazas` : 'Gratis · falta el aforo';
  }
  if (useTiers) return minTier !== null && minTier > 0 ? `Desde ${formatEUR(minTier)}` : 'Falta el precio';
  const n = parsePriceInput(price);
  return n !== null && n > 0 ? formatEUR(n) : 'Falta el precio';
}

export default function EventForm({ initial = null, onSaved, mode = 'create' }) {
  // Normaliza props iniciales (acepta claves nuevas o antiguas)
  const initialStart = initial?.startAtISO || initial?.startAt || initial?.dateISO || initial?.date || null;
  const initialEnd   = initial?.endAtISO   || initial?.endAt   || null;

  // Básicos
  const [title, setTitle] = useState(initial?.title || '');
  const [description, setDescription] = useState(initial?.description || '');

  // Ubicación
  const [street, setStreet] = useState(initial?.street || initial?._raw?.street || '');
  const [city, setCity] = useState(initial?.city || initial?._raw?.city || '');
  const [postalCode, setPostalCode] = useState(initial?.postalCode || initial?._raw?.postalCode || '');

  // Fechas
  const [startAt, setStartAt] = useState(toLocalInputValue(initialStart));
  const [endAt, setEndAt] = useState(toLocalInputValue(initialEnd));

  // Extras
  const [categories, setCategories] = useState(
    Array.isArray(initial?.categories) ? initial.categories.map(String) : []
  );
  const [genreQuery, setGenreQuery] = useState('');
  const [otherCats, setOtherCats] = useState(''); // extra por comas
  const [dressCode, setDressCode] = useState(initial?.dressCode || '');
  // Edad mínima (minAge: 16 | 18 | 21; sin valor = 18)
  const [minAge, setMinAge] = useState(() => initialMinAge(initial));
  const [price, setPrice] = useState(initial?.price ?? '');

  // Tipo de acceso y aforo (0 / vacío = sin límite)
  const [accessType, setAccessType] = useState(() => initialAccessType(initial, mode));
  const [capacity, setCapacity] = useState(() => initialCapacityInput(initial));

  // Tipos de entrada / tandas
  const hadTiers = Array.isArray(initial?.ticketTiers) && initial.ticketTiers.length > 0;
  const [useTiers, setUseTiers] = useState(
    Array.isArray(initial?.ticketTiers) && initial.ticketTiers.length > 0
  );
  const [tiers, setTiers] = useState(initial?.ticketTiers || []);

  // Imagen
  const [imageFile, setImageFile] = useState(null);
  const [preview, setPreview] = useState(null);

  // Galería (solo en edición)
  const [photos, setPhotos] = useState([]); // [{url, byUsername?, uploadedAt?}]
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [deletingIdx, setDeletingIdx] = useState(null);

  // Estado
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [formError, setFormError] = useState('');

  // Previsualización inicial
  useEffect(() => {
    const p = initial?.imageUrl || initial?.image || null;
    if (p && typeof p === 'string') setPreview(p);
  }, [initial]);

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

  // ====== Géneros: filtrado por búsqueda ======
  const visibleGenres = useMemo(() => {
    const q = genreQuery.trim().toLowerCase();
    if (!q) return ALL_GENRES;
    return ALL_GENRES.filter(g => g.toLowerCase().includes(q));
  }, [genreQuery]);

  function toggleCategory(cat) {
    setCategories((prev) =>
      prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat]
    );
  }

  function mergedCategories() {
    const base = new Set(categories.map(String));
    if (otherCats.trim()) {
      otherCats.split(',')
        .map(s => s.trim())
        .filter(Boolean)
        .forEach(s => base.add(s));
    }
    return Array.from(base);
  }

  // Imagen
  function onPick(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    setImageFile(f);
    setPreview(URL.createObjectURL(f));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    setMsg('Guardando...');

    // Validación mínima
    const startISO = localToISO(startAt);
    const endISO = localToISO(endAt);
    if (!startISO || !endISO) {
      setSaving(false);
      setMsg('');
      return setFormError('Introduce fechas de inicio y fin válidas.');
    }
    if (new Date(endISO) < new Date(startISO)) {
      setSaving(false);
      setMsg('');
      return setFormError('La fecha de fin no puede ser anterior al inicio.');
    }
    if (!title.trim()) {
      setSaving(false);
      setMsg('');
      return setFormError('El título es obligatorio.');
    }

    // Normaliza números (parsePriceInput: ver lib/price.js)
    const priceNum = parsePriceInput(price);

    const fail = (message) => {
      setSaving(false);
      setMsg('');
      setFormError(message);
    };

    // Aforo: obligatorio en "Gratis con aforo"; opcional en pago (vacío = sin límite).
    const capacityNum = capacity === '' ? 0 : Number(capacity);
    if (capacity !== '' && (!Number.isInteger(capacityNum) || capacityNum < 0)) {
      return fail('El aforo debe ser un número entero (sin decimales).');
    }
    if (accessType === 'free_limited' && capacityNum <= 0) {
      return fail('Falta el aforo: indica cuántas plazas hay.');
    }

    const paidWithTiers = accessType === 'paid' && useTiers;
    if (paidWithTiers) {
      const tiersError = validateTiers(tiers);
      if (tiersError) return fail(tiersError);
      const prices = tiers.filter((t) => t.active !== false).map((t) => parsePriceInput(t.priceEUR) || 0);
      if (!prices.some((p) => p > 0)) return fail('Un evento de pago necesita al menos una tanda con precio mayor que 0.');
      if (tiers.some((t) => (parsePriceInput(t.priceEUR) || 0) === 0)) {
        return fail('No se pueden mezclar tandas gratis y de pago en el mismo evento.');
      }
    } else if (accessType === 'paid') {
      if (price !== '' && priceNum === null) return fail('El precio no es válido. Usa un número como 12,50.');
      if (priceNum === null || priceNum <= 0) return fail('Un evento de pago necesita un precio mayor que 0.');
      if (priceNum > 999999) return fail('El precio es demasiado alto.');
    }

    // Construye payload
    const payload = {
      title: title.trim(),
      description: description?.trim() || '',
      startAt: startISO,
      endAt: endISO,
      street: street?.trim() || '',
      city: city?.trim() || '',
      postalCode: postalCode?.trim() || '',
      categories: mergedCategories(),
      dressCode: dressCode?.trim() || '',
      minAge,
      // `age` es el texto informativo antiguo: se iguala a minAge para que no se contradigan.
      age: minAge,
      accessType,
      // Gratis: precio 0 explícito. Pago: el precio indicado.
      price: accessType === 'paid' ? priceNum : 0,
      // Entrada libre no tiene aforo (0 = sin límite).
      capacity: accessType === 'free_open' ? 0 : capacityNum,
    };

    if (paidWithTiers) {
      // Con tandas el precio lo calcula el servidor; sold/reserved no se envían.
      delete payload.price;
      payload.ticketTiers = serializeTiers(tiers);
    } else if (hadTiers) {
      // Sin tandas (pago sin tandas o cualquier evento gratis): se quitan. Si alguna
      // tiene ventas, el backend responde 400 y su mensaje se muestra abajo.
      payload.ticketTiers = [];
    }

    const res = mode === 'create'
      ? await createEvent(payload)
      : await updateEvent(initial?._id || initial?.id, payload);

    if (!res.ok) {
      setSaving(false);
      setMsg('');
      return setFormError(describeEventSaveError(res));
    }

    const saved = res.data;

    // Subida de imagen si se seleccionó. El backend devuelve `_id` (no `id`).
    if (imageFile) {
      let imageOk = false;
      const targetId = saved?._id || saved?.id || initial?._id || initial?.id;
      try {
        if (targetId) {
          const cropped = await cropTo800x450(imageFile);
          const up = await uploadEventImage(targetId, cropped);
          imageOk = up.ok;
        }
      } catch (err) {
        console.error(err);
      }

      if (!imageOk) {
        setMsg('');
        setSaving(false);
        if (mode === 'create') {
          // Se lleva al usuario a la ficha del evento (allí puede subir la portada).
          toast.error('El evento se ha creado, pero la portada no se ha podido subir. Súbela desde aquí.', { duration: 8000 });
          if (onSaved) onSaved(saved);
        } else {
          // Ya está en la ficha: se queda aquí con el aviso, sin redirigir.
          const text = 'Los cambios se han guardado, pero la portada no se ha podido subir. Vuelve a intentarlo.';
          setFormError(text);
          toast.error(text, { duration: 8000 });
        }
        return;
      }
    }

    setMsg('✅ Guardado');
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

  // ====== preview helpers ======
  const previewCategories = mergedCategories();
  const previewLocation = [street, city, postalCode].filter(Boolean).join(' · ') || 'Ubicación pendiente';
  const previewImage = preview || initial?.imageUrl || initial?.image || null;
  const previewMinTier = minTierPrice(tiers);

  // ====== UI ======
  return (
    <form onSubmit={handleSubmit} style={sx.form}>
      {/* Encabezado */}
      <div style={sx.headerShell}>
        <div style={sx.headerMain}>
          <div>
            <div style={sx.eyebrow}>{mode === 'create' ? 'Nuevo evento' : 'Editar evento'}</div>
            <h1 style={sx.h1}>{mode === 'create' ? 'Crear evento' : 'Editar evento'}</h1>
            <p style={sx.muted}>
              Completa los detalles del evento con una estructura más clara. La imagen se recorta automáticamente a 800×450.
            </p>
          </div>
          <button
            disabled={saving}
            type="submit"
            style={sx.primary}
          >
            {saving ? 'Guardando...' : (mode === 'create' ? 'Crear evento' : 'Guardar cambios')}
          </button>
        </div>

        <div style={sx.previewPanel}>
          <div style={sx.previewMediaWrap}>
            {previewImage ? (
              <img src={previewImage} alt="preview" style={sx.previewMedia} />
            ) : (
              <div style={sx.previewPlaceholder}>Tu portada aparecerá aquí</div>
            )}
          </div>

          <div style={sx.previewBody}>
            <div style={sx.previewBadge}>{mode === 'create' ? 'Borrador en preparación' : 'Vista rápida del evento'}</div>
            <div style={sx.previewTitle}>{title.trim() || 'Evento sin título'}</div>
            <div style={sx.previewMetaGrid}>
              <div style={sx.previewMetric}>
                <span style={sx.previewMetricLabel}>Inicio</span>
                <span style={sx.previewMetricValue}>{formatSummaryDate(startAt)}</span>
              </div>
              <div style={sx.previewMetric}>
                <span style={sx.previewMetricLabel}>Fin</span>
                <span style={sx.previewMetricValue}>{formatSummaryDate(endAt)}</span>
              </div>
              <div style={sx.previewMetric}>
                <span style={sx.previewMetricLabel}>Ubicación</span>
                <span style={sx.previewMetricValue}>{previewLocation}</span>
              </div>
              <div style={sx.previewMetric}>
                <span style={sx.previewMetricLabel}>Acceso</span>
                <span style={sx.previewMetricValue}>
                  {accessPreview({ accessType, capacity, useTiers, minTier: previewMinTier, price })}
                </span>
              </div>
            </div>
            <div style={sx.previewTagsWrap}>
              {previewCategories.length > 0 ? (
                previewCategories.slice(0, 6).map((cat) => (
                  <span key={`preview-${cat}`} style={sx.previewTag}>{cat}</span>
                ))
              ) : (
                <span style={sx.previewEmpty}>Añade categorías para verlas aquí</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {formError && <div role="alert" style={sx.errorBox}>{formError}</div>}
      {msg && !formError && <div style={sx.okBox}>{msg}</div>}

      {/* Card: Datos básicos */}
      <section style={sx.card}>
        <div style={sx.sectionHead}>
          <div>
            <h2 style={sx.h2}>Datos básicos</h2>
            <p style={sx.sectionText}>La identidad principal del evento: nombre, tono y descripción.</p>
          </div>
        </div>
        <div style={sx.grid2}>
          <label style={sx.label}>
            Título <span style={sx.req}>*</span>
            <input
              value={title}
              onChange={e=>setTitle(e.target.value)}
              required
              maxLength={120}
              placeholder="Nombre del evento"
              style={sx.input}
            />
          </label>

          <label style={sx.label}>
            Código de vestimenta
            <input
              value={dressCode}
              onChange={e=>setDressCode(e.target.value)}
              placeholder="casual, elegante..."
              maxLength={80}
              style={sx.input}
            />
          </label>
        </div>

        <label style={sx.label}>
          Descripción
          <textarea
            value={description}
            onChange={e=>setDescription(e.target.value)}
            rows={5}
            placeholder="Cuéntale a la gente qué hará especial tu evento…"
            style={sx.textarea}
          />
        </label>
      </section>

      {/* Card: Fechas */}
      <section style={sx.card}>
        <div style={sx.sectionHead}>
          <div>
            <h2 style={sx.h2}>Fechas</h2>
            <p style={sx.sectionText}>Selecciona la hora local exacta del inicio y final del evento.</p>
          </div>
        </div>
        <div style={sx.grid2}>
          <label style={sx.label}>
            Inicio <span style={sx.req}>*</span>
            <input
              type="datetime-local"
              value={startAt}
              onChange={e=>setStartAt(e.target.value)}
              required
              style={sx.input}
            />
            <span style={sx.helperText}>Hora seleccionada: {formatLocalPreview(startAt)}</span>
          </label>
          <label style={sx.label}>
            Fin <span style={sx.req}>*</span>
            <input
              type="datetime-local"
              value={endAt}
              onChange={e=>setEndAt(e.target.value)}
              required
              style={sx.input}
            />
            <span style={sx.helperText}>Hora seleccionada: {formatLocalPreview(endAt)}</span>
          </label>
        </div>

        <div style={sx.infoNotice}>
          La base de datos puede guardar la fecha en UTC. Eso es normal. Lo importante es que en la app se respete la hora local que seleccionas aquí.
        </div>
      </section>

      {/* Card: Ubicación */}
      <section style={sx.card}>
        <div style={sx.sectionHead}>
          <div>
            <h2 style={sx.h2}>Ubicación</h2>
            <p style={sx.sectionText}>Añade la dirección base para que el evento se entienda mejor y se pueda filtrar.</p>
          </div>
        </div>
        <label style={sx.label}>
          Calle
          <input
            value={street}
            onChange={e=>setStreet(e.target.value)}
            placeholder="Calle, número, piso..."
            style={sx.input}
          />
        </label>
        <div style={sx.grid2}>
          <label style={sx.label}>
            Ciudad
            <input
              value={city}
              onChange={e=>setCity(e.target.value)}
              style={sx.input}
            />
          </label>
          <label style={sx.label}>
            Código postal
            <input
              value={postalCode}
              onChange={e=>setPostalCode(e.target.value)}
              style={sx.input}
            />
          </label>
        </div>
      </section>

      {/* Card: Música */}
      <section style={sx.card}>
        <div style={sx.sectionHead}>
          <div>
            <h2 style={sx.h2}>Categorías musicales</h2>
            <p style={sx.sectionText}>Define el estilo del evento para mejorar la presentación y los filtros posteriores.</p>
          </div>
        </div>
        {/* Chips de seleccionados */}
        {categories.length > 0 && (
          <div style={sx.chipsWrap}>
            {categories.map(cat => (
              <button
                key={`chip-${cat}`}
                type="button"
                onClick={() => toggleCategory(cat)}
                title="Quitar"
                style={sx.chip}
              >
                {cat} <span style={sx.chipX}>×</span>
              </button>
            ))}
          </div>
        )}

        <div style={sx.genreActions}>
          <div style={{display:'flex', gap:8, flex:1}}>
            <input
              placeholder="Buscar género…"
              value={genreQuery}
              onChange={e=>setGenreQuery(e.target.value)}
              style={{...sx.input, maxWidth:360}}
            />
            <button type="button" style={sx.ghost} onClick={() => setGenreQuery('')}>Limpiar búsqueda</button>
          </div>
          <div style={{display:'flex', gap:8}}>
            <button
              type="button"
              style={sx.ghost}
              onClick={() => setCategories(uniq([...ALL_GENRES]))}
              title="Seleccionar todos los géneros"
            >
              Seleccionar todo
            </button>
            <button
              type="button"
              style={sx.ghostDanger}
              onClick={() => setCategories([])}
              title="Limpiar selección"
            >
              Limpiar
            </button>
          </div>
        </div>

        <div style={sx.genreGrid}>
          {visibleGenres.map(cat => {
            const checked = categories.includes(cat);
            return (
              <label key={cat} style={sx.genreItem(checked)}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={()=>toggleCategory(cat)}
                  style={{marginRight:8}}
                />
                {cat}
              </label>
            );
          })}
        </div>

        <label style={{...sx.label, marginTop:12}}>
          Otras categorías (separadas por comas)
          <input
            value={otherCats}
            onChange={e=>setOtherCats(e.target.value)}
            placeholder="p.ej. techno melódico, indie dance"
            style={sx.input}
          />
        </label>
      </section>

      {/* Card: Acceso y entradas */}
      <section style={sx.card}>
        <div style={sx.sectionHead}>
          <div>
            <h2 style={sx.h2}>Acceso y entradas</h2>
            <p style={sx.sectionText}>Cómo se entra al evento y, si hay entradas, cuántas y a qué precio.</p>
          </div>
        </div>

        <div role="radiogroup" aria-label="Tipo de acceso" style={sx.accessGrid}>
          {ACCESS_TYPE_OPTIONS.map((opt) => {
            const checked = accessType === opt.value;
            return (
              <label key={opt.value} style={sx.accessOption(checked)}>
                <input
                  type="radio"
                  name="accessType"
                  value={opt.value}
                  checked={checked}
                  onChange={() => setAccessType(opt.value)}
                  style={{ marginTop: 3 }}
                />
                <span style={{ display: 'grid', gap: 4 }}>
                  <span style={{ fontWeight: 800, color: '#e5e7eb' }}>{opt.label}</span>
                  <span style={{ fontSize: 13, color: '#94a3b8', lineHeight: 1.45 }}>{opt.help}</span>
                </span>
              </label>
            );
          })}
        </div>

        {accessType === 'free_open' && (
          <div style={{ ...sx.infoNotice, marginTop: 14 }}>
            Los asistentes marcarán que van; no se emiten entradas.
            {hadTiers && ' Al guardar se quitarán las tandas que tenía el evento.'}
          </div>
        )}

        {accessType === 'free_limited' && (
          <div style={{ ...sx.grid3, marginTop: 14 }}>
            <label style={sx.label}>
              Aforo <span style={sx.req}>*</span>
              <input
                type="text"
                inputMode="numeric"
                value={capacity}
                onChange={(e) => setCapacity(sanitizeCapacityInput(e.target.value))}
                placeholder="p.ej. 200"
                required
                style={sx.input}
              />
              <span style={sx.helperText}>
                Plazas gratis que se pueden reservar.
                {hadTiers && ' Al guardar se quitarán las tandas que tenía el evento.'}
              </span>
            </label>
          </div>
        )}

        {accessType === 'paid' && (
        <>
        <label style={{...sx.genreItem(useTiers), width:'fit-content', margin:'14px 0 12px'}}>
          <input
            type="checkbox"
            checked={useTiers}
            onChange={e => {
              const on = e.target.checked;
              setUseTiers(on);
              // Al activar sin tandas, arranca con una fila con el precio actual
              if (on && tiers.length === 0) setTiers([emptyTier({ priceEUR: price, order: 0 })]);
            }}
          />
          Varios tipos de entrada o tandas
        </label>
        <div style={sx.grid3}>
          {!useTiers && (
            <label style={sx.label}>
              Precio (€) <span style={sx.req}>*</span>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={price}
                onChange={e=>setPrice(e.target.value)}
                placeholder="p.ej. 15"
                style={sx.input}
              />
            </label>
          )}
          <label style={sx.label}>
            Aforo (opcional)
            <input
              type="text"
              inputMode="numeric"
              value={capacity}
              onChange={(e) => setCapacity(sanitizeCapacityInput(e.target.value))}
              placeholder="Sin límite"
              style={sx.input}
            />
            <span style={sx.helperText}>Máximo de entradas en total. Vacío = sin límite.</span>
          </label>
        </div>
        {useTiers && (
          <div style={{marginTop:14}}>
            <TicketTiersEditor
              value={tiers}
              onChange={setTiers}
              capacity={capacity === '' ? null : Number(capacity)}
              mode={mode}
              minAge={minAge}
            />
          </div>
        )}
        </>
        )}

        <div style={{ ...sx.grid3, marginTop: 14 }}>
          <label style={sx.label}>
            Edad mínima
            <select
              value={minAge}
              onChange={e => setMinAge(Number(e.target.value))}
              aria-describedby="event-min-age-help"
              style={sx.input}
            >
              {EVENT_MIN_AGE_OPTIONS.map((n) => (
                <option key={n} value={n}>+{n}</option>
              ))}
            </select>
            <span id="event-min-age-help" style={sx.helperText}>
              Los usuarios que no tengan esta edad el día del evento no podrán comprar ni apuntarse.
            </span>
          </label>
        </div>
        {minAge < 18 && (
          <div role="note" style={sx.warnNotice}>
            Evento +16: los menores de 18 podrán comprar entradas.
            {accessType === 'paid' && useTiers
              ? ' Marca «Incluye alcohol» en los tramos con consumición alcohólica para que no puedan comprarlos.'
              : accessType === 'paid'
                ? ' Si la entrada incluye consumición con alcohol, usa «Varios tipos de entrada o tandas» y marca «Incluye alcohol» en ese tramo.'
                : ''}
          </div>
        )}
      </section>

      {/* Card: Imagen */}
      <section style={sx.card}>
        <div style={sx.sectionHead}>
          <div>
            <h2 style={sx.h2}>Imagen principal</h2>
            <p style={sx.sectionText}>La portada es una de las partes más importantes del evento.</p>
          </div>
        </div>
        <p style={sx.mutedSmall}>Se recorta automáticamente a 800×450 (formato .webp).</p>
        <label style={sx.fileLabel}>
          <span>Seleccionar imagen…</span>
          <input type="file" accept="image/*" onChange={onPick} style={{ display:'none' }}/>
        </label>

        {preview && (
          <div style={{marginTop:12}}>
            <div style={sx.mutedSmall}>Previsualización</div>
            <img
              src={preview}
              alt="preview"
              style={{ width:480, height:270, objectFit:'cover', borderRadius:10, border:'1px solid #243044' }}
            />
          </div>
        )}
      </section>

      {/* Card: Galería (sólo edición) */}
      {mode !== 'create' && (
        <section style={sx.card}>
          <div style={sx.sectionHead}>
            <div>
              <h2 style={sx.h2}>Fotos subidas por asistentes</h2>
              <p style={sx.sectionText}>Aquí podrás revisar y gestionar el contenido que los asistentes han subido.</p>
            </div>
          </div>
          {loadingPhotos ? (
            <div style={sx.muted}>Cargando galería…</div>
          ) : photos.length === 0 ? (
            <div style={sx.muted}>Aún no hay fotos en la galería.</div>
          ) : (
            <div style={sx.galleryGrid}>
              {photos.map((ph, idx) => (
                <div key={`${ph.url}-${idx}`} style={sx.photoCell}>
                  <img src={ph.url} alt={`photo-${idx}`} style={sx.photoImg}/>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => handleDeletePhoto(idx)}
                      disabled={deletingIdx === idx}
                      title="Eliminar foto"
                      style={sx.deleteBtn(deletingIdx === idx)}
                    >
                      {deletingIdx === idx ? 'Borrando…' : 'Eliminar'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {!isOwner && photos.length > 0 && (
            <div style={sx.mutedSmall}>* Solo el creador del evento puede eliminar fotos.</div>
          )}
        </section>
      )}

      {/* Footer actions */}
      <div style={sx.footer}>
        <button
          disabled={saving}
          type="submit"
          style={sx.primary}
        >
          {saving ? 'Guardando...' : (mode === 'create' ? 'Crear evento' : 'Guardar cambios')}
        </button>
        {msg && !formError && <span style={sx.okInline}>{msg}</span>}
      </div>
    </form>
  );
}

/* ================== estilos inline (oscuro minimal) ================== */
const sx = {
  form: {
    display:'grid',
    gap:18,
    maxWidth:1040,
    margin:'0 auto',
    color:'#e5e7eb',
  },
  headerShell: {
    display:'grid',
    gap:16,
  },
  headerMain: {
    display:'flex',
    alignItems:'center',
    justifyContent:'space-between',
    flexWrap:'wrap',
    background:'linear-gradient(135deg, rgba(0,229,255,0.10), rgba(13,21,38,0.96))',
    border:'1px solid rgba(0,229,255,0.16)',
    borderRadius:18,
    padding:18,
    gap:16,
  },
  eyebrow: {
    display:'inline-flex',
    alignItems:'center',
    padding:'7px 11px',
    borderRadius:999,
    border:'1px solid rgba(0,229,255,0.18)',
    background:'rgba(0,229,255,0.08)',
    color:'#7dd3fc',
    fontSize:12,
    fontWeight:800,
    marginBottom:12,
  },
  previewPanel: {
    display:'grid',
    gridTemplateColumns:'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
    gap:16,
    background:'#0d1526',
    border:'1px solid #1f2b43',
    borderRadius:18,
    padding:16,
  },
  previewMediaWrap: {
    width:'100%',
    aspectRatio:'16 / 9',
    borderRadius:14,
    overflow:'hidden',
    border:'1px solid rgba(255,255,255,0.06)',
    background:'linear-gradient(135deg, rgba(0,229,255,0.14), rgba(255,255,255,0.03))',
    display:'grid',
    placeItems:'center',
  },
  previewMedia: {
    width:'100%',
    height:'100%',
    objectFit:'cover',
  },
  previewPlaceholder: {
    color:'#7dd3fc',
    fontWeight:800,
    fontSize:14,
    textAlign:'center',
    padding:'0 18px',
  },
  previewBody: {
    display:'grid',
    gap:14,
    alignContent:'start',
    minWidth:0,
  },
  previewBadge: {
    display:'inline-flex',
    alignItems:'center',
    width:'fit-content',
    minHeight:30,
    padding:'0 10px',
    borderRadius:999,
    background:'rgba(255,255,255,0.04)',
    border:'1px solid rgba(255,255,255,0.06)',
    color:'#cbd5e1',
    fontSize:12,
    fontWeight:800,
  },
  previewTitle: {
    fontSize:28,
    lineHeight:1.02,
    fontWeight:900,
    letterSpacing:'-0.03em',
    minWidth:0,
    wordBreak:'break-word',
  },
  previewMetaGrid: {
    display:'grid',
    gridTemplateColumns:'repeat(auto-fit, minmax(180px, 1fr))',
    gap:10,
  },
  previewMetric: {
    display:'grid',
    gap:4,
    padding:12,
    borderRadius:14,
    background:'rgba(255,255,255,0.03)',
    border:'1px solid rgba(255,255,255,0.06)',
  },
  previewMetricLabel: {
    color:'#94a3b8',
    fontSize:12,
    fontWeight:700,
  },
  previewMetricValue: {
    color:'#e5e7eb',
    fontSize:14,
    lineHeight:1.5,
    fontWeight:700,
    wordBreak:'break-word',
  },
  previewTagsWrap: {
    display:'flex',
    flexWrap:'wrap',
    gap:8,
  },
  previewTag: {
    border:'1px solid rgba(0,229,255,0.18)',
    background:'rgba(0,229,255,0.08)',
    color:'#baf6ff',
    padding:'7px 10px',
    borderRadius:999,
    fontSize:12,
    fontWeight:800,
  },
  previewEmpty: {
    color:'#94a3b8',
    fontSize:13,
  },
  h1: { fontSize:28, margin:0, fontWeight:900, letterSpacing:'-0.03em', lineHeight:1.02 },
  h2: { fontSize:19, margin:0, fontWeight:900, letterSpacing:'-0.02em' },
  muted: { opacity:.88, marginTop:6, color:'#cbd5e1', lineHeight:1.65, maxWidth:760 },
  mutedSmall: { opacity:.7, fontSize:12 },
  helperText: { opacity:.78, fontSize:12, color:'#94a3b8' },
  infoNotice: {
    marginTop: 12,
    background: 'rgba(0,229,255,0.06)',
    border: '1px solid rgba(0,229,255,0.16)',
    color: '#cbd5e1',
    padding: 12,
    borderRadius: 10,
    fontSize: 13,
    lineHeight: 1.55,
  },
  warnNotice: {
    marginTop: 12,
    background: 'rgba(250,204,21,0.06)',
    border: '1px solid rgba(250,204,21,0.30)',
    color: '#fde68a',
    padding: 12,
    borderRadius: 10,
    fontSize: 13,
    lineHeight: 1.55,
  },
  sectionHead: {
    display:'flex',
    alignItems:'flex-start',
    justifyContent:'space-between',
    gap:12,
    marginBottom:14,
  },
  sectionText: {
    color:'#94a3b8',
    fontSize:14,
    lineHeight:1.6,
    margin:'6px 0 0',
    maxWidth:720,
  },
  card: {
    background:'#0b1220',
    border:'1px solid #1f2b43',
    borderRadius:18,
    padding:18,
    boxShadow:'0 14px 34px rgba(0,0,0,0.18)',
  },
  grid2: {
    display:'grid',
    gridTemplateColumns:'repeat(auto-fit, minmax(260px, 1fr))',
    gap:14,
  },
  grid3: {
    display:'grid',
    gridTemplateColumns:'repeat(auto-fit, minmax(220px, 1fr))',
    gap:14,
  },
  label: { display:'grid', gap:6, fontSize:14 },
  input: {
    width:'100%',
    padding:'12px 14px',
    borderRadius:12,
    border:'1px solid #243044',
    background:'#0d1526',
    color:'#e5e7eb',
    outline:'none',
    minHeight:48,
  },
  textarea: {
    width:'100%',
    padding:'12px 14px',
    minHeight:140,
    borderRadius:12,
    border:'1px solid #243044',
    background:'#0d1526',
    color:'#e5e7eb',
    outline:'none',
    resize:'vertical',
  },
  req: { color:'#00e5ff', marginLeft:6, fontWeight:800 },
  primary: {
    background:'#00e5ff',
    color:'#001018',
    padding:'12px 18px',
    borderRadius:12,
    fontWeight:900,
    border:'1px solid #00b9d1',
    cursor:'pointer',
    boxShadow:'0 12px 30px rgba(0,229,255,0.20)',
    whiteSpace:'nowrap',
    minHeight:48,
  },
  ghost: {
    background:'#0d1526',
    color:'#cbd5e1',
    padding:'10px 12px',
    borderRadius:10,
    fontWeight:700,
    border:'1px solid #243044',
    cursor:'pointer',
  },
  ghostDanger: {
    background:'#111827',
    color:'#f87171',
    padding:'10px 12px',
    borderRadius:10,
    fontWeight:800,
    border:'1px solid #7f1d1d',
    cursor:'pointer',
  },
  errorBox: {
    background:'#1b0e12',
    border:'1px solid #7f1d1d',
    color:'#fecaca',
    padding:12,
    borderRadius:10,
  },
  okBox: {
    background:'#0e1b17',
    border:'1px solid #14532d',
    color:'#bbf7d0',
    padding:12,
    borderRadius:10,
  },
  okInline: { color:'#86efac', marginLeft:12, fontSize:13 },

  /* Géneros */
  genreActions: {
    display:'flex',
    justifyContent:'space-between',
    alignItems:'center',
    gap:12,
    margin:'8px 0 12px',
    flexWrap:'wrap',
  },
  genreGrid: {
    display:'grid',
    gridTemplateColumns:'repeat(auto-fill, minmax(180px, 1fr))',
    gap:8,
  },
  accessGrid: {
    display:'grid',
    gridTemplateColumns:'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
    gap:10,
  },
  accessOption: (checked) => ({
    display:'flex',
    alignItems:'flex-start',
    gap:10,
    padding:'12px 14px',
    borderRadius:12,
    border:'1px solid ' + (checked ? '#00b9d1' : '#243044'),
    background: checked ? '#08222a' : '#0d1526',
    cursor:'pointer',
    userSelect:'none',
    fontSize:14,
  }),
  genreItem: (checked) => ({
    display:'flex',
    alignItems:'center',
    gap:8,
    padding:'8px 10px',
    borderRadius:10,
    border:'1px solid ' + (checked ? '#00b9d1' : '#243044'),
    background: checked ? '#08222a' : '#0d1526',
    cursor:'pointer',
    userSelect:'none',
    fontSize:14,
  }),
  chipsWrap: {
    display:'flex',
    flexWrap:'wrap',
    gap:8,
    marginBottom:8,
  },
  chip: {
    border:'1px solid #00b9d1',
    background:'#08222a',
    color:'#c3f3fb',
    padding:'6px 10px',
    borderRadius:999,
    fontSize:13,
    cursor:'pointer',
  },
  chipX: { marginLeft:6, opacity:.8 },

  /* Imagen */
  fileLabel: {
    display:'inline-flex',
    alignItems:'center',
    gap:8,
    background:'#0d1526',
    border:'1px solid #243044',
    color:'#cbd5e1',
    padding:'12px 14px',
    borderRadius:12,
    fontWeight:800,
    cursor:'pointer',
    width:'fit-content',
  },

  /* Galería */
  galleryGrid: {
    display:'grid',
    gridTemplateColumns:'repeat(auto-fill, minmax(140px, 1fr))',
    gap:12,
    marginTop:8,
  },
  photoCell: {
    position:'relative',
    border:'1px solid #243044',
    borderRadius:10,
    overflow:'hidden',
    height:140,
    display:'flex',
    alignItems:'center',
    justifyContent:'center',
    background:'#0b1220'
  },
  photoImg: { width:'100%', height:'100%', objectFit:'cover' },
  deleteBtn: (disabled) => ({
    position:'absolute',
    top:6,
    right:6,
    padding:'6px 8px',
    borderRadius:8,
    border:'1px solid #ef4444',
    background: disabled ? '#1f2937' : '#111827',
    color:'#ef4444',
    fontWeight:700,
    cursor: disabled ? 'not-allowed' : 'pointer'
  }),

  footer: {
    display:'flex',
    alignItems:'center',
    gap:12,
    justifyContent:'flex-end',
    marginTop:6,
    padding:'14px 0 6px',
  },
};

// lib/eventPayload.js
// Estado del formulario del evento <-> cuerpo del POST/PUT /api/events.
// La validación y el payload son los MISMOS que tenía EventForm antes del
// rediseño (fase 2B): misma comprobación, mismos campos y en el mismo orden.
// La prueba del payload (crear y editar con los 3 tipos de acceso, tandas,
// edad y lista) compara el antes y el después.

import { validateTiers, serializeTiers } from '@/components/TicketTiersEditor';
import { parsePriceInput } from '@/lib/price';
import { initialAccessType, initialCapacityInput, initialMinAge } from '@/lib/eventAccess';
import { toLocalInputValue, localToISO } from '@/lib/datetimeLocal';

/** Estado inicial del formulario a partir del evento (o vacío al crear). */
export function initialEventForm(initial, mode) {
  const initialStart = initial?.startAtISO || initial?.startAt || initial?.dateISO || initial?.date || null;
  const initialEnd = initial?.endAtISO || initial?.endAt || null;
  const tiers = Array.isArray(initial?.ticketTiers) ? initial.ticketTiers : [];
  return {
    title: initial?.title || '',
    description: initial?.description || '',
    street: initial?.street || initial?._raw?.street || '',
    city: initial?.city || initial?._raw?.city || '',
    postalCode: initial?.postalCode || initial?._raw?.postalCode || '',
    startAt: toLocalInputValue(initialStart),
    endAt: toLocalInputValue(initialEnd),
    categories: Array.isArray(initial?.categories) ? initial.categories.map(String) : [],
    otherCats: '', // extra por comas
    dressCode: initial?.dressCode || '',
    // Edad mínima (minAge: 16 | 18 | 21; sin valor = 18)
    minAge: initialMinAge(initial),
    price: initial?.price ?? '',
    // Tipo de acceso y aforo (0 / vacío = sin límite)
    accessType: initialAccessType(initial, mode),
    capacity: initialCapacityInput(initial),
    // Tipos de entrada / tandas
    useTiers: tiers.length > 0,
    tiers: initial?.ticketTiers || [],
  };
}

/** Categorías seleccionadas + «Otras categorías» (separadas por comas), sin repetir. */
export function mergedCategories(form) {
  const base = new Set((form.categories || []).map(String));
  if (form.otherCats.trim()) {
    form.otherCats.split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((s) => base.add(s));
  }
  return Array.from(base);
}

/**
 * Valida y construye el cuerpo del POST/PUT.
 * hadTiers: el evento guardado tiene tandas (si se dejan de usar, se envía ticketTiers: []).
 * -> { error } o { payload }
 */
export function buildEventPayload(form, { hadTiers }) {
  const { title, description, startAt, endAt, street, city, postalCode, dressCode, minAge, price, accessType, capacity, useTiers, tiers } = form;

  // Validación mínima
  const startISO = localToISO(startAt);
  const endISO = localToISO(endAt);
  if (!startISO || !endISO) return { error: 'Introduce fechas de inicio y fin válidas.' };
  if (new Date(endISO) < new Date(startISO)) return { error: 'La fecha de fin no puede ser anterior al inicio.' };
  if (!title.trim()) return { error: 'El título es obligatorio.' };

  // Normaliza números (parsePriceInput: ver lib/price.js)
  const priceNum = parsePriceInput(price);

  // Aforo: obligatorio en "Gratis con aforo"; opcional en pago (vacío = sin límite).
  const capacityNum = capacity === '' ? 0 : Number(capacity);
  if (capacity !== '' && (!Number.isInteger(capacityNum) || capacityNum < 0)) {
    return { error: 'El aforo debe ser un número entero (sin decimales).' };
  }
  if (accessType === 'free_limited' && capacityNum <= 0) {
    return { error: 'Falta el aforo: indica cuántas plazas hay.' };
  }

  const paidWithTiers = accessType === 'paid' && useTiers;
  if (paidWithTiers) {
    const tiersError = validateTiers(tiers);
    if (tiersError) return { error: tiersError };
    const prices = tiers.filter((t) => t.active !== false).map((t) => parsePriceInput(t.priceEUR) || 0);
    if (!prices.some((p) => p > 0)) return { error: 'Un evento de pago necesita al menos una tanda con precio mayor que 0.' };
    if (tiers.some((t) => (parsePriceInput(t.priceEUR) || 0) === 0)) {
      return { error: 'No se pueden mezclar tandas gratis y de pago en el mismo evento.' };
    }
  } else if (accessType === 'paid') {
    if (price !== '' && priceNum === null) return { error: 'El precio no es válido. Usa un número como 12,50.' };
    if (priceNum === null || priceNum <= 0) return { error: 'Un evento de pago necesita un precio mayor que 0.' };
    if (priceNum > 999999) return { error: 'El precio es demasiado alto.' };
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
    categories: mergedCategories(form),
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

  return { payload };
}

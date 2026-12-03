// lib/promoterUtils.js
// Utilidades de promotores sin llamadas a la API: modalidades de pago,
// validación (las mismas reglas que routes/promoterRoutes.js del backend),
// enlace de WhatsApp y copiar al portapapeles.

import { formatEUR, parsePriceInput } from '@/lib/price';

export const PROMOTER_CODE_RE = /^[A-Z0-9]{3,16}$/;
const PHONE_RE = /^[+\d\s().-]+$/;
export const NAME_MAX = 100;
export const PHONE_MAX = 30;
export const NOTES_MAX = 1000;

export const PAYOUT_OPTIONS = [
  { value: 'per_scan', label: '€ por persona escaneada', unit: '€', help: 'Se paga por cada persona de su lista que entra.' },
  { value: 'fixed_night', label: '€ fijos por noche', unit: '€', help: 'Un importe fijo si entra al menos una persona de su lista.' },
  { value: 'percent', label: '% de lo recaudado', unit: '%', help: 'Porcentaje de lo recaudado por su lista. Solo cuenta en listas de pago: en listas gratis sale 0 €.' },
  { value: 'none', label: 'Sin cálculo', unit: '', help: 'Solo se muestran las cifras; no se calcula ningún importe.' },
];

const PAYOUT_TYPES = PAYOUT_OPTIONS.map((o) => o.value);

/** Código escrito por el usuario: mayúsculas y sin espacios. */
export function sanitizeCodeInput(v) {
  return String(v ?? '').toUpperCase().replace(/\s+/g, '').slice(0, 16);
}

function formatPercent(n) {
  return `${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 }).format(Number(n) || 0)} %`;
}

/** "2 € por persona escaneada", "50 € fijos por noche", "10 % de lo recaudado", "Sin cálculo" */
export function describePayout(payoutType, payoutAmount) {
  const amount = Number(payoutAmount) || 0;
  switch (payoutType) {
    case 'per_scan':
      return `${formatEUR(amount)} por persona escaneada`;
    case 'fixed_night':
      return `${formatEUR(amount)} fijos por noche`;
    case 'percent':
      return `${formatPercent(amount)} de lo recaudado`;
    default:
      return 'Sin cálculo';
  }
}

/** Versión corta para tablas. */
export function describePayoutShort(payoutType, payoutAmount) {
  const amount = Number(payoutAmount) || 0;
  switch (payoutType) {
    case 'per_scan':
      return `${formatEUR(amount)} / persona`;
    case 'fixed_night':
      return `${formatEUR(amount)} / noche`;
    case 'percent':
      return formatPercent(amount);
    default:
      return 'Sin cálculo';
  }
}

/** Estado del formulario a partir de un promotor (o vacío para el alta). */
export function promoterToForm(p) {
  const payoutType = PAYOUT_TYPES.includes(p?.payoutType) ? p.payoutType : 'none';
  const amount = Number(p?.payoutAmount);
  return {
    name: p?.name || '',
    phone: p?.phone || '',
    code: p?.code || '',
    active: p ? p.active !== false : true,
    payoutType,
    payoutAmount: payoutType !== 'none' && Number.isFinite(amount) ? String(amount).replace('.', ',') : '',
    notes: p?.notes || '',
  };
}

/** Devuelve { field: mensaje } con los errores (vacío si es válido). */
export function validatePromoterForm(form, { mode = 'create' } = {}) {
  const errors = {};
  const name = form.name.trim();
  if (!name) errors.name = 'El nombre es obligatorio.';
  else if (name.length > NAME_MAX) errors.name = `Máximo ${NAME_MAX} caracteres.`;

  const phone = form.phone.trim();
  if (phone && (phone.length > PHONE_MAX || !PHONE_RE.test(phone))) {
    errors.phone = 'Teléfono no válido. Usa números, espacios y el prefijo con +.';
  }

  const code = form.code.trim();
  if (code || mode === 'edit') {
    if (!PROMOTER_CODE_RE.test(code)) errors.code = 'De 3 a 16 letras (A-Z) o números, sin espacios ni acentos.';
  }

  if (!PAYOUT_TYPES.includes(form.payoutType)) {
    errors.payoutType = 'Elige cómo se le paga.';
  } else if (form.payoutType !== 'none') {
    const n = parsePriceInput(form.payoutAmount);
    if (n === null) errors.payoutAmount = 'Indica un importe válido, por ejemplo 2 o 2,50.';
    else if (form.payoutType === 'percent' && n > 100) errors.payoutAmount = 'El porcentaje va de 0 a 100.';
    else if (n > 999999) errors.payoutAmount = 'El importe es demasiado alto.';
  }

  if (form.notes.length > NOTES_MAX) errors.notes = `Máximo ${NOTES_MAX} caracteres.`;
  return errors;
}

/**
 * Body para POST/PATCH. En edición, el código solo se envía si ha cambiado
 * (así un promotor con entradas puede editarse sin tocar su código).
 */
export function serializePromoterForm(form, { mode = 'create', original = null } = {}) {
  const body = {
    name: form.name.trim(),
    phone: form.phone.trim(),
    active: !!form.active,
    payoutType: form.payoutType,
    payoutAmount: form.payoutType === 'none' ? 0 : parsePriceInput(form.payoutAmount) ?? 0,
    notes: form.notes,
  };
  const code = form.code.trim();
  if (mode === 'create') {
    if (code) body.code = code;
  } else if (code !== (original?.code || '')) {
    body.code = code;
  }
  return body;
}

/* --------------------------- Enlace y WhatsApp --------------------------- */

export function whatsappText(p) {
  return `Hola ${p?.name || ''}! Este es tu enlace de NightVibe para que tu gente se apunte a tus listas: ${p?.publicUrl || ''} · Tu código: ${p?.code || ''}`;
}

/** wa.me con el teléfono solo en dígitos; sin teléfono, wa.me/?text= (elige contacto). */
export function whatsappUrl(p) {
  const digits = String(p?.phone || '').replace(/\D/g, '');
  const text = encodeURIComponent(whatsappText(p));
  return digits ? `https://wa.me/${digits}?text=${text}` : `https://wa.me/?text=${text}`;
}

/** Copia texto al portapapeles. -> true si se ha copiado. */
export async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // probamos el método antiguo
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

// lib/photoAi.js
// Revisión de fotos con IA, tal como la devuelve GET /api/events/:id/photos/moderation.
//
// Decisiones que la IA toma sola (reviewSource 'ai'), en TODAS las fotos:
//  - de misión: ¿cumple la misión? Normales (sin misión): ¿encaja en NightVibe?
//    (personas en ambiente de fiesta). Mismas reglas para las dos:
//  - aprueba sola con confianza >= 90 %               -> validationResult 'ai_matched'
//  - rechaza sola si no cumple / no encaja con >= 85 % -> 'ai_not_matched'
//  - bloquea contenido no permitido y borra el archivo -> 'ai_blocked'
// El resto queda pendiente para el club (reviewSource 'club' cuando decide).
// El club puede rectificar cualquier decisión de la IA salvo los bloqueos.

export const AI_STATUS = {
  approved:     { label: 'IA: cumple',          badge: 'nv-badge-success' },
  rejected:     { label: 'IA: no cumple',       badge: 'nv-badge-danger' },
  needs_review: { label: 'IA: dudosa, revisar', badge: 'nv-badge-warn' },
  not_run:      { label: 'IA: sin revisar',     badge: 'nv-badge-neutral' },
};

/** Foto de misión (trae missionId o validatedForMissionId); si no, es una foto normal. */
export function isMissionPhoto(photo) {
  return Boolean(photo?.missionId || photo?.validatedForMissionId);
}

// Etiqueta según el tipo de foto: misión (cumple / no cumple la misión) o normal (encaja / no encaja).
const KIND_LABEL = {
  mission: { approved: 'IA: cumple la misión', rejected: 'IA: no cumple la misión' },
  normal:  { approved: 'IA: encaja', rejected: 'IA: no encaja' },
};

/** «IA: no encaja», «IA: no cumple la misión», «IA: bloqueada», «IA: dudosa, revisar»… */
export function aiStatusLabel(photo) {
  if (isAiBlocked(photo)) return 'IA: bloqueada';
  const status = getAiStatus(photo);
  return KIND_LABEL[isMissionPhoto(photo) ? 'mission' : 'normal'][status] || AI_STATUS[status].label;
}

/** «87 %» (para la tarjeta), o '' si no hay confianza. */
export function formatAiPercent(value) {
  const n = Number(value);
  if (value == null || value === '' || !Number.isFinite(n)) return '';
  return `${Math.round(Math.min(Math.max(n, 0), 1) * 100)} %`;
}

/** Explicación del rechazo de la IA en el visor (o '' si no la rechazó la IA). */
export function aiRejectedExplanation(photo) {
  if (photo?.validationResult !== 'ai_not_matched') return '';
  return isMissionPhoto(photo)
    ? 'La IA la rechazó por no cumplir la misión. Si crees que se ha equivocado, puedes aprobarla.'
    : 'La IA la rechazó porque no encaja en NightVibe (se necesitan personas en ambiente de fiesta). Si crees que se ha equivocado, puedes aprobarla.';
}

export function getAiStatus(photo) {
  const s = String(photo?.aiStatus || 'not_run');
  return Object.prototype.hasOwnProperty.call(AI_STATUS, s) ? s : 'not_run';
}

// Bloqueada por moderación de contenido: el archivo ya no existe y no hay nada que decidir.
export function isAiBlocked(photo) {
  return photo?.validationResult === 'ai_blocked';
}

// Rechazada y con el archivo ya borrado (GET /photos/moderation -> fileDeleted):
// no hay imagen que pedir ni foto que aprobar (aprobar -> 409 photo_file_deleted).
export function isFileDeleted(photo) {
  return photo?.fileDeleted === true;
}

/** Mensaje del 409 photo_file_deleted al aprobar. */
export const FILE_DELETED_APPROVE_MESSAGE =
  'No se puede aprobar: esta foto se rechazó y su imagen ya se ha borrado. El usuario tendría que subirla de nuevo.';

// Fotos en las que el club debe fijarse: la IA duda o aún no la ha revisado.
export function needsClubReview(photo) {
  const s = getAiStatus(photo);
  return s === 'needs_review' || s === 'not_run';
}

export function formatAiConfidence(value) {
  const n = Number(value);
  if (value == null || value === '' || !Number.isFinite(n)) return '';
  const pct = Math.round(Math.min(Math.max(n, 0), 1) * 100);
  return `${pct}% de confianza`;
}

export function isAiApproved(photo) {
  return (
    photo?.status === 'approved' &&
    (photo?.reviewSource === 'ai' || (photo?.reviewSource == null && photo?.validationResult === 'ai_matched'))
  );
}

// Estado de la decisión, distinguiendo quién la tomó. Sin reviewSource (fotos anteriores
// a este cambio) no se atribuye.
export function photoStatusLabel(photo) {
  if (photo?.status === 'approved') {
    if (isAiApproved(photo)) return 'Aprobada automáticamente por la IA';
    if (photo?.reviewSource === 'club') return 'Aprobada por el local';
    return 'Aprobada';
  }
  if (photo?.status === 'rejected') {
    if (isAiBlocked(photo)) return 'Bloqueada por la IA';
    if (photo?.validationResult === 'ai_not_matched') return 'Rechazada por la IA';
    return 'Rechazada por el club';
  }
  return 'Pendiente';
}

const REVIEW_PRIORITY = { needs_review: 0, not_run: 1 };

const uploadedTime = (photo) => {
  const t = photo?.uploadedAt ? new Date(photo.uploadedAt).getTime() : 0;
  return Number.isFinite(t) ? t : 0;
};

// Primero las dudosas, luego las no revisadas, después el resto; dentro de cada grupo,
// las más recientes primero.
export function sortPhotosForReview(photos) {
  return [...photos].sort((a, b) => {
    const pa = REVIEW_PRIORITY[getAiStatus(a)] ?? 2;
    const pb = REVIEW_PRIORITY[getAiStatus(b)] ?? 2;
    if (pa !== pb) return pa - pb;
    return uploadedTime(b) - uploadedTime(a);
  });
}

// Aprobadas por la IA en los últimos `days` días (por fecha de la decisión).
export function countAiApprovedSince(photos, days = 7, now = Date.now()) {
  const since = now - days * 24 * 60 * 60 * 1000;
  return (photos || []).filter((photo) => {
    if (!isAiApproved(photo)) return false;
    const t = new Date(photo.reviewedAt || photo.aiCheckedAt || 0).getTime();
    return Number.isFinite(t) && t >= since;
  }).length;
}

// Umbrales del backend (utils/photoReview.js y utils/rejectedPhotos.js): aprobar
// PHOTO_REVIEW_AUTO_APPROVE_MIN (0.90), rechazar MIN_REJECT_CONFIDENCE (0.85) y
// PHOTO_REJECTED_AI_GRACE_DAYS (7). Si cambian allí, cambiar aquí.
export const AI_REVIEW_POINTS = [
  'La IA revisa todas las fotos.',
  'Misiones: aprueba sola si cumple con un 90 % de seguridad o más, rechaza sola si no cumple con un 85 % o más y, si duda, la deja para ti.',
  'Fotos normales: igual, con el criterio «personas en ambiente de fiesta».',
  'Bloquea siempre el contenido no permitido.',
  'Las rechazadas por la IA se pueden aprobar durante 7 días.',
];
export const AI_REVIEW_NOTICE = AI_REVIEW_POINTS.join(' ');

// Junto al botón de rechazar una foto ya aprobada: qué pasa de verdad con la misión.
export const REJECT_APPROVED_NOTE =
  'El avance de la misión que ya se sumó no se resta al rechazarla.';

// Misión de una foto subida por un asistente y cuerpo de la decisión del club
// (aprobar/rechazar). Trasladado sin cambios de la antigua página /content para
// que la pestaña Fotos de la ficha y /content envíen lo mismo al backend.

export const CONTENT_MISSION_OPTIONS = [
  { type: 'approved_event_photo', label: 'Foto aprobada del evento', description: 'La foto es válida como contenido general aprobado del evento.' },
  { type: 'theme_photo', label: 'Foto temática', description: 'La foto cumple una temática concreta del evento o de la sala.' },
  { type: 'photocall_photo', label: 'Foto en photocall', description: 'La foto ha sido tomada en el photocall o punto visual definido.' },
  { type: 'group_photo_with_followed', label: 'Foto de grupo válida', description: 'La foto muestra el contenido grupal requerido por la misión.' },
  { type: 'show_prizes_photo', label: 'Foto mostrando premio', description: 'La foto demuestra correctamente la misión relacionada con premios.' },
];

export function getMissionMeta(type) {
  return CONTENT_MISSION_OPTIONS.find((item) => item.type === type) || CONTENT_MISSION_OPTIONS[0];
}

const text = (v) => (v && String(v).trim() ? String(v).trim() : '');

export function getPhotoMissionType(photo) {
  return (
    photo?.targetMissionType ||
    photo?.targetMission?.type ||
    photo?.targetMission?.missionType ||
    photo?.missionType ||
    photo?.mission?.type ||
    photo?.mission?.missionType ||
    'approved_event_photo'
  );
}

export function getPhotoMissionTitle(photo) {
  return (
    text(photo?.targetMissionTitle) ||
    text(photo?.missionTitle) ||
    text(photo?.mission?.title) ||
    text(photo?.targetMission?.title) ||
    getMissionMeta(getPhotoMissionType(photo))?.label ||
    'Foto aprobada del evento'
  );
}

export function getPhotoMissionDescription(photo) {
  return (
    text(photo?.targetMissionDescription) ||
    text(photo?.missionDescription) ||
    text(photo?.mission?.description) ||
    text(photo?.targetMission?.description) ||
    getMissionMeta(getPhotoMissionType(photo))?.description ||
    'La foto se validará como contenido general aprobado del evento.'
  );
}

function numberOrNull(raw) {
  if (raw == null || raw === '') return null;
  const value = Number(raw);
  return Number.isNaN(value) ? null : value;
}

export function getPhotoMissionTarget(photo) {
  return numberOrNull(photo?.targetMissionTarget ?? photo?.missionTarget ?? photo?.mission?.target ?? photo?.targetMission?.target ?? null);
}

export function getPhotoMissionCurrent(photo) {
  return numberOrNull(photo?.targetMissionCurrent ?? photo?.missionCurrent ?? photo?.mission?.current ?? photo?.targetMission?.current ?? null);
}

export function getPhotoLevelNumber(photo) {
  return numberOrNull(
    photo?.targetLevelNumber ?? photo?.levelNumber ?? photo?.mission?.levelNumber ?? photo?.level?.levelNumber ?? photo?.targetMission?.levelNumber ?? null,
  );
}

export function getPhotoMissionId(photo) {
  return (
    photo?.targetMissionId ||
    photo?.missionId ||
    photo?.mission?.missionId ||
    photo?.mission?.id ||
    photo?.targetMission?._id ||
    photo?.targetMission?.id ||
    null
  );
}

/** «Objetivo 3/5», o '' si la foto no trae avance. */
export function missionProgressLabel(photo) {
  const current = getPhotoMissionCurrent(photo);
  const target = getPhotoMissionTarget(photo);
  if (current == null && target == null) return '';
  return `Objetivo ${current ?? 0}/${target ?? '—'}`;
}

/** Cuerpo de POST …/photos/:photoId/approve|reject (el mismo que enviaba /content). */
export function photoDecisionBody(photo, action, reviewNote = '') {
  const missionType = getPhotoMissionType(photo) || 'approved_event_photo';
  const missionId = getPhotoMissionId(photo);
  const missionTitle = getPhotoMissionTitle(photo);
  return {
    reviewNote: reviewNote || '',
    missionType,
    missionId,
    missionTitle,
    validatedForMissionId: missionId,
    validatedForMissionType: missionType,
    validatedForMissionTitle: missionTitle,
    validatedForLevelNumber: getPhotoLevelNumber(photo),
    validationResult: action === 'approve' ? 'matched' : 'not_matched',
  };
}

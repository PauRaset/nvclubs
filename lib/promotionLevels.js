// Lectura y guardado de los niveles de promociones. Trasladado sin cambios de
// las antiguas páginas /promotions, /promotions/new y /promotions/[id] para que
// la lista y el editor (crear y editar) envíen exactamente lo mismo al backend:
//  - crear: GET de todos los niveles y PUT …/levels con [...actuales, nuevo];
//  - editar, pausar y activar: PUT …/levels/:n con { level } (conserva _id y
//    missionKey de cada misión; 409 si otra persona lo ha guardado antes);
//  - borrar: PUT …/levels con los demás niveles renumerados por orden.
import { getUser } from '@/lib/apiClient';
import { API_BASE } from '@/lib/apiBase';
import { photoCriteriaFields } from '@/lib/photoCriteria';
import {
  levelStatusValue,
  missionIdentityFields,
  missionValidationFields,
  rewardFromForm,
  rewardToForm,
} from '@/lib/promotionsCatalog';
import { minorFormFromLevel, minorRewardPayload } from '@/lib/minorRewards';

function getAuthHeaders() {
  if (typeof window === 'undefined') return {};
  const token =
    localStorage.getItem('token') ||
    localStorage.getItem('nv_token') ||
    localStorage.getItem('authToken') ||
    '';
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function apiJson(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: {
      ...(opts.headers || {}),
      ...getAuthHeaders(),
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
    credentials: 'include',
    cache: 'no-store',
  });

  const text = await res.text().catch(() => '');
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const message =
      (data && data.error) ||
      (data && data.message) ||
      (typeof data === 'string' && data) ||
      `Error (HTTP ${res.status})`;
    const err = new Error(message);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}

export function extractClubId() {
  const user = getUser?.() || null;
  return user?._id || user?.id || user?.clubId || user?.club?._id || user?.club?.id || '';
}

export const levelsUrl = (clubId) => `${API_BASE}/api/promotions/clubs/${clubId}/levels`;
export const levelUrl = (clubId, levelNumber) => `${levelsUrl(clubId)}/${levelNumber}`;

export const byLevelNumber = (a, b) => Number(a.levelNumber || 0) - Number(b.levelNumber || 0);

// ---------------------------------------------------------------------------
// Crear
// ---------------------------------------------------------------------------

// Misiones con las que empieza un nivel nuevo (las mismas que antes).
export function buildMissionFromTemplate(typeLabel, index = 1) {
  const map = {
    Asistencia: {
      type: 'attend_event',
      title: 'Asistir a eventos',
      details: 'El usuario deberá asistir al número de eventos indicado.',
      validationType: 'automatic',
      validation: 'Automática',
      unit: 'events',
      target: 1,
    },
    Contenido: {
      type: 'upload_event_photo',
      title: 'Subir contenido',
      details: 'El usuario deberá subir contenido válido relacionado con el evento.',
      validationType: 'manual',
      validation: 'Manual por el club',
      unit: 'photos',
      target: 1,
      // Mismo texto que DEFAULT_PHOTO_CRITERIA del backend (utils/photoMissions.js).
      photoCriteria: 'Una foto tomada dentro del local durante el evento, donde se vea el ambiente de la noche.',
    },
    Difusión: {
      type: 'share_event',
      title: 'Difundir el evento',
      details: 'El usuario deberá compartir el evento y generar interacción con su enlace.',
      validationType: 'link_tracking',
      validation: 'Tracking de enlace',
      unit: 'clicks',
      target: 5,
    },
    QR: {
      type: 'scan_qr',
      title: 'Escanear QR',
      details: 'El usuario deberá escanear el QR del local o del evento.',
      validationType: 'automatic',
      validation: 'Automática',
      unit: 'scans',
      target: 1,
    },
    'Misión especial': {
      type: 'stamps_competition',
      title: 'Completar misión especial',
      details: 'Define una misión especial personalizada para este nivel.',
      validationType: 'hybrid',
      validation: 'Híbrida',
      unit: 'photos',
      target: 1,
      // Competición de sellos es misión de foto: el backend exige criterio.
      photoCriteria: 'Una foto de la cara de la persona donde se vean claramente los sellos conseguidos durante el evento.',
    },
  };

  const base = map[typeLabel] || map['Misión especial'];
  return {
    id: `mission-${Date.now()}-${index}`,
    type: base.type,
    typeLabel,
    title: base.title,
    details: base.details,
    description: base.details,
    validationType: base.validationType,
    validation: base.validation,
    unit: base.unit,
    target: String(base.target),
    params: {},
    order: index,
    active: true,
    photoCriteria: base.photoCriteria || '',
    photoCriteriaExclude: base.photoCriteriaExclude || '',
  };
}

/** Primer número de nivel libre (1, 2, …). */
export function nextFreeLevelNumber(currentLevels) {
  const usedNumbers = currentLevels
    .map((level) => Number(level.levelNumber || 0))
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);
  let nextLevelNumber = 1;
  while (usedNumbers.includes(nextLevelNumber)) nextLevelNumber += 1;
  return nextLevelNumber;
}

/** Nivel nuevo tal como lo enviaba /promotions/new. */
export function buildNewLevel(currentLevels, { title, description, difficulty = 'medium', rewardForm, minorForm, status, missions }) {
  const nextLevelNumber = nextFreeLevelNumber(currentLevels);
  return {
    levelNumber: nextLevelNumber,
    order: currentLevels.length + 1,
    title: title.trim() || `Nivel ${nextLevelNumber}`,
    description: description.trim(),
    difficulty,
    reward: rewardFromForm(rewardForm, { description: '', active: true }),
    ...minorRewardPayload(minorForm),
    status,
    active: status === 'active',
    visibleInApp: true,
    version: 1,
    missions: missions.map((mission, idx) => ({
      type: mission.type,
      title: (mission.title || '').trim(),
      description: (mission.details || '').trim(),
      target: Number(mission.target),
      unit: String(mission.unit || '').trim(),
      params: mission.params && typeof mission.params === 'object' ? mission.params : {},
      // La validación depende del tipo (ver missionValidationFields)
      ...missionValidationFields(mission),
      order: idx + 1,
      active: mission.active !== false,
      ...photoCriteriaFields(mission),
    })),
  };
}

// ---------------------------------------------------------------------------
// Editar (y pausar/activar)
// ---------------------------------------------------------------------------

export function normalizeLevelForEditor(level) {
  if (!level) return null;
  return {
    ...level,
    reward:
      typeof level.reward === 'object' && level.reward !== null
        ? level.reward
        : { title: '', description: '', type: 'custom', value: {}, active: true },
    missions: Array.isArray(level.missions)
      ? [...level.missions]
          .sort((a, b) => Number(a.order || 0) - Number(b.order || 0))
          .map((mission, index) => ({
            ...mission,
            id: mission.id || mission._id || `mission-${index + 1}`,
            details: mission.description || '',
            // Texto mientras se edita: puede quedar vacío sin saltar a 1.
            target: String(Number.isFinite(Number(mission.target)) && Number(mission.target) > 0 ? mission.target : 1),
          }))
      : [],
  };
}

/** Formulario del editor a partir de un nivel ya normalizado. */
export function levelFormFromLevel(level, rewardTypes) {
  return {
    title: level.title || '',
    rewardForm: rewardToForm(level.reward, rewardTypes),
    description: level.description || '',
    status: levelStatusValue(level.status),
    minorForm: minorFormFromLevel(level),
    missions: level.missions || [],
  };
}

export function serializeLevelForSave(level, form) {
  return {
    levelNumber: Number(level.levelNumber),
    order: Number(level.order || level.levelNumber),
    title: form.title.trim(),
    description: form.description.trim(),
    difficulty: level.difficulty || 'medium',
    reward: rewardFromForm(form.rewardForm, level.reward),
    status: form.status,
    active: form.status === 'active',
    visibleInApp: typeof level.visibleInApp === 'boolean' ? level.visibleInApp : true,
    // Premio para menores: { minorReward: {title, description} | null, minorsAllowed }
    ...minorRewardPayload(form.minorForm),
    version: Number(level.version || 1),
    missions: (form.missions || []).map((mission, idx) => ({
      // _id y missionKey: el progreso de los clientes y sus fotos dependen de ellos.
      // Las misiones creadas en el editor llevan un id local ("mission-…"), que no se envía.
      ...missionIdentityFields(mission),
      type: mission.type,
      title: (mission.title || '').trim(),
      description: (mission.details || '').trim(),
      target: Number(mission.target),
      unit: String(mission.unit || '').trim(),
      params: mission.params && typeof mission.params === 'object' ? mission.params : {},
      // La validación depende del tipo (ver missionValidationFields)
      ...missionValidationFields(mission),
      // El orden de la lista es el orden de las misiones
      order: idx + 1,
      active: typeof mission.active === 'boolean' ? mission.active : true,
      ...photoCriteriaFields(mission),
    })),
  };
}

/**
 * Lo mismo que enviaba el editor al cambiar solo «Estado» y guardar: el nivel
 * tal como se cargó, con el estado nuevo.
 */
export function levelWithStatus(rawLevel, status, rewardTypes) {
  const level = normalizeLevelForEditor(rawLevel);
  return serializeLevelForSave(level, { ...levelFormFromLevel(level, rewardTypes), status });
}

// ---------------------------------------------------------------------------
// Borrar
// ---------------------------------------------------------------------------

/** Los niveles que quedan al borrar uno, tal como los enviaba la lista. */
export function levelsAfterDelete(levels, levelNumber) {
  return levels
    .filter((level) => Number(level.levelNumber) !== Number(levelNumber))
    // Por número de nivel: así `order` vuelve a coincidir con `levelNumber`.
    .sort((a, b) => Number(a.levelNumber || 0) - Number(b.levelNumber || 0))
    .map((level, idx) => ({
      levelNumber: Number(level.levelNumber),
      order: idx + 1,
      title: level.title || `Nivel ${idx + 1}`,
      description: level.description || '',
      difficulty: level.difficulty || 'medium',
      reward: {
        type: level.reward?.type || 'custom',
        title: level.reward?.title || '',
        description: level.reward?.description || '',
        value:
          typeof level.reward?.value === 'number'
            ? level.reward.value
            : (typeof level.reward?.value === 'string' && level.reward.value.trim() !== '' && !Number.isNaN(Number(level.reward.value)))
              ? Number(level.reward.value)
              : null,
        active: level.reward?.active !== false,
      },
      status: level.status || (level.active ? 'active' : 'paused') || 'draft',
      active: typeof level.active === 'boolean' ? level.active : level.status === 'active',
      visibleInApp: level.visibleInApp !== false,
      version: Number(level.version || 1),
      missions: Array.isArray(level.missions)
        ? level.missions.map((mission, missionIdx) => ({
            type: mission.type || 'stamps_competition',
            title: mission.title || `Misión ${missionIdx + 1}`,
            description: mission.description || '',
            target: Number.isFinite(Number(mission.target)) ? Number(mission.target) : 1,
            unit: mission.unit || '',
            params: mission.params && typeof mission.params === 'object' ? mission.params : {},
            validationType:
              mission.validationType || (mission.requiresApproval ? 'manual' : 'automatic') || 'automatic',
            requiresApproval:
              typeof mission.requiresApproval === 'boolean'
                ? mission.requiresApproval
                : mission.validationType === 'manual',
            order: Number.isFinite(Number(mission.order)) ? Number(mission.order) : missionIdx + 1,
            ...missionIdentityFields(mission),
            active: mission.active !== false,
            ...photoCriteriaFields(mission),
          }))
        : [],
    }));
}

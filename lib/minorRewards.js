// lib/minorRewards.js
// Premio para menores de 18 en los niveles de promociones.
// Contrato del backend (PUT /api/promotions/clubs/:clubId/levels[/:n]):
//   - minorReward: { title (1-80), description (hasta 300) } o null
//   - minorsAllowed: true si el premio normal ya es apto para menores
//   Si no se envían, se conservan. Con los dos, el menor recibe minorReward.
//   Sin ninguno, el menor completa el nivel pero no recibe premio.

export const MINOR_REWARD_TITLE_MAX = 80;
export const MINOR_REWARD_DESCRIPTION_MAX = 300;

export const MINOR_REWARD_ERRORS = [
  'invalid_minor_reward',
  'minor_reward_title_required',
  'minor_reward_title_too_long',
  'minor_reward_description_too_long',
];

export const MINORS_NO_REWARD_TEXT = 'Los menores podrán completar este nivel, pero no recibirán premio.';

// Propuestas sin alcohol, por nivel (el 1.º recibe la 1.ª, etc.; después se repiten).
export const MINOR_REWARD_TEMPLATES = [
  { title: 'Refresco o mocktail gratis', description: 'Un refresco o un cóctel sin alcohol a elegir, invita la casa.' },
  { title: 'Acceso sin cola', description: 'En tu próxima visita entras sin hacer cola.' },
  { title: 'Foto en el photocall', description: 'Una foto en nuestro photocall para que te la lleves de recuerdo.' },
  { title: 'Plaza en lista para ti y un amigo', description: 'Tú y un amigo entráis en lista en la próxima fiesta apta para vuestra edad.' },
  { title: 'Camiseta o merchandising del club', description: 'Una camiseta u otro artículo de merchandising del club.' },
  { title: 'Entrada gratis para la próxima fiesta', description: 'Una entrada gratis para la próxima fiesta apta para tu edad.' },
];

export function minorRewardTemplate(levelNumber) {
  const n = Number(levelNumber);
  const idx = Number.isInteger(n) && n > 0 ? (n - 1) % MINOR_REWARD_TEMPLATES.length : 0;
  return { ...MINOR_REWARD_TEMPLATES[idx] };
}

/** Formulario { title, description, minorsAllowed } a partir de un nivel del backend. */
export function minorFormFromLevel(level) {
  const mr = level?.minorReward && typeof level.minorReward === 'object' ? level.minorReward : null;
  return {
    title: mr?.title || '',
    description: mr?.description || '',
    minorsAllowed: level?.minorsAllowed === true,
  };
}

/** 'minor' (tiene premio para menores) | 'standard' (el normal es apto) | 'none' */
export function minorRewardStatus(form) {
  if (String(form?.title || '').trim()) return 'minor';
  if (form?.minorsAllowed === true) return 'standard';
  return 'none';
}

/** Problema del formulario (mismos límites que el backend), o '' si está bien. */
export function validateMinorRewardForm(form) {
  const title = String(form?.title || '').trim();
  const description = String(form?.description || '').trim();
  if (!title && description) return 'Escribe el título del premio para menores (o borra la descripción).';
  if (title.length > MINOR_REWARD_TITLE_MAX) {
    return `El título del premio para menores no puede pasar de ${MINOR_REWARD_TITLE_MAX} caracteres.`;
  }
  if (description.length > MINOR_REWARD_DESCRIPTION_MAX) {
    return `La descripción del premio para menores no puede pasar de ${MINOR_REWARD_DESCRIPTION_MAX} caracteres.`;
  }
  return '';
}

/** Campos que se envían al backend. Sin título, minorReward: null (se quita). */
export function minorRewardPayload(form) {
  const title = String(form?.title || '').trim();
  const description = String(form?.description || '').trim();
  return {
    minorReward: title ? { title, description } : null,
    minorsAllowed: form?.minorsAllowed === true,
  };
}

export function isMinorRewardError(err) {
  return MINOR_REWARD_ERRORS.includes(err?.data?.error);
}

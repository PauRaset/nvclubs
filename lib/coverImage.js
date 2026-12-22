// lib/coverImage.js
// Portada del evento: el recorte que se sube es exactamente el que enseña la
// vista previa «Así se verá en la app» (.nv-cover: 16:9, object-fit: cover,
// centrado), a la mayor resolución que permita la foto original (hasta 1920 px
// de ancho, sin ampliar nunca).

export const COVER_RATIO = 16 / 9;
export const COVER_MAX_WIDTH = 1920;
export const COVER_JPEG_QUALITY = 0.92;

/**
 * Zona de la foto original (en píxeles reales, naturalWidth × naturalHeight)
 * que se ve en una caja 16:9 con object-fit: cover centrado.
 */
export function coverCropRect(w, h, ratio = COVER_RATIO) {
  if (!(w > 0) || !(h > 0)) return null;
  if (w / h > ratio) {
    // Más ancha que 16:9: alto completo, se recortan los lados por igual.
    const sw = h * ratio;
    return { sx: (w - sw) / 2, sy: 0, sw, sh: h };
  }
  // Más alta que 16:9: ancho completo, se recortan arriba y abajo por igual.
  const sh = w / ratio;
  return { sx: 0, sy: (h - sh) / 2, sw: w, sh };
}

/** Tamaño del archivo que se sube: el del recorte, como mucho 1920 de ancho. */
export function coverOutputSize(cropWidth, { maxWidth = COVER_MAX_WIDTH, ratio = COVER_RATIO } = {}) {
  const width = Math.max(1, Math.round(Math.min(cropWidth, maxWidth)));
  return { width, height: Math.max(1, Math.round(width / ratio)) };
}

// Decodifica la foto con la orientación EXIF aplicada (fotos de móvil), igual
// que la muestra el <img> de la vista previa.
async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // formato que createImageBitmap no lee: se prueba con <img>
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const sizeOf = (src) => ({ w: src.naturalWidth || src.width, h: src.naturalHeight || src.height });

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return { c, ctx };
}

/**
 * Foto elegida -> File JPEG 16:9 con el mismo encuadre que la vista previa.
 * Si hay que reducir mucho (p. ej. 4000 px -> 1920), se reduce por mitades
 * para que no salga dentada.
 */
export async function cropCoverImage(file) {
  const src = await decode(file);
  const { w, h } = sizeOf(src);
  const rect = coverCropRect(w, h);
  if (!rect) throw new Error('No se ha podido leer la imagen de la portada.');
  const out = coverOutputSize(rect.sw);

  // Primer paso: el recorte, a lo sumo al doble del tamaño final.
  let cw = rect.sw;
  let ch = rect.sh;
  while (cw / 2 >= out.width * 2) { cw /= 2; ch /= 2; }
  let step = canvasOf(Math.round(cw), Math.round(ch));
  step.ctx.drawImage(src, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, step.c.width, step.c.height);
  if (typeof src.close === 'function') src.close();

  // Mitades hasta el tamaño final.
  while (step.c.width / 2 >= out.width) {
    const next = canvasOf(Math.round(step.c.width / 2), Math.round(step.c.height / 2));
    next.ctx.drawImage(step.c, 0, 0, next.c.width, next.c.height);
    step = next;
  }
  const final = canvasOf(out.width, out.height);
  final.ctx.fillStyle = '#000';
  final.ctx.fillRect(0, 0, out.width, out.height); // PNG con transparencia -> fondo negro, no gris
  final.ctx.drawImage(step.c, 0, 0, out.width, out.height);

  // JPEG: lo codifican todos los navegadores (Safari no genera WebP desde un
  // canvas y devolvía un PNG con nombre .webp).
  const blob = await new Promise((resolve) => final.c.toBlob(resolve, 'image/jpeg', COVER_JPEG_QUALITY));
  if (!blob) throw new Error('No se ha podido preparar la portada.');
  return new File([blob], `event-cover-${out.width}x${out.height}.jpg`, { type: 'image/jpeg' });
}

'use client';
// Imagen de una foto de evento cargada con el token del club.
// La URL que da el backend (/api/events/:id/photos/:photoId/file) exige sesión,
// y el portal guarda el token en localStorage: un <img src> directo puede no
// llevarlo. Se pide con fetch + Authorization y se pinta como blob, probando
// las rutas alternativas una a una (lógica trasladada de la antigua /content).
import { useEffect, useMemo, useRef, useState } from 'react';
import { API_BASE } from '@/lib/apiBase';
import { authHeaders } from '@/components/event/apiJson';

const BAD_FILE = /\/photos\/\/file(?:\?|$)/i;
const IMG_EXT = /\.(jpg|jpeg|png|webp|gif|bmp|heic|heif|avif)$/i;

export function toAbsoluteMediaUrl(input) {
  if (!input) return '';
  const value = String(input).trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      const p = `${url.pathname || ''}${url.search || ''}${url.hash || ''}`;
      if (p.startsWith('/uploads/') || p.startsWith('/api/')) return `${API_BASE}${p}`;
      return value;
    } catch {
      return value;
    }
  }
  return `${API_BASE}${value.startsWith('/') ? value : `/${value}`}`;
}

function filenameOf(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  let pathname = raw;
  try {
    if (/^https?:\/\//i.test(raw)) pathname = new URL(raw).pathname || '';
  } catch { /* se usa tal cual */ }
  const last = pathname.split('/').filter(Boolean).pop() || '';
  if (!last || ['file', 'photos', 'api', 'events'].includes(last) || !IMG_EXT.test(last)) return '';
  return last;
}

export function buildPhotoCandidates(photo, fallbackEventId) {
  const out = [];
  const eventId = String(photo?.eventId || photo?.event || photo?.event_id || fallbackEventId || '').trim();
  const photoId = String(photo?.photoId || photo?._id || photo?.id || '').trim();
  if (eventId && photoId) {
    out.push(`${API_BASE}/api/events/${eventId}/photos/${photoId}/file`);
    out.push(`${API_BASE}/api/events/${eventId}/photos/${photoId}/file?v=${encodeURIComponent(photo?.updatedAt || photo?.reviewedAt || photo?.uploadedAt || photoId)}`);
  }
  const raws = [photo?.url, photo?.image, photo?.path, photo?.photoUrl, photo?.src, photo?.filename, photo?.fileName, photo?.rawUrl].filter(Boolean);
  for (const raw of raws) {
    const value = String(raw).trim();
    if (!value || BAD_FILE.test(value)) continue;
    const normalized = toAbsoluteMediaUrl(value);
    if (normalized && !BAD_FILE.test(normalized)) out.push(normalized);
    let pathname = '';
    if (/^https?:\/\//i.test(value)) {
      try { pathname = new URL(value).pathname || ''; } catch { pathname = ''; }
    } else {
      pathname = value.startsWith('/') ? value : `/${value}`;
    }
    const cleanPath = pathname.replace(/^\/+/, '');
    if (pathname.startsWith('/api/') && !BAD_FILE.test(pathname)) out.push(`${API_BASE}${pathname}`);
    if (pathname.startsWith('/uploads/')) out.push(`${API_BASE}${pathname}`);
    const filename = filenameOf(value);
    if (filename) {
      out.push(`${API_BASE}/uploads/${filename}`);
      out.push(`${API_BASE}/uploads/event-photos/${filename}`);
      out.push(`${API_BASE}/uploads/eventPhotos/${filename}`);
      out.push(`${API_BASE}/uploads/events/${filename}`);
    }
    if (cleanPath && /^uploads\//i.test(cleanPath)) out.push(`${API_BASE}/${cleanPath}`);
  }
  return Array.from(new Set(out.filter((u) => Boolean(u) && !BAD_FILE.test(u))));
}

export default function AuthedPhoto({ photo, eventId, alt = '', className }) {
  const candidates = useMemo(() => buildPhotoCandidates(photo, eventId), [photo, eventId]);
  const [index, setIndex] = useState(0);
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  const objectUrlRef = useRef('');

  useEffect(() => { setIndex(0); setSrc(''); setFailed(false); }, [candidates]);
  useEffect(() => () => {
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    objectUrlRef.current = '';
  }, []);

  const current = candidates[index] || '';
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!current) { setSrc(''); return; }
      try {
        const res = await fetch(current, { headers: authHeaders(), credentials: 'include', cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (!blob || !blob.size) throw new Error('empty image blob');
        if (cancelled) return;
        if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = URL.createObjectURL(blob);
        setSrc(objectUrlRef.current);
      } catch {
        if (cancelled) return;
        if (index < candidates.length - 1) setIndex((i) => i + 1);
        else { setFailed(true); setSrc(''); }
      }
    })();
    return () => { cancelled = true; };
  }, [current, index, candidates]);

  if (!candidates.length || failed) return <div className="nv-photo-missing">Imagen no disponible</div>;
  if (!src) return <div className="nv-photo-missing nv-skeleton" aria-hidden="true" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} className={className} decoding="async" />;
}

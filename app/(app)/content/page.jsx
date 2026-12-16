'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import RequireClub from '@/components/RequireClub';
import { confirmDialog } from '@/components/Toast';
import { API_BASE } from '@/lib/apiBase';
import {
  isAiBlocked,
  isAiApproved,
  needsClubReview,
  photoStatusLabel,
  sortPhotosForReview,
  countAiApprovedSince,
  AI_REVIEW_NOTICE,
  REJECT_APPROVED_NOTE,
} from '@/lib/photoAi';
import { AiVerdict, BlockedPhotoPlaceholder, AiReviewNotice } from '@/components/PhotoAiReview';


const CONTENT_MISSION_OPTIONS = [
  {
    type: 'approved_event_photo',
    label: 'Foto aprobada del evento',
    description: 'La foto es válida como contenido general aprobado del evento.',
  },
  {
    type: 'theme_photo',
    label: 'Foto temática',
    description: 'La foto cumple una temática concreta del evento o de la sala.',
  },
  {
    type: 'photocall_photo',
    label: 'Foto en photocall',
    description: 'La foto ha sido tomada en el photocall o punto visual definido.',
  },
  {
    type: 'group_photo_with_followed',
    label: 'Foto de grupo válida',
    description: 'La foto muestra el contenido grupal requerido por la misión.',
  },
  {
    type: 'show_prizes_photo',
    label: 'Foto mostrando premio',
    description: 'La foto demuestra correctamente la misión relacionada con premios.',
  },
];

function getMissionMeta(type) {
  return (
    CONTENT_MISSION_OPTIONS.find((item) => item.type === type) ||
    CONTENT_MISSION_OPTIONS[0]
  );
}

function missionDisplayLabel(photo) {
  if (photo?.missionTitle && String(photo.missionTitle).trim()) {
    return String(photo.missionTitle).trim();
  }
  return getMissionMeta(photo?.missionType || 'approved_event_photo')?.label || 'Foto aprobada del evento';
}

function validatedMissionDisplayLabel(photo) {
  if (photo?.validatedForMissionTitle && String(photo.validatedForMissionTitle).trim()) {
    return String(photo.validatedForMissionTitle).trim();
  }
  return getMissionMeta(photo?.validatedForMissionType || photo?.missionType || 'approved_event_photo')?.label || 'Foto aprobada del evento';
}

function getPhotoMissionType(photo) {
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


function getPhotoMissionTitle(photo) {
  if (photo?.targetMissionTitle && String(photo.targetMissionTitle).trim()) {
    return String(photo.targetMissionTitle).trim();
  }
  if (photo?.missionTitle && String(photo.missionTitle).trim()) {
    return String(photo.missionTitle).trim();
  }
  if (photo?.mission?.title && String(photo.mission.title).trim()) {
    return String(photo.mission.title).trim();
  }
  if (photo?.targetMission?.title && String(photo.targetMission.title).trim()) {
    return String(photo.targetMission.title).trim();
  }
  return getMissionMeta(getPhotoMissionType(photo))?.label || 'Foto aprobada del evento';
}

function getPhotoMissionDescription(photo) {
  if (photo?.targetMissionDescription && String(photo.targetMissionDescription).trim()) {
    return String(photo.targetMissionDescription).trim();
  }
  if (photo?.missionDescription && String(photo.missionDescription).trim()) {
    return String(photo.missionDescription).trim();
  }
  if (photo?.mission?.description && String(photo.mission.description).trim()) {
    return String(photo.mission.description).trim();
  }
  if (photo?.targetMission?.description && String(photo.targetMission.description).trim()) {
    return String(photo.targetMission.description).trim();
  }
  return getMissionMeta(getPhotoMissionType(photo))?.description || 'La foto se validará como contenido general aprobado del evento.';
}

function getPhotoMissionTarget(photo) {
  const raw =
    photo?.targetMissionTarget ??
    photo?.missionTarget ??
    photo?.mission?.target ??
    photo?.targetMission?.target ??
    null;

  if (raw == null || raw === '') return null;
  const value = Number(raw);
  return Number.isNaN(value) ? null : value;
}

function getPhotoMissionCurrent(photo) {
  const raw =
    photo?.targetMissionCurrent ??
    photo?.missionCurrent ??
    photo?.mission?.current ??
    photo?.targetMission?.current ??
    null;

  if (raw == null || raw === '') return null;
  const value = Number(raw);
  return Number.isNaN(value) ? null : value;
}

function getPhotoLevelNumber(photo) {
  const raw =
    photo?.targetLevelNumber ??
    photo?.levelNumber ??
    photo?.mission?.levelNumber ??
    photo?.level?.levelNumber ??
    photo?.targetMission?.levelNumber ??
    null;

  if (raw == null || raw === '') return null;
  const value = Number(raw);
  return Number.isNaN(value) ? null : value;
}

function getAuthHeaders() {
  if (typeof window === 'undefined') return {};
  const token =
    localStorage.getItem('token') ||
    localStorage.getItem('nv_token') ||
    localStorage.getItem('authToken') ||
    '';
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function apiJson(url, opts = {}) {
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

function toAbsoluteMediaUrl(input) {
  if (!input) return '';
  const value = String(input).trim();
  if (!value) return '';

  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      const path = `${url.pathname || ''}${url.search || ''}${url.hash || ''}`;

      if (path.startsWith('/uploads/') || path.startsWith('/api/')) {
        return `${API_BASE}${path}`;
      }

      return value;
    } catch {
      return value;
    }
  }

  return `${API_BASE}${value.startsWith('/') ? value : `/${value}`}`;
}

function getFilenameFromValue(value) {
  if (!value) return '';
  const raw = String(value).trim();
  if (!raw) return '';

  try {
    const parsed = /^https?:\/\//i.test(raw) ? new URL(raw) : null;
    const pathname = parsed ? parsed.pathname || '' : raw;
    const parts = pathname.split('/').filter(Boolean);
    const last = parts[parts.length - 1] || '';

    if (!last || last === 'file' || last === 'photos' || last === 'api' || last === 'events') {
      return '';
    }

    if (!/\.(jpg|jpeg|png|webp|gif|bmp|heic|heif|avif)$/i.test(last)) {
      return '';
    }

    return last;
  } catch {
    const parts = raw.split('/').filter(Boolean);
    const last = parts[parts.length - 1] || '';
    if (!last || last === 'file' || !/\.(jpg|jpeg|png|webp|gif|bmp|heic|heif|avif)$/i.test(last)) {
      return '';
    }
    return last;
  }
}

function buildPhotoCandidates(photo) {
  const expanded = [];

  const eventId = String(photo?.eventId || photo?.event || photo?.event_id || '').trim();
  const photoId = String(photo?.photoId || photo?._id || photo?.id || '').trim();

  if (eventId && photoId) {
    expanded.push(`${API_BASE}/api/events/${eventId}/photos/${photoId}/file`);
    expanded.push(
      `${API_BASE}/api/events/${eventId}/photos/${photoId}/file?v=${encodeURIComponent(
        photo?.updatedAt || photo?.reviewedAt || photo?.uploadedAt || photoId
      )}`
    );
  }

  const rawValues = [
    photo?.url,
    photo?.image,
    photo?.path,
    photo?.photoUrl,
    photo?.src,
    photo?.filename,
    photo?.fileName,
    photo?.rawUrl,
  ].filter(Boolean);

  for (const raw of rawValues) {
    const value = String(raw).trim();
    if (!value) continue;

    if (/\/photos\/\/file(?:\?|$)/i.test(value)) {
      continue;
    }

    const normalized = toAbsoluteMediaUrl(value);
    if (normalized && !/\/photos\/\/file(?:\?|$)/i.test(normalized)) {
      expanded.push(normalized);
    }

    let pathname = '';
    if (/^https?:\/\//i.test(value)) {
      try {
        const url = new URL(value);
        pathname = url.pathname || '';
      } catch {
        pathname = '';
      }
    } else {
      pathname = value.startsWith('/') ? value : `/${value}`;
    }

    const cleanPath = pathname.replace(/^\/+/, '');

    if (pathname.startsWith('/api/') && !/\/photos\/\/file(?:\?|$)/i.test(pathname)) {
      expanded.push(`${API_BASE}${pathname}`);
    }

    if (pathname.startsWith('/uploads/')) {
      expanded.push(`${API_BASE}${pathname}`);
    }

    const filename = getFilenameFromValue(value);

    if (filename) {
      expanded.push(`${API_BASE}/uploads/${filename}`);
      expanded.push(`${API_BASE}/uploads/event-photos/${filename}`);
      expanded.push(`${API_BASE}/uploads/eventPhotos/${filename}`);
      expanded.push(`${API_BASE}/uploads/events/${filename}`);
    }

    if (cleanPath && /^uploads\//i.test(cleanPath)) {
      expanded.push(`${API_BASE}/${cleanPath}`);
    }
  }

  return Array.from(
    new Set(
      expanded.filter((item) => Boolean(item) && !/\/photos\/\/file(?:\?|$)/i.test(item))
    )
  );
}

function statusStyles(status) {
  if (status === 'approved') {
    return {
      background: 'rgba(34,197,94,0.12)',
      border: '1px solid rgba(34,197,94,0.24)',
      color: '#86efac',
    };
  }
  if (status === 'rejected') {
    return {
      background: 'rgba(244,63,94,0.10)',
      border: '1px solid rgba(244,63,94,0.22)',
      color: '#fda4af',
    };
  }
  return {
    background: 'rgba(250,204,21,0.10)',
    border: '1px solid rgba(250,204,21,0.20)',
    color: '#fde68a',
  };
}

function SmartPhoto({ photo, alt, style }) {
  const candidates = useMemo(() => buildPhotoCandidates(photo), [photo]);
  const [index, setIndex] = useState(0);
  const [resolvedSrc, setResolvedSrc] = useState('');
  const [failed, setFailed] = useState(false);
  const objectUrlRef = useRef('');

  useEffect(() => {
    setIndex(0);
    setResolvedSrc('');
    setFailed(false);
  }, [candidates]);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = '';
      }
    };
  }, []);

  const currentSrc = candidates[index] || '';

  useEffect(() => {
    let cancelled = false;

    async function loadCandidate() {
      if (!currentSrc) {
        setResolvedSrc('');
        return;
      }

      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = '';
      }

      setResolvedSrc('');
      setFailed(false);

      try {
        const res = await fetch(currentSrc, {
          method: 'GET',
          headers: {
            ...getAuthHeaders(),
          },
          credentials: 'include',
          cache: 'no-store',
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const blob = await res.blob();
        if (!blob || !blob.size) {
          throw new Error('empty image blob');
        }

        const objectUrl = URL.createObjectURL(blob);
        objectUrlRef.current = objectUrl;

        if (!cancelled) {
          setResolvedSrc(objectUrl);
        }
      } catch (error) {
        if (cancelled) return;

        if (index < candidates.length - 1) {
          setIndex((prev) => prev + 1);
        } else {
          setFailed(true);
          setResolvedSrc('');
        }
      }
    }

    loadCandidate();

    return () => {
      cancelled = true;
    };
  }, [currentSrc, index, candidates, photo]);

  if (!candidates.length || failed) {
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'grid',
          placeItems: 'center',
          color: '#94a3b8',
          fontSize: 13,
          textAlign: 'center',
          padding: 12,
        }}
      >
        Imagen no disponible
      </div>
    );
  }

  if (!resolvedSrc) {
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'grid',
          placeItems: 'center',
          color: '#94a3b8',
          fontSize: 13,
          textAlign: 'center',
          padding: 12,
        }}
      >
        Cargando imagen...
      </div>
    );
  }

  return <img src={resolvedSrc} alt={alt} style={style} loading="lazy" />;
}

export default function ContentPage() {
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('all');
  const [statusFilter, setStatusFilter] = useState('pending');
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [photosLoading, setPhotosLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  const [reviewNote, setReviewNote] = useState('');
  const [selectedMissionType, setSelectedMissionType] = useState('approved_event_photo');
  const [selectedLevelNumber, setSelectedLevelNumber] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [onlyNeedsReview, setOnlyNeedsReview] = useState(false);
  const [onlyAiApproved, setOnlyAiApproved] = useState(false);
  // Aprobadas por la IA (últimos 7 días) cuando la pestaña activa no es la de aprobadas.
  const [aiApprovedWeekFetched, setAiApprovedWeekFetched] = useState(null);
  // Recuento de las pestañas que no están abiertas ({ pending?, approved?, rejected? }).
  const [otherStatusCounts, setOtherStatusCounts] = useState({});
  // Se incrementa tras aprobar/rechazar/borrar/actualizar para volver a contar.
  const [countsTick, setCountsTick] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function loadEvents() {
      setLoading(true);
      setNotice('');
      try {
        const data = await apiJson(`${API_BASE}/api/events/mine`);
        if (!cancelled) {
          setEvents(Array.isArray(data) ? data : []);
        }
      } catch (e) {
        if (!cancelled) {
          setEvents([]);
          setNotice(e?.message || 'No se pudieron cargar los eventos del club.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadEvents();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadPhotos() {
      if (loading) return;
      if (!events.length) {
        setPhotos([]);
        return;
      }

      setPhotosLoading(true);
      setNotice('');

      try {
        const targetEvents =
          selectedEventId === 'all'
            ? events
            : events.filter((event) => (event._id || event.id) === selectedEventId);

        const results = await Promise.all(
          targetEvents.map(async (event) => {
            const eventId = event._id || event.id;
            if (!eventId) return [];
            try {
              const data = await apiJson(
                `${API_BASE}/api/events/${eventId}/photos/moderation?status=${statusFilter}`
              );
              const list = Array.isArray(data?.photos) ? data.photos : [];
              return list.map((photo) => ({
                ...photo,
                photoId: photo.photoId || photo._id || photo.id || '',
                rawUrl: photo.url || photo.image || photo.path || photo.photoUrl || photo.src || photo.filename || photo.fileName || '',
                eventId,
                eventTitle: event.title || 'Evento sin título',
                eventImage: toAbsoluteMediaUrl(event.imageUrl || event.image || event.heroImage || ''),
              }));
            } catch {
              return [];
            }
          })
        );

        const merged = sortPhotosForReview(results.flat());

        if (!cancelled) {
          setPhotos(merged);
          if (selectedPhoto) {
            const stillExists = merged.find((p) => p.photoId === selectedPhoto.photoId);
            if (!stillExists) {
              setSelectedPhoto(null);
              setReviewNote('');
              setSelectedMissionType('approved_event_photo');
              setSelectedLevelNumber('');
            }
          }
        }
      } catch (e) {
        if (!cancelled) {
          setPhotos([]);
          setNotice(e?.message || 'No se pudieron cargar las fotos.');
        }
      } finally {
        if (!cancelled) setPhotosLoading(false);
      }
    }

    loadPhotos();
    return () => {
      cancelled = true;
    };
  }, [loading, events, selectedEventId, statusFilter]);

  // La pestaña abierta se cuenta sobre lo cargado; las otras dos, con el
  // recuento por evento de otherStatusCounts (antes salían siempre a 0).
  const counts = useMemo(() => {
    const countOf = (status) =>
      status === statusFilter
        ? photos.filter((p) => p.status === status).length
        : otherStatusCounts[status];
    return {
      total: photos.length,
      pending: countOf('pending'),
      approved: countOf('approved'),
      rejected: countOf('rejected'),
    };
  }, [photos, statusFilter, otherStatusCounts]);

  const isApprovedTab = statusFilter === 'approved';

  const visiblePhotos = useMemo(() => {
    if (isApprovedTab) return onlyAiApproved ? photos.filter(isAiApproved) : photos;
    return onlyNeedsReview ? photos.filter(needsClubReview) : photos;
  }, [photos, isApprovedTab, onlyNeedsReview, onlyAiApproved]);

  const filterActive = isApprovedTab ? onlyAiApproved : onlyNeedsReview;

  // Pestañas no abiertas: una petición por evento y estado (nunca por foto).
  // La de aprobadas también da el recuento de «aprobadas por la IA».
  useEffect(() => {
    if (loading) return;
    let cancelled = false;
    const targetEvents =
      selectedEventId === 'all'
        ? events
        : events.filter((event) => (event._id || event.id) === selectedEventId);
    const otherStatuses = ['pending', 'approved', 'rejected'].filter((st) => st !== statusFilter);

    setOtherStatusCounts({});

    (async () => {
      const perStatus = await Promise.all(
        otherStatuses.map(async (status) => {
          const lists = await Promise.all(
            targetEvents.map(async (event) => {
              const eventId = event._id || event.id;
              if (!eventId) return [];
              try {
                const data = await apiJson(`${API_BASE}/api/events/${eventId}/photos/moderation?status=${status}`);
                return Array.isArray(data?.photos) ? data.photos : [];
              } catch {
                return [];
              }
            })
          );
          return [status, lists.flat()];
        })
      );
      if (cancelled) return;
      const next = {};
      for (const [status, list] of perStatus) {
        next[status] = list.length;
        if (status === 'approved') setAiApprovedWeekFetched(countAiApprovedSince(list));
      }
      setOtherStatusCounts(next);
    })();

    return () => {
      cancelled = true;
    };
  }, [loading, events, selectedEventId, statusFilter, countsTick]);

  // En la pestaña de aprobadas se cuenta sobre lo ya cargado.
  const aiApprovedWeek = isApprovedTab ? countAiApprovedSince(photos) : aiApprovedWeekFetched;

  const selectedEvent = useMemo(() => {
    if (selectedEventId === 'all') return null;
    return events.find((event) => (event._id || event.id) === selectedEventId) || null;
  }, [events, selectedEventId]);

  const selectedMissionMeta = useMemo(() => {
    return getMissionMeta(selectedMissionType);
  }, [selectedMissionType]);

  const selectedTargetMissionType = useMemo(() => {
    return getPhotoMissionType(selectedPhoto);
  }, [selectedPhoto]);
  
  const selectedTargetMissionMeta = useMemo(() => {
    return getMissionMeta(selectedTargetMissionType);
  }, [selectedTargetMissionType]);

  async function refreshCurrentPhotos() {
    if (!events.length) return;
    setPhotosLoading(true);
    try {
      const targetEvents =
        selectedEventId === 'all'
          ? events
          : events.filter((event) => (event._id || event.id) === selectedEventId);

      const results = await Promise.all(
        targetEvents.map(async (event) => {
          const eventId = event._id || event.id;
          if (!eventId) return [];
          try {
            const data = await apiJson(
              `${API_BASE}/api/events/${eventId}/photos/moderation?status=${statusFilter}`
            );
            const list = Array.isArray(data?.photos) ? data.photos : [];
            return list.map((photo) => ({
              ...photo,
              photoId: photo.photoId || photo._id || photo.id || '',
              rawUrl: photo.url || photo.image || photo.path || photo.photoUrl || photo.src || photo.filename || photo.fileName || '',
              eventId,
              eventTitle: event.title || 'Evento sin título',
              eventImage: toAbsoluteMediaUrl(event.imageUrl || event.image || event.heroImage || ''),
            }));
          } catch {
            return [];
          }
        })
      );

      const merged = sortPhotosForReview(results.flat());

      setPhotos(merged);
    } finally {
      setPhotosLoading(false);
      setCountsTick((t) => t + 1);
    }
  }

  async function approvePhoto() {
    if (!selectedPhoto?.eventId || !selectedPhoto?.photoId || actionBusy || isAiBlocked(selectedPhoto)) return;
    setActionBusy(true);
    setNotice('Aprobando foto...');
    try {
      await apiJson(`${API_BASE}/api/events/${selectedPhoto.eventId}/photos/${selectedPhoto.photoId}/approve`, {
        method: 'POST',
        body: JSON.stringify({
          reviewNote: reviewNote || '',
          missionType: getPhotoMissionType(selectedPhoto) || selectedMissionType || 'approved_event_photo',
          missionId:
            selectedPhoto?.targetMissionId ||
            selectedPhoto?.missionId ||
            selectedPhoto?.mission?.missionId ||
            selectedPhoto?.mission?.id ||
            selectedPhoto?.targetMission?._id ||
            selectedPhoto?.targetMission?.id ||
            null,
          missionTitle: getPhotoMissionTitle(selectedPhoto),
          validatedForMissionId:
            selectedPhoto?.targetMissionId ||
            selectedPhoto?.missionId ||
            selectedPhoto?.mission?.missionId ||
            selectedPhoto?.mission?.id ||
            selectedPhoto?.targetMission?._id ||
            selectedPhoto?.targetMission?.id ||
            null,
          validatedForMissionType: getPhotoMissionType(selectedPhoto) || 'approved_event_photo',
          validatedForMissionTitle: getPhotoMissionTitle(selectedPhoto),
          validatedForLevelNumber: getPhotoLevelNumber(selectedPhoto),
          validationResult: 'matched',
        }),
      });
      setSelectedPhoto(null);
      setReviewNote('');
      setSelectedMissionType('approved_event_photo');
      setSelectedLevelNumber('');
      setNotice('Foto aprobada correctamente para la misión seleccionada.');
      await refreshCurrentPhotos();
    } catch (e) {
      setNotice(e?.message || 'No se pudo aprobar la foto.');
    } finally {
      setActionBusy(false);
    }
  }

  async function rejectPhoto() {
    if (!selectedPhoto?.eventId || !selectedPhoto?.photoId || actionBusy || isAiBlocked(selectedPhoto)) return;
    setActionBusy(true);
    setNotice('Rechazando foto...');
    try {
      await apiJson(`${API_BASE}/api/events/${selectedPhoto.eventId}/photos/${selectedPhoto.photoId}/reject`, {
        method: 'POST',
        body: JSON.stringify({
          reviewNote: reviewNote || '',
          missionType: getPhotoMissionType(selectedPhoto) || selectedMissionType || 'approved_event_photo',
          missionId:
            selectedPhoto?.targetMissionId ||
            selectedPhoto?.missionId ||
            selectedPhoto?.mission?.missionId ||
            selectedPhoto?.mission?.id ||
            selectedPhoto?.targetMission?._id ||
            selectedPhoto?.targetMission?.id ||
            null,
          missionTitle: getPhotoMissionTitle(selectedPhoto),
          validatedForMissionType: getPhotoMissionType(selectedPhoto) || 'approved_event_photo',
          validatedForMissionId:
            selectedPhoto?.targetMissionId ||
            selectedPhoto?.missionId ||
            selectedPhoto?.mission?.missionId ||
            selectedPhoto?.mission?.id ||
            selectedPhoto?.targetMission?._id ||
            selectedPhoto?.targetMission?.id ||
            null,
          validatedForMissionTitle: getPhotoMissionTitle(selectedPhoto),
          validatedForLevelNumber: getPhotoLevelNumber(selectedPhoto),
          validationResult: 'not_matched',
        }),
      });
      setSelectedPhoto(null);
      setReviewNote('');
      setSelectedMissionType('approved_event_photo');
      setSelectedLevelNumber('');
      setNotice('Foto rechazada correctamente para la misión revisada.');
      await refreshCurrentPhotos();
    } catch (e) {
      setNotice(e?.message || 'No se pudo rechazar la foto.');
    } finally {
      setActionBusy(false);
    }
  }

  async function deletePhoto() {
    if (!selectedPhoto?.eventId || !selectedPhoto?.photoId || actionBusy) return;
    const ok = await confirmDialog({
      title: '¿Eliminar esta foto?',
      message: 'Se eliminará definitivamente del contenido del evento.',
      confirmText: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    setActionBusy(true);
    setNotice('Eliminando foto...');
    try {
      await apiJson(`${API_BASE}/api/events/${selectedPhoto.eventId}/photos/${selectedPhoto.photoId}`, {
        method: 'DELETE',
      });
      setSelectedPhoto(null);
      setReviewNote('');
      setSelectedMissionType('approved_event_photo');
      setSelectedLevelNumber('');
      setNotice('Foto eliminada correctamente.');
      await refreshCurrentPhotos();
    } catch (e) {
      setNotice(e?.message || 'No se pudo eliminar la foto.');
    } finally {
      setActionBusy(false);
    }
  }

  const pageStyle = {
    padding: '28px 24px 44px',
    color: '#e5e7eb',
    background: 'radial-gradient(circle at top, rgba(0,229,255,0.08), transparent 0 24%), var(--nv-bg)',
    minHeight: '100vh',
  };

  const shellStyle = {
    width: '100%',
    maxWidth: 1280,
    margin: '0 auto',
    display: 'grid',
    gap: 22,
  };

  const heroStyle = {
    gap: 18,
    padding: 26,
    borderRadius: 24,
    background: 'linear-gradient(135deg, rgba(0,229,255,0.12), rgba(15,22,41,0.96))',
    border: '1px solid rgba(0,229,255,0.18)',
    boxShadow: '0 18px 50px rgba(0,0,0,0.24)',
  };

  const panelStyle = {
    background: 'var(--nv-surface)',
    border: '1px solid rgba(255,255,255,0.06)',
    borderRadius: 22,
    padding: 20,
    boxShadow: '0 14px 40px rgba(0,0,0,0.20)',
  };

  const ghostBtn = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    padding: '0 14px',
    borderRadius: 12,
    border: '1px solid rgba(255,255,255,0.12)',
    background: 'rgba(255,255,255,0.03)',
    color: '#e5e7eb',
    textDecoration: 'none',
    cursor: 'pointer',
    fontWeight: 700,
  };

  const primaryBtn = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
    padding: '0 16px',
    borderRadius: 14,
    background: '#00e5ff',
    color: '#001018',
    fontWeight: 800,
    textDecoration: 'none',
    border: '1px solid #00d4eb',
    cursor: 'pointer',
    boxShadow: '0 12px 32px rgba(0,229,255,0.22)',
    whiteSpace: 'nowrap',
  };

  return (
    <RequireClub>
      <main style={pageStyle}>
        <div style={shellStyle}>
          <section className="nv-hero-split" style={heroStyle}>
            <div>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '8px 12px',
                  borderRadius: 999,
                  border: '1px solid rgba(0,229,255,0.2)',
                  background: 'rgba(0,229,255,0.08)',
                  color: '#7dd3fc',
                  fontWeight: 800,
                  fontSize: 13,
                  marginBottom: 14,
                }}
              >
                Contenido del club
              </div>
              <h1 style={{ margin: 0, fontSize: 'clamp(28px, 4vw, 42px)', lineHeight: 1.02, letterSpacing: '-0.03em', fontWeight: 900 }}>
                Validación de fotos
              </h1>
              <p style={{ color: '#cbd5e1', lineHeight: 1.65, fontSize: 15, margin: '12px 0 0', maxWidth: 760 }}>
                Revisa el contenido subido por asistentes, filtra por evento o estado y aprueba o rechaza cada foto según la misión o contexto del evento.
              </p>
              <AiReviewNotice text={AI_REVIEW_NOTICE} style={{ marginTop: 12, maxWidth: 760 }} />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" onClick={refreshCurrentPhotos} style={ghostBtn}>
                ↻ Recargar contenido
              </button>
            </div>
          </section>

          {notice && (
            <section
              role="status"
              aria-live="polite"
              style={{
                ...panelStyle,
                border: '1px solid rgba(0,229,255,0.14)',
                background: 'rgba(0,229,255,0.05)',
                color: '#dff9ff',
              }}
            >
              {notice}
            </section>
          )}

          <section
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: 14,
            }}
          >
            <article style={panelStyle}>
              <div style={{ color: '#94a3b8', fontSize: 13, marginBottom: 10 }}>Fotos visibles</div>
              <div style={{ fontSize: 32, fontWeight: 900, letterSpacing: '-0.03em' }}>{visiblePhotos.length}</div>
            </article>
            <article style={panelStyle}>
              <div style={{ color: '#94a3b8', fontSize: 13, marginBottom: 10 }}>Pendientes</div>
              <div style={{ fontSize: 32, fontWeight: 900, letterSpacing: '-0.03em' }}>{counts.pending ?? '…'}</div>
            </article>
            <article style={panelStyle}>
              <div style={{ color: '#94a3b8', fontSize: 13, marginBottom: 10 }}>Aprobadas</div>
              <div style={{ fontSize: 32, fontWeight: 900, letterSpacing: '-0.03em' }}>{counts.approved ?? '…'}</div>
            </article>
            <article style={panelStyle}>
              <div style={{ color: '#94a3b8', fontSize: 13, marginBottom: 10 }}>Rechazadas</div>
              <div style={{ fontSize: 32, fontWeight: 900, letterSpacing: '-0.03em' }}>{counts.rejected ?? '…'}</div>
            </article>
          </section>

          <section
            style={{
              ...panelStyle,
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
              gap: 14,
              alignItems: 'end',
            }}
          >
            <label style={{ display: 'grid', gap: 8 }}>
              <span style={{ fontSize: 13, color: '#94a3b8', fontWeight: 700 }}>Evento</span>
              <select
                value={selectedEventId}
                onChange={(e) => setSelectedEventId(e.target.value)}
                style={{
                  width: '100%',
                  minHeight: 48,
                  borderRadius: 12,
                  border: '1px solid rgba(255,255,255,0.08)',
                  background: 'rgba(255,255,255,0.03)',
                  color: '#e5e7eb',
                  padding: '0 14px',
                  outline: 'none',
                }}
              >
                <option value="all">Todos mis eventos</option>
                {events.map((event) => (
                  <option key={event._id || event.id} value={event._id || event.id}>
                    {event.title || 'Evento sin título'}
                  </option>
                ))}
              </select>
            </label>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {[
                { key: 'pending', label: 'Pendientes' },
                { key: 'approved', label: 'Aprobadas' },
                { key: 'rejected', label: 'Rechazadas' },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setStatusFilter(item.key)}
                  style={{
                    ...ghostBtn,
                    background: statusFilter === item.key ? '#111827' : 'rgba(255,255,255,0.03)',
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'grid', gap: 8 }}>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: '#e5e7eb', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={filterActive}
                  onChange={(e) =>
                    isApprovedTab ? setOnlyAiApproved(e.target.checked) : setOnlyNeedsReview(e.target.checked)
                  }
                  style={{ width: 18, height: 18, accentColor: 'var(--nv-accent)' }}
                />
                {isApprovedTab ? 'Solo aprobadas por la IA' : 'Solo las que necesitan revisión'}
              </label>

              {aiApprovedWeek != null && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('approved');
                    setOnlyAiApproved(true);
                  }}
                  title="Ver las fotos aprobadas automáticamente por la IA"
                  style={{
                    width: 'fit-content',
                    padding: 0,
                    border: 0,
                    background: 'none',
                    color: '#94a3b8',
                    fontSize: 13,
                    textAlign: 'left',
                    cursor: 'pointer',
                    textDecoration: 'underline',
                    textUnderlineOffset: 3,
                  }}
                >
                  {aiApprovedWeek === 1
                    ? '1 aprobada por la IA en los últimos 7 días'
                    : `${aiApprovedWeek} aprobadas por la IA en los últimos 7 días`}
                </button>
              )}
            </div>

            <div style={{ color: '#94a3b8', fontSize: 13, whiteSpace: 'nowrap' }}>
              {selectedEvent ? `Evento: ${selectedEvent.title}` : 'Vista global del club'}
            </div>
          </section>

          <section style={panelStyle}>
            {loading || photosLoading ? (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                  gap: 14,
                }}
              >
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="nv-skeleton-card" style={{ padding: 0, overflow: 'hidden' }}>
                    <div className="nv-skeleton" style={{ height: 210, borderRadius: 0 }} />
                    <div style={{ padding: 12 }}>
                      <div className="nv-skeleton nv-skeleton-line lg" style={{ width: '70%' }} />
                      <div className="nv-skeleton nv-skeleton-line" style={{ width: '40%' }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : visiblePhotos.length === 0 ? (
              <div className="nv-empty">
                <div className="nv-empty-icon" aria-hidden="true">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
                    <rect x="3" y="5" width="18" height="14" rx="3" stroke="currentColor" strokeWidth="2" />
                    <circle cx="9" cy="11" r="2" stroke="currentColor" strokeWidth="2" />
                    <path d="m4 18 5-4 4 3 3-2 4 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <div className="nv-empty-title">
                  {filterActive && photos.length > 0
                    ? isApprovedTab
                      ? 'Ninguna aprobada por la IA en esta vista'
                      : 'Nada pendiente de tu revisión'
                    : 'No hay fotos en esta vista'}
                </div>
                <div className="nv-empty-text">
                  {filterActive && photos.length > 0
                    ? 'Quita el filtro para ver todas las fotos de esta vista.'
                    : 'Prueba con otro evento o cambia el filtro de estado para revisar más contenido.'}
                </div>
              </div>
            ) : (
              <div
                className="nv-stagger"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                  gap: 14,
                }}
              >
                {visiblePhotos.map((photo) => (
                  <button
                    key={`${photo.eventId}-${photo.photoId}`}
                    type="button"
                    className="nv-card-interactive"
                    /*onClick={() => {
                      setSelectedPhoto(photo);
                      setReviewNote(photo.reviewNote || '');
                    }}*/
                    onClick={() => {
                      const detectedMissionType = getPhotoMissionType(photo) || 'approved_event_photo';
                      const detectedLevelNumber = getPhotoLevelNumber(photo);

                      setSelectedPhoto(photo);
                      setReviewNote(photo.reviewNote || '');
                      setSelectedMissionType(detectedMissionType);
                      setSelectedLevelNumber(
                        detectedLevelNumber != null ? String(detectedLevelNumber) : ''
                      );
                    }}
                    style={{
                      textAlign: 'left',
                      border: '1px solid rgba(255,255,255,0.10)',
                      borderRadius: 18,
                      overflow: 'hidden',
                      background: 'rgba(255,255,255,0.02)',
                      color: '#e5e7eb',
                      cursor: 'pointer',
                    }}
                  >
                    <div
                      style={{
                        width: '100%',
                        height: 210,
                        background: 'rgba(255,255,255,0.03)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        overflow: 'hidden',
                      }}
                    >
                      {isAiBlocked(photo) ? (
                        <BlockedPhotoPlaceholder />
                      ) : (
                        <SmartPhoto
                          photo={photo}
                          alt="Foto subida por asistente"
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                      )}
                    </div>
                    <div style={{ padding: 12, display: 'grid', gap: 8 }}>
                      <div style={{ fontWeight: 800, fontSize: 15, lineHeight: 1.45 }}>
                        {photo.eventTitle || 'Evento sin título'}
                      </div>
                      <div style={{ color: '#94a3b8', fontSize: 12.5, lineHeight: 1.5 }}>
                        @{photo.byUsername || 'usuario'}
                      </div>
                      <AiVerdict photo={photo} />
                      <div
                        style={{
                          display: 'grid',
                          gap: 6,
                          padding: '10px 12px',
                          borderRadius: 14,
                          background: 'rgba(255,255,255,0.03)',
                          border: '1px solid rgba(255,255,255,0.06)',
                        }}
                      >
                        <div style={{ color: '#94a3b8', fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em' }}>
                          Misión objetivo
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 800, color: '#e5e7eb', lineHeight: 1.4 }}>
                          {getPhotoMissionTitle(photo)}
                        </div>
                        {getPhotoLevelNumber(photo) != null && (
                          <div style={{ color: '#7dd3fc', fontSize: 12, fontWeight: 700 }}>
                            Nivel {getPhotoLevelNumber(photo)}
                          </div>
                        )}

                        {(getPhotoMissionCurrent(photo) != null || getPhotoMissionTarget(photo) != null) && (
                          <div style={{ color: '#cbd5e1', fontSize: 12, lineHeight: 1.45 }}>
                            Objetivo {getPhotoMissionCurrent(photo) ?? 0}/{getPhotoMissionTarget(photo) ?? '—'}
                          </div>
                        )}
                      </div>
                      <div style={{ color: '#64748b', fontSize: 11, lineHeight: 1.45, wordBreak: 'break-all', display: 'none' }}>
                        {photo.rawUrl || photo.url || photo.path || photo.photoUrl || 'sin ruta'}
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <div
                          style={{
                            ...statusStyles(photo.status),
                            display: 'inline-flex',
                            alignItems: 'center',
                            width: 'fit-content',
                            minHeight: 28,
                            padding: '0 10px',
                            borderRadius: 999,
                            fontSize: 11.5,
                            fontWeight: 800,
                          }}
                        >
                          {photoStatusLabel(photo)}
                        </div>

                        {photo.validatedForMissionType && (
                          <div
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              width: 'fit-content',
                              minHeight: 28,
                              padding: '0 10px',
                              borderRadius: 999,
                              fontSize: 11.5,
                              fontWeight: 800,
                              background: 'rgba(0,229,255,0.10)',
                              border: '1px solid rgba(0,229,255,0.20)',
                              color: '#7dd3fc',
                            }}
                          >
                            Validada como {validatedMissionDisplayLabel(photo)}
                          </div>
                        )}
                      </div>
                      <div style={{ color: '#94a3b8', fontSize: 12.5 }}>
                        {photo.uploadedAt ? new Date(photo.uploadedAt).toLocaleString('es-ES') : ''}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {selectedPhoto && (
            <div
              onClick={() => {
                if (actionBusy) return;
                setSelectedPhoto(null);
                setReviewNote('');
                setSelectedMissionType('approved_event_photo');
                setSelectedLevelNumber('');
              }}
              style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(0,0,0,0.68)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 16,
                zIndex: 80,
              }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  width: 'min(860px, 100%)',
                  maxHeight: '84vh',
                  background: 'var(--nv-bg)',
                  border: '1px solid rgba(255,255,255,0.12)',
                  borderRadius: 20,
                  overflow: 'auto',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
                }}
              >
                <div style={{
                  background: 'var(--nv-ink)',
                  minHeight: 320,
                  maxHeight: '84vh',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 12,
                  overflow: 'hidden',
                }}>
                  {isAiBlocked(selectedPhoto) ? (
                    <BlockedPhotoPlaceholder style={{ borderRadius: 14, minHeight: 280 }} />
                  ) : (
                    <SmartPhoto
                      photo={selectedPhoto}
                      alt="Foto seleccionada"
                      style={{
                        width: '100%',
                        height: '100%',
                        maxHeight: '70vh',
                        objectFit: 'contain',
                        borderRadius: 14,
                        display: 'block',
                      }}
                    />
                  )}
                </div>

                <div style={{
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                  maxHeight: '84vh',
                  overflowY: 'auto',
                }}>
                  <div>
                    <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: '-0.02em' }}>
                      {selectedPhoto.eventTitle || 'Evento sin título'}
                    </div>
                    <div style={{ color: '#94a3b8', fontSize: 14, marginTop: 6 }}>
                      Subida por @{selectedPhoto.byUsername || 'usuario'}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <div
                      style={{
                        ...statusStyles(selectedPhoto.status),
                        display: 'inline-flex',
                        alignItems: 'center',
                        width: 'fit-content',
                        minHeight: 30,
                        padding: '0 10px',
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 800,
                      }}
                    >
                      {photoStatusLabel(selectedPhoto)}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: 14,
                      borderRadius: 16,
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px solid rgba(255,255,255,0.08)',
                      display: 'grid',
                      gap: 8,
                    }}
                  >
                    <div style={{ color: '#94a3b8', fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em' }}>
                      Revisión de la IA
                    </div>
                    <AiVerdict photo={selectedPhoto} size="lg" />
                    {selectedPhoto.validationResult === 'ai_not_matched' && (
                      <div style={{ color: '#cbd5e1', fontSize: 13, lineHeight: 1.55 }}>
                        La IA la rechazó por no cumplir la misión. Si crees que se ha equivocado, puedes aprobarla.
                      </div>
                    )}
                  </div>

                  <div style={{ color: '#cbd5e1', fontSize: 14, lineHeight: 1.6 }}>
                    Aquí ves la misión objetivo de la foto y puedes decidir si realmente la cumple. Solo debería aprobarse si encaja con la misión requerida por ese usuario en ese momento.
                  </div>

                  <div
                    style={{
                      padding: 14,
                      borderRadius: 16,
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px solid rgba(255,255,255,0.08)',
                      display: 'grid',
                      gap: 10,
                    }}
                  >
                    <div style={{ color: '#94a3b8', fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em' }}>
                      Misión objetivo detectada en esta foto
                    </div>
                    <div style={{ fontSize: 18, fontWeight: 900, color: '#f8fafc', lineHeight: 1.3 }}>
                      {getPhotoMissionTitle(selectedPhoto)}
                    </div>
                    <div style={{ color: '#cbd5e1', fontSize: 13.5, lineHeight: 1.6 }}>
                      {getPhotoMissionDescription(selectedPhoto)}
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {getPhotoLevelNumber(selectedPhoto) != null && (
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          minHeight: 30,
                          padding: '0 10px',
                          borderRadius: 999,
                          background: 'rgba(0,229,255,0.10)',
                          border: '1px solid rgba(0,229,255,0.20)',
                          color: '#7dd3fc',
                          fontSize: 12,
                          fontWeight: 800,
                        }}
                      >
                        Nivel objetivo {getPhotoLevelNumber(selectedPhoto)}
                      </div>
                    )}

                    {(getPhotoMissionCurrent(selectedPhoto) != null || getPhotoMissionTarget(selectedPhoto) != null) && (
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          minHeight: 30,
                          padding: '0 10px',
                          borderRadius: 999,
                          background: 'rgba(255,255,255,0.04)',
                          border: '1px solid rgba(255,255,255,0.08)',
                          color: '#cbd5e1',
                          fontSize: 12,
                          fontWeight: 800,
                        }}
                      >
                        Objetivo {getPhotoMissionCurrent(selectedPhoto) ?? 0}/{getPhotoMissionTarget(selectedPhoto) ?? '—'}
                      </div>
                    )}

                      {selectedPhoto?.validationResult && (
                        <div
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            minHeight: 30,
                            padding: '0 10px',
                            borderRadius: 999,
                            background: 'rgba(255,255,255,0.04)',
                            border: '1px solid rgba(255,255,255,0.08)',
                            color: '#cbd5e1',
                            fontSize: 12,
                            fontWeight: 800,
                          }}
                        >
                          {selectedPhoto.validationResult === 'matched'
                            ? 'Coincide con la misión'
                            : selectedPhoto.validationResult === 'ai_matched'
                              ? 'Coincide con la misión según la IA'
                              : selectedPhoto.validationResult === 'ai_not_matched'
                                ? 'No coincide con la misión según la IA'
                                : selectedPhoto.validationResult === 'ai_blocked'
                                  ? 'Bloqueada por contenido no permitido'
                                  : 'No coincide con la misión'}
                        </div>
                      )}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: 14,
                      borderRadius: 16,
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px solid rgba(255,255,255,0.08)',
                      display: 'grid',
                      gap: 12,
                    }}
                  >
                    <div>
                      <div style={{ color: '#94a3b8', fontSize: 12, fontWeight: 800, marginBottom: 6 }}>
                        Misión que le toca cumplir al usuario
                      </div>
                      <div
                        style={{
                          width: '100%',
                          minHeight: 46,
                          borderRadius: 12,
                          border: '1px solid rgba(255,255,255,0.12)',
                          background: 'rgba(255,255,255,0.03)',
                          color: '#e5e7eb',
                          padding: '12px 12px',
                          display: 'flex',
                          alignItems: 'center',
                          fontWeight: 800,
                          lineHeight: 1.45,
                        }}
                      >
                        {getPhotoMissionTitle(selectedPhoto)}
                      </div>
                    </div>

                    <div>
                      <div style={{ color: '#94a3b8', fontSize: 12, fontWeight: 800, marginBottom: 6 }}>
                        Nivel de la misión
                      </div>
                      <div
                        style={{
                          width: '100%',
                          minHeight: 46,
                          borderRadius: 12,
                          border: '1px solid rgba(255,255,255,0.12)',
                          background: 'rgba(255,255,255,0.03)',
                          color: '#e5e7eb',
                          padding: '12px 12px',
                          display: 'flex',
                          alignItems: 'center',
                          fontWeight: 800,
                        }}
                      >
                        {getPhotoLevelNumber(selectedPhoto) != null
                          ? `Nivel ${getPhotoLevelNumber(selectedPhoto)}`
                          : 'Sin nivel objetivo'}
                      </div>
                    </div>

                    <div
                      style={{
                        padding: '12px 14px',
                        borderRadius: 14,
                        background: 'rgba(0,229,255,0.05)',
                        border: '1px solid rgba(0,229,255,0.14)',
                        color: '#dff9ff',
                        fontSize: 13,
                        lineHeight: 1.55,
                      }}
                    >
                      <strong style={{ display: 'block', marginBottom: 6 }}>
                        {getPhotoMissionTitle(selectedPhoto)}
                      </strong>
                      {getPhotoMissionDescription(selectedPhoto)}
                      {(getPhotoMissionCurrent(selectedPhoto) != null || getPhotoMissionTarget(selectedPhoto) != null) && (
                        <div style={{ marginTop: 8, color: '#cbd5e1', fontWeight: 700 }}>
                          Objetivo actual: {getPhotoMissionCurrent(selectedPhoto) ?? 0}/{getPhotoMissionTarget(selectedPhoto) ?? '—'}
                        </div>
                      )}
                    </div>
                  </div>

                  {selectedPhoto?.validatedForMissionType && (
                    <div
                      style={{
                        padding: 14,
                        borderRadius: 16,
                        background: 'rgba(255,255,255,0.03)',
                        border: '1px solid rgba(255,255,255,0.08)',
                        display: 'grid',
                        gap: 8,
                      }}
                    >
                      <div style={{ color: '#94a3b8', fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em' }}>
                        Última validación guardada
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 800, color: '#e5e7eb' }}>
                        {validatedMissionDisplayLabel(selectedPhoto)}
                      </div>
                      {selectedPhoto?.validatedForLevelNumber != null && selectedPhoto?.validatedForLevelNumber !== '' && (
                        <div style={{ color: '#7dd3fc', fontSize: 13, fontWeight: 700 }}>
                          Nivel validado {selectedPhoto.validatedForLevelNumber}
                        </div>
                      )}
                    </div>
                  )}

                  <label style={{ display: 'grid', gap: 8 }}>
                    <span style={{ fontSize: 13, color: '#94a3b8', fontWeight: 700 }}>Nota de revisión</span>
                    <textarea
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                      rows={5}
                      style={{
                        width: '100%',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: 12,
                        padding: 12,
                        background: 'rgba(255,255,255,0.03)',
                        color: '#e5e7eb',
                        resize: 'vertical',
                        outline: 'none',
                      }}
                    />
                  </label>

                  <div style={{ display: 'grid', gap: 10, marginTop: 'auto' }}>
                    {isAiBlocked(selectedPhoto) && (
                      <div style={{ color: '#94a3b8', fontSize: 13, lineHeight: 1.55 }}>
                        La IA ha bloqueado esta foto por su contenido y la imagen se ha eliminado. No hay nada que aprobar ni rechazar.
                      </div>
                    )}

                    {!isAiBlocked(selectedPhoto) && selectedPhoto.status !== 'approved' && (
                      <button
                        type="button"
                        onClick={approvePhoto}
                        disabled={actionBusy}
                        style={{
                          ...primaryBtn,
                          width: '100%',
                        }}
                      >
                        {actionBusy ? 'Procesando...' : '✅ Aprobar porque sí cumple la misión'}
                      </button>
                    )}

                    {!isAiBlocked(selectedPhoto) && selectedPhoto.status !== 'rejected' && (
                      <button
                        type="button"
                        onClick={rejectPhoto}
                        disabled={actionBusy}
                        style={{
                          ...ghostBtn,
                          width: '100%',
                        }}
                      >
                        {actionBusy ? 'Procesando...' : '❌ Rechazar porque no cumple la misión'}
                      </button>
                    )}

                    {!isAiBlocked(selectedPhoto) && selectedPhoto.status === 'approved' && (
                      <div style={{ color: '#94a3b8', fontSize: 12.5, lineHeight: 1.5 }}>{REJECT_APPROVED_NOTE}</div>
                    )}

                    <button
                      type="button"
                      onClick={deletePhoto}
                      disabled={actionBusy}
                      style={{
                        width: '100%',
                        minHeight: 44,
                        borderRadius: 12,
                        border: '1px solid rgba(239,68,68,0.55)',
                        background: 'transparent',
                        color: '#fca5a5',
                        cursor: actionBusy ? 'not-allowed' : 'pointer',
                        fontWeight: 700,
                      }}
                    >
                      🗑 Eliminar foto
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </RequireClub>
  );
}

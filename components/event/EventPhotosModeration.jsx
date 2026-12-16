'use client';
// Pestaña Fotos de la ficha del evento: la moderación que había en /events/[id]
// (pendientes, aprobadas y rechazadas; aprobar, rechazar, eliminar; avisos de la IA).
// En su propia pestaña ya no hace falta el botón «Abrir/Cerrar»: se carga al entrar.
import { useEffect, useState } from 'react';
import { confirmDialog } from '@/components/Toast';
import { API_BASE } from '@/lib/apiBase';
import { apiJson } from '@/components/event/apiJson';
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

export default function EventPhotosModeration({ id }) {
  const showPhotos = true;
  const [photoTab, setPhotoTab] = useState('pending'); // pending | approved | rejected
  const [photos, setPhotos] = useState([]);
  const [photosMsg, setPhotosMsg] = useState('');
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  const [reviewNote, setReviewNote] = useState('');
  const [onlyNeedsReview, setOnlyNeedsReview] = useState(false);
  const [onlyAiApproved, setOnlyAiApproved] = useState(false);
  // Aprobadas por la IA (últimos 7 días) cuando la pestaña activa no es la de aprobadas.
  const [aiApprovedWeekFetched, setAiApprovedWeekFetched] = useState(null);

  async function loadModerationPhotos(tab = photoTab) {
    if (!id) return;
    setPhotosMsg('Cargando fotos...');
    try {
      const data = await apiJson(`${API_BASE}/api/events/${id}/photos/moderation?status=${tab}`);
      setPhotos(sortPhotosForReview(Array.isArray(data?.photos) ? data.photos : []));
      setPhotosMsg('');
    } catch (e) {
      setPhotos([]);
      setPhotosMsg(e?.message || 'Error cargando fotos');
    }
  }

  async function approvePhoto(photoId) {
    if (!id || !photoId) return;
    setPhotosMsg('Aprobando...');
    try {
      await apiJson(`${API_BASE}/api/events/${id}/photos/${photoId}/approve`, {
        method: 'POST',
        body: JSON.stringify({ reviewNote: reviewNote || '' }),
      });
      setSelectedPhoto(null);
      setReviewNote('');
      await loadModerationPhotos(photoTab);
    } catch (e) {
      setPhotosMsg(e?.message || 'Error aprobando');
    }
  }

  async function rejectPhoto(photoId) {
    if (!id || !photoId) return;
    setPhotosMsg('Rechazando...');
    try {
      await apiJson(`${API_BASE}/api/events/${id}/photos/${photoId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reviewNote: reviewNote || '' }),
      });
      setSelectedPhoto(null);
      setReviewNote('');
      await loadModerationPhotos(photoTab);
    } catch (e) {
      setPhotosMsg(e?.message || 'Error rechazando');
    }
  }

  async function deletePhoto(photoId) {
    if (!id || !photoId) return;
    const ok = await confirmDialog({
      title: '¿Eliminar esta foto?',
      message: 'Se eliminará definitivamente del evento.',
      confirmText: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    setPhotosMsg('Eliminando...');
    try {
      await apiJson(`${API_BASE}/api/events/${id}/photos/${photoId}`, { method: 'DELETE' });
      setSelectedPhoto(null);
      setReviewNote('');
      await loadModerationPhotos(photoTab);
    } catch (e) {
      setPhotosMsg(e?.message || 'Error eliminando');
    }
  }

  useEffect(() => {
    if (!showPhotos) return;
    loadModerationPhotos(photoTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showPhotos, photoTab, id]);

  useEffect(() => {
    if (!showPhotos || !id || photoTab === 'approved') return;
    let cancelled = false;
    apiJson(`${API_BASE}/api/events/${id}/photos/moderation?status=approved`)
      .then((data) => {
        if (!cancelled) setAiApprovedWeekFetched(countAiApprovedSince(Array.isArray(data?.photos) ? data.photos : []));
      })
      .catch(() => {
        if (!cancelled) setAiApprovedWeekFetched(null);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showPhotos, photoTab, id]);

  const isApprovedTab = photoTab === 'approved';
  const photoFilterActive = isApprovedTab ? onlyAiApproved : onlyNeedsReview;
  const visiblePhotos = isApprovedTab
    ? onlyAiApproved ? photos.filter(isAiApproved) : photos
    : onlyNeedsReview ? photos.filter(needsClubReview) : photos;
  // En la pestaña de aprobadas se cuenta sobre lo ya cargado.
  const aiApprovedWeek = isApprovedTab ? countAiApprovedSince(photos) : aiApprovedWeekFetched;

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

  return (
    <>
    <section style={panelStyle}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 18, margin: 0 }}>Validación de fotos</h2>
          <div style={{ color: '#94a3b8', fontSize: 14, marginTop: 6, lineHeight: 1.6 }}>
            Revisa el contenido subido por asistentes y modera según la misión o contexto del evento.
          </div>
          <AiReviewNotice text={AI_REVIEW_NOTICE} style={{ marginTop: 8 }} />
        </div>
      </div>

      {showPhotos && (
        <div style={{ marginTop: 14 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {[
              { key: 'pending', label: 'Pendientes' },
              { key: 'approved', label: 'Aprobadas' },
              { key: 'rejected', label: 'Rechazadas' },
            ].map((t) => (
              <button
                key={t.key}
                onClick={() => setPhotoTab(t.key)}
                style={{
                  ...ghostBtn,
                  minHeight: 42,
                  padding: '0 12px',
                  background: photoTab === t.key ? '#111827' : 'rgba(255,255,255,0.03)',
                }}
              >
                {t.label}
              </button>
            ))}

            <button
              onClick={() => loadModerationPhotos(photoTab)}
              style={{
                ...ghostBtn,
                marginLeft: 'auto',
                minHeight: 42,
                padding: '0 12px',
              }}
            >
              ↻ Recargar
            </button>
          </div>

          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={photoFilterActive}
                onChange={(e) =>
                  isApprovedTab ? setOnlyAiApproved(e.target.checked) : setOnlyNeedsReview(e.target.checked)
                }
                style={{ width: 16, height: 16, accentColor: 'var(--nv-accent)' }}
              />
              {isApprovedTab ? 'Solo aprobadas por la IA' : 'Solo las que necesitan revisión'}
            </label>

            {aiApprovedWeek != null && (
              <button
                type="button"
                onClick={() => {
                  setPhotoTab('approved');
                  setOnlyAiApproved(true);
                }}
                title="Ver las fotos aprobadas automáticamente por la IA"
                style={{
                  padding: 0,
                  border: 0,
                  background: 'none',
                  color: '#94a3b8',
                  fontSize: 12.5,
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

          {photosMsg && <p style={{ marginTop: 10, opacity: 0.85 }}>{photosMsg}</p>}

          {!photosMsg && photos.length === 0 && (
            <p style={{ marginTop: 10, opacity: 0.75 }}>No hay fotos en esta pestaña.</p>
          )}

          {!photosMsg && photos.length > 0 && photoFilterActive && visiblePhotos.length === 0 && (
            <p style={{ marginTop: 10, opacity: 0.75 }}>
              {isApprovedTab
                ? 'Ninguna foto de esta pestaña la aprobó la IA.'
                : 'Nada pendiente de tu revisión en esta pestaña.'}
            </p>
          )}

          {photos.length > 0 && (
            <div
              style={{
                marginTop: 12,
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
                gap: 12,
              }}
            >
              {visiblePhotos.map((p) => (
                <button
                  key={p.photoId}
                  onClick={() => {
                    setSelectedPhoto(p);
                    setReviewNote(p.reviewNote || '');
                  }}
                  style={{
                    textAlign: 'left',
                    border: '1px solid rgba(255,255,255,0.10)',
                    borderRadius: 16,
                    overflow: 'hidden',
                    background: 'rgba(255,255,255,0.02)',
                    color: '#e5e7eb',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ width: '100%', height: 180, background: 'rgba(255,255,255,0.03)' }}>
                    {isAiBlocked(p) ? (
                      <BlockedPhotoPlaceholder />
                    ) : (
                      <img
                        src={p.url}
                        alt="user photo"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        loading="lazy"
                      />
                    )}
                  </div>
                  <div style={{ padding: 10 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>@{p.byUsername || 'usuario'}</div>
                    <div style={{ fontSize: 12, opacity: 0.75, marginTop: 2 }}>
                      {p.uploadedAt ? new Date(p.uploadedAt).toLocaleString() : ''}
                    </div>
                    <div style={{ fontSize: 12, opacity: 0.75, marginTop: 6 }}>Estado: {photoStatusLabel(p)}</div>
                    <div style={{ marginTop: 8 }}>
                      <AiVerdict photo={p} />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>

    {selectedPhoto && (
      <div
        onClick={() => setSelectedPhoto(null)}
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.65)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 16,
          zIndex: 50,
        }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            width: 'min(980px, 100%)',
            maxHeight: '88vh',
            background: 'var(--nv-bg)',
            border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 18,
            overflow: 'auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
          }}
        >
          <div style={{ background: 'var(--nv-ink)' }}>
            {isAiBlocked(selectedPhoto) ? (
              <BlockedPhotoPlaceholder style={{ minHeight: 280 }} />
            ) : (
              <img
                src={selectedPhoto.url}
                alt="selected"
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            )}
          </div>
          <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 16, fontWeight: 800 }}>@{selectedPhoto.byUsername || 'usuario'}</div>
            <div style={{ fontSize: 13, opacity: 0.85 }}>Estado: {photoStatusLabel(selectedPhoto)}</div>
            <AiVerdict photo={selectedPhoto} size="lg" />
            {selectedPhoto.validationResult === 'ai_not_matched' && (
              <div style={{ fontSize: 13, color: '#cbd5e1', lineHeight: 1.55 }}>
                La IA la rechazó por no cumplir la misión. Si crees que se ha equivocado, puedes aprobarla.
              </div>
            )}
            {isAiBlocked(selectedPhoto) && (
              <div style={{ fontSize: 13, color: '#94a3b8', lineHeight: 1.55 }}>
                La IA ha bloqueado esta foto por su contenido y la imagen se ha eliminado. No hay nada que aprobar ni rechazar.
              </div>
            )}

            <label style={{ fontSize: 12, opacity: 0.75 }}>Nota (opcional)</label>
            <textarea
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              rows={4}
              style={{
                width: '100%',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: 12,
                padding: 10,
                background: 'rgba(255,255,255,0.03)',
                color: '#e5e7eb',
              }}
            />

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
              {!isAiBlocked(selectedPhoto) && selectedPhoto.status !== 'approved' && (
                <button
                  onClick={() => approvePhoto(selectedPhoto.photoId)}
                  style={{
                    ...ghostBtn,
                    background: '#111827',
                  }}
                >
                  ✅ Aprobar
                </button>
              )}

              {!isAiBlocked(selectedPhoto) && selectedPhoto.status !== 'rejected' && (
                <button
                  onClick={() => rejectPhoto(selectedPhoto.photoId)}
                  style={ghostBtn}
                >
                  ❌ Rechazar
                </button>
              )}

              {!isAiBlocked(selectedPhoto) && selectedPhoto.status === 'approved' && (
                <div style={{ flexBasis: '100%', order: 1, fontSize: 12.5, color: '#94a3b8', lineHeight: 1.5 }}>
                  {REJECT_APPROVED_NOTE}
                </div>
              )}

              <button
                onClick={() => deletePhoto(selectedPhoto.photoId)}
                style={{
                  marginLeft: 'auto',
                  padding: '10px 12px',
                  borderRadius: 12,
                  border: '1px solid rgba(239,68,68,0.55)',
                  background: 'transparent',
                  color: '#fca5a5',
                  cursor: 'pointer',
                }}
              >
                🗑 Eliminar
              </button>
            </div>

            <div style={{ marginTop: 'auto', fontSize: 12, opacity: 0.65 }}>photoId: {selectedPhoto.photoId}</div>
          </div>
        </div>
      </div>
    )}
    </>
  );
}

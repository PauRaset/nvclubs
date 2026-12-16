'use client';
// Pestaña Fotos de la ficha del evento: moderación de las fotos de los asistentes.
// - Se cargan las tres listas (pendientes, aprobadas, rechazadas) a la vez para
//   mostrar los contadores en las pestañas.
// - «Aprobar» y «Rechazar» en cada foto (un toque) y en el visor.
// - Tras aprobar/rechazar/eliminar se mueve o quita SOLO esa foto (la respuesta
//   del backend trae la foto actualizada); no se vuelven a pedir todas.
import { useCallback, useEffect, useRef, useState } from 'react';
import { confirmDialog, toast } from '@/components/Toast';
import { API_BASE } from '@/lib/apiBase';
import { apiJson } from '@/components/event/apiJson';
import {
  AI_STATUS,
  getAiStatus,
  formatAiConfidence,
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
import { Button, Card, EmptyState, ErrorState, Skeleton, Tabs } from '@/components/ui';

const STATUSES = ['pending', 'approved', 'rejected'];
const TAB_LABEL = { pending: 'Pendientes', approved: 'Aprobadas', rejected: 'Rechazadas' };
const EMPTY = { pending: [], approved: [], rejected: [] };

/** Veredicto de la IA en una línea (el texto completo, en el title y en el visor). */
function aiLine(photo) {
  const status = getAiStatus(photo);
  const parts = [AI_STATUS[status].label];
  const conf = status === 'not_run' ? '' : formatAiConfidence(photo?.aiConfidence);
  if (conf) parts.push(conf);
  const reason = String(photo?.aiReason || '').trim();
  if (reason) parts.push(reason);
  return parts.join(' · ');
}

const fmtDate = (v) => (v ? new Date(v).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

function DecisionButtons({ photo, busy, onApprove, onReject, size }) {
  if (isAiBlocked(photo)) return <p className="nv-small nv-muted" style={{ margin: 0 }}>Bloqueada por la IA: no hay nada que decidir.</p>;
  const approved = photo.status === 'approved';
  const rejected = photo.status === 'rejected';
  return (
    <div className={size === 'lg' ? 'nv-viewer-actions' : 'nv-photo-actions'}>
      <Button
        variant={approved ? 'secondary' : 'primary'}
        size={size === 'lg' ? undefined : 'sm'}
        disabled={approved || busy}
        onClick={() => onApprove(photo)}
        aria-label={approved ? 'Ya está aprobada' : `Aprobar la foto de @${photo.byUsername || 'usuario'}`}
      >
        {approved ? 'Aprobada' : 'Aprobar'}
      </Button>
      <Button
        variant="secondary"
        size={size === 'lg' ? undefined : 'sm'}
        disabled={rejected || busy}
        onClick={() => onReject(photo)}
        aria-label={rejected ? 'Ya está rechazada' : `Rechazar la foto de @${photo.byUsername || 'usuario'}`}
      >
        {rejected ? 'Rechazada' : 'Rechazar'}
      </Button>
    </div>
  );
}

function PhotoViewer({ photo, busy, note, setNote, onClose, onApprove, onReject, onDelete }) {
  const closeRef = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [onClose]);

  const blocked = isAiBlocked(photo);
  return (
    <div className="nv-viewer-overlay" onClick={onClose}>
      <div
        className="nv-viewer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="nv-viewer-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="nv-viewer-media">
          {blocked ? (
            <BlockedPhotoPlaceholder style={{ minHeight: 280, width: '100%' }} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo.url} alt={`Foto de @${photo.byUsername || 'usuario'}`} />
          )}
          <button ref={closeRef} type="button" className="nv-icon-btn nv-viewer-close" onClick={onClose} aria-label="Cerrar visor">
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        <div className="nv-viewer-panel">
          <div>
            <h2 id="nv-viewer-title" className="nv-card-title" style={{ margin: 0 }}>@{photo.byUsername || 'usuario'}</h2>
            <p className="nv-small nv-muted" style={{ margin: '4px 0 0' }}>
              {photoStatusLabel(photo)}{photo.uploadedAt ? ` · ${fmtDate(photo.uploadedAt)}` : ''}
            </p>
          </div>
          <AiVerdict photo={photo} size="lg" />
          {photo.validationResult === 'ai_not_matched' && (
            <p className="nv-small nv-muted" style={{ margin: 0 }}>
              La IA la rechazó por no cumplir la misión. Si crees que se ha equivocado, puedes aprobarla.
            </p>
          )}
          {!blocked && (
            <div className="nv-field">
              <label className="nv-label" htmlFor="nv-viewer-note">Nota (opcional)</label>
              <textarea id="nv-viewer-note" className="nv-input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          )}
          {!blocked && photo.status === 'approved' && <p className="nv-hint" style={{ margin: 0 }}>{REJECT_APPROVED_NOTE}</p>}
        </div>
        <div className="nv-viewer-foot">
          <DecisionButtons photo={photo} busy={busy} onApprove={onApprove} onReject={onReject} size="lg" />
          <Button variant="danger" onClick={() => onDelete(photo)} disabled={busy}>Eliminar</Button>
        </div>
      </div>
    </div>
  );
}

export default function EventPhotosModeration({ id }) {
  const [tab, setTab] = useState('pending');
  const [lists, setLists] = useState(EMPTY);
  const [status, setStatus] = useState('loading'); // loading | ok | error
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState('');
  const [onlyNeedsReview, setOnlyNeedsReview] = useState(false);
  const [onlyAiApproved, setOnlyAiApproved] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setStatus('loading');
    setError('');
    try {
      const results = await Promise.all(
        STATUSES.map((s) => apiJson(`${API_BASE}/api/events/${id}/photos/moderation?status=${s}`)),
      );
      const next = {};
      STATUSES.forEach((s, i) => { next[s] = sortPhotosForReview(Array.isArray(results[i]?.photos) ? results[i].photos : []); });
      setLists(next);
      setStatus('ok');
    } catch (e) {
      setError(e?.message || 'No se han podido cargar las fotos.');
      setStatus('error');
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  /** Quita la foto de su lista y, si hay destino, la pone en él con los datos nuevos. */
  function movePhoto(photoId, updated) {
    setLists((prev) => {
      let old = null;
      const next = {};
      for (const s of STATUSES) {
        next[s] = prev[s].filter((p) => {
          if (p.photoId === photoId) { old = p; return false; }
          return true;
        });
      }
      if (updated) {
        const merged = { ...(old || {}), ...updated };
        const dest = STATUSES.includes(merged.status) ? merged.status : 'approved';
        next[dest] = sortPhotosForReview([merged, ...next[dest]]);
      }
      return next;
    });
  }

  async function decide(photo, action) {
    if (!id || !photo?.photoId) return;
    setBusyId(photo.photoId);
    const isViewer = selected?.photoId === photo.photoId;
    try {
      const res = await apiJson(`${API_BASE}/api/events/${id}/photos/${photo.photoId}/${action}`, {
        method: 'POST',
        // Desde la tarjeta se conserva la nota que ya tuviera; desde el visor, la escrita.
        body: JSON.stringify({ reviewNote: isViewer ? note || '' : photo.reviewNote || '' }),
      });
      const fallback = { status: action === 'approve' ? 'approved' : 'rejected' };
      // La respuesta no trae reviewSource: la decisión la ha tomado el club.
      movePhoto(photo.photoId, { ...fallback, ...(res?.photo || {}), reviewSource: 'club' });
      if (isViewer) setSelected(null);
      toast.success(action === 'approve' ? 'Foto aprobada.' : 'Foto rechazada.');
    } catch (e) {
      toast.error(e?.message || (action === 'approve' ? 'No se ha podido aprobar.' : 'No se ha podido rechazar.'));
    } finally {
      setBusyId('');
    }
  }

  async function remove(photo) {
    const ok = await confirmDialog({
      title: '¿Eliminar esta foto?',
      message: 'Se eliminará definitivamente del evento.',
      confirmText: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    setBusyId(photo.photoId);
    try {
      await apiJson(`${API_BASE}/api/events/${id}/photos/${photo.photoId}`, { method: 'DELETE' });
      movePhoto(photo.photoId, null);
      setSelected(null);
      toast.success('Foto eliminada.');
    } catch (e) {
      toast.error(e?.message || 'No se ha podido eliminar.');
    } finally {
      setBusyId('');
    }
  }

  const closeViewer = useCallback(() => setSelected(null), []);

  const photos = lists[tab];
  const isApprovedTab = tab === 'approved';
  const filterActive = isApprovedTab ? onlyAiApproved : onlyNeedsReview;
  const visible = isApprovedTab
    ? onlyAiApproved ? photos.filter(isAiApproved) : photos
    : onlyNeedsReview ? photos.filter(needsClubReview) : photos;
  const aiApprovedWeek = countAiApprovedSince(lists.approved);
  // Si se abre una foto y luego cambia (aprobada desde la tarjeta), el visor usa la versión al día.
  const current = selected
    ? STATUSES.flatMap((s) => lists[s]).find((p) => p.photoId === selected.photoId) || selected
    : null;

  return (
    <>
      <Card
        title="Validación de fotos"
        subtitle="Revisa lo que suben los asistentes y decide según la misión del evento."
        actions={<Button variant="ghost" onClick={load} disabled={status === 'loading'}>↻ Recargar</Button>}
      >
        <AiReviewNotice text={AI_REVIEW_NOTICE} style={{ marginBottom: 14 }} />

        <Tabs
          label="Estado de las fotos"
          value={tab}
          onChange={setTab}
          items={STATUSES.map((s) => ({
            value: s,
            label: status === 'ok' ? `${TAB_LABEL[s]} (${lists[s].length})` : TAB_LABEL[s],
          }))}
        />

        <div className="nv-row" style={{ gap: 12, margin: '12px 0', flexWrap: 'wrap' }}>
          <label className="nv-check">
            <input
              type="checkbox"
              checked={filterActive}
              onChange={(e) => (isApprovedTab ? setOnlyAiApproved(e.target.checked) : setOnlyNeedsReview(e.target.checked))}
            />
            {isApprovedTab ? 'Solo aprobadas por la IA' : 'Solo las que necesitan revisión'}
          </label>
          {status === 'ok' && aiApprovedWeek > 0 && !isApprovedTab && (
            <button type="button" className="nv-link-btn" style={{ marginTop: 0 }} onClick={() => { setTab('approved'); setOnlyAiApproved(true); }}>
              {aiApprovedWeek === 1 ? '1 aprobada por la IA en los últimos 7 días' : `${aiApprovedWeek} aprobadas por la IA en los últimos 7 días`}
            </button>
          )}
        </div>

        {status === 'loading' && (
          <div className="nv-photo-grid" aria-busy="true" aria-label="Cargando fotos">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} height={280} radius={12} />)}
          </div>
        )}

        {status === 'error' && <ErrorState message={error} onRetry={load} />}

        {status === 'ok' && photos.length === 0 && (
          <EmptyState
            title={tab === 'pending' ? 'No hay fotos pendientes' : `No hay fotos ${TAB_LABEL[tab].toLowerCase()}`}
            description={tab === 'pending' ? 'Cuando los asistentes suban fotos que la IA no decida sola, aparecerán aquí.' : undefined}
          />
        )}

        {status === 'ok' && photos.length > 0 && filterActive && visible.length === 0 && (
          <EmptyState title={isApprovedTab ? 'Ninguna foto de esta pestaña la aprobó la IA.' : 'Nada pendiente de tu revisión en esta pestaña.'} />
        )}

        {status === 'ok' && visible.length > 0 && (
          <ul className="nv-photo-grid" aria-label={`Fotos ${TAB_LABEL[tab].toLowerCase()}`} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {visible.map((p) => (
              <li key={p.photoId} className="nv-photo">
                <button
                  type="button"
                  className="nv-photo-open"
                  onClick={() => { setSelected(p); setNote(p.reviewNote || ''); }}
                  aria-label={`Ver en grande la foto de @${p.byUsername || 'usuario'}`}
                >
                  {isAiBlocked(p) ? (
                    <BlockedPhotoPlaceholder style={{ height: '100%' }} />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.url} alt="" loading="lazy" decoding="async" />
                  )}
                </button>
                <div className="nv-photo-body">
                  <div className="nv-photo-user">@{p.byUsername || 'usuario'}</div>
                  <div className="nv-photo-ai" title={aiLine(p)}>{aiLine(p)}</div>
                  <DecisionButtons photo={p} busy={busyId === p.photoId} onApprove={(x) => decide(x, 'approve')} onReject={(x) => decide(x, 'reject')} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {current && (
        <PhotoViewer
          photo={current}
          busy={busyId === current.photoId}
          note={note}
          setNote={setNote}
          onClose={closeViewer}
          onApprove={(x) => decide(x, 'approve')}
          onReject={(x) => decide(x, 'reject')}
          onDelete={remove}
        />
      )}
    </>
  );
}

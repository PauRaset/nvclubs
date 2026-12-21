'use client';
// Moderación de las fotos de los asistentes. La usan la pestaña Fotos de la
// ficha (un evento: `id`) y /content (varios: `events` = [{ id, title }]).
// - Se cargan las tres listas (pendientes, aprobadas, rechazadas) a la vez para
//   mostrar los contadores en las pestañas.
// - «Aprobar» y «Rechazar» en cada foto (un toque) y en el visor.
// - En el móvil, modo «una a una»: foto grande, misión, veredicto de la IA y
//   dos botones grandes; al decidir pasa sola a la siguiente.
// - Tras aprobar/rechazar/eliminar se mueve o quita SOLO esa foto (la respuesta
//   del backend trae la foto actualizada); no se vuelven a pedir todas.
// - Las imágenes se piden con el token del club (AuthedPhoto) y la decisión
//   lleva la misión de la foto (photoDecisionBody), como hacía /content.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { confirmDialog, toast } from '@/components/Toast';
import { adjustPendingPhotos } from '@/lib/pendingPhotos';
import { API_BASE } from '@/lib/apiBase';
import { apiJson } from '@/components/event/apiJson';
import AuthedPhoto from '@/components/event/AuthedPhoto';
import {
  aiRejectedExplanation,
  aiStatusLabel,
  getAiStatus,
  formatAiPercent,
  isMissionPhoto,
  isAiBlocked,
  isAiApproved,
  isFileDeleted,
  FILE_DELETED_APPROVE_MESSAGE,
  needsClubReview,
  photoStatusLabel,
  sortPhotosForReview,
  countAiApprovedSince,
  AI_REVIEW_POINTS,
  REJECT_APPROVED_NOTE,
} from '@/lib/photoAi';
import { getPhotoMissionTitle, getPhotoMissionDescription, missionProgressLabel, photoDecisionBody } from '@/lib/photoMission';
import { AiVerdict, BlockedPhotoPlaceholder, DeletedPhotoPlaceholder } from '@/components/PhotoAiReview';
import { Button, Card, EmptyState, ErrorState, Segmented, Skeleton, Tabs } from '@/components/ui';

const STATUSES = ['pending', 'approved', 'rejected'];
// Contaba en el globo de «Fotos» del menú (pendiente y sin ocultar, como el backend).
const wasPending = (p) => p?.status === 'pending' && !p?.hiddenAt;
const TAB_LABEL = { pending: 'Pendientes', approved: 'Aprobadas', rejected: 'Rechazadas' };
const EMPTY = { pending: [], approved: [], rejected: [] };
const MOBILE_QUERY = '(max-width: 899px)';

/**
 * Veredicto de la IA en una línea (el texto completo, en el title y en el visor):
 * «IA: no encaja · 87 % · motivo» (normal) o «IA: no cumple la misión · 87 % · motivo».
 */
function aiLine(photo) {
  const status = getAiStatus(photo);
  const parts = [aiStatusLabel(photo)];
  const conf = status === 'not_run' ? '' : formatAiPercent(photo?.aiConfidence);
  if (conf) parts.push(conf);
  const reason = String(photo?.aiReason || '').trim();
  if (reason) parts.push(reason);
  return parts.join(' · ');
}

const fmtDate = (v) => (v ? new Date(v).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const who = (p) => `@${p?.byUsername || 'usuario'}`;

function useIsMobile() {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY);
    const on = () => setMobile(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return mobile;
}

/** Imagen de la foto o, si ya no existe, su hueco: bloqueada por la IA o «Imagen eliminada». */
function PhotoMedia({ photo, alt, style }) {
  if (isAiBlocked(photo)) return <BlockedPhotoPlaceholder style={style} />;
  if (isFileDeleted(photo)) return <DeletedPhotoPlaceholder style={style} />;
  return <AuthedPhoto key={photo.photoId} photo={photo} alt={alt} />;
}

const DELETED_NOTE = 'Imagen eliminada: ya no se puede aprobar.';

/** Icono ⓘ que despliega cómo decide la IA (sustituye al párrafo largo). */
export function AiInfo() {
  return (
    <details className="nv-info">
      <summary aria-label="Cómo revisa las fotos la IA" title="Cómo revisa las fotos la IA">
        <span aria-hidden="true">i</span>
      </summary>
      <div className="nv-info-pop" role="note">
        <ul className="nv-info-list">
          {AI_REVIEW_POINTS.map((t) => <li key={t}>{t}</li>)}
        </ul>
      </div>
    </details>
  );
}

// Fotos normales (sin misión): sin bloque «Misión».
function MissionInfo({ photo, full }) {
  if (!isMissionPhoto(photo)) return null;
  const progress = missionProgressLabel(photo);
  return (
    <div className="nv-photo-mission">
      <span className="nv-photo-mission-label">Misión</span>
      <strong>{getPhotoMissionTitle(photo)}</strong>
      {full && <span className="nv-small nv-muted">{getPhotoMissionDescription(photo)}</span>}
      {progress && <span className="nv-small nv-muted">{progress}</span>}
    </div>
  );
}

function DecisionButtons({ photo, busy, onApprove, onReject, size }) {
  if (isAiBlocked(photo)) return <p className="nv-small nv-muted" style={{ margin: 0 }}>Bloqueada por la IA: no hay nada que decidir.</p>;
  // Imagen ya borrada: sin «Aprobar» (el backend respondería 409 photo_file_deleted)
  // y ya está rechazada, así que no queda nada que decidir.
  if (isFileDeleted(photo)) return <p className="nv-small nv-muted" style={{ margin: 0 }}>{DELETED_NOTE}</p>;
  const approved = photo.status === 'approved';
  const rejected = photo.status === 'rejected';
  return (
    <div className={size === 'lg' ? 'nv-viewer-actions' : 'nv-photo-actions'}>
      <Button
        variant={approved ? 'secondary' : 'primary'}
        size={size === 'lg' ? undefined : 'sm'}
        disabled={approved || busy}
        onClick={() => onApprove(photo)}
        aria-label={approved ? 'Ya está aprobada' : `Aprobar la foto de ${who(photo)}`}
      >
        {approved ? 'Aprobada' : 'Aprobar'}
      </Button>
      <Button
        variant="secondary"
        size={size === 'lg' ? undefined : 'sm'}
        disabled={rejected || busy}
        onClick={() => onReject(photo)}
        aria-label={rejected ? 'Ya está rechazada' : `Rechazar la foto de ${who(photo)}`}
      >
        {rejected ? 'Rechazada' : 'Rechazar'}
      </Button>
    </div>
  );
}

function PhotoViewer({ photo, busy, note, setNote, showEvent, onClose, onApprove, onReject, onDelete }) {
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
  const deleted = isFileDeleted(photo);
  return (
    <div className="nv-viewer-overlay" onClick={onClose}>
      <div className="nv-viewer" role="dialog" aria-modal="true" aria-labelledby="nv-viewer-title" onClick={(e) => e.stopPropagation()}>
        <div className="nv-viewer-media">
          <PhotoMedia photo={photo} alt={`Foto de ${who(photo)}`} style={{ minHeight: 280, width: '100%' }} />
          <button ref={closeRef} type="button" className="nv-icon-btn nv-viewer-close" onClick={onClose} aria-label="Cerrar visor">
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        <div className="nv-viewer-panel">
          <div>
            <h2 id="nv-viewer-title" className="nv-card-title" style={{ margin: 0 }}>{who(photo)}</h2>
            <p className="nv-small nv-muted" style={{ margin: '4px 0 0' }}>
              {showEvent && photo.eventTitle ? `${photo.eventTitle} · ` : ''}
              {photoStatusLabel(photo)}{photo.uploadedAt ? ` · ${fmtDate(photo.uploadedAt)}` : ''}
            </p>
          </div>
          <MissionInfo photo={photo} full />
          <AiVerdict photo={photo} size="lg" />
          {aiRejectedExplanation(photo) && !deleted && (
            <p className="nv-small nv-muted" style={{ margin: 0 }}>{aiRejectedExplanation(photo)}</p>
          )}
          {!blocked && !deleted && (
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

/** Móvil: una foto cada vez. Al decidir, la foto sale de la lista y aparece la siguiente. */
function OneByOne({ photos, index, setIndex, busy, showEvent, onOpen, onApprove, onReject }) {
  const i = Math.min(index, photos.length - 1);
  const photo = photos[i];
  const blocked = isAiBlocked(photo);
  const approved = photo.status === 'approved';
  const rejected = photo.status === 'rejected';
  return (
    <section className="nv-one" aria-label="Revisar una a una">
      <div className="nv-one-head">
        <span className="nv-one-count" aria-live="polite">{i + 1} de {photos.length}</span>
        <div className="nv-one-nav">
          <button type="button" className="nv-link-btn" onClick={() => setIndex(i - 1)} disabled={i === 0}>‹ Anterior</button>
          <button type="button" className="nv-link-btn" onClick={() => setIndex(i + 1)} disabled={i >= photos.length - 1}>Saltar ›</button>
        </div>
      </div>
      <button type="button" className="nv-one-media" onClick={() => onOpen(photo)} aria-label={`Ver en grande la foto de ${who(photo)}`}>
        <PhotoMedia photo={photo} alt="" style={{ height: '100%' }} />
      </button>
      <div className="nv-one-info">
        <div className="nv-photo-user">{who(photo)}{showEvent && photo.eventTitle ? <span className="nv-muted"> · {photo.eventTitle}</span> : null}</div>
        <MissionInfo photo={photo} />
        <AiVerdict photo={photo} />
      </div>
      {blocked ? (
        <p className="nv-small nv-muted" style={{ margin: 0 }}>Bloqueada por la IA: no hay nada que decidir.</p>
      ) : isFileDeleted(photo) ? (
        <p className="nv-small nv-muted" style={{ margin: 0 }}>{DELETED_NOTE}</p>
      ) : (
        <div className="nv-one-actions">
          <button type="button" className="nv-one-btn is-reject" disabled={rejected || busy} onClick={() => onReject(photo)} aria-label={`Rechazar la foto de ${who(photo)}`}>
            {rejected ? 'Rechazada' : 'Rechazar'}
          </button>
          <button type="button" className="nv-one-btn is-approve" disabled={approved || busy} onClick={() => onApprove(photo)} aria-label={`Aprobar la foto de ${who(photo)}`}>
            {approved ? 'Aprobada' : 'Aprobar'}
          </button>
        </div>
      )}
    </section>
  );
}

export default function EventPhotosModeration({ id, events, title = 'Validación de fotos', subtitle }) {
  // Un evento (ficha) o varios (/content). Las fotos llevan su eventId.
  const sources = useMemo(() => (events ? events : id ? [{ id, title: '' }] : []), [events, id]);
  const multi = Boolean(events);
  const sourcesKey = sources.map((s) => s.id).join(',');
  const isMobile = useIsMobile();

  const [tab, setTab] = useState('pending');
  const [lists, setLists] = useState(EMPTY);
  const [status, setStatus] = useState('loading'); // loading | ok | error
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState('');
  const [onlyNeedsReview, setOnlyNeedsReview] = useState(false);
  const [onlyAiApproved, setOnlyAiApproved] = useState(false);
  const [mode, setMode] = useState('one'); // móvil: one | grid
  const [oneIndex, setOneIndex] = useState(0);

  const load = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      const perStatus = await Promise.all(
        STATUSES.map(async (s) => {
          const perEvent = await Promise.all(
            sources.map(async (src) => {
              try {
                const data = await apiJson(`${API_BASE}/api/events/${src.id}/photos/moderation?status=${s}`);
                const list = Array.isArray(data?.photos) ? data.photos : [];
                return list.map((p) => ({ status: s, ...p, photoId: p.photoId || p._id || p.id || '', eventId: src.id, eventTitle: src.title || '' }));
              } catch (e) {
                // Con varios eventos, uno que falle no deja la pantalla vacía (como en /content).
                if (multi) return [];
                throw e;
              }
            }),
          );
          return sortPhotosForReview(perEvent.flat());
        }),
      );
      const next = {};
      STATUSES.forEach((s, i) => { next[s] = perStatus[i]; });
      setLists(next);
      setStatus('ok');
    } catch (e) {
      setError(e?.message || 'No se han podido cargar las fotos.');
      setStatus('error');
    }
    // sourcesKey resume `sources`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourcesKey, multi]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setOneIndex(0); }, [tab, sourcesKey, onlyNeedsReview, onlyAiApproved]);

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
    const eventId = photo?.eventId || id;
    if (!eventId || !photo?.photoId) return;
    setBusyId(photo.photoId);
    const isViewer = selected?.photoId === photo.photoId;
    try {
      // Desde la tarjeta se conserva la nota que ya tuviera; desde el visor, la escrita.
      const reviewNote = isViewer ? note || '' : photo.reviewNote || '';
      const res = await apiJson(`${API_BASE}/api/events/${eventId}/photos/${photo.photoId}/${action}`, {
        method: 'POST',
        body: JSON.stringify(photoDecisionBody(photo, action, reviewNote)),
      });
      const fallback = { status: action === 'approve' ? 'approved' : 'rejected' };
      // La respuesta no trae reviewSource: la decisión la ha tomado el club.
      const updated = { ...fallback, ...(res?.photo || {}), reviewSource: 'club' };
      // Rechazar borra la imagen en el acto: /reject no trae fileDeleted, pero sí rawUrl ''.
      if (action === 'reject' && res?.photo && res.photo.fileDeleted === undefined && res.photo.rawUrl === '') updated.fileDeleted = true;
      movePhoto(photo.photoId, updated);
      if (wasPending(photo)) adjustPendingPhotos(-1);
      if (isViewer) setSelected(null);
      toast.success(action === 'approve' ? 'Foto aprobada.' : 'Foto rechazada.');
    } catch (e) {
      // La imagen se borró al rechazarla (p. ej. entre la carga y el clic): mensaje claro y la
      // foto pasa a «Imagen eliminada» sin «Aprobar».
      if (action === 'approve' && e?.status === 409 && e?.data?.error === 'photo_file_deleted') {
        movePhoto(photo.photoId, { status: 'rejected', fileDeleted: true });
        toast.error(FILE_DELETED_APPROVE_MESSAGE);
        return;
      }
      toast.error(e?.message || (action === 'approve' ? 'No se ha podido aprobar.' : 'No se ha podido rechazar.'));
    } finally {
      setBusyId('');
    }
  }

  async function remove(photo) {
    const eventId = photo?.eventId || id;
    const ok = await confirmDialog({
      title: '¿Eliminar esta foto?',
      message: 'Se eliminará definitivamente del evento.',
      confirmText: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    setBusyId(photo.photoId);
    try {
      await apiJson(`${API_BASE}/api/events/${eventId}/photos/${photo.photoId}`, { method: 'DELETE' });
      movePhoto(photo.photoId, null);
      if (wasPending(photo)) adjustPendingPhotos(-1);
      setSelected(null);
      toast.success('Foto eliminada.');
    } catch (e) {
      toast.error(e?.message || 'No se ha podido eliminar.');
    } finally {
      setBusyId('');
    }
  }

  const closeViewer = useCallback(() => setSelected(null), []);
  const openViewer = (p) => { setSelected(p); setNote(p.reviewNote || ''); };

  const photos = lists[tab];
  const isApprovedTab = tab === 'approved';
  const filterActive = isApprovedTab ? onlyAiApproved : onlyNeedsReview;
  const visible = isApprovedTab
    ? onlyAiApproved ? photos.filter(isAiApproved) : photos
    : onlyNeedsReview ? photos.filter(needsClubReview) : photos;
  const aiApprovedWeek = countAiApprovedSince(lists.approved);
  const oneByOne = isMobile && mode === 'one';
  // Si se abre una foto y luego cambia (aprobada desde la tarjeta), el visor usa la versión al día.
  const current = selected
    ? STATUSES.flatMap((s) => lists[s]).find((p) => p.photoId === selected.photoId) || selected
    : null;

  return (
    <>
      <Card
        title={title}
        subtitle={subtitle}
        actions={
          <div className="nv-photo-head-actions">
            <AiInfo />
            <Button variant="ghost" onClick={load} disabled={status === 'loading'}>↻ Recargar</Button>
          </div>
        }
      >
        <Tabs
          label="Estado de las fotos"
          value={tab}
          onChange={setTab}
          items={STATUSES.map((s) => ({
            value: s,
            label: status === 'ok' ? `${TAB_LABEL[s]} (${lists[s].length})` : TAB_LABEL[s],
          }))}
        />

        <div className="nv-row nv-photo-filters">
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
          {isMobile && (
            <div className="nv-photo-mode">
              <Segmented
                name="photo-mode"
                label="Cómo ver las fotos"
                value={mode}
                onChange={setMode}
                options={[{ value: 'one', label: 'Una a una' }, { value: 'grid', label: 'Cuadrícula' }]}
              />
            </div>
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

        {status === 'ok' && visible.length > 0 && oneByOne && (
          <OneByOne
            photos={visible}
            index={oneIndex}
            setIndex={setOneIndex}
            busy={Boolean(busyId)}
            showEvent={multi}
            onOpen={openViewer}
            onApprove={(x) => decide(x, 'approve')}
            onReject={(x) => decide(x, 'reject')}
          />
        )}

        {status === 'ok' && visible.length > 0 && !oneByOne && (
          <ul className="nv-photo-grid" aria-label={`Fotos ${TAB_LABEL[tab].toLowerCase()}`} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {visible.map((p) => (
              <li key={`${p.eventId}:${p.photoId}`} className="nv-photo">
                <button type="button" className="nv-photo-open" onClick={() => openViewer(p)} aria-label={`Ver en grande la foto de ${who(p)}`}>
                  <PhotoMedia photo={p} alt="" style={{ height: '100%' }} />
                </button>
                <div className="nv-photo-body">
                  <div className="nv-photo-user">{who(p)}</div>
                  {multi && p.eventTitle && <div className="nv-photo-ai" title={p.eventTitle}>{p.eventTitle}</div>}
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
          showEvent={multi}
          onClose={closeViewer}
          onApprove={(x) => decide(x, 'approve')}
          onReject={(x) => decide(x, 'reject')}
          onDelete={remove}
        />
      )}
    </>
  );
}
